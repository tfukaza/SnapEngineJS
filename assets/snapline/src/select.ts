import type { Point, Rect } from "@snap-engine/core/geometry";
import { BaseObject, ElementObject, type Engine } from "@snap-engine/core";
import type {
  PointerDownEventPayload,
  PointerMoveEventPayload,
  PointerUpEventPayload,
} from "@snap-engine/core";
import { RectCollider, Collider } from "@snap-engine/core/collision";
import { NodeState, type SelectionMode } from "./node";
import { getGraphOwner, getGraphRegistry } from "./internal/shared-data";
import type { GeometryWriter } from "./types";

/** World-space rectangle delivered to the registered geometry writer. */
export interface SelectionGeometrySnapshot extends Rect {
  readonly visible: boolean;
}

export interface SelectStartEvent {
  select: RectSelectController;
  position: { x: number; y: number };
  originalEvent: PointerEvent;
}

export interface SelectChangeEvent {
  select: RectSelectController;
  selection: readonly NodeState[];
}

export interface SelectCallbacks {
  canStart?: (event: SelectStartEvent) => boolean;
  /** Consumer-defined selection policy; SnapLine owns no modifier keys. */
  resolveSelectionMode?: (event: SelectStartEvent) => SelectionMode;
  /**
   * Observes rubber-band rectangle changes. Adapters render live geometry
   * through `bindGeometryWriter`; this callback is for application behavior,
   * logging, and persistence rather than per-frame framework rendering.
   */
  onRectChange?: (rect: SelectionGeometrySnapshot) => void;
  onSelectionChange?: (event: SelectChangeEvent) => void;
}

export interface SelectConfig {
  callbacks?: SelectCallbacks;
}

class RectSelectController extends ElementObject {
  #state: "none" | "dragging";
  #selectionOrigin: Point = { x: 0, y: 0 };
  #selectHitBox: Collider;
  #callbacks: SelectCallbacks;
  #geometryWriter: GeometryWriter<SelectionGeometrySnapshot> | null = null;
  #rect: SelectionGeometrySnapshot = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    visible: false,
  };
  #selectionMode: SelectionMode = "replace";
  #baselineSelection = new Set<NodeState>();

  /** Creates an inert rectangle selector within its parent's explicit graph scope. */
  constructor(
    engine: Engine,
    parent: BaseObject | null,
    config: SelectConfig = {},
  ) {
    super(engine, parent);

    this.#state = "none";
    this.event.global.pointerDown = this.handleGlobalPointerDown;
    this.event.global.pointerMove = this.handleGlobalPointerMove;
    this.event.global.pointerUp = this.handleGlobalPointerUp;

    this.#selectHitBox = new RectCollider(engine, this, 0, 0, 0, 0);
    this.#selectHitBox.localTransform = { x: 0, y: 0 };

    this.addCollider(this.#selectHitBox);

    this.#callbacks = config.callbacks ?? {};
  }

  get callbacks(): SelectCallbacks {
    return this.#callbacks;
  }

  get geometrySnapshot(): Readonly<SelectionGeometrySnapshot> {
    return Object.freeze({ ...this.#rect });
  }

  /** Replaces and primes the single selection-rectangle painter. */
  bindGeometryWriter(
    writer: GeometryWriter<SelectionGeometrySnapshot>,
  ): () => void {
    this.#geometryWriter = writer;
    try {
      writer(Object.freeze({ ...this.#rect }));
    } catch (error) {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
      throw error;
    }
    return () => {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
    };
  }

  /** Publishes rectangle state and coalesces a retained-element paint in WRITE_2. */
  #fireRect(width: number, height: number, visible: boolean): void {
    this.#rect = {
      x: this.worldTransform.x,
      y: this.worldTransform.y,
      width,
      height,
      visible,
    };
    this.#callbacks.onRectChange?.(Object.freeze({ ...this.#rect }));
    this.schedule(
      () => this.#geometryWriter?.(Object.freeze({ ...this.#rect })),
      {
        stage: "WRITE_2",
        taskId: `${this.id}-geometry`,
      },
    );
  }

  /** Begins primary-button selection when application policy permits the gesture. */
  handleGlobalPointerDown(prop: PointerDownEventPayload): void {
    const graph = getGraphOwner(this);
    if (graph.element) {
      const path = prop.event.composedPath();
      const nearest = path.find(
        (entry) =>
          entry instanceof Element &&
          entry.getAttribute("data-snapline-type") === "graph",
      );
      if (nearest !== graph.element) return;
    }
    if (prop.event.button !== 0) {
      return;
    }
    const startEvent = {
      select: this,
      position: prop.position,
      originalEvent: prop.event,
    };
    if (this.#callbacks.canStart?.(startEvent) === false) return;
    this.#selectionMode =
      this.#callbacks.resolveSelectionMode?.(startEvent) ?? "replace";
    this.#baselineSelection = new Set(getGraphRegistry(this).selection);
    if (this.#selectionMode === "replace") {
      // setSelected(false) removes each node from the engine's selection.
      for (const node of [...getGraphRegistry(this).selection]) {
        node.setSelected(false);
      }
    }

    // worldTransform positions the selection collider (its transform parent);
    // the registered writer updates the visual box during WRITE_2.
    this.worldTransform = { x: prop.position.x, y: prop.position.y };
    this.#state = "dragging";
    this.#selectionOrigin = { x: prop.position.x, y: prop.position.y };
    this.#selectHitBox.width = 0;
    this.#selectHitBox.height = 0;
    this.#fireRect(0, 0, true);
    this.#callbacks.onSelectionChange?.({
      select: this,
      selection: [...getGraphRegistry(this).selection],
    });

    this.#selectHitBox.event.collider.contactStarted = (
      _: Collider,
      otherObject: Collider,
    ) => {
      if (
        otherObject.parent instanceof NodeState &&
        getGraphOwner(otherObject.parent) === getGraphOwner(this)
      ) {
        const node = otherObject.parent;
        node.setSelected(
          this.#selectionMode === "toggle"
            ? !this.#baselineSelection.has(node)
            : true,
        );
        this.#callbacks.onSelectionChange?.({
          select: this,
          selection: [...getGraphRegistry(this).selection],
        });
      }
    };
    this.#selectHitBox.event.collider.contactEnded = (
      _thisObject: Collider,
      otherObject: Collider,
    ) => {
      if (
        otherObject.parent instanceof NodeState &&
        getGraphOwner(otherObject.parent) === getGraphOwner(this)
      ) {
        const node = otherObject.parent;
        node.setSelected(this.#baselineSelection.has(node));
        this.#callbacks.onSelectionChange?.({
          select: this,
          selection: [...getGraphRegistry(this).selection],
        });
      }
    };
  }

  /** Updates the world-space selection rectangle and its collision footprint. */
  handleGlobalPointerMove(prop: PointerMoveEventPayload): void {
    if (this.#state !== "dragging") return;
    const origin = this.#selectionOrigin;
    const width = Math.abs(prop.position.x - origin.x);
    const height = Math.abs(prop.position.y - origin.y);
    this.worldTransform = {
      x: Math.min(origin.x, prop.position.x),
      y: Math.min(origin.y, prop.position.y),
    };
    this.#selectHitBox.localTransform = { x: 0, y: 0 };
    this.#selectHitBox.width = width;
    this.#selectHitBox.height = height;
    this.#fireRect(width, height, true);
  }

  /** Hides the rectangle and releases the active selection gesture. */
  handleGlobalPointerUp(_prop: PointerUpEventPayload): void {
    const wasDragging = this.#state === "dragging";
    this.#state = "none";

    this.#selectHitBox.event.collider.contactStarted = null;
    this.#selectHitBox.event.collider.contactEnded = null;
    if (wasDragging) this.#fireRect(0, 0, false);
  }
}

export { RectSelectController };
