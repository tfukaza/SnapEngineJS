import { observeActivation } from "@snap-engine/core/internal";
import type { GraphController } from "./controlled-graph";
import {
  BaseObject,
  type CameraView,
  type CameraViewSnapshot,
} from "@snap-engine/core";
import type { Point, Rect } from "@snap-engine/core/geometry";
import type { CameraControl } from "@snap-engine/snapzap";
import { GroupState } from "./group";
import { NodeState } from "./node";
import { getGraphRegistry } from "./internal/shared-data";

export type GraphCameraAction =
  "zoomIn" | "zoomOut" | "zoomTo" | "fit" | "fitSelection";
export type CameraAnimation =
  boolean | { duration: number; easing?: (progress: number) => number };

export interface CameraActionOptions {
  animation?: CameraAnimation;
  originalEvent?: Event;
}

export interface CameraActionResult {
  readonly action: GraphCameraAction;
  readonly status: "completed" | "cancelled" | "skipped";
  readonly reason?: string;
}

export interface GraphCameraEvent {
  readonly controller: GraphCameraController;
  readonly action: GraphCameraAction;
  readonly originalEvent?: Event;
}

export interface GraphCameraFitEvent extends GraphCameraEvent {
  readonly action: "fit" | "fitSelection";
  readonly nodes: readonly NodeState[];
}

export interface GraphCameraCallbacks {
  canStart?: (event: GraphCameraEvent) => boolean;
  /** Selects live nodes to fit; nonlive or foreign-engine results are ignored. */
  resolveFitNodes?: (event: GraphCameraFitEvent) => readonly NodeState[];
  onActionStart?: (event: GraphCameraEvent) => void;
  onActionEnd?: (event: GraphCameraEvent & CameraActionResult) => void;
}

export interface GraphCameraConfig {
  /** Absolute zoom increment used by zoomIn and zoomOut. */
  zoomStep: number;
  /** Viewport CSS pixels reserved on every side of fitted content. */
  fitPadding: number;
  maxFitZoom: number;
  /** False by default; true selects 250ms ease-out motion. */
  animation?: CameraAnimation;
  callbacks?: GraphCameraCallbacks;
}

export interface GraphCameraSnapshot {
  readonly ready: boolean;
  readonly animating: boolean;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
  readonly canFit: boolean;
  readonly canFitSelection: boolean;
}

interface ActionRequest {
  readonly event: GraphCameraEvent;
  readonly options: CameraActionOptions;
  readonly zoom?: number;
  readonly resolve: (result: CameraActionResult) => void;
  settled: boolean;
}

interface Transition {
  readonly request: ActionRequest;
  readonly from: CameraView;
  readonly to: CameraView;
  readonly duration: number;
  readonly easing: (progress: number) => number;
  timestamp: number | null;
}

const inactiveState: GraphCameraSnapshot = Object.freeze({
  ready: false,
  animating: false,
  canZoomIn: false,
  canZoomOut: false,
  canFit: false,
  canFitSelection: false,
});

/** Produces a copied, validated configuration before replacing live behavior. */
function checkedConfig(config: GraphCameraConfig): GraphCameraConfig {
  if (
    !Number.isFinite(config.zoomStep) ||
    config.zoomStep <= 0 ||
    !Number.isFinite(config.fitPadding) ||
    config.fitPadding < 0 ||
    !Number.isFinite(config.maxFitZoom) ||
    config.maxFitZoom <= 0
  )
    throw new Error(
      "Graph camera requires positive zoomStep/maxFitZoom and nonnegative fitPadding.",
    );
  checkedAnimation(config.animation);
  return { ...config };
}

/** Resolves explicit motion settings without subscribing to a browser clock. */
function checkedAnimation(animation: CameraAnimation | undefined) {
  if (!animation) return null;
  const duration = animation === true ? 250 : animation.duration;
  if (!Number.isFinite(duration) || duration < 0)
    throw new Error(
      "Camera animation duration must be finite and nonnegative.",
    );
  const easing = animation === true ? undefined : animation.easing;
  return {
    duration,
    easing: easing ?? ((progress: number) => 1 - (1 - progress) ** 3),
  };
}

/** Copies the union of usable current world bounds, without reading DOM layout. */
function nodeBounds(nodes: readonly NodeState[]): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const node of nodes) {
    const rect = node.hitBox.worldBoundsSnapshot;
    if (
      ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
      rect.width <= 0 ||
      rect.height <= 0
    )
      continue;
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  if (left === Infinity) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Composes graph-aware commands with one existing SnapZap camera, independently of any toolbar. */
export class GraphCameraController extends BaseObject {
  readonly cameraControl: CameraControl;
  #config: GraphCameraConfig;
  #state = inactiveState;
  #stateObservers = new Set<(state: GraphCameraSnapshot) => void>();
  #viewObservers = new Set<(view: CameraViewSnapshot | null) => void>();
  #nodes = new Map<NodeState, () => void>();
  #requests = new Set<ActionRequest>();
  #active: ActionRequest | null = null;
  #transition: Transition | null = null;
  #committing = false;
  #reducedMotion = false;
  #lastViewKey = "null";

  /** Creates an inert graph-owned controller; hydrate after the graph and supplied camera activate. */
  constructor(
    readonly graph: GraphController,
    cameraControl: CameraControl,
    config: GraphCameraConfig,
  ) {
    super(graph.engine, graph);
    if (cameraControl.engine !== graph.engine)
      throw new Error(
        "SnapLine graph camera and camera control must share an Engine.",
      );
    this.cameraControl = cameraControl;
    this.#config = checkedConfig(config);
    this.event.camera.viewChanged = this.#cameraChanged;
  }

  get config(): GraphCameraConfig {
    return { ...this.#config };
  }
  set config(value: GraphCameraConfig) {
    this.#config = checkedConfig(value);
    this.#invalidate();
  }
  get callbacks(): GraphCameraCallbacks {
    return (this.#config.callbacks ??= {});
  }
  get snapshot(): GraphCameraSnapshot {
    return this.#state;
  }

  /** Copies the active camera view; inactive controllers expose no retained stale view. */
  get viewSnapshot(): CameraViewSnapshot | null {
    if (!this.#ready()) return null;
    return this.engine.camera!.viewSnapshot;
  }

  /** Primes an independent semantic subscriber; unchanged availability never requests another update. */
  subscribeSnapshot(
    callback: (state: GraphCameraSnapshot) => void,
  ): () => void {
    this.#stateObservers.add(callback);
    try {
      callback(this.#state);
    } catch (error) {
      this.#stateObservers.delete(callback);
      throw error;
    }
    return () => {
      this.#stateObservers.delete(callback);
    };
  }

  /** Primes a view subscriber with its own copy; subsequent delivery follows completed camera writes. */
  subscribeView(
    callback: (view: CameraViewSnapshot | null) => void,
  ): () => void {
    this.#viewObservers.add(callback);
    try {
      callback(this.viewSnapshot);
    } catch (error) {
      this.#viewObservers.delete(callback);
      throw error;
    }
    return () => {
      this.#viewObservers.delete(callback);
    };
  }

  /** Increases absolute zoom around the viewport center. */
  zoomIn(options: CameraActionOptions = {}): Promise<CameraActionResult> {
    return this.#request("zoomIn", options);
  }
  /** Decreases absolute zoom around the viewport center. */
  zoomOut(options: CameraActionOptions = {}): Promise<CameraActionResult> {
    return this.#request("zoomOut", options);
  }
  /** Requests a positive absolute zoom around the viewport center. */
  zoomTo(
    zoom: number,
    options: CameraActionOptions = {},
  ): Promise<CameraActionResult> {
    if (!Number.isFinite(zoom) || zoom <= 0)
      throw new Error("Camera zoom must be finite and positive.");
    return this.#request("zoomTo", options, zoom);
  }
  /** Fits all current live graph nodes and groups. */
  fit(options: CameraActionOptions = {}): Promise<CameraActionResult> {
    return this.#request("fit", options);
  }
  /** Fits the current selection, including selected groups' descendants; empty selection is a no-op. */
  fitSelection(options: CameraActionOptions = {}): Promise<CameraActionResult> {
    return this.#request("fitSelection", options);
  }

  /** Cancels outstanding requests and motion without restoring an older camera view. */
  cancel(): boolean {
    return this.#cancelAll("cancelled");
  }

  /** Subscribes to live graph membership, selection, geometry, and motion preferences. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    if (
      !this.cameraControl.hydrated ||
      this.engine.camera !== this.cameraControl.camera
    )
      throw new Error(
        "Graph camera requires its supplied camera to be active on this Engine.",
      );
    this.ownHydrationCleanup(
      observeActivation(this.cameraControl, () => () => this.dehydrate()),
    );
    const graph = getGraphRegistry(this);
    this.ownHydrationCleanup(
      graph.onNodesChanged(() => this.#reconcileNodes()),
    );
    this.ownHydrationCleanup(
      graph.onSelectionChanged(() => this.#invalidate()),
    );
    const configurationChanged = () => {
      if (this.#active)
        this.#finish(this.#active, "cancelled", "config-changed");
      this.#invalidate();
    };
    this.ownHydrationCleanup(
      this.cameraControl.subscribeConfig(configurationChanged),
    );
    this.ownHydrationCleanup(
      this.engine.camera!.subscribeConfig(configurationChanged),
    );
    const preference =
      this.cameraControl.element?.ownerDocument.defaultView?.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      );
    this.#reducedMotion = preference?.matches ?? false;
    if (preference) {
      const changed = () => {
        this.#reducedMotion = preference.matches;
        const transition = this.#transition;
        if (this.#reducedMotion && transition) {
          this.schedule(
            () => {
              if (this.#transition !== transition) return;
              this.#applyView(transition.to);
              this.#finish(transition.request, "completed");
            },
            { stage: "WRITE_2" },
          );
        }
      };
      preference.addEventListener("change", changed);
      this.ownHydrationCleanup(() =>
        preference.removeEventListener("change", changed),
      );
    }
    this.ownHydrationCleanup(() => {
      this.#cancelAll("deactivated");
      for (const release of this.#nodes.values()) release();
      this.#nodes.clear();
      this.#publishState(inactiveState);
      this.#publishView();
    });
    this.#reconcileNodes();
  }

  /** Retires promises even when destruction interrupts a policy or lifecycle callback. */
  protected override destroyResources(removeElement: boolean): void {
    this.#cancelAll("destroyed");
    super.destroyResources(removeElement);
    this.#stateObservers.clear();
    this.#viewObservers.clear();
  }

  /** Distinguishes this controller's writes from external input, configuration, and viewport changes. */
  #cameraChanged(): void {
    if (!this.#committing && this.#active)
      this.#finish(this.#active, "cancelled", "view-changed");
    this.#invalidate();
  }

  /** Reads only the active supplied camera, never an unrelated replacement or stationary fallback. */
  #ready(): boolean {
    return (
      this.hydrated &&
      !this.destroyed &&
      this.cameraControl.hydrated &&
      this.engine.camera === this.cameraControl.camera &&
      !!this.engine.camera?.viewSnapshot
    );
  }

  /** Observes current node geometry without replacing any application callback dictionary. */
  #reconcileNodes(): void {
    const current = new Set(this.graph.query.all(NodeState));
    for (const [node, release] of this.#nodes) {
      if (!current.has(node)) {
        release();
        this.#nodes.delete(node);
      }
    }
    for (const node of current) {
      if (!this.#nodes.has(node))
        this.#nodes.set(
          node,
          node.subscribeGeometryUpdateRequests(() => this.#invalidate()),
        );
    }
    this.#invalidate();
  }

  /** Refreshes semantic availability and copied views after geometry measurements and writes. */
  #invalidate(): void {
    if (!this.hydrated && !this.hydrating) return;
    this.schedule(
      () => {
        this.#refreshState();
        this.#publishView();
      },
      {
        stage: "WRITE_3",
        taskId: `${this.id}-camera-state`,
      },
    );
  }

  /** Expands selected groups by runtime identity, excluding dormant or foreign states. */
  #fitNodes(selection: boolean): readonly NodeState[] {
    const graph = getGraphRegistry(this);
    const live = new Set(this.graph.query.all(NodeState));
    if (!selection) return [...live];
    const selected = new Set<NodeState>();
    for (const node of graph.selection) {
      selected.add(node);
      if (node instanceof GroupState)
        for (const descendant of node.descendants) selected.add(descendant);
    }
    return [...selected].filter((node) => live.has(node) && node.hydrated);
  }

  /** Derives button availability without invoking consumer policy hooks. */
  #refreshState(): void {
    if (!this.#ready()) {
      this.#publishState(inactiveState);
      return;
    }
    const camera = this.engine.camera!;
    const viewport = camera.viewSnapshot!.viewport;
    const zoomEnabled =
      !this.cameraControl.config.zoomLock && !!camera.config.enableZoom;
    const panEnabled =
      !this.cameraControl.config.panLock && !!camera.config.enablePan;
    const bounds = camera.config.zoomBounds ?? { min: 0.2, max: 1 };
    const fitEnabled =
      zoomEnabled &&
      panEnabled &&
      viewport.width > 2 * this.#config.fitPadding &&
      viewport.height > 2 * this.#config.fitPadding;
    this.#publishState({
      ready: true,
      animating: this.#transition !== null,
      canZoomIn: zoomEnabled && camera.zoom < bounds.max,
      canZoomOut: zoomEnabled && camera.zoom > bounds.min,
      canFit: fitEnabled && nodeBounds(this.#fitNodes(false)) !== null,
      canFitSelection: fitEnabled && nodeBounds(this.#fitNodes(true)) !== null,
    });
  }

  /** Keeps the snapshot reference stable until one semantic boolean changes. */
  #publishState(state: GraphCameraSnapshot): void {
    if (
      Object.keys(state).every(
        (key) =>
          state[key as keyof GraphCameraSnapshot] ===
          this.#state[key as keyof GraphCameraSnapshot],
      )
    )
      return;
    this.#state = Object.freeze({ ...state });
    for (const callback of [...this.#stateObservers])
      if (this.#stateObservers.has(callback))
        this.engine.runCallback(
          () => callback(this.#state),
          "snapline.camera.state",
        );
  }

  /** Delivers separate view copies only when the visible world or viewport actually changes. */
  #publishView(): void {
    const key = JSON.stringify(this.viewSnapshot);
    if (key === this.#lastViewKey) return;
    this.#lastViewKey = key;
    for (const callback of [...this.#viewObservers])
      if (this.#viewObservers.has(callback))
        this.engine.runCallback(
          () => callback(this.viewSnapshot),
          "snapline.camera.view",
        );
  }

  /** Queues evaluation after current measurements; unready commands settle without waiting for activation. */
  #request(
    action: GraphCameraAction,
    options: CameraActionOptions,
    zoom?: number,
  ): Promise<CameraActionResult> {
    checkedAnimation(options.animation);
    if (!this.#ready())
      return Promise.resolve({
        action,
        status: "skipped",
        reason: "unavailable",
      });
    return new Promise((resolve) => {
      const request: ActionRequest = {
        event: {
          controller: this,
          action,
          originalEvent: options.originalEvent,
        },
        options: { ...options },
        zoom,
        resolve,
        settled: false,
      };
      this.#requests.add(request);
      this.schedule(() => this.#start(request), { stage: "WRITE_3" });
    });
  }

  /** Validates and resolves a command before replacing any accepted transition. */
  #start(request: ActionRequest): void {
    if (request.settled) return;
    if (!this.#ready()) {
      this.#finish(request, "skipped", "unavailable");
      return;
    }
    const camera = this.engine.camera!;
    const { action } = request.event;
    const fitting = action === "fit" || action === "fitSelection";
    if (
      this.cameraControl.config.zoomLock ||
      !camera.config.enableZoom ||
      (fitting &&
        (this.cameraControl.config.panLock || !camera.config.enablePan))
    ) {
      this.#finish(request, "skipped", "locked");
      return;
    }
    if (this.callbacks.canStart?.(request.event) === false) {
      this.#finish(request, "skipped", "vetoed");
      return;
    }
    if (request.settled) return;
    if (!this.#ready()) {
      this.#finish(request, "skipped", "unavailable");
      return;
    }
    const from = camera.view;
    let center: Point = { ...from.center };
    let zoom: number;
    if (fitting) {
      let nodes = this.#fitNodes(action === "fitSelection");
      nodes =
        this.callbacks.resolveFitNodes?.({ ...request.event, action, nodes }) ??
        nodes;
      if (request.settled) return;
      if (!this.#ready()) {
        this.#finish(request, "skipped", "unavailable");
        return;
      }
      const live = new Set(this.graph.query.all(NodeState));
      const rect = nodeBounds(
        [...new Set(nodes)].filter((node) => live.has(node) && node.hydrated),
      );
      const viewport = camera.viewSnapshot!.viewport;
      const width = viewport.width - 2 * this.#config.fitPadding;
      const height = viewport.height - 2 * this.#config.fitPadding;
      if (!rect || width <= 0 || height <= 0) {
        this.#finish(request, "skipped", rect ? "viewport" : "empty");
        return;
      }
      zoom = Math.min(
        this.#config.maxFitZoom,
        width / rect.width,
        height / rect.height,
      );
      center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    } else {
      zoom =
        request.zoom ??
        from.zoom +
          (action === "zoomIn"
            ? this.#config.zoomStep
            : -this.#config.zoomStep);
    }
    if (request.settled || !this.#ready()) return;
    const bounds = camera.config.zoomBounds ?? { min: 0.2, max: 1 };
    const to = {
      center,
      zoom: Math.max(bounds.min, Math.min(bounds.max, zoom)),
    };
    if (
      to.zoom === from.zoom &&
      to.center.x === from.center.x &&
      to.center.y === from.center.y
    ) {
      this.#finish(request, "skipped", "unchanged");
      return;
    }
    if (this.#active) this.#finish(this.#active, "cancelled", "replaced");
    if (request.settled || !this.#ready()) return;
    this.#active = request;
    this.callbacks.onActionStart?.(request.event);
    if (this.#active !== request || request.settled || !this.#ready()) return;
    const animation = checkedAnimation(
      request.options.animation ?? this.#config.animation,
    );
    if (!animation || animation.duration === 0 || this.#reducedMotion) {
      this.#applyView(to);
      this.#finish(request, "completed");
      return;
    }
    this.#transition = { request, from, to, ...animation, timestamp: null };
    this.#refreshState();
    if (this.#active !== request || request.settled || !this.#ready()) return;
    this.engine.frameController.callbacks[`${this.id}-camera-motion`] = {
      callback: ({ timestamp }) => this.#tick(timestamp),
      signal: this.hydrationSignal,
    };
  }

  /** Interpolates a captured view; writes stay in the engine's camera commit phase. */
  #tick(timestamp: number): void {
    const transition = this.#transition;
    if (!transition) return;
    transition.timestamp ??= timestamp;
    const progress = Math.min(
      1,
      Math.max(0, (timestamp - transition.timestamp) / transition.duration),
    );
    const eased = transition.easing(progress);
    if (!Number.isFinite(eased))
      throw new Error("Camera easing must return a finite number.");
    const amount = Math.min(1, Math.max(0, eased));
    const view = {
      center: {
        x:
          transition.from.center.x +
          (transition.to.center.x - transition.from.center.x) * amount,
        y:
          transition.from.center.y +
          (transition.to.center.y - transition.from.center.y) * amount,
      },
      zoom: Math.exp(
        Math.log(transition.from.zoom) +
          Math.log(transition.to.zoom / transition.from.zoom) * amount,
      ),
    };
    this.schedule(
      () => {
        if (this.#transition !== transition) return;
        this.#applyView(progress === 1 ? transition.to : view);
        if (progress === 1) this.#finish(transition.request, "completed");
      },
      { stage: "WRITE_2", taskId: `${this.id}-camera-motion` },
    );
  }

  /** Uses SnapZap's single bounded view commit while identifying our own camera invalidations. */
  #applyView(view: CameraView): void {
    this.#committing = true;
    try {
      this.cameraControl.view = view;
    } finally {
      this.#committing = false;
    }
  }

  /** Settles once and clears ownership before notifying callbacks that may issue another action. */
  #finish(
    request: ActionRequest,
    status: CameraActionResult["status"],
    reason?: string,
  ): void {
    if (request.settled) return;
    const started = this.#active === request;
    request.settled = true;
    this.#requests.delete(request);
    if (started) {
      this.#active = null;
      this.#transition = null;
      this.engine.frameController.callbacks[`${this.id}-camera-motion`] = null;
    }
    const result = { action: request.event.action, status, reason };
    request.resolve(result);
    this.#refreshState();
    this.#invalidate();
    if (started)
      this.engine.runCallback(
        () => this.callbacks.onActionEnd?.({ ...request.event, ...result }),
        "snapline.camera.action",
      );
  }

  /** Retires a captured request list, so callback-created requests retain their own lifetime. */
  #cancelAll(reason: string): boolean {
    const requests = [...this.#requests];
    for (const request of requests) this.#finish(request, "cancelled", reason);
    return requests.length > 0;
  }
}
