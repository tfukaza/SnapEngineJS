import { StationaryCamera } from "./camera";
import type { Camera } from "./camera";
import { GlobalManager } from "./global";
import {
  InputControl,
  createInputCallbacks,
  type InputEventCallback,
} from "./input";
import { boundsOf, type Bounds, type PointerPosition } from "./geometry";
import { BaseObject, FrameTask, detachAnimationFromOwner } from "./object";
import { reportConsumerError, releaseSafely, observeRejection } from "./errors";
import type { CollisionEngine } from "./collision";
import type { AnimationInterface } from "./animation";
import type { DebugRenderer } from "./debug";
import type { FrameStats } from "./object";
import { EngineFrameController } from "./frame-controller";
import type { FrameController, FrameInfo } from "./frame-controller";

export interface EngineConfig {}

/** The first terminal runtime failure of one engine; the original thrown value is retained. */
export interface EngineFailure {
  readonly error: unknown;
  readonly source: string;
}

export interface EngineDomOptions {
  /** Owns fallback presentation using the pre-teardown content height in CSS pixels. Frameworks update state. */
  renderFailure?: (failure: EngineFailure, contentHeight: number) => void;
}

/** Coordinates an optional camera edge-pan integration with active pointer gestures. */
export interface EdgePanController {
  startEdgePan(
    pointerId: number,
    position: PointerPosition,
    onFrame: (position: PointerPosition) => void,
  ): void;
  updateEdgePan(pointerId: number, position: PointerPosition): void;
  stopEdgePan(pointerId: number): void;
}

const DEFAULT_ENGINE_CONFIG: EngineConfig = {};

type FailurePresentation = { reason: EngineFailure; contentHeight: number };

/** Reads the used content-box height in CSS pixels, excluding padding/borders and ancestor transforms. */
function canvasContentHeight(element: HTMLElement): number {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style) return 0;
  const padding =
    (parseFloat(style.paddingTop) || 0) +
    (parseFloat(style.paddingBottom) || 0);
  let height = parseFloat(style.height);
  if (!Number.isFinite(height))
    return Math.max(0, element.clientHeight - padding);
  if (style.boxSizing === "border-box") {
    const border =
      (parseFloat(style.borderTopWidth) || 0) +
      (parseFloat(style.borderBottomWidth) || 0);
    height -= padding + border;
  }
  return Math.max(0, height);
}

/**
 * Available engine event types that can be subscribed to.
 */
export type EngineEventType =
  "containerAssigned" | "containerResized" | "containerMoved";

/**
 * Props passed to engine event callbacks.
 */
export interface EngineEventProps {
  element: HTMLElement;
  bounds: Bounds;
}

type AnimationProcessor = (timestamp: number) => void;
/** A debug-renderer marker registered through `BaseObject.addDebug*`. */
export type DebugMarker = {
  type: "point" | "rect" | "circle" | "text" | "line";
  objectId: string;
  id: string;
  persistent: boolean;
  color: string;
  tag?: string;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  width?: number;
  height?: number;
  radius?: number;
  text?: string;
  filled?: boolean;
  lineWidth?: number;
  arrowEnd?: boolean;
  arrowStart?: boolean;
  arrowSize?: number;
};

/**
 * Owns one container's objects, input, and optional rendering integrations.
 * Engines share GlobalManager's frame clock and render-stage queues while
 * retaining separate object registries, cameras, collisions, and animations.
 */
let nextEngineIdentity = 0;

class Engine {
  #identity = ++nextEngineIdentity;
  #nextObjectIdentity = 0;
  /** Engine-local asset configuration; never shared between server renders. */
  readonly data: Record<string, any> = {};

  /** Allocates an opaque runtime identity without obtaining browser services. */
  createId(): string {
    return `${this.#identity}:${++this.#nextObjectIdentity}`;
  }

  readonly event = { global: createInputCallbacks() };
  #engineConfig: EngineConfig; // Engine configuration options
  #global: GlobalManager | null = null; // Reference to the global manager
  #input: InputControl | null = null;
  #phase: "inert" | "activating" | "active" | "crashed" | "destroyed" = "inert";
  #frameController: EngineFrameController;
  #failure: FailurePresentation | null = null;
  #callbackDepth = 0;
  #renderFailure: EngineDomOptions["renderFailure"];
  #fallback: HTMLElement | null = null;

  #containerElement: HTMLElement | null = null; // The DOM element for the engine's container.
  #containerBounds: Bounds | null = null; // Cached bounding rect of the container
  #camera: Camera | null = null; // Optional camera instance
  #edgePanController: EdgePanController | null = null;
  #collisionEngine: CollisionEngine | null = null; // Optional collision engine instance
  #animationList: AnimationInterface[] = []; // List of active animations, if animation engine is enabled
  #animationProcessor: AnimationProcessor | null = null;
  #debugMarkerList: Record<string, DebugMarker> = {}; // Debug markers by ID
  #debugEnabledTags: Set<string> | null = null; // null = show all, Set = filter to these tags
  #debugRenderer: DebugRenderer | null = null;

  // Event subscribers - allows multiple listeners per event type
  #eventSubscribers: Record<
    EngineEventType,
    Record<string, (props: EngineEventProps) => void>
  > = {
    containerAssigned: {},
    containerResized: {},
    containerMoved: {},
  };

  #resizeObserver: ResizeObserver | null = null;
  #scrollHandler = () => {
    const element = this.#containerElement;
    if (!element) {
      return;
    }
    this.runCallback(() => {
      this.#updateContainerBounds(element);
      this.#publishEvent("containerMoved", element);
    }, "containerMoved");
  };

  constructor(config: EngineConfig = {}) {
    this.#frameController = new EngineFrameController((callback) =>
      this.runCallback(callback, "frame"),
    );
    this.#engineConfig = {
      ...DEFAULT_ENGINE_CONFIG,
      ...config,
    };
  }

  /** Observes Engine activation and terminal retirement. @internal */
  subscribeHydration(callback: () => void): () => void {
    const id = this.createId();
    this.subscribeEvent("containerAssigned", id, callback);
    this.frameController.signal.addEventListener("abort", callback);
    return () => {
      this.unsubscribeEvent("containerAssigned", id);
      this.frameController.signal.removeEventListener("abort", callback);
    };
  }

  /** Whether browser resources are attached and runtime objects may be created. */
  get hydrated(): boolean {
    return this.#phase === "active" && !this.#frameController.signal.aborted;
  }

  /** The first runtime failure, retained after destruction for diagnostics. */
  get failure(): EngineFailure | null {
    return this.#failure?.reason ?? null;
  }

  /** Runs a runtime boundary; nested synchronous failures unwind to the outer boundary. @internal */
  runCallback(callback: () => unknown, source: string): void {
    if (!this.hydrated) return;
    const nested = this.#callbackDepth > 0;
    try {
      observeRejection(this.#invokeCallback(callback), (error) =>
        this.fail(error, source),
      );
    } catch (error) {
      if (nested) throw error;
      this.fail(error, source);
    }
  }

  /** Tracks only the synchronous stack, so pending promises cannot capture unrelated input boundaries. */
  #invokeCallback<T>(callback: () => T): T {
    this.#callbackDepth++;
    try {
      return callback();
    } finally {
      this.#callbackDepth--;
    }
  }

  /** Stops awaiting a task when this Engine retires, while still observing its eventual rejection. */
  #waitForTask(
    task: void | Promise<void>,
    objectSignal: AbortSignal,
  ): void | Promise<void> {
    if (!task) return;
    const signal = this.#frameController.signal;
    return new Promise<void>((resolve, reject) => {
      const stopWaiting = () => {
        signal.removeEventListener("abort", stopWaiting);
        objectSignal.removeEventListener("abort", stopWaiting);
        resolve();
      };
      signal.addEventListener("abort", stopWaiting, { once: true });
      objectSignal.addEventListener("abort", stopWaiting, { once: true });
      void Promise.resolve(task).then(stopWaiting, (error) => {
        signal.removeEventListener("abort", stopWaiting);
        objectSignal.removeEventListener("abort", stopWaiting);
        reject(error);
      });
      if (signal.aborted || objectSignal.aborted) stopWaiting();
    });
  }

  /** Retires this engine once, keeping services available until dependent cleanup finishes. @internal */
  fail(error: unknown, source: string): void {
    if (!this.hydrated || this.#failure) return;
    const presentation = {
      reason: Object.freeze({ error, source }),
      contentHeight: 0,
    };
    this.#failure = presentation;
    const global = this.#global!;
    const objects = Object.values(global.getEngineObjectTable(this));
    this.#phase = "crashed";
    const element = this.#containerElement;
    if (element)
      releaseSafely(() => {
        presentation.contentHeight = canvasContentHeight(element);
      });
    releaseSafely(() => this.#frameController.destroy());
    for (const object of objects.reverse()) {
      releaseSafely(() => object.destroy(false));
      // Enforce Core cleanup even when an integration's public destroy method throws.
      releaseSafely(() => BaseObject.prototype.destroy.call(object, false));
    }
    for (const animation of [...this.#animationList]) {
      releaseSafely(() => animation.cancel());
      detachAnimationFromOwner(animation);
    }
    this.#animationList = [];
    this.#animationProcessor = null;
    this.#collisionEngine = null;
    this.#edgePanController = null;
    this.#debugMarkerList = {};
    this.#releaseBrowserResources();
    this.#debugRenderer = null;
    this.#clearEventSubscribers();
    global.afterFrame(() => this.#presentFailure());
    reportConsumerError(error);
  }

  /** Presents failure only after the shared read/write pipeline has returned to IDLE. */
  #presentFailure(): void {
    const presentation = this.#failure;
    const element = this.#containerElement;
    if (this.#phase !== "crashed" || !presentation || !element) return;
    releaseSafely(() => {
      if (this.#renderFailure) {
        this.#renderFailure(presentation.reason, presentation.contentHeight);
        return;
      }
      const fallback = element.ownerDocument.createElement("div");
      fallback.setAttribute("role", "alert");
      const minimumHeight = presentation.contentHeight
        ? `${presentation.contentHeight}px`
        : "1.5em";
      fallback.style.cssText = `display:grid;place-items:center;width:100%;height:100%;min-height:${minimumHeight}`;
      fallback.textContent = "Aw, Snap (Engine)";
      element.replaceChildren(fallback);
      this.#fallback = fallback;
    });
  }

  /** Activates this engine on its assigned container; failed attempts may be retried. */
  hydrate(): void {
    this.#assertUsable();
    if (this.hydrated) return;
    if (typeof window === "undefined" || typeof document === "undefined") {
      throw new Error("Engine.hydrate() requires a browser environment.");
    }
    const element = this.#containerElement;
    if (!element)
      throw new Error("Assign an Engine container before calling hydrate().");
    this.#phase = "activating";
    try {
      this.#global = GlobalManager.getInstance();
      this.#input = new InputControl(this.#global, this);
      this.#bindContainer(element);
      this.#debugRenderer?.enable(this);
      this.#global.registerEngine(this);
      this.#phase = "active";
    } catch (error) {
      this.#releaseBrowserResources();
      this.#phase = "inert";
      throw error;
    }
    this.#publishEvent("containerAssigned", element);
  }

  /** Rejects lifecycle changes during activation or after terminal destruction. */
  #assertUsable(): void {
    if (
      this.#phase === "destroyed" ||
      this.#phase === "crashed" ||
      this.#phase === "activating"
    ) {
      throw new Error(`Engine is ${this.#phase}.`);
    }
  }

  /** Releases only this engine's browser resources, retaining retryable configuration. */
  #releaseBrowserResources(): void {
    if (this.#global) {
      const objects = Object.values(
        this.#global.findEngineObjectTable(this) ?? {},
      );
      for (const object of objects.reverse())
        releaseSafely(() => object.dehydrate());
    }
    releaseSafely(() => this.#resizeObserver?.disconnect());
    this.#resizeObserver = null;
    if (typeof window !== "undefined") {
      window.removeEventListener("scroll", this.#scrollHandler);
    }
    releaseSafely(() => this.#input?.destroy());
    this.#input = null;
    releaseSafely(() => this.#debugRenderer?.disable());
    this.#global?.unregisterEngine(this);
    this.#global = null;
    this.#camera = null;
    this.#containerBounds = null;
  }

  get engineConfig(): EngineConfig {
    return this.#engineConfig;
  }

  set engineConfig(config: EngineConfig) {
    this.#engineConfig = config;
  }

  get global(): GlobalManager | null {
    return this.#global;
  }

  set global(global: GlobalManager | null) {
    this.#global = global;
  }

  get input(): InputControl {
    if (!this.#input) {
      throw new Error(
        "Engine is not hydrated. Call hydrate() before accessing input.",
      );
    }
    return this.#input;
  }

  set input(input: InputControl) {
    this.#input = input;
  }

  get frameController(): FrameController {
    return this.#frameController;
  }

  get containerElement(): HTMLElement | null {
    return this.#containerElement;
  }

  set containerElement(element: HTMLElement | null) {
    this.#containerElement = element;
  }

  get containerBounds(): Bounds | null {
    return this.#containerBounds;
  }

  set containerBounds(bounds: Bounds | null) {
    this.#containerBounds = bounds;
  }

  get camera(): Camera | null {
    return this.#camera;
  }

  set camera(camera: Camera | null) {
    this.#camera = camera;
  }

  get edgePanController(): EdgePanController | null {
    return this.#edgePanController;
  }

  set edgePanController(controller: EdgePanController | null) {
    this.#edgePanController = controller;
  }

  get collisionEngine(): CollisionEngine | null {
    return this.#collisionEngine;
  }

  set collisionEngine(collisionEngine: CollisionEngine | null) {
    this.#collisionEngine = collisionEngine;
  }

  get animationList(): AnimationInterface[] {
    return this.#animationList;
  }

  set animationList(animationList: AnimationInterface[]) {
    this.#animationList = animationList;
  }

  get debugMarkerList(): Record<string, DebugMarker> {
    return this.#debugMarkerList;
  }

  set debugMarkerList(debugMarkerList: Record<string, DebugMarker>) {
    this.#debugMarkerList = debugMarkerList;
  }

  get debugEnabledTags(): Set<string> | null {
    return this.#debugEnabledTags;
  }

  set debugEnabledTags(tags: Set<string> | null) {
    this.#debugEnabledTags = tags;
  }

  /** Looks up a live object registered with this engine. */
  getObject(id: string): BaseObject | null {
    const table = this.#global?.getEngineObjectTable(this);
    if (!table) return null;
    return table[id] ?? null;
  }

  /**
   * Subscribe to an engine event with a unique identifier.
   * Multiple subscribers can listen to the same event.
   *
   * @param event - The event type to subscribe to
   * @param id - A unique identifier for this subscription (used for unsubscribing)
   * @param callback - The callback function to invoke when the event fires
   */
  subscribeEvent(
    event: EngineEventType,
    id: string,
    callback: (props: EngineEventProps) => void,
  ) {
    this.#eventSubscribers[event][id] = callback;
  }

  /**
   * Unsubscribe from an engine event.
   *
   * @param event - The event type to unsubscribe from
   * @param id - The unique identifier used when subscribing
   */
  unsubscribeEvent(event: EngineEventType, id: string) {
    delete this.#eventSubscribers[event][id];
  }

  /**
   * Update the cached container bounds from an element's bounding rect.
   * @internal
   */
  #updateContainerBounds(element: HTMLElement) {
    this.#containerBounds = boundsOf(element.getBoundingClientRect());
  }

  /**
   * Publish an event to all subscribers.
   * @internal
   */
  #publishEvent(event: EngineEventType, element: HTMLElement) {
    const callbacks = Object.values(this.#eventSubscribers[event]);
    if (callbacks.length === 0) {
      return;
    }

    // Ensure bounds are up-to-date for subscribers
    this.#updateContainerBounds(element);

    const props: EngineEventProps = {
      element,
      bounds: this.#containerBounds!,
    };

    for (const callback of callbacks) {
      if (!this.hydrated) break;
      this.runCallback(() => callback(props), event);
    }
  }

  /** Records the host while inert, or rebinds browser resources after activation. */
  assignDom(element: HTMLElement, options: EngineDomOptions = {}) {
    this.#assertUsable();
    this.#containerElement = element;
    this.#renderFailure = options.renderFailure;
    if (!this.hydrated) return;
    this.#bindContainer(element);
    this.#publishEvent("containerAssigned", element);
  }

  /** Attaches browser observation without notifying consumers before activation commits. */
  #bindContainer(element: HTMLElement) {
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    window.removeEventListener("scroll", this.#scrollHandler);

    this.#containerElement = element;
    // Camera may not be set if cameraControl was not used
    if (!this.#camera) {
      this.#camera = new StationaryCamera(this);
    }
    this.#camera.containerDom = element;

    // Always compute initial container bounds
    this.#updateContainerBounds(element);
    this.#input!.bindContainer(element);

    // Set up resize observer
    this.#resizeObserver = new ResizeObserver(() => {
      const containerElement = this.#containerElement;
      if (!containerElement) {
        return;
      }
      this.runCallback(() => {
        this.#updateContainerBounds(containerElement);
        this.#publishEvent("containerResized", containerElement);
      }, "containerResized");
    });
    this.#resizeObserver?.observe(element);
    this.#resizeObserver?.observe(window.document.body);
    window.addEventListener("scroll", this.#scrollHandler);
  }

  set element(containerDom: HTMLElement) {
    this.assignDom(containerDom);
  }

  /**
   * Sets the debug renderer for visualization overlay.
   *
   * @param renderer - The debug renderer instance to use
   */
  setDebugRenderer(renderer: DebugRenderer) {
    this.#assertUsable();
    if (this.#debugRenderer) {
      return; // Already enabled
    }
    this.#debugRenderer = renderer;
    if (this.hydrated) this.#debugRenderer.enable(this);
  }

  get debugRenderer(): DebugRenderer | null {
    return this.#debugRenderer;
  }

  /**
   * Disables and removes the debug visualization overlay.
   */
  disableDebug() {
    if (this.#debugRenderer) {
      this.#debugRenderer.disable();
      this.#debugRenderer = null;
    }
  }

  /**
   * Executes this engine's tasks from a shared stage snapshot, stopping when it retires.
   * @internal
   */
  async processStage(
    _stage: string,
    queue: Map<string, Map<string, FrameTask>>,
  ) {
    for (const queueEntry of queue.values()) {
      // Check if the object belongs to this engine
      // All entries in the inner map belong to the same object.
      const firstEntry = queueEntry.values().next().value;
      if (!firstEntry || firstEntry.object.engine !== this) {
        continue;
      }

      for (const objectEntry of queueEntry.values()) {
        if (!objectEntry.callback) {
          continue;
        }
        for (const callback of objectEntry.callback) {
          if (!this.hydrated) return;
          if (
            objectEntry.signal.aborted ||
            !objectEntry.object.hydrated ||
            !objectEntry.callback
          )
            break;
          await this.#waitForTask(
            this.#invokeCallback(callback),
            objectEntry.signal,
          );
        }
      }
    }
  }

  /**
   * Runs this engine's beginning-of-frame subscribers synchronously.
   * Called by GlobalManager before any render-stage queue is snapshotted.
   * @internal
   */
  processFrame(frame: FrameInfo): void {
    this.#frameController.processFrame(frame);
  }

  /**
   * Internal method to process animations.
   * Called by GlobalManager's render loop between WRITE_2 and READ_3.
   * @internal
   */
  processAnimations(timestamp: number): void {
    this.#animationProcessor?.(timestamp);
  }

  /**
   * Internal method to run collision detection.
   * Called by GlobalManager's render loop after READ_1.
   * @internal
   */
  processCollisions(): void {
    this.#collisionEngine?.detectCollisions();
  }

  /**
   * Internal method to process post-render tasks (debug).
   * Called by GlobalManager's render loop after all stages complete.
   * @internal
   */
  processPostRender(timestamp: number): void {
    const stats: FrameStats = { timestamp };
    if (!this.hydrated || !this.#global) {
      throw new Error(
        "Engine is not hydrated. Call hydrate() before processing a frame.",
      );
    }
    const localObjectTable = this.#global.getEngineObjectTable(this) ?? {};
    this.#debugRenderer?.renderFrame(stats, this, localObjectTable);
  }

  /**
   * Sets a collision engine instance for collision detection.
   *
   * This method allows you to inject a collision engine from a separate import,
   * enabling true tree-shaking when collision detection is not used.
   *
   * @param collisionEngine - The collision engine instance to use`
   */
  setCollisionEngine(collisionEngine: CollisionEngine) {
    if (this.#collisionEngine) {
      return;
    }
    this.#collisionEngine = collisionEngine;
  }

  /**
   * Enables the animation engine for processing Web Animations API animations.
   *
   * The animation engine processes animations each frame. This method only sets up
   * the processing loop - animation classes should be imported separately.
   */
  enableAnimationEngine() {
    if (this.#animationProcessor) {
      return;
    }

    this.#animationProcessor = (timestamp: number) => {
      const newAnimationList: AnimationInterface[] = [];
      for (const animation of this.#animationList) {
        if (!this.hydrated) return;
        const shouldKeep =
          animation.calculateFrame(timestamp) === false &&
          animation.requestDelete === false;

        if (shouldKeep) {
          newAnimationList.push(animation);
        } else {
          detachAnimationFromOwner(animation);
        }
      }
      this.#animationList = newAnimationList;
    };
  }

  /**
   * Destroys this Engine instance, cleaning up resources and unregistering from GlobalManager.
   *
   * This stops the render loop, removes event listeners, and ensures the engine
   * no longer participates in global rendering.
   */
  destroy() {
    if (this.#phase === "destroyed") return;
    if (this.#phase !== "crashed") this.#assertUsable();
    this.#frameController.destroy();
    this.#releaseBrowserResources();
    this.#fallback?.remove();
    this.#fallback = null;
    this.#renderFailure = undefined;
    this.#phase = "destroyed";
    this.#containerElement = null;
    this.#collisionEngine = null;
    this.#edgePanController = null;
    this.#animationList = [];
    this.#debugMarkerList = {};
    this.#debugRenderer = null;
    this.#animationProcessor = null;
    this.#clearEventSubscribers();
  }

  /** Drops engine-event closures after dependents have released their subscriptions. */
  #clearEventSubscribers(): void {
    for (const event of Object.keys(this.event.global) as Array<
      keyof InputEventCallback
    >) {
      this.event.global[event] = null;
    }
    for (const event of Object.keys(
      this.#eventSubscribers,
    ) as EngineEventType[]) {
      this.#eventSubscribers[event] = {};
    }
  }
}

export { Engine };
