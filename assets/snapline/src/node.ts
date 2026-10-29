import { drag } from "@snap-engine/core/gestures";
import {
  BaseObject,
  ElementObject,
  mergeDefined,
  type Engine,
} from "@snap-engine/core";
import type { Point, Rect } from "@snap-engine/core/geometry";
import { ConnectorState } from "./connector";
import { LineState } from "./line";
import type {
  PointerUpEventPayload,
  PointerDownEventPayload,
  DragStartEventPayload,
  DragEventPayload,
  DragEndEventPayload,
  PointerPosition,
} from "@snap-engine/core";
import { RectCollider } from "@snap-engine/core/collision";
import {
  getGraphOwner,
  getGraphRegistry,
  requireDomainId,
} from "./internal/shared-data";
import type { InitialNodeGeometry } from "./types";

import type { SnapLineMetadata } from "./connector";
import type { GeometryUpdateObserver } from "./types";

export type GeometryInteraction = "move" | "resize" | null;

export type ResizeHandle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

export const RESIZE_HANDLES: readonly ResizeHandle[] = [
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
  "nw",
];

export interface NodeAuthoredGeometrySnapshot {
  readonly position: Readonly<Point>;
  readonly size: Readonly<{ width: number; height: number }>;
}

export interface NodeConfig {
  id: string;
  initialGeometry: InitialNodeGeometry;
  lockPosition?: boolean;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  edgePan?: boolean;
}

/** Config with every defaultable field resolved. */
export type ResolvedNodeConfig = Required<
  Omit<NodeConfig, "id" | "initialGeometry">
>;

const DEFAULT_NODE_CONFIG: ResolvedNodeConfig = {
  lockPosition: false,
  minWidth: 0,
  minHeight: 0,
  metadata: {},
  callbacks: {},
  edgePan: true,
};

/** A node's settled world position and unscaled local dimensions, reported for persistence. */
export interface NodeGeometry extends Rect {
  readonly node: NodeState;
}

/** Batched geometry observation for group/multi-select drag. */
export interface GeometryChangeEvent {
  nodes: readonly NodeGeometry[];
}

export interface NodePointerEvent {
  node: NodeState;
  pointerId: number;
  position: PointerPosition;
  originalEvent?: PointerEvent;
}

export interface NodeDragPositionEvent {
  node: NodeState;
  x: number;
  y: number;
  startX: number;
  startY: number;
  position: PointerPosition;
}

/** A node's world position and unscaled local dimensions during a resize gesture. */
export interface NodeResizeEvent extends Rect {
  readonly node: NodeState;
  readonly handle: ResizeHandle | null;
}

export interface NodeSelectionEvent {
  node: NodeState;
  selected: boolean;
  selection: readonly NodeState[];
}

export type SelectionMode = "replace" | "add" | "toggle";

export interface NodeSelectionModeEvent {
  node: NodeState;
  selected: boolean;
  selection: readonly NodeState[];
  originalEvent: PointerEvent;
}

export interface NodeLinesEvent {
  node: NodeState;
  lines: readonly LineState[];
}

export interface NodeCallbacks {
  /** Determines if a drag gesture should start. */
  canStartDrag?: (event: NodePointerEvent) => boolean;
  /** Allow node position to be overridden during drag, e.g. to implement snap-to-grid. */
  resolveDragPosition?: (event: NodeDragPositionEvent) => Point;
  /** Override if and how nodes get selected or deselected. */
  resolveSelectionMode?: (event: NodeSelectionModeEvent) => SelectionMode;
  /** Called when selected status of a node changes. */
  onSelectionChange?: (event: NodeSelectionEvent) => void;
  onDragStart?: (event: NodePointerEvent) => void;
  onDrag?: (event: NodePointerEvent) => void;
  /** Observes live size updates; core writes the retained element geometry. */
  onSizeChange?: (event: NodeResizeEvent) => void;
  /**
   * Reports this node's outgoing state list, including temporary previews.
   * Graph render handlers reflect structural changes in application records;
   * graph onGeometryCommit observes completed movement and resizing.
   */
  onLinesChanged?: (event: NodeLinesEvent) => void;
}

class NodeState extends ElementObject {
  #geometryInteraction: GeometryInteraction = null;
  #interactionObservers = new Set<(node: NodeState) => void>();

  /** The initiating gesture; carried nodes remain independent of their initiator's state. */
  get geometryInteraction(): GeometryInteraction {
    return this.#geometryInteraction;
  }

  /** Observes gesture state changes, including cancellation and deactivation. */
  subscribeGeometryInteraction(
    callback: (node: NodeState) => void,
  ): () => void {
    this.#interactionObservers.add(callback);
    return () => {
      this.#interactionObservers.delete(callback);
    };
  }

  /** Updates state before notifying independent observers through engine error isolation. */
  #setGeometryInteraction(interaction: GeometryInteraction): void {
    if (interaction === this.#geometryInteraction) return;
    this.#geometryInteraction = interaction;
    for (const callback of [...this.#interactionObservers]) {
      if (!this.engine.hydrated) return;
      if (this.#interactionObservers.has(callback))
        this.engine.runCallback(() => callback(this), "snapline.interaction");
    }
  }

  readonly nodeId: string;
  #config: ResolvedNodeConfig;
  #connectorsByName: { [key: string]: ConnectorState };
  #dragStartX = 0;
  #dragStartY = 0;
  #hitBox: RectCollider;
  #pointerReferenceX: number;
  #pointerReferenceY: number;
  #hasMoved: boolean;
  #resizeRegions = new Set<ResizeRegionState>();
  #activeResizeHandle: ResizeHandle | null = null;
  #isResizing = false;
  #geometryObservers = new Set<GeometryUpdateObserver<NodeState>>();
  #geometryUpdatePending = false;
  #authoredWidth: number | undefined;
  #authoredHeight: number | undefined;
  #hasAuthoredSize = false;
  #isResizeArmed = false;
  #resizeStart: Rect = { x: 0, y: 0, width: 0, height: 0 };
  #callbacks: NodeCallbacks;
  #edgePanPointerId: number | null = null;
  #dragHandles = new Set<HTMLElement>();
  #dragPointerId: number | null = null;
  #dragRoots: NodeState[] = [];
  #dragCommitNodes: NodeState[] = [];
  #lastDragPosition: PointerPosition | null = null;
  #pointerSelectionMode: SelectionMode = "replace";
  #wasSelectedAtPointerDown = false;

  /** Constructs an inert node with authored geometry, collision footprint, and input handlers. */
  constructor(engine: Engine, parent: BaseObject | null, config: NodeConfig) {
    super(engine, parent);
    this.#config = mergeDefined(DEFAULT_NODE_CONFIG, {
      lockPosition: config.lockPosition,
      minWidth: config.minWidth,
      minHeight: config.minHeight,
      metadata: config.metadata,
      callbacks: config.callbacks,
      edgePan: config.edgePan,
    });
    this.#callbacks = this.#config.callbacks;
    this.nodeId = requireDomainId(config.id, "Node");
    getGraphOwner(this);
    const initial = config.initialGeometry;
    if (!initial || !Number.isFinite(initial.x) || !Number.isFinite(initial.y))
      throw new Error(
        "SnapLine Node requires finite initialGeometry.x and initialGeometry.y.",
      );
    this.worldTransform = { x: initial.x, y: initial.y };

    this.#connectorsByName = Object.create(null);
    this.#dragStartX = this.worldTransform.x;
    this.#dragStartY = this.worldTransform.y;
    this.#pointerReferenceX = 0;
    this.#pointerReferenceY = 0;
    this.transformMode = "direct";

    this.event.input.pointerDown = this.handlePointerDown;
    this.event.input.dragStart = this.onDragStart;
    this.event.input.drag = this.onDrag;
    this.event.input.dragEnd = this.onDragEnd;
    this.event.input.pointerUp = this.handlePointerUp;
    this.#hitBox = new RectCollider(this.engine, this, 0, 0, 0, 0);
    this.addCollider(this.#hitBox);
    if (initial.width !== undefined || initial.height !== undefined) {
      for (const value of [initial.width, initial.height])
        if (value !== undefined && (!Number.isFinite(value) || value < 0))
          throw new Error(
            "SnapLine initial dimensions must be finite and nonnegative.",
          );
      this.#authoredWidth = initial.width;
      this.#authoredHeight = initial.height;
      this.#hasAuthoredSize = true;
      if (initial.width !== undefined) this.#hitBox.width = initial.width;
      if (initial.height !== undefined) this.#hitBox.height = initial.height;
    }

    this.#hasMoved = false;

    this.event.dom.resized = () => this.scheduleGeometryUpdate();
  }

  /** @internal Adopts the last buffered mount seed without writing or removing DOM properties. */
  applyInitialGeometry(geometry: InitialNodeGeometry): void {
    if (this.hydrated)
      throw new Error(
        "Initial geometry cannot control an active SnapLine Node.",
      );
    if (
      !Number.isFinite(geometry.x) ||
      !Number.isFinite(geometry.y) ||
      [geometry.width, geometry.height].some(
        (value) =>
          value !== undefined && (!Number.isFinite(value) || value < 0),
      )
    ) {
      throw new Error(
        "SnapLine initial geometry must be finite with nonnegative dimensions.",
      );
    }
    this.worldTransform = { x: geometry.x, y: geometry.y };
    this.#authoredWidth = geometry.width;
    this.#authoredHeight = geometry.height;
    this.#hasAuthoredSize =
      geometry.width !== undefined || geometry.height !== undefined;
    this.#hitBox.width = geometry.width ?? 0;
    this.#hitBox.height = geometry.height ?? 0;
  }

  /** Publishes the node and acquires its runtime resources during activation. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    const registry = getGraphRegistry(this);
    registry.registerNode(this);
    if (this.dataAttribute.selected === "true") {
      registry.selection.push(this);
      registry.notifySelectionChanged();
    }
    this.ownHydrationCleanup(() => {
      const index = registry.selection.indexOf(this);
      if (index !== -1) {
        registry.selection.splice(index, 1);
        registry.notifySelectionChanged();
      }
    });
    this.ownHydrationCleanup(() => registry.unregisterNode(this));
    this.ownHydrationCleanup(this.engine.input.acquire(drag()));
  }

  /** Releases borrowed selection transforms before input and dependent assets deactivate. */
  protected override dehydrateResources(): void {
    this.#geometryUpdatePending = false;
    try {
      this.#releaseSelectionDrag();
    } finally {
      this.#resetDragState();
      super.dehydrateResources();
    }
  }

  /** Returns all selected roots to their own transform ownership. */
  #releaseSelectionDrag(): void {
    for (const node of this.#dragRoots) {
      node.finishSelectionDrag();
      node.scheduleTransformAndLines();
    }
  }

  /** Ends pointer, edge-pan, and resize ownership without committing application geometry. */
  #resetDragState(): void {
    if (this.#geometryInteraction !== null)
      getGraphOwner(this).endGeometryInteraction(this);
    if (this.#edgePanPointerId != null) {
      this.engine.edgePanController?.stopEdgePan(this.#edgePanPointerId);
    }
    const registry = getGraphRegistry(this);
    if (registry.resizingNode === this) registry.resizingNode = null;
    this.#edgePanPointerId = null;
    this.#dragPointerId = null;
    this.#dragRoots = [];
    this.#dragCommitNodes = [];
    this.#lastDragPosition = null;
    this.#isResizing = false;
    this.#isResizeArmed = false;
    this.#activeResizeHandle = null;
    this.#setGeometryInteraction(null);
  }

  get config(): ResolvedNodeConfig {
    return this.#config;
  }

  get callbacks(): NodeCallbacks {
    return this.#callbacks;
  }

  get metadata(): SnapLineMetadata {
    return this.#config.metadata;
  }

  /** The node's collision footprint (world = worldTransform + width/height). */
  get hitBox(): RectCollider {
    return this.#hitBox;
  }

  /** Registers an optional DOM drag surface and returns its independent removal function. */
  registerDragHandle(element: HTMLElement): () => void {
    this.#dragHandles.add(element);
    return () => this.#dragHandles.delete(element);
  }

  /** @internal Tracks resize-region children for deterministic node teardown. */
  attachResizeRegion(region: ResizeRegionState): void {
    this.#resizeRegions.add(region);
  }

  /** @internal Removes a resize-region child that is being destroyed. */
  detachResizeRegion(region: ResizeRegionState): void {
    this.#resizeRegions.delete(region);
  }

  /** Captures the current world position as the origin of a selection drag. */
  setStartPositions() {
    this.#dragStartX = this.worldTransform.x;
    this.#dragStartY = this.worldTransform.y;
  }

  /** Updates graph-scoped selection and schedules matching DOM state before notifying observers. */
  setSelected(selected: boolean) {
    const registry = getGraphRegistry(this);
    const wasSelected = registry.selection.includes(this);
    this.dataAttribute = {
      selected: String(selected),
      "snapline-state": selected ? "focus" : "idle",
    };
    const selectList = registry.selection;
    if (selected && this.hydrated) {
      if (!selectList.includes(this)) {
        selectList.push(this);
      }
    } else {
      const index = selectList.indexOf(this);
      if (index >= 0) selectList.splice(index, 1);
    }
    if (wasSelected !== selectList.includes(this))
      registry.notifySelectionChanged();
    this.schedule(() => this.writeDom(), {
      stage: "WRITE_1",
      taskId: `${this.id}-selected`,
    });
    this.#callbacks.onSelectionChange?.({
      node: this,
      selected,
      selection: [...getGraphRegistry(this).selection],
    });
  }

  /** Schedules a WRITE_2 for every line on every connector of this node. */
  scheduleLineWrites(): void {
    for (const connector of this.#connectorObjects) {
      connector.scheduleAllLineWrites();
    }
  }

  /** Synchronously writes every line on every connector (call inside a WRITE stage). */
  writeLinesNow(): void {
    const lines = new Set([
      ...this.getAllOutgoingLines(),
      ...this.getAllIncomingLines(),
    ]);
    for (const line of lines) {
      line.updateGeometryNow();
    }
  }

  /** Returns node states carried by this transform subtree in parent-first order. */
  #transformNodeTree(): NodeState[] {
    const nodes: NodeState[] = [];
    const visit = (node: NodeState) => {
      nodes.push(node);
      for (const child of node.transformChildren) {
        if (child instanceof NodeState) visit(child);
      }
    };
    visit(this);
    return nodes;
  }

  /** Notifies carried nodes, then coalesces transform painting and connected-line geometry. */
  scheduleTransformAndLines(): void {
    this.schedule(() => this.writeTransformRecursive(), {
      stage: "WRITE_2",
      taskId: `${this.id}-transform`,
    });
    for (const node of this.#transformNodeTree()) {
      node.#notifyGeometryUpdateRequested();
      node.scheduleLineWrites();
    }
  }

  /**
   * Re-measure the node box + each connector's local center (READ_1) and re-glue
   * every incoming/outgoing line (WRITE_2).
   */
  scheduleGeometryUpdate(): void {
    for (const connector of this.#connectorObjects)
      connector.invalidateGeometryMeasurement();
    if (!this.element) {
      throw new Error(
        "Cannot sync node geometry before assigning its DOM element",
      );
    }
    if (this.#geometryUpdatePending) return;
    this.#geometryUpdatePending = true;
    this.schedule(
      () => {
        this.#geometryUpdatePending = false;
        this.#syncMeasuredGeometry("READ_1");
      },
      {
        stage: "READ_1",
        taskId: `${this.id}-remeasure`,
      },
    );
    this.scheduleLineWrites();
  }

  /** Updates collision size and connector offsets from untransformed DOM measurements. */
  #syncMeasuredGeometry(stage: "READ_1" | "READ_2"): void {
    if (!this.element) return;
    // The collision box inherits the node's scale; an untransformed size avoids double scaling.
    const previousWidth = this.#hitBox.width;
    const previousHeight = this.#hitBox.height;
    const property = this.readDom({ unapplyTransform: true }, stage);
    // During resize, setSizeState sets the correct dimensions.
    if (!this.#isResizing) {
      this.#hitBox.width = property.width;
      this.#hitBox.height = property.height;
    }
    if (
      this.#hitBox.width !== previousWidth ||
      this.#hitBox.height !== previousHeight
    )
      this.#notifyGeometryUpdateRequested();
    for (const connector of this.#connectorObjects) {
      connector.measureLocalCenter(stage);
    }
  }

  /**
   * Subscribe to "this node's geometry is about to change".
   * @returns an unsubscribe function.
   */
  subscribeGeometryUpdateRequests(
    observer: GeometryUpdateObserver<NodeState>,
  ): () => void {
    this.#geometryObservers.add(observer);
    return () => this.#geometryObservers.delete(observer);
  }

  /** Fired by the scheduling entry points, before they queue. */
  #notifyGeometryUpdateRequested(): void {
    for (const observer of this.#geometryObservers) {
      if (!this.engine.hydrated) return;
      this.engine.runCallback(() => observer(this), "snapline.geometry");
    }
  }

  /** Captures authored world position and unscaled element-local dimensions, without measuring DOM. */
  get authoredGeometrySnapshot(): NodeAuthoredGeometrySnapshot {
    return Object.freeze({
      position: Object.freeze({
        x: this.worldTransform.x,
        y: this.worldTransform.y,
      }),
      size: Object.freeze({
        width: this.#authoredWidth ?? this.#hitBox.width,
        height: this.#authoredHeight ?? this.#hitBox.height,
      }),
    });
  }

  /** Captures the measured collision bounds in world space without a DOM read. */
  get worldBoundsSnapshot(): Readonly<Rect> {
    return this.#hitBox.worldBoundsSnapshot;
  }

  /** Clamps authored dimensions to configured minimums and updates the collision footprint synchronously. */
  setSizeState(width: number, height: number): void {
    const constrainedWidth = Math.max(this.#config.minWidth, width);
    const constrainedHeight = Math.max(this.#config.minHeight, height);
    if (
      constrainedWidth !== this.#hitBox.width ||
      constrainedHeight !== this.#hitBox.height
    ) {
      for (const connector of this.#connectorObjects)
        connector.invalidateGeometryMeasurement();
    }
    this.#authoredWidth = constrainedWidth;
    this.#authoredHeight = constrainedHeight;
    this.#hasAuthoredSize = true;
    this.#hitBox.width = constrainedWidth;
    this.#hitBox.height = constrainedHeight;
  }

  /** Captures authored world position and optional fixed dimensions, without a DOM read. */
  captureGeometry(): InitialNodeGeometry {
    return Object.freeze({
      x: this.worldTransform.x,
      y: this.worldTransform.y,
      ...(this.#authoredWidth !== undefined
        ? { width: this.#authoredWidth }
        : {}),
      ...(this.#authoredHeight !== undefined
        ? { height: this.#authoredHeight }
        : {}),
    });
  }

  /** Stops pending gesture work without publishing a geometry commit. */
  cancelGeometryInteraction(): void {
    this.#releaseSelectionDrag();
    this.#resetDragState();
  }

  /** Restores engine-owned geometry and schedules retained property writes. */
  restoreGeometry(geometry: InitialNodeGeometry): void {
    this.worldTransform = { x: geometry.x, y: geometry.y };
    this.#authoredWidth = geometry.width;
    this.#authoredHeight = geometry.height;
    this.#hasAuthoredSize =
      geometry.width !== undefined || geometry.height !== undefined;
    if (geometry.width !== undefined) this.#hitBox.width = geometry.width;
    if (geometry.height !== undefined) this.#hitBox.height = geometry.height;
    this.schedule(
      () => {
        if (geometry.width === undefined)
          this.element?.style.removeProperty("width");
        if (geometry.height === undefined)
          this.element?.style.removeProperty("height");
      },
      { stage: "WRITE_1", taskId: `${this.id}-restore-auto-size` },
    );
    this.scheduleGeometryWrite();
    if (this.element) this.scheduleGeometryUpdate();
  }

  /**
   * Set the size of a node, and request DOM update to
   * render the new size.
   */
  setSize(
    width: number,
    height: number,
    handle: ResizeHandle | null = null,
  ): void {
    this.setSizeState(width, height);
    this.scheduleGeometryWrite();
    this.#callbacks.onSizeChange?.({
      node: this,
      handle,
      x: this.worldTransform.x,
      y: this.worldTransform.y,
      width: this.#hitBox.width,
      height: this.#hitBox.height,
    });
  }

  /**
   * Schedules the task that paints size and transform together,
   * plus the re-measure and line re-glue.
   */
  scheduleGeometryWrite(): void {
    this.#notifyGeometryUpdateRequested();
    this.schedule(() => this.#writeSizeGeometry(), {
      stage: "WRITE_1",
      taskId: `${this.id}-size`,
    });
    this.schedule(() => this.#syncMeasuredGeometry("READ_2"), {
      stage: "READ_2",
      taskId: `${this.id}-size-measure`,
    });
    this.scheduleLineWrites();
  }

  /** Paints authored dimensions and the transform subtree together in the current write stage. */
  #writeSizeGeometry(): void {
    if (this.element && this.#hasAuthoredSize) {
      if (this.#authoredWidth !== undefined)
        this.element.style.width = `${this.#authoredWidth}px`;
      if (this.#authoredHeight !== undefined)
        this.element.style.height = `${this.#authoredHeight}px`;
    }
    this.writeTransformRecursive();
  }

  /** Applies world-space pointer displacement while keeping the opposite resize edges fixed at minimum size. */
  #applyResizeDrag(dx: number, dy: number): void {
    const handle = this.#activeResizeHandle;
    if (!handle) return;
    const west = handle === "w" || handle === "nw" || handle === "sw";
    const east = handle === "e" || handle === "ne" || handle === "se";
    const north = handle === "n" || handle === "ne" || handle === "nw";
    const south = handle === "s" || handle === "se" || handle === "sw";
    const start = this.#resizeStart;
    let proposedWidth = start.width;
    let proposedHeight = start.height;
    if (west) proposedWidth -= dx;
    else if (east) proposedWidth += dx;
    if (north) proposedHeight -= dy;
    else if (south) proposedHeight += dy;
    const width = Math.max(this.#config.minWidth, proposedWidth);
    const height = Math.max(this.#config.minHeight, proposedHeight);
    const x = west ? start.x + (start.width - width) : start.x;
    const y = north ? start.y + (start.height - height) : start.y;
    this.worldTransform = { x, y };
    this.setSize(width, height, handle);
  }

  /** Synchronously paints this node transform and reglues its connected lines. */
  writeTransformAndLines(): void {
    this.writeTransform();
    this.writeLinesNow();
  }

  /** Temporarily parents the transform to a group while retaining the world position. */
  attachTransformToGroup(group: NodeState): void {
    this.setTransformParent(group, true);
  }

  /** Releases temporary transform parenting while retaining the world position. */
  detachTransformFromGroup(): void {
    this.detachTransformParent(true);
  }

  /** Reports the current outgoing state list, including gesture previews. */
  updateNodeLineList(): void {
    const lines = this.getAllOutgoingLines();
    this.#callbacks.onLinesChanged?.({ node: this, lines });
  }

  /** Authorizes a primary node gesture through registered drag surfaces and application drag policy. */
  handlePointerDown(e: PointerDownEventPayload): void {
    // Bubbled connector and resize-region input must not start a second gesture.
    if (e.objectId !== this.id) return;
    // Additional contacts must not replace the owner before its cancelled dragEnd arrives.
    if (this.#geometryInteraction !== null) {
      if (e.event.button === 0)
        this.engine.input.claimPointer(e.event.pointerId);
      return;
    }

    // Authorization belongs to one pointer gesture. Clear any stale permission
    // before evaluating this pointerdown (including non-primary buttons).
    this.#dragPointerId = null;
    if (e.event.button != 0) {
      return;
    }

    const target = e.event.target as Node | null;
    const dragAllowed =
      (this.#dragHandles.size === 0 ||
        [...this.#dragHandles].some(
          (handle) => target && handle.contains(target),
        )) &&
      this.#callbacks.canStartDrag?.({
        node: this,
        pointerId: e.event.pointerId,
        position: e.position,
        originalEvent: e.event,
      }) !== false;
    if (!dragAllowed) return;
    this.#authorizePointer(e);
  }

  /** @internal Called by a ResizeRegionState on pointer down. */
  armResize(e: PointerDownEventPayload, handle: ResizeHandle): void {
    if (this.#geometryInteraction !== null) {
      if (e.event.button === 0)
        this.engine.input.claimPointer(e.event.pointerId);
      return;
    }
    this.#dragPointerId = null;
    if (e.event.button !== 0) return;
    this.#isResizeArmed = true;
    this.#activeResizeHandle = handle;
    this.#authorizePointer(e);
  }

  /** Claims the pointer and applies its initial selection policy before movement begins. */
  #authorizePointer(e: PointerDownEventPayload): void {
    this.#dragPointerId = e.event.pointerId;

    // Claim the pointer from the very first pointer event to
    // prevent camera pan.
    this.engine.input.claimPointer(e.event.pointerId);

    this.#hasMoved = false;
    const selection = [...getGraphRegistry(this).selection];
    this.#wasSelectedAtPointerDown = selection.includes(this);
    this.#pointerSelectionMode =
      this.#callbacks.resolveSelectionMode?.({
        node: this,
        selected: this.#wasSelectedAtPointerDown,
        selection,
        originalEvent: e.event,
      }) ?? "replace";

    if (
      this.#pointerSelectionMode === "replace" &&
      !this.#wasSelectedAtPointerDown
    ) {
      for (const node of [...getGraphRegistry(this).selection]) {
        node.setSelected(false);
      }
      this.setSelected(true);
    } else if (
      (this.#pointerSelectionMode === "add" ||
        this.#pointerSelectionMode === "toggle") &&
      !this.#wasSelectedAtPointerDown
    ) {
      this.setSelected(true);
    }
  }

  /** Captures resize geometry or deduplicated selection roots for this authorized pointer. */
  onDragStart(prop: DragStartEventPayload): void {
    if (this.#dragPointerId !== prop.pointerId) return;
    this.#setGeometryInteraction(this.#isResizeArmed ? "resize" : "move");
    if (!this.hydrated || this.#dragPointerId !== prop.pointerId) return;
    if (this.#isResizeArmed) {
      this.#isResizing = true;
      getGraphOwner(this).beginGeometryInteraction([this], this);
      this.#resizeStart = {
        x: this.worldTransform.x,
        y: this.worldTransform.y,
        width: this.#hitBox.width,
        height: this.#hitBox.height,
      };
      this.#pointerReferenceX = prop.start.x;
      this.#pointerReferenceY = prop.start.y;
      this.#hasMoved = true;
      // A resize release must not also trigger click selection.
      getGraphRegistry(this).resizingNode = this;
      return;
    }
    if (!this.#config.lockPosition && this.#config.edgePan) {
      this.#edgePanPointerId = prop.pointerId;
      this.engine.edgePanController?.startEdgePan(
        prop.pointerId,
        prop.start,
        (position) => this.#moveSelectionToPointer(position),
      );
    }
    const selected = [...getGraphRegistry(this).selection];
    this.#dragRoots = selected.filter(
      (node) =>
        !selected.some(
          (candidate) =>
            candidate !== node && candidate.containsSelectionDragNode(node),
        ),
    );
    this.#lastDragPosition = prop.start;
    for (const node of this.#dragRoots) {
      node.beginSelectionDrag(prop.start);
    }
    this.#dragCommitNodes = [
      ...new Set(this.#dragRoots.flatMap((node) => node.selectionDragNodes())),
    ];
    getGraphOwner(this).beginGeometryInteraction(this.#dragCommitNodes, this);
    this.#hasMoved = true;
    this.#callbacks.onDragStart?.({
      node: this,
      pointerId: prop.pointerId,
      position: prop.start,
    });
  }

  /** Applies movement only for the active pointer, delegating to resize or selection movement. */
  onDrag(prop: DragEventPayload): void {
    if (this.#dragPointerId !== prop.pointerId) return;
    if (this.global == null) {
      console.error("SnapLine: node dragging requires an initialized engine.");
      return;
    }
    if (this.#isResizing) {
      this.#applyResizeDrag(
        prop.position.x - this.#pointerReferenceX,
        prop.position.y - this.#pointerReferenceY,
      );
      return;
    }
    if (this.#config.lockPosition) return;
    if (this.#edgePanPointerId != null) {
      this.engine.edgePanController?.updateEdgePan(
        this.#edgePanPointerId,
        prop.position,
      );
    }
    this.#moveSelectionToPointer(prop.position);
    this.#callbacks.onDrag?.({
      node: this,
      pointerId: prop.pointerId,
      position: prop.position,
    });
  }

  /** Moves each independent selection root to the same world-space pointer position. */
  #moveSelectionToPointer(position: PointerPosition): void {
    this.#lastDragPosition = position;
    for (const node of this.#dragRoots) {
      node.setDragPosition({ position });
    }
  }

  /** Hook used to build one deduplicated multi-selection drag session. */
  protected beginSelectionDrag(position: PointerPosition): void {
    this.setStartPositions();
    this.#pointerReferenceX = position.x;
    this.#pointerReferenceY = position.y;
  }

  /**
   * Whether this drag root already carries another selected node, so a group
   * and its selected descendant never apply the pointer movement twice.
   */
  protected containsSelectionDragNode(_node: NodeState): boolean {
    return false;
  }

  /** Nodes whose final positions belong to this drag root's commit. */
  protected selectionDragNodes(): NodeState[] {
    return [this];
  }

  /** Finalize any temporary carry state owned by this drag root. */
  protected finishSelectionDrag(): void {}

  /** Applies pointer displacement to the drag origin, allowing application position policy to override it. */
  setDragPosition(prop: Pick<DragEventPayload, "position">) {
    const dx = prop.position.x - this.#pointerReferenceX;
    const dy = prop.position.y - this.#pointerReferenceY;
    const x = this.#dragStartX + dx;
    const y = this.#dragStartY + dy;
    const resolved = this.#callbacks.resolveDragPosition?.({
      node: this,
      x,
      y,
      startX: this.#dragStartX,
      startY: this.#dragStartY,
      position: prop.position,
    }) ?? { x, y };

    this.worldTransform = { x: resolved.x, y: resolved.y };
    this.scheduleTransformAndLines();
  }

  /** Commits final geometry, releases resize or group-carry state, and refreshes membership. */
  onDragEnd(prop: DragEndEventPayload) {
    // this.#dragPointerId will be undefined if drag was canceled
    // earlier for any reason, in which case we should not proceed.
    if (this.#dragPointerId !== prop.pointerId) return;
    if (this.#edgePanPointerId != null) {
      this.engine.edgePanController?.stopEdgePan(this.#edgePanPointerId);
      this.#edgePanPointerId = null;
    }
    if (this.#isResizing) {
      // The teardown runs in `finally` because everything above it calls out.
      try {
        this.#applyResizeDrag(
          prop.end.x - this.#pointerReferenceX,
          prop.end.y - this.#pointerReferenceY,
        );
        this.#writeSizeGeometry();
        getGraphOwner(this).geometryCommitted(
          {
            nodes: [this.#geometryOf(this)],
          },
          this,
        );
      } finally {
        this.#resetDragState();
      }
      // Settle #hitBox against what actually rendered.
      this.scheduleGeometryUpdate();
      // A resized node's center may have moved into/out of a group.
      for (const group of getGraphRegistry(this).groups) {
        if ((group as unknown) !== this) group.refreshMembership(true);
      }
      return;
    }

    if (this.#lastDragPosition) {
      this.#moveSelectionToPointer(this.#lastDragPosition);
    }
    try {
      this.#releaseSelectionDrag();
      for (const group of getGraphRegistry(this).groups) {
        group.refreshMembership(true);
      }
      this.emitGeometryChange();
    } finally {
      this.#resetDragState();
    }
  }

  /** Reports one geometry commit for the nodes represented by this selection drag. */
  protected emitGeometryChange(): void {
    getGraphOwner(this).geometryCommitted(
      {
        nodes: this.getDragCommitNodes().map((node) => this.#geometryOf(node)),
      },
      this,
    );
  }

  /** Copies a node reference, world position, and unscaled local dimensions for a commit event. */
  #geometryOf(node: NodeState): NodeGeometry {
    return {
      node,
      x: node.worldTransform.x,
      y: node.worldTransform.y,
      width: node.hitBox.width,
      height: node.hitBox.height,
    };
  }

  /** Returns the active drag participants, or the current selection when no drag set exists. */
  protected getDragCommitNodes(): NodeState[] {
    return this.#dragCommitNodes.length
      ? [...this.#dragCommitNodes]
      : [...getGraphRegistry(this).selection];
  }

  /** Finishes click selection while preserving active drag ownership for the later drag-end event. */
  handlePointerUp(prop: PointerUpEventPayload) {
    if (this.#dragPointerId !== prop.event.pointerId) return;

    // pointerUp precedes dragEnd; the resize must retain ownership until its commit.
    if (getGraphRegistry(this).resizingNode) return;
    if (this.#isResizeArmed) {
      this.#isResizeArmed = false;
      this.#activeResizeHandle = null;
      this.#dragPointerId = null;
      return;
    }

    if (!this.#hasMoved) {
      if (this.#pointerSelectionMode === "replace") {
        for (const node of [...getGraphRegistry(this).selection]) {
          if (node !== this) node.setSelected(false);
        }
        this.setSelected(true);
      } else if (this.#pointerSelectionMode === "add") {
        this.setSelected(true);
      } else {
        this.setSelected(!this.#wasSelectedAtPointerDown);
      }
      this.#dragPointerId = null;
    }
    this.#hasMoved = false;
  }

  /** Looks up a named connector and reports a missing registration. */
  getConnector(name: string): ConnectorState | null {
    if (!(name in this.#connectorsByName)) {
      console.error(`Connector ${name} does not exist in node ${this.id}`);
      return null;
    }
    return this.#connectorsByName[name];
  }

  /** Enumerates live ownership independently of the replaceable name lookup. */
  get #connectorObjects(): ConnectorState[] {
    return this.children.filter(
      (child): child is ConnectorState => child instanceof ConnectorState,
    );
  }

  /** Assigns a connector to this node through its node-attachment contract. */
  addConnectorObject(connector: ConnectorState) {
    connector.assignToNode(this);
  }

  /** @internal Registers a connector assigned to this node. */
  attachConnector(connector: ConnectorState): void {
    this.#connectorsByName[connector.name] = connector;
  }

  /** @internal Removes a connector only if it is still the registered value. */
  detachConnector(connector: ConnectorState): void {
    if (this.#connectorsByName[connector.name] === connector) {
      delete this.#connectorsByName[connector.name];
    }
  }

  /** Returns the outgoing state snapshot across this node’s connectors. */
  getAllOutgoingLines(): LineState[] {
    return this.#connectorObjects.flatMap(
      (connector) => connector.outgoingLines,
    );
  }

  /** Returns the incoming state snapshot across this node’s connectors. */
  getAllIncomingLines(): LineState[] {
    return this.#connectorObjects.flatMap(
      (connector) => connector.incomingLines,
    );
  }

  /** Ends edge panning, represented connections, selection, and resize regions before node teardown. */
  protected override destroyResources(removeElement: boolean): void {
    if (this.#edgePanPointerId != null) {
      this.engine.edgePanController?.stopEdgePan(this.#edgePanPointerId);
      this.#edgePanPointerId = null;
    }
    for (const connector of this.#connectorObjects) {
      // A node unmount is a teardown, not a deliberate programmatic
      // disconnect — keep the reason contract honest for intent consumers.
      for (const line of [
        ...connector.outgoingLines,
        ...connector.incomingLines,
      ])
        line.start.detachGraphLine(line);
    }
    this.setSelected(false);
    for (const region of [...this.#resizeRegions]) region.destroy(false);
    this.#resizeRegions.clear();
    this.#connectorsByName = Object.create(null);
    super.destroyResources(removeElement);
  }
}

/**
 * A developer-owned DOM resize surface represented as a normal SnapEngine
 * child object. Assign its `element`; CSS and native hover behavior remain
 * entirely application-owned.
 */
class ResizeRegionState extends ElementObject {
  readonly handle: ResizeHandle;
  readonly node: NodeState;

  /** Creates a validated resize surface that transfers its drag to the owning node. */
  constructor(engine: Engine, node: NodeState, handle: ResizeHandle) {
    if (!RESIZE_HANDLES.includes(handle)) {
      throw new Error(`Unknown resize handle: ${handle}`);
    }
    super(engine, node);
    this.node = node;
    this.handle = handle;
    this.transformMode = "none";
    this.event.input.pointerDown = this.#onPointerDown;
    this.event.input.dragStart = this.#onDragStart;
  }

  /** Registers the committed resize surface with its active node. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    this.node.attachResizeRegion(this);
    this.ownHydrationCleanup(() => this.node.detachResizeRegion(this));
  }

  /** Arms the owning node for this region’s resize direction on primary input. */
  #onPointerDown(prop: PointerDownEventPayload): void {
    if (prop.event.button !== 0) return;
    this.node.armResize(prop, this.handle);
  }

  /** Transfers the captured gesture from the resize region to its node. */
  #onDragStart(prop: DragStartEventPayload): void {
    prop.handoffTo(this.node);
  }

  /** Unregisters the resize surface from its node before object teardown. */
  protected override destroyResources(removeElement: boolean): void {
    this.node.detachResizeRegion(this);
    super.destroyResources(removeElement);
  }
}

export { NodeState, ResizeRegionState };
