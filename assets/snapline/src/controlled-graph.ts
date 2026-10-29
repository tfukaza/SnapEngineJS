import {
  ElementObject,
  type BaseObject,
  type Engine,
  type EngineQuery,
  type ObjectType,
  type QueryDiagnostic,
} from "@snap-engine/core";
import type {
  ConnectorState,
  NewLineEvent,
  ConnectorResolvedHit,
} from "./connector";
import { LineState, cloneAnchor } from "./line";
import type { NodeState, GeometryChangeEvent } from "./node";
import { GraphRegistry } from "./internal/graph-registry";
import {
  getGraphOwner,
  registerGraphRoot,
  requireDomainId,
} from "./internal/shared-data";
import type {
  GraphConfig,
  GraphGeometrySnapshot,
  InitialNodeGeometry,
  LineRecord,
  LineRemoveEvent,
  NodeGraphCallbacks,
  GraphConnectionProposal,
  ReconciliationError,
} from "./types";
import type { SavedLineGeometry } from "./line-presentation";

/** A component-owned declaration; the runtime state is a binding detail, never application data. */
export interface LineDeclaration {
  readonly state: LineState | null;
  update(record: LineRecord): void;
  subscribe(callback: (state: LineState | null) => void): () => void;
  destroy(): void;
}

interface Declaration {
  record: Readonly<LineRecord>;
  state: LineState | null;
  listeners: Set<(state: LineState | null) => void>;
}

interface LineGesture {
  previous: Readonly<LineRecord> | null;
  geometry: SavedLineGeometry | null;
}

/** Copies identity and endpoint containers while retaining application payload identity. */
function copyRecord(record: LineRecord): Readonly<LineRecord> {
  requireDomainId(record.id, "Line");
  requireDomainId(record.fromConnectorId, "Line source");
  if (record.toConnectorId !== null)
    requireDomainId(record.toConnectorId, "Line target");
  return Object.freeze({ ...record });
}

/** Rejects asynchronous work where a synchronous framework acknowledgment is required. */
function assertSynchronous(value: unknown): void {
  if (
    value &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value
  ) {
    void Promise.resolve(value).catch(() => {});
    throw new Error(
      "SnapLine render handlers and commits must be synchronous.",
    );
  }
}

/** Copies settled presentation geometry, never serializing runtime references. */
function saveLineGeometry(
  line: LineState,
  record: Readonly<LineRecord>,
): SavedLineGeometry | null {
  if (record.toConnectorId === null || !line.geometryReady) return null;
  line.updateAnchors();
  const geometry = line.geometrySnapshot;
  const start = cloneAnchor(geometry.start);
  const end = cloneAnchor(geometry.end);
  if (start.normal) Object.freeze(start.normal);
  if (end.normal) Object.freeze(end.normal);
  return Object.freeze({
    lineId: line.lineId,
    fromConnectorId: record.fromConnectorId,
    toConnectorId: record.toConnectorId,
    start: Object.freeze(start),
    end: Object.freeze(end),
  });
}

/** Owns one explicit graph scope and reconciles component declarations through synchronous render handlers. */
export class GraphController extends ElementObject {
  /** @internal Topology bookkeeping is scoped to this root, not its Engine. */
  #registry: GraphRegistry;
  readonly query: EngineQuery;
  #callbacks: NodeGraphCallbacks;
  #adapter: GraphConfig["adapter"];
  #declarations = new Map<string, Declaration>();
  #states = new Map<string, LineState>();
  #gestures = new Map<LineState, LineGesture>();
  #nodeStarts = new Map<NodeState, InitialNodeGeometry>();
  #geometryGroups = new Map<NodeState, readonly NodeState[]>();
  #lineStarts = new Map<LineState, SavedLineGeometry | null>();
  #depth = 0;
  #reconciling = false;
  #closing = false;
  #pendingRestore: GraphGeometrySnapshot | null = null;
  #diagnosticKey = "";
  #selectionSubscriptions = new Set<() => void>();

  /** Creates an inert graph; adapters supply the explicit framework commit boundary. */
  constructor(engine: Engine, parent: BaseObject | null, config: GraphConfig) {
    if (parent && parent.engine !== engine) {
      throw new Error("SnapLine graph parent must belong to the same Engine.");
    }
    super(engine, parent);
    if (!config?.adapter || typeof config.adapter.commit !== "function")
      throw new Error(
        "SnapLine GraphController requires an adapter commit function.",
      );
    this.#adapter = config.adapter;
    this.#callbacks = { ...config.callbacks };
    this.transformMode = "none";
    this.#registry = new GraphRegistry(engine);
    registerGraphRoot(this, this.#registry);
    const diagnostics = new Map<ObjectType<object>, QueryDiagnostic>();
    const all = <T extends object>(type: ObjectType<T>): readonly T[] =>
      Object.freeze(
        engine.query.all(type).filter((object) => this.#owns(object)),
      );
    this.query = {
      all,
      get: <T extends object>(type: ObjectType<T>, id?: string): T | null => {
        const matches = all(type);
        if (id !== undefined)
          return (
            matches.find((object) => (object as { id?: string }).id === id) ??
            null
          );
        if (matches.length <= 1) {
          diagnostics.delete(type);
          return matches[0] ?? null;
        }
        diagnostics.set(
          type,
          Object.freeze({
            code: "ambiguous-type",
            type: type.name,
            ids: Object.freeze(
              matches.map((object) => (object as { id: string }).id),
            ),
          }),
        );
        if (process.env.NODE_ENV !== "production")
          throw new Error(
            `Ambiguous ${type.name} query in NodeGraph: supply a runtime ID.`,
          );
        return null;
      },
      subscribe: <T extends object>(
        type: ObjectType<T>,
        callback: (objects: readonly T[]) => void,
      ): (() => void) => {
        let previous: readonly T[] | null = null;
        return engine.query.subscribe(type, () => {
          const current = all(type);
          if (
            previous &&
            current.length === previous.length &&
            current.every((object, index) => object === previous![index])
          )
            return;
          previous = current;
          callback(current);
        });
      },
      get diagnostics() {
        return Object.freeze(
          [...diagnostics]
            .filter(([type]) => all(type).length > 1)
            .map(([type]) =>
              Object.freeze({
                code: "ambiguous-type" as const,
                type: type.name,
                ids: Object.freeze(
                  all(type).map((object) => (object as { id: string }).id),
                ),
              }),
            ),
        );
      },
    };
  }

  get callbacks(): NodeGraphCallbacks {
    return this.#callbacks;
  }
  set callbacks(value: NodeGraphCallbacks) {
    this.#callbacks = { ...value };
  }
  get selection(): readonly NodeState[] {
    return Object.freeze(
      this.#registry.selection.filter((node) => node.queryReady),
    );
  }
  get connectedLines(): readonly LineState[] {
    return Object.freeze(
      [...this.#states.values()].filter((line) => this.#isCommittedLine(line)),
    );
  }

  /** Excludes refused declarations while retaining committed reconnect membership. */
  #isCommittedLine(line: LineState): boolean {
    if (!line.queryReady) return false;
    const gesture = this.#gestures.get(line);
    if (gesture) return gesture.previous?.toConnectorId != null;
    const record = this.#declarations.get(line.lineId)?.record;
    return (
      record?.toConnectorId != null &&
      line.phase === "connected" &&
      line.start.connectorId === record.fromConnectorId &&
      line.target?.connectorId === record.toConnectorId
    );
  }

  get diagnostics(): readonly ReconciliationError[] {
    return Object.freeze(
      this.#registry.diagnostics().map((error) => Object.freeze({ ...error })),
    );
  }

  /** Tests nearest-scope ownership without changing Engine-wide discovery. */
  #owns(object: object): boolean {
    try {
      return getGraphOwner(object as BaseObject) === this;
    } catch {
      return false;
    }
  }

  /** Creates one fixed-ID component declaration and claims any already-created gesture state. */
  declareLine(record: LineRecord): LineDeclaration {
    this.assertAlive();
    const initial = copyRecord(record);
    if (this.#declarations.has(initial.id))
      throw new Error(`SnapLine: duplicate Line declaration "${initial.id}".`);
    const declaration: Declaration = {
      record: initial,
      state: this.#states.get(initial.id) ?? null,
      listeners: new Set(),
    };
    this.#declarations.set(initial.id, declaration);
    let destroyed = false;
    const checkAlive = () => {
      if (destroyed)
        throw new Error("SnapLine: Line declaration has been destroyed.");
    };
    this.#registry.scheduleReconciliation();
    return {
      get state() {
        return declaration.state;
      },
      update: (next) => {
        checkAlive();
        const copy = copyRecord(next);
        if (copy.id !== initial.id)
          throw new Error(
            "SnapLine: a Line id cannot change after mount; remount with a new key.",
          );
        declaration.record = copy;
        this.#registry.scheduleReconciliation();
      },
      subscribe: (callback) => {
        checkAlive();
        declaration.listeners.add(callback);
        try {
          callback(declaration.state);
        } catch (error) {
          declaration.listeners.delete(callback);
          throw error;
        }
        return () => {
          declaration.listeners.delete(callback);
        };
      },
      destroy: () => {
        if (destroyed) return;
        destroyed = true;
        this.#declarations.delete(initial.id);
        this.#publish(declaration, null);
        declaration.listeners.clear();
        this.#registry.scheduleReconciliation();
      },
    };
  }

  /** Reconciles structural framework changes atomically; retained property painting remains scheduled. */
  commit(change: () => void): void {
    if (!this.hydrated && !this.hydrating)
      throw new Error("SnapLine graph commit requires an active NodeGraph.");
    if (this.#depth > 0) {
      assertSynchronous(change());
      return;
    }
    this.#depth++;
    const batch = this.#registry.beginBatch();
    let calls = 0;
    let accepting = true;
    let failed = false;
    let failure: unknown;
    try {
      assertSynchronous(
        this.#adapter.commit(() => {
          if (!accepting)
            throw new Error(
              "SnapLine adapter cannot retain its command after commit returns.",
            );
          if (++calls !== 1)
            throw new Error(
              "SnapLine adapter must invoke its command exactly once.",
            );
          assertSynchronous(change());
        }),
      );
      if (calls !== 1)
        throw new Error(
          "SnapLine adapter must invoke its command before returning.",
        );
    } catch (error) {
      failed = true;
      failure = error;
    } finally {
      accepting = false;
      this.#depth--;
      batch.end();
    }
    try {
      this.reconcile();
      if (!failed && !this.#reconciling && this.#pendingRestore) {
        const snapshot = this.#pendingRestore;
        this.#pendingRestore = null;
        this.#applyGeometry(snapshot);
      }
    } catch (error) {
      if (!failed) {
        failed = true;
        failure = error;
      }
    }
    if (failed) {
      this.#pendingRestore = null;
      throw failure;
    }
  }

  /** Observes completed selection membership without replacing node policies. */
  subscribeSelection(
    callback: (nodes: readonly NodeState[]) => void,
  ): () => void {
    callback(this.selection);
    const release = this.#registry.onSelectionChanged(() =>
      callback(this.selection),
    );
    const stop = () => {
      release();
      this.#selectionSubscriptions.delete(stop);
    };
    this.#selectionSubscriptions.add(stop);
    return stop;
  }

  /** @internal Reconciles the settled framework declaration set, never an application-owned document copy. */
  reconcile(): void {
    if (
      (!this.hydrated && !this.hydrating) ||
      this.#closing ||
      this.#depth ||
      this.#reconciling
    )
      return;
    this.#reconciling = true;
    const missing: Readonly<LineRecord>[] = [];
    const errors: ReconciliationError[] = [];
    try {
      for (const [id, line] of [...this.#states]) {
        if (!this.#declarations.has(id)) this.#disposeLine(line);
      }
      for (const declaration of this.#declarations.values()) {
        const record = declaration.record;
        const source = this.#registry.connector(record.fromConnectorId);
        const target =
          record.toConnectorId === null
            ? null
            : this.#registry.connector(record.toConnectorId);
        if (!source || (record.toConnectorId !== null && !target)) {
          missing.push(record);
          continue;
        }
        let line = this.#states.get(record.id);
        if (line && this.#gestures.has(line)) {
          line.setPayload(record.payload);
          this.#publish(declaration, line);
          continue;
        }
        if (!line || line.destroyed) {
          line = new LineState(this.engine, source, { id: record.id });
          line.hydrate();
          this.#states.set(record.id, line);
        }
        const outcome = source.attachDeclaredLine(line, target, record.payload);
        if (outcome !== true)
          errors.push({
            code: outcome,
            lineId: record.id,
            connectorId: record.toConnectorId ?? undefined,
            message: `SnapLine line "${record.id}" was refused by connector rules.`,
          });
        if (outcome !== true) line.start.detachGraphLine(line);
        this.#publish(declaration, outcome === true ? line : null);
      }
      if (missing.length) this.#removeRecords(missing, "endpoint-removed");
      this.#registry.setReconciliationErrors(errors);
      const key = JSON.stringify(this.diagnostics);
      if (key !== this.#diagnosticKey) {
        this.#diagnosticKey = key;
        this.#callbacks.onDiagnosticsChanged?.(this.diagnostics);
      }
    } finally {
      this.#reconciling = false;
    }
  }

  /** @internal Rebinds retained lines after an endpoint rehydrates within the same component commit. */
  reattachConnector(connector: ConnectorState): void {
    for (const line of this.#states.values()) {
      if (line.destroyed || this.#gestures.has(line)) continue;
      const record = this.#record(line);
      if (
        !record ||
        (record.fromConnectorId !== connector.connectorId &&
          record.toConnectorId !== connector.connectorId)
      )
        continue;
      const source = this.#registry.connector(record.fromConnectorId);
      const target =
        record.toConnectorId === null
          ? null
          : this.#registry.connector(record.toConnectorId);
      if (source && (target || record.toConnectorId === null))
        source.attachDeclaredLine(line, target, record.payload);
    }
  }

  /** @internal Creates one application-identified line and requests its framework representation. */
  createGestureLine(source: ConnectorState): LineState {
    this.#require("onLineInsert");
    this.#require("onLineConnect");
    this.#require("onLineRemove");
    const factory = this.#callbacks.createLineId;
    if (!factory)
      throw new Error(
        "SnapLine: callbacks.createLineId is required to draw a new line.",
      );
    const event: NewLineEvent = { connector: source, node: source.parent };
    const createdId = factory(event);
    assertSynchronous(createdId);
    const id = requireDomainId(createdId, "new Line");
    if (this.#states.has(id) || this.#declarations.has(id))
      throw new Error(
        `SnapLine: line id "${id}" already exists in this graph.`,
      );
    const line = new LineState(this.engine, source, { id });
    line.hydrate();
    source.attachDeclaredLine(line, null, undefined);
    this.#states.set(id, line);
    this.#gestures.set(line, { previous: null, geometry: null });
    try {
      this.commit(() =>
        this.#invoke("onLineInsert", {
          graph: this,
          line,
          lineId: id,
          fromConnectorId: source.connectorId,
          source,
        }),
      );
      const record = this.#declarations.get(id)?.record;
      if (
        !record ||
        record.fromConnectorId !== source.connectorId ||
        record.toConnectorId !== null
      )
        throw new Error(
          "SnapLine onLineInsert did not synchronously declare the requested incomplete Line.",
        );
      return line;
    } catch (error) {
      this.#gestures.delete(line);
      this.#disposeLine(line);
      throw error;
    }
  }

  /** @internal Pins the old committed connection while a retained line follows the pointer. */
  beginReconnect(line: LineState): void {
    this.#require("onLineConnect");
    this.#require("onLineRemove");
    const record = this.#record(line);
    if (!record || record.toConnectorId === null)
      throw new Error(
        "SnapLine: reconnect requires a declared completed Line.",
      );
    this.#gestures.set(line, {
      previous: record,
      geometry: saveLineGeometry(line, record),
    });
  }

  /** @internal Resolves the full atomic connection policy before any committed topology changes. */
  connectionProposal(
    line: LineState,
    target: ConnectorState,
    phase: "candidate" | "drop",
  ): GraphConnectionProposal {
    const other = target.incomingLines.filter(
      (entry) => entry !== line && !entry.destroyed,
    );
    const count = Math.max(0, other.length - target.rules.maxIncoming + 1);
    const displaced = other
      .slice(0, count)
      .map((entry) => this.#record(entry))
      .filter((entry): entry is Readonly<LineRecord> => entry !== null);
    const previous = this.#gestures.get(line)?.previous ?? this.#record(line);
    return Object.freeze({
      graph: this,
      line,
      lineId: line.lineId,
      source: line.start,
      target,
      phase,
      previousEndpoints:
        previous?.toConnectorId != null
          ? Object.freeze({
              fromConnectorId: previous.fromConnectorId,
              toConnectorId: previous.toConnectorId,
            })
          : null,
      nextEndpoints: Object.freeze({
        fromConnectorId: line.start.connectorId,
        toConnectorId: target.connectorId,
      }),
      displacedLines: Object.freeze(displaced),
    });
  }

  /** @internal Side-effect-free graph policy, rechecked at the final drop. */
  canConnect(proposal: GraphConnectionProposal): boolean {
    if (!this.#owns(proposal.source) || !this.#owns(proposal.target))
      return false;
    const result = this.#callbacks.canConnect?.(proposal);
    assertSynchronous(result);
    return result !== false;
  }

  /** @internal Commits a validated drop and its displacements through one render handler. */
  connectLine(
    line: LineState,
    target: ConnectorState,
    candidate: ConnectorResolvedHit | null,
  ): boolean {
    const proposal = this.connectionProposal(line, target, "drop");
    if (!this.canConnect(proposal)) return false;
    this.#require("onLineConnect");
    for (const displaced of proposal.displacedLines) {
      const state = this.#states.get(displaced.id);
      if (state) this.#disposeLine(state);
    }
    line.start.settleGraphLine(line, target, candidate);
    this.#gestures.delete(line);
    this.commit(() => this.#invoke("onLineConnect", proposal));
    const record = this.#declarations.get(line.lineId)?.record;
    if (
      !record ||
      record.fromConnectorId !== proposal.nextEndpoints.fromConnectorId ||
      record.toConnectorId !== proposal.nextEndpoints.toConnectorId ||
      proposal.displacedLines.some((entry) => this.#declarations.has(entry.id))
    )
      throw new Error(
        "SnapLine onLineConnect did not synchronously reflect the accepted connection and displacements.",
      );
    return true;
  }

  /** @internal Failed pointer release removes both new and reconnecting declarations. */
  removeGestureLine(line: LineState, reason: "cancel" | "failed-drop"): void {
    const record = this.#record(line);
    this.#gestures.delete(line);
    if (record && this.#declarations.has(record.id))
      this.#removeRecords([record], reason);
    else this.#disposeLine(line);
  }

  /** @internal Cancellation restores an existing connection or removes an incomplete declaration. */
  cancelGestureLine(line: LineState): void {
    const gesture = this.#gestures.get(line);
    this.#gestures.delete(line);
    if (gesture?.previous?.toConnectorId != null) {
      const source = this.#registry.connector(gesture.previous.fromConnectorId);
      const target = this.#registry.connector(gesture.previous.toConnectorId);
      if (source && target) {
        source.attachDeclaredLine(line, target, gesture.previous.payload);
        return;
      }
    }
    this.removeGestureLine(line, "cancel");
  }

  /** @internal Pins all affected node geometry before the first gesture write. */
  beginGeometryInteraction(
    nodes: readonly NodeState[],
    owner: NodeState = nodes[0],
  ): void {
    if (!owner) return;
    this.#geometryGroups.set(owner, [...nodes]);
    for (const node of nodes)
      if (!this.#nodeStarts.has(node))
        this.#nodeStarts.set(node, node.captureGeometry());
    for (const line of this.connectedLines)
      if (
        !this.#lineStarts.has(line) &&
        (nodes.includes(line.start.parent) ||
          (line.target && nodes.includes(line.target.parent)))
      )
        this.#lineStarts.set(line, saveLineGeometry(line, this.#record(line)!));
  }

  /** @internal Reports one completed move/resize transaction at the graph boundary. */
  geometryCommitted(
    event: GeometryChangeEvent,
    owner: NodeState = event.nodes[0]?.node,
  ): void {
    if (owner) this.endGeometryInteraction(owner);
    this.#callbacks.onGeometryCommit?.(event);
  }

  /** @internal Releases one completed or aborted gesture while retaining other active checkpoints. */
  endGeometryInteraction(owner: NodeState): void {
    const ended = this.#geometryGroups.get(owner) ?? [];
    this.#geometryGroups.delete(owner);
    const retained = new Set([...this.#geometryGroups.values()].flat());
    const released = new Set(ended.filter((node) => !retained.has(node)));
    for (const node of this.#nodeStarts.keys()) {
      if (!retained.has(node)) this.#nodeStarts.delete(node);
    }
    for (const line of this.#lineStarts.keys()) {
      if (
        !retained.has(line.start.parent) &&
        (!line.target || !retained.has(line.target.parent))
      ) {
        this.#lineStarts.delete(line);
      } else if (
        released.has(line.start.parent) ||
        (line.target && released.has(line.target.parent))
      ) {
        this.#lineStarts.set(line, null);
      }
    }
  }

  /** Captures committed geometry while excluding transient gestures and runtime references. */
  captureGeometry(): GraphGeometrySnapshot {
    const nodes = this.#registry.nodes
      .filter((node) => node.queryReady)
      .map((node) =>
        Object.freeze({
          nodeId: node.nodeId,
          geometry: Object.freeze({
            ...(this.#nodeStarts.get(node) ?? node.captureGeometry()),
          }),
        }),
      );
    const lines: SavedLineGeometry[] = [];
    for (const line of this.#states.values()) {
      const gesture = this.#gestures.get(line);
      if (gesture) {
        if (gesture.geometry) lines.push(gesture.geometry);
        continue;
      }
      if (!this.#isCommittedLine(line)) continue;
      if (this.#lineStarts.has(line)) {
        const pinned = this.#lineStarts.get(line);
        if (pinned) lines.push(pinned);
        continue;
      }
      const record = this.#record(line);
      if (record) {
        const geometry = saveLineGeometry(line, record);
        if (geometry) lines.push(geometry);
      }
    }
    return Object.freeze({
      nodes: Object.freeze(nodes),
      lines: Object.freeze(lines),
    });
  }

  /** Stages a fully validated geometry checkpoint for this commit or restores it in a new commit. */
  restoreGeometry(snapshot: GraphGeometrySnapshot): void {
    const ids = new Set<string>();
    const nodes = snapshot.nodes.map(({ nodeId, geometry }) => {
      requireDomainId(nodeId, "geometry node");
      if (ids.has(nodeId))
        throw new Error("SnapLine geometry contains duplicate node IDs.");
      ids.add(nodeId);
      if (
        !Number.isFinite(geometry.x) ||
        !Number.isFinite(geometry.y) ||
        (geometry.width !== undefined &&
          (!Number.isFinite(geometry.width) || geometry.width < 0)) ||
        (geometry.height !== undefined &&
          (!Number.isFinite(geometry.height) || geometry.height < 0))
      )
        throw new Error(
          "SnapLine geometry positions and dimensions must be finite; dimensions must be nonnegative.",
        );
      return Object.freeze({
        nodeId,
        geometry: Object.freeze({ ...geometry }),
      });
    });
    const copy: GraphGeometrySnapshot = Object.freeze({
      nodes: Object.freeze(nodes),
      lines: Object.freeze([]),
    });
    if (this.#depth) this.#pendingRestore = copy;
    else
      this.commit(() => {
        this.#pendingRestore = copy;
      });
  }

  /** Applies every checkpoint entry only after the complete target declaration set is available. */
  #applyGeometry(snapshot: GraphGeometrySnapshot): void {
    const entries = snapshot.nodes.map((entry) => {
      const node = this.#registry.node(entry.nodeId);
      if (!node || !node.queryReady)
        throw new Error(
          `SnapLine geometry references unresolved node "${entry.nodeId}".`,
        );
      return { node, geometry: entry.geometry };
    });
    for (const [line] of [...this.#gestures]) line.start.cancelGraphGesture();
    for (const node of this.#registry.nodes) node.cancelGeometryInteraction();
    this.#nodeStarts.clear();
    this.#geometryGroups.clear();
    this.#lineStarts.clear();
    for (const { node, geometry } of entries) node.restoreGeometry(geometry);
    this.#registry.groups[0]?.refreshMembership(false);
  }

  /** Validates a render handler before internal topology is modified. */
  #require(name: "onLineInsert" | "onLineConnect" | "onLineRemove"): void {
    if (!this.#callbacks[name])
      throw new Error(
        `SnapLine requires callbacks.${name} for this operation.`,
      );
  }

  /** Invokes a named structural handler and rejects asynchronous acknowledgments. */
  #invoke<Name extends "onLineInsert" | "onLineConnect" | "onLineRemove">(
    name: Name,
    event: Parameters<NonNullable<NodeGraphCallbacks[Name]>>[0],
  ): void {
    this.#require(name);
    const callback = this.#callbacks[name] as (value: typeof event) => unknown;
    assertSynchronous(callback(event));
  }

  /** Removes a complete set once and verifies the framework released its declarations. */
  #removeRecords(
    records: readonly Readonly<LineRecord>[],
    reason: LineRemoveEvent["reason"],
  ): void {
    this.#require("onLineRemove");
    const unique = [
      ...new Map(records.map((record) => [record.id, record])).values(),
    ];
    for (const record of unique) {
      const state = this.#states.get(record.id);
      if (state) {
        this.#gestures.delete(state);
        this.#disposeLine(state);
      }
    }
    this.commit(() =>
      this.#invoke("onLineRemove", {
        graph: this,
        lines: Object.freeze(unique),
        reason,
      }),
    );
    if (unique.some((record) => this.#declarations.has(record.id)))
      throw new Error(
        "SnapLine onLineRemove did not synchronously release the requested Line declarations.",
      );
  }

  /** Returns the declaration as it existed before a gesture started. */
  #record(line: LineState): Readonly<LineRecord> | null {
    return (
      this.#gestures.get(line)?.previous ??
      this.#declarations.get(line.lineId)?.record ??
      null
    );
  }

  /** Publishes binding changes without any per-frame framework updates. */
  #publish(declaration: Declaration, state: LineState | null): void {
    if (declaration.state === state) return;
    declaration.state = state;
    for (const listener of [...declaration.listeners])
      if (declaration.listeners.has(listener)) listener(state);
  }

  /** Releases a represented line without structurally modifying framework DOM. */
  #disposeLine(line: LineState): void {
    if (!line.destroyed) line.start.detachGraphLine(line);
    this.#states.delete(line.lineId);
    this.#lineStarts.delete(line);
    this.#gestures.delete(line);
    line.destroy(false);
    const declaration = this.#declarations.get(line.lineId);
    if (declaration) this.#publish(declaration, null);
  }

  /** Activates scoped bookkeeping after the graph's ownership chain is ready. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    this.#closing = false;
    this.#registry.reconciler = this;
    const document = this.engine.containerElement?.ownerDocument;
    if (document) {
      const cancel = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || this.#gestures.size === 0) return;
        event.preventDefault();
        this.engine.runCallback(() => {
          for (const line of [...this.#gestures.keys()])
            line.start.cancelGraphGesture();
        }, "snapline.cancel");
      };
      document.addEventListener("keydown", cancel);
      this.ownHydrationCleanup(() =>
        document.removeEventListener("keydown", cancel),
      );
    }
    this.#registry.scheduleReconciliation();
    this.ownHydrationCleanup(() => {
      this.#registry.reconciler = null;
    });
  }

  /** Silence structural requests before any descendant starts deactivation. */
  protected override dehydrateResources(): void {
    this.#closing = true;
    for (const line of [...this.#states.values()]) this.#disposeLine(line);
    this.#gestures.clear();
    this.#nodeStarts.clear();
    this.#geometryGroups.clear();
    this.#lineStarts.clear();
    super.dehydrateResources();
  }

  /** Releases observers after terminal framework-owned DOM teardown. */
  protected override destroyResources(removeElement: boolean): void {
    for (const stop of [...this.#selectionSubscriptions]) stop();
    for (const declaration of this.#declarations.values())
      declaration.listeners.clear();
    this.#declarations.clear();
    super.destroyResources(removeElement);
  }
}
