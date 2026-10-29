import { ElementObject, type Engine } from "@snap-engine/core";
import type { Point } from "@snap-engine/core/geometry";
import type {
  ConnectorAnchor,
  ConnectorCandidate,
  ConnectorState,
  ConnectorHit,
  ConnectorSurfaceStrategy,
} from "./connector";
import type { GeometryUpdateObserver, GeometryWriter } from "./types";
import {
  getGraphOwner,
  getGraphRegistry,
  requireDomainId,
} from "./internal/shared-data";

/** Observes geometry resolution context without creating separate line entities. */
export type LinePhase =
  "source-start" | "preview-free" | "preview-target" | "drop" | "connected";

export interface LineGeometrySnapshot {
  readonly start: Readonly<ConnectorAnchor>;
  readonly end: Readonly<ConnectorAnchor>;
  readonly delta: Point;
}

export interface LineSnapshot {
  readonly phase: LinePhase;
  readonly target: ConnectorState | null;
  readonly candidate: ConnectorState | null;
  readonly payload: unknown;
}

class LineState extends ElementObject {
  /** Stable application identity, separate from the engine-generated runtime ID. */
  readonly lineId: string;

  #start: ConnectorState;
  #target: ConnectorState | null = null;
  #payload: unknown = undefined;
  #startAnchor: ConnectorAnchor = { x: 0, y: 0 };
  #endAnchor: ConnectorAnchor = { x: 0, y: 0 };
  #phase: LinePhase = "source-start";
  #candidate: ConnectorCandidate | null = null;
  #geometryWriter: GeometryWriter<LineGeometrySnapshot> | null = null;
  #geometryUpdatePending = false;
  #geometryObservers = new Set<GeometryUpdateObserver<LineState>>();
  #snapshot: LineSnapshot | null = null;
  #stateCallbacks = new Set<(state: LineSnapshot) => void>();
  #sourceStrategy: ConnectorSurfaceStrategy | null = null;
  #sourceHit: ConnectorHit | null = null;
  #targetStrategy: ConnectorSurfaceStrategy | null = null;
  #targetHit: ConnectorHit | null = null;
  #previewPosition: Point | null = null;

  /** Creates one graph-owned line with a stable application ID and its initial source. */
  constructor(engine: Engine, parent: ConnectorState, config: { id: string }) {
    if (engine !== parent.engine)
      throw new Error("SnapLine line source must belong to the same Engine.");
    super(engine, getGraphOwner(parent));
    this.#start = parent;
    this.transformMode = "direct";
    this.lineId = requireDomainId(config.id, "Line");
  }

  // Read-only outside the state's own lifecycle operations.
  /** Publishes the line and acquires its runtime resources during activation. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    const registry = getGraphRegistry(this);
    registry.registerLine(this);
    if (this.#phase === "connected" && this.#target) registry.settleLine(this);
    this.ownHydrationCleanup(() => registry.unregisterLine(this));
  }

  get start(): ConnectorState {
    return this.#start;
  }

  /** @internal Changes a source only after its old connector ownership has been detached. */
  setSource(source: ConnectorState): void {
    if (getGraphOwner(source) !== getGraphOwner(this))
      throw new Error("SnapLine Lines cannot connect across graph roots.");
    this.#start = source;
  }

  get target(): ConnectorState | null {
    return this.#target;
  }

  get payload(): unknown {
    return this.#payload;
  }

  get startAnchor(): ConnectorAnchor {
    return this.#startAnchor;
  }

  get endAnchor(): ConnectorAnchor {
    return this.#endAnchor;
  }

  get phase(): LinePhase {
    return this.#phase;
  }

  get candidate(): ConnectorCandidate | null {
    return this.#candidate;
  }

  /** @internal Reconnect pickup: drop the target reference without the
   * phase/notification side effects of clearTarget(). */
  detachTarget(): void {
    this.#target = null;
  }

  /** Unregisters this settled or preview state before object teardown. */
  protected override destroyResources(removeElement: boolean): void {
    super.destroyResources(removeElement);
  }

  /** Releases pending geometry work when its graph ownership chain deactivates. */
  protected override dehydrateResources(): void {
    this.#geometryUpdatePending = false;
    super.dehydrateResources();
  }

  /** Replaces the single geometry painter, primes it immediately, and returns its conditional unbind function. */
  bindGeometryWriter(writer: GeometryWriter<LineGeometrySnapshot>): () => void {
    this.#geometryWriter = writer;
    try {
      writer(this.geometrySnapshot);
    } catch (error) {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
      throw error;
    }
    return () => {
      if (this.#geometryWriter === writer) this.#geometryWriter = null;
    };
  }

  /**
   * Subscribe to "this line's geometry is about to change".
   *
   * Fires **synchronously, during input dispatch, before any frame task is
   * queued** — not at paint time. It deliberately hands over no geometry:
   * schedule your own task at whatever stage suits you and read
   * `geometrySnapshot` there.
   *
   * ```ts
   * const stop = line.subscribeGeometryUpdateRequests(() =>
   *   line.schedule(place, { stage: "WRITE_3", taskId: "label" }),
   * );
   * ```
   *
   * The line itself paints at `WRITE_2` (and resolves its anchors inside that
   * same task), so `WRITE_3` sees this frame's position while `WRITE_1` and
   * `READ_2` still see the previous frame's. Choosing that is the caller's
   * job, which is why no stage is implied here.
   *
   * Unlike {@link bindGeometryWriter} — the single owner that paints the line —
   * any number of observers may subscribe. There is no priming call: nothing
   * has been invalidated at subscribe time, so read `geometrySnapshot`
   * directly for the initial position.
   *
   * @returns an unsubscribe function.
   */
  subscribeGeometryUpdateRequests(
    observer: GeometryUpdateObserver<LineState>,
  ): () => void {
    this.#geometryObservers.add(observer);
    return () => this.#geometryObservers.delete(observer);
  }

  /** Subscribes to semantic line state, immediately delivering the current snapshot. */
  subscribeSnapshot(callback: (state: LineSnapshot) => void): () => void {
    this.#stateCallbacks.add(callback);
    try {
      callback(this.snapshot);
    } catch (error) {
      this.#stateCallbacks.delete(callback);
      throw error;
    }
    return () => this.#stateCallbacks.delete(callback);
  }

  /** Copies the world-space anchors and their displacement for an independent geometry read. */
  get geometrySnapshot(): LineGeometrySnapshot {
    const start = cloneAnchor(this.startAnchor);
    const end = cloneAnchor(this.endAnchor);
    if (start.normal) Object.freeze(start.normal);
    if (end.normal) Object.freeze(end.normal);
    return Object.freeze({
      start: Object.freeze(start),
      end: Object.freeze(end),
      delta: Object.freeze({ x: end.x - start.x, y: end.y - start.y }),
    });
  }

  /** Captures semantic values while retaining endpoint and application payload references. */
  get snapshot(): LineSnapshot {
    const value = {
      phase: this.phase,
      target: this.target,
      candidate: this.candidate?.connector ?? null,
      payload: this.payload,
    };
    const previous = this.#snapshot;
    if (
      previous &&
      previous.phase === value.phase &&
      previous.target === value.target &&
      previous.candidate === value.candidate &&
      previous.payload === value.payload
    )
      return previous;
    return (this.#snapshot = Object.freeze(value));
  }

  /** Delivers one semantic snapshot to every current state subscriber. */
  #emitStateChange(): void {
    getGraphRegistry(this).notifyLines();
    const state = this.snapshot;
    for (const callback of this.#stateCallbacks) callback(state);
  }

  /** Retains the source strategy and hit used to resolve this preview’s anchor. */
  setSourceSurfaceContext(
    strategy: ConnectorSurfaceStrategy | null,
    hit: ConnectorHit | null,
  ): void {
    this.#sourceStrategy = strategy;
    this.#sourceHit = hit;
  }

  /** Updates target surface context and notifies state subscribers when the candidate connector changes. */
  setCandidate(
    candidate: ConnectorCandidate | null,
    strategy: ConnectorSurfaceStrategy | null = null,
  ): void {
    const previousConnector = this.candidate?.connector ?? null;
    this.#candidate = candidate;
    this.#targetStrategy = strategy;
    this.#targetHit = candidate?.hit ?? null;
    if (previousConnector !== (candidate?.connector ?? null)) {
      this.#emitStateChange();
    }
  }

  /** Changes the line lifetime phase and suppresses redundant state notifications. */
  setPhase(phase: LinePhase): void {
    if (this.#phase === phase) return;
    this.#phase = phase;
    this.#emitStateChange();
  }

  /** Replaces application payload and reports changes by reference identity. */
  setPayload(payload: unknown): void {
    if (Object.is(this.#payload, payload)) return;
    this.#payload = payload;
    this.#emitStateChange();
  }

  /** Retains a world-space free endpoint and immediately resolves both anchors. */
  setPreviewPosition(position: Point): void {
    this.#previewPosition = position;
    this.updateAnchors();
  }

  /** Settles a validated target, indexes the line, and publishes its connected state. */
  connectTarget(
    target: ConnectorState,
    candidate: ConnectorCandidate | null = this.candidate,
    strategy: ConnectorSurfaceStrategy | null = this.#targetStrategy,
  ): void {
    this.#target = target;
    this.#targetStrategy = strategy;
    this.#targetHit = candidate?.hit ?? this.#targetHit;
    this.#candidate = null;
    this.#phase = "connected";
    getGraphRegistry(this).settleLine(this);
    this.updateAnchors();
    this.#emitStateChange();
  }

  /** Returns the line to free-preview state and removes it from the settled identity index. */
  clearTarget(): void {
    const changed =
      this.target !== null ||
      this.candidate !== null ||
      this.phase !== "preview-free";
    this.#target = null;
    this.#candidate = null;
    this.#targetStrategy = null;
    this.#targetHit = null;
    this.#phase = "preview-free";
    getGraphRegistry(this).unsettleLine(this);
    if (changed) this.#emitStateChange();
  }

  /** Copies the world-space source anchor and aligns the line transform to it. */
  setLineStartAnchor(anchor: ConnectorAnchor): void {
    this.#startAnchor = cloneAnchor(anchor);
    this.worldTransform = { x: anchor.x, y: anchor.y };
  }

  /** Copies the world-space target anchor without changing the source transform. */
  setLineEndAnchor(anchor: ConnectorAnchor): void {
    this.#endAnchor = cloneAnchor(anchor);
  }

  /**
   * The deferred re-glue: notify observers now, paint next WRITE_2.
   *
   * Coalesces on `(objectId, taskId)`, so many invalidations in one frame
   * collapse to a single write task.
   */
  scheduleGeometryUpdate(): void {
    this.#notifyGeometryUpdateRequested();
    if (this.#geometryUpdatePending) return;
    this.#geometryUpdatePending = true;
    this.schedule(
      () => {
        this.#geometryUpdatePending = false;
        this.updateAnchors();
        this.writeTransform();
      },
      { stage: "WRITE_2", taskId: `${this.id}-transform` },
    );
  }

  /**
   * The synchronous re-glue, for callers already inside a WRITE stage
   * (settle, prop-driven node moves). Observers still fire first, so a
   * subscriber's own scheduled task is queued before the paint happens.
   */
  updateGeometryNow(): void {
    this.#notifyGeometryUpdateRequested();
    if (!this.engine.hydrated) return;
    this.updateAnchors();
    this.writeTransform();
  }

  /** Notifies geometry observers until the owning engine retires. */
  #notifyGeometryUpdateRequested(): void {
    for (const observer of this.#geometryObservers) {
      if (!this.engine.hydrated) return;
      this.engine.runCallback(() => observer(this), "snapline.geometry");
    }
  }

  /** Resolves source and endpoint anchors from current surface context in world coordinates. */
  updateAnchors(): void {
    const target = this.target ?? this.candidate?.connector ?? null;
    if (!target) {
      const preview = this.#previewPosition ?? this.endAnchor;
      const startAnchor = this.start.resolveAnchor({
        line: this,
        role: "source",
        phase: this.phase,
        peer: null,
        position: preview,
        hit: this.#sourceHit,
        strategy: this.#sourceStrategy,
      });
      this.setLineStartAnchor(startAnchor);
      this.setLineEndAnchor(preview);
      return;
    }

    const sourceGeometry = this.start.geometrySnapshot;
    const targetGeometry = target.geometrySnapshot;
    const sourceAnchor = this.start.resolveAnchor({
      line: this,
      role: "source",
      phase: this.phase,
      peer: target,
      position: targetGeometry.center,
      hit: this.#sourceHit,
      strategy: this.#sourceStrategy,
    });
    const targetAnchor = target.resolveAnchor({
      line: this,
      role: "target",
      phase: this.phase,
      peer: this.start,
      position: sourceGeometry.center,
      hit: this.#targetHit,
      strategy: this.#targetStrategy,
    });
    this.setLineStartAnchor(sourceAnchor);
    this.setLineEndAnchor(targetAnchor);
  }

  /** True once both required endpoints have measurable geometry. */
  get geometryReady(): boolean {
    return (
      this.start.geometryReady && (!this.target || this.target.geometryReady)
    );
  }

  /** Paints an owned geometry snapshot through the currently bound writer. */
  writeTransform(): void {
    this.#geometryWriter?.(this.geometrySnapshot);
  }
}

/** Copies an anchor and its optional normal so mutable geometry is not shared. */
export function cloneAnchor(anchor: ConnectorAnchor): ConnectorAnchor {
  return {
    x: anchor.x,
    y: anchor.y,
    ...(anchor.normal
      ? { normal: { x: anchor.normal.x, y: anchor.normal.y } }
      : {}),
  };
}

export { LineState };
