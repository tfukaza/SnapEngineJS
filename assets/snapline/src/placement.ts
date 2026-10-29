import type { GraphController } from "./controlled-graph";
import { BaseObject } from "@snap-engine/core";
import type { Point, Size } from "@snap-engine/core/geometry";
import type { GeometryWriter } from "./types";

export interface PlacementSnapshot<T> {
  readonly active: boolean;
  readonly payload: T | null;
  readonly screen: Readonly<Point> | null;
  readonly world: Readonly<Point> | null;
  readonly position: Readonly<Point> | null;
  readonly size: Readonly<Size> | null;
  readonly anchor: Readonly<Point>;
  readonly allowed: boolean;
}

export interface PlacementGeometrySnapshot {
  readonly active: boolean;
  readonly visible: boolean;
  readonly screen: Point | null;
  readonly world: Point | null;
  readonly position: Point | null;
  readonly size: Size | null;
  readonly allowed: boolean;
}

export interface PlacementEvent<T> extends PlacementSnapshot<T> {
  payload: T;
  screen: Point;
  world: Point;
  position: Point;
  size: Size;
  originalEvent?: PointerEvent | KeyboardEvent;
}

export interface PlacementCancelEvent<T> {
  controller: PlacementController<T>;
  payload: T;
  reason: "cancel" | "escape" | "secondary-button" | "outside";
  originalEvent?: PointerEvent | KeyboardEvent;
}

export interface PlacementCallbacks<T> {
  canPlace?: (event: PlacementEvent<T>) => boolean;
  onPreview?: (event: PlacementEvent<T>) => void;
  onCommit?: (event: PlacementEvent<T>) => void;
  onCancel?: (event: PlacementCancelEvent<T>) => void;
  onChange?: (snapshot: PlacementSnapshot<T>) => void;
}

export interface PlacementConfig<T> {
  screenToWorld: (screen: Point) => Point | null;
  callbacks?: PlacementCallbacks<T>;
  anchor?: Point;
}

/**
 * Framework-agnostic placement state machine. It neither creates nodes nor
 * listens to the DOM: adapters feed it pointer positions and consumers decide
 * whether a surface is valid and what a committed payload means.
 */
export class PlacementController<T = unknown> extends BaseObject {
  #config: PlacementConfig<T>;
  #callbacks: PlacementCallbacks<T>;
  #snapshot!: PlacementSnapshot<T>;
  #lastEmittedSnapshot: PlacementSnapshot<T> | null = null;
  #geometryWriter: GeometryWriter<PlacementGeometrySnapshot> | null = null;
  #stateCallbacks = new Set<(snapshot: PlacementSnapshot<T>) => void>();

  /** Creates an inactive placement controller with application-owned conversion and placement policy. */
  constructor(graph: GraphController, config: PlacementConfig<T>) {
    super(graph.engine, graph);
    this.#config = config;
    this.#callbacks = config.callbacks ?? {};
    this.#snapshot = copyPlacementSnapshot<T>(
      {
        active: false,
        payload: null,
        screen: null,
        world: null,
        position: null,
        size: null,
        anchor: config.anchor ?? { x: 0.5, y: 0.5 },
        allowed: false,
      },
      this.#snapshot,
    );
  }

  get snapshot(): PlacementSnapshot<T> {
    return this.#snapshot;
  }

  /** Replaces application placement policy without changing an active payload. */
  set config(config: PlacementConfig<T>) {
    this.#config = config;
    this.#callbacks = config.callbacks ?? {};
  }

  get callbacks(): PlacementCallbacks<T> {
    return this.#callbacks;
  }

  /** Replaces and primes the single retained-element painter, returning its conditional unbind function. */
  bindGeometryWriter(
    writer: GeometryWriter<PlacementGeometrySnapshot>,
  ): () => void {
    this.#geometryWriter = writer;
    try {
      writer(this.#geometrySnapshot());
    } catch (error) {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
      throw error;
    }
    return () => {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
    };
  }

  /** Subscribes to placement snapshots and immediately delivers the current state. */
  subscribeSnapshot(
    callback: (snapshot: PlacementSnapshot<T>) => void,
  ): () => void {
    this.#stateCallbacks.add(callback);
    try {
      callback(this.#snapshot);
    } catch (error) {
      this.#stateCallbacks.delete(callback);
      throw error;
    }
    return () => this.#stateCallbacks.delete(callback);
  }

  /** Starts placement of a payload and world-sized preview, optionally resolving an initial screen position. */
  begin(
    payload: T,
    size: Size,
    options: { anchor?: Point; screen?: Point } = {},
  ): void {
    this.#snapshot = copyPlacementSnapshot<T>(
      {
        active: true,
        payload,
        screen: null,
        world: null,
        position: null,
        size,
        anchor: options.anchor ?? this.#config.anchor ?? { x: 0.5, y: 0.5 },
        allowed: false,
      },
      this.#snapshot,
    );
    this.#emitChange();
    if (options.screen) this.update(options.screen);
  }

  /** Converts a screen point to world coordinates, applies the anchor, and publishes application admission. */
  update(screen: Point, originalEvent?: PointerEvent): boolean {
    const current = this.#snapshot;
    if (!current.active || current.payload == null || current.size == null) {
      return false;
    }
    const world = this.#config.screenToWorld(screen);
    if (!world) return false;
    const position = {
      x: world.x - current.size.width * current.anchor.x,
      y: world.y - current.size.height * current.anchor.y,
    };
    const base = {
      ...current,
      screen,
      world,
      position,
      allowed: true,
    };
    const event = this.#event(base, originalEvent);
    const allowed = this.callbacks.canPlace?.(event) !== false;
    this.#snapshot = copyPlacementSnapshot<T>(
      { ...base, allowed },
      this.#snapshot,
    );
    const finalEvent = this.#event(this.#snapshot, originalEvent);
    this.callbacks.onPreview?.(finalEvent);
    this.#emitChange();
    return allowed;
  }

  /** Commits the current admitted preview and deactivates placement before notifying the application. */
  commit(originalEvent?: PointerEvent): boolean {
    const current = this.#snapshot;
    if (
      !current.active ||
      !current.allowed ||
      current.payload == null ||
      current.screen == null ||
      current.world == null ||
      current.position == null ||
      current.size == null
    ) {
      return false;
    }
    const event = this.#event(current, originalEvent);
    this.#snapshot = copyPlacementSnapshot<T>(
      { ...current, active: false },
      this.#snapshot,
    );
    this.callbacks.onCommit?.(event);
    this.#emitChange();
    return true;
  }

  /** Deactivates an active placement and reports its payload and cancellation reason. */
  cancel(
    reason: PlacementCancelEvent<T>["reason"] = "cancel",
    originalEvent?: PointerEvent | KeyboardEvent,
  ): boolean {
    if (!this.#snapshot.active || this.#snapshot.payload == null) return false;
    const payload = this.#snapshot.payload;
    this.#snapshot = copyPlacementSnapshot<T>(
      { ...this.#snapshot, active: false, allowed: false },
      this.#snapshot,
    );
    this.callbacks.onCancel?.({
      controller: this,
      payload,
      reason,
      ...(originalEvent ? { originalEvent } : {}),
    });
    this.#emitChange();
    return true;
  }

  /** Cancels an active preview before releasing its engine-scoped lifetime. */
  protected override dehydrateResources(): void {
    this.cancel();
    super.dehydrateResources();
  }

  /** Releases terminal observer and painter closures. */
  protected override destroyResources(removeElement: boolean): void {
    this.#stateCallbacks.clear();
    this.#geometryWriter = null;
    super.destroyResources(removeElement);
  }

  /** Builds a complete placement event after the caller has established its required geometry. */
  #event(
    snapshot: PlacementSnapshot<T>,
    originalEvent?: PointerEvent,
  ): PlacementEvent<T> {
    return {
      ...snapshot,
      payload: snapshot.payload!,
      screen: snapshot.screen!,
      world: snapshot.world!,
      position: snapshot.position!,
      size: snapshot.size!,
      ...(originalEvent ? { originalEvent } : {}),
    };
  }

  /** Notifies semantic subscribers before painting a copied geometry snapshot. */
  #emitChange(): void {
    if (this.#lastEmittedSnapshot !== this.#snapshot) {
      this.#lastEmittedSnapshot = this.#snapshot;
      this.callbacks.onChange?.(this.#snapshot);
      for (const callback of [...this.#stateCallbacks])
        if (this.#stateCallbacks.has(callback)) callback(this.#snapshot);
    }
    this.#geometryWriter?.(this.#geometrySnapshot());
  }

  /** Copies the geometric preview state while excluding application payload from the painter contract. */
  #geometrySnapshot(): PlacementGeometrySnapshot {
    const snapshot = this.#snapshot;
    return Object.freeze({
      active: snapshot.active,
      visible: snapshot.active && snapshot.position !== null,
      screen: snapshot.screen ? Object.freeze({ ...snapshot.screen }) : null,
      world: snapshot.world ? Object.freeze({ ...snapshot.world }) : null,
      position: snapshot.position
        ? Object.freeze({ ...snapshot.position })
        : null,
      size: snapshot.size ? Object.freeze({ ...snapshot.size }) : null,
      allowed: snapshot.allowed,
    });
  }
}

/** Captures engine-owned values while keeping application payload identity untouched. */
function copyPlacementSnapshot<T>(
  snapshot: PlacementSnapshot<T>,
  previous?: PlacementSnapshot<T>,
): PlacementSnapshot<T> {
  const samePoint = (
    left: Readonly<Point> | null,
    right: Readonly<Point> | null,
  ) =>
    left === right ||
    (!!left && !!right && left.x === right.x && left.y === right.y);
  if (
    previous &&
    snapshot.active === previous.active &&
    snapshot.payload === previous.payload &&
    snapshot.allowed === previous.allowed &&
    samePoint(snapshot.screen, previous.screen) &&
    samePoint(snapshot.world, previous.world) &&
    samePoint(snapshot.position, previous.position) &&
    samePoint(snapshot.anchor, previous.anchor) &&
    snapshot.size?.width === previous.size?.width &&
    snapshot.size?.height === previous.size?.height
  )
    return previous;
  return Object.freeze({
    ...snapshot,
    screen: snapshot.screen ? Object.freeze({ ...snapshot.screen }) : null,
    world: snapshot.world ? Object.freeze({ ...snapshot.world }) : null,
    position: snapshot.position
      ? Object.freeze({ ...snapshot.position })
      : null,
    size: snapshot.size ? Object.freeze({ ...snapshot.size }) : null,
    anchor: Object.freeze({ ...snapshot.anchor }),
  });
}
