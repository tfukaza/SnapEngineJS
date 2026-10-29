import type { ConnectorState } from "../connector";
import type { NodeState } from "../node";
import type { LineState } from "../line";
import type { GroupState, GroupMembershipResolver } from "../group";
import type {
  ConnectorId,
  LineId,
  NodeId,
  ReconciliationError,
} from "../types";

interface GraphBatch {
  end(): void;
}

/** Receives settled declaration changes from the graph-scoped registry. */
export interface GraphReconcilerLike {
  reconcile(): void;
}

// One explicit graph owns topology, interaction state, and identity indexes.
// Conflicting IDs remain unindexed with diagnostics.
export class GraphRegistry {
  readonly engine: unknown;
  #nodes = new Set<NodeState>();
  #nodeObservers = new Set<() => void>();
  #nodeNotificationPending = false;
  #selectionObservers = new Set<() => void>();
  #selectionNotificationPending = false;

  /** Observes settled selection changes without replacing node callbacks. */
  onSelectionChanged(callback: () => void): () => void {
    this.#selectionObservers.add(callback);
    return () => {
      this.#selectionObservers.delete(callback);
    };
  }

  /** Coalesces selection mutations until activation and teardown have completed. */
  notifySelectionChanged(): void {
    if (this.#selectionNotificationPending) return;
    this.#selectionNotificationPending = true;
    queueMicrotask(() => {
      this.#selectionNotificationPending = false;
      const engine = this.engine as NodeState["engine"];
      for (const callback of [...this.#selectionObservers]) {
        if (!engine.hydrated) return;
        if (this.#selectionObservers.has(callback))
          engine.runCallback(callback, "snapline.selection");
      }
    });
  }

  /** Observes completed live-node membership changes without exposing registry sets. */
  onNodesChanged(callback: () => void): () => void {
    this.#nodeObservers.add(callback);
    return () => {
      this.#nodeObservers.delete(callback);
    };
  }

  /** Defers delivery until activation, rollback, and group registration finish. */
  #notifyNodes(): void {
    if (this.#nodeNotificationPending) return;
    this.#nodeNotificationPending = true;
    queueMicrotask(() => {
      this.#nodeNotificationPending = false;
      const engine = this.engine as NodeState["engine"];
      for (const callback of [...this.#nodeObservers]) {
        if (!engine.hydrated) return;
        if (this.#nodeObservers.has(callback))
          engine.runCallback(callback, "snapline.nodes");
      }
    });
  }
  #connectors = new Set<ConnectorState>();
  #nodesById = new Map<NodeId, NodeState>();
  #connectorsById = new Map<ConnectorId, ConnectorState>();
  #linesById = new Map<LineId, LineState>();
  #lineObservers = new Set<() => void>();
  #lineNotificationPending = false;

  /** Observes structural and semantic line changes, coalesced after state mutations finish. */
  observeLines(callback: () => void): () => void {
    this.#lineObservers.add(callback);
    return () => {
      this.#lineObservers.delete(callback);
    };
  }

  /** Publishes completed line mutations without exposing partially constructed states. */
  notifyLines(): void {
    if (this.#lineNotificationPending) return;
    this.#lineNotificationPending = true;
    queueMicrotask(() => {
      this.#lineNotificationPending = false;
      for (const callback of this.#lineObservers) callback();
    });
  }

  #previewLines = new Set<LineState>();
  #duplicateErrors = new Map<object, ReconciliationError>();
  #reconciliationErrors: readonly ReconciliationError[] = [];

  // GraphController installs the owner used by gesture dispatch and scheduling.
  reconciler: GraphReconcilerLike | null = null;

  #reconciliationQueued = false;
  #batchDepth = 0;
  #batchDirty = false;

  /**
   * Coalescing, batch-aware reconciliation trigger: registrations, component
   * declaration changes, and completed render callbacks all funnel here. One microtask
   * pass per burst; open batches defer the pass to the outermost `end()`.
   */
  scheduleReconciliation(): void {
    if (this.#batchDepth > 0) {
      this.#batchDirty = true;
      return;
    }
    if (this.#reconciliationQueued) return;
    this.#reconciliationQueued = true;
    queueMicrotask(() => {
      if (!this.#reconciliationQueued) return; // flushed synchronously
      this.#reconciliationQueued = false;
      if (this.#batchDepth > 0) {
        this.#batchDirty = true;
        return;
      }
      const engine = this.engine as NodeState["engine"];
      if (engine.hydrated)
        engine.runCallback(
          () => this.reconciler?.reconcile(),
          "snapline.reconcile",
        );
    });
  }

  /** Run any pending (or batch-deferred) reconciliation synchronously. */
  flush(): void {
    this.#reconciliationQueued = false;
    this.#batchDirty = false;
    this.reconciler?.reconcile?.();
  }

  /**
   * Open a bulk boundary: no partial reconciliation runs until the outermost
   * `end()`, which schedules one final pass if anything went dirty. Batches
   * nest; `end()` is idempotent.
   */
  beginBatch(): GraphBatch {
    this.#batchDepth += 1;
    let closed = false;
    return {
      end: () => {
        if (closed) return;
        closed = true;
        this.#batchDepth -= 1;
        if (this.#batchDepth === 0 && this.#batchDirty) {
          this.#batchDirty = false;
          this.scheduleReconciliation();
        }
      },
    };
  }

  // Interaction owners mutate these engine-scoped collections in place.

  /** Currently-selected nodes (multi-select drag moves all of them). */
  readonly selection: NodeState[] = [];
  /** Live groups on this engine, in registration order. The type-only group
   * import keeps node.ts (which reads this) free of any group value import. */
  readonly groups: GroupState[] = [];
  /** The node mid-resize, so an unrelated pointerUp doesn't click-select. */
  resizingNode: NodeState | null = null;
  /** Direct parent group per node — settled geometric membership. */
  readonly parentGroups = new WeakMap<NodeState, GroupState>();
  /** Optional membership resolver overriding the smallest-eligible default. */
  membershipResolver: GroupMembershipResolver | null = null;
  /** Re-entrancy guard for group membership reconciliation. */
  reconcilingMembership = false;

  /** Creates an empty state and interaction registry for one engine. */
  constructor(engine: unknown) {
    this.engine = engine;
  }

  /** Registers a live node and indexes its domain ID with first-registration priority. */
  registerNode(node: NodeState): void {
    this.#nodes.add(node);
    this.#notifyNodes();
    this.#index(this.#nodesById, node.nodeId, node, { nodeId: node.nodeId });
  }

  /** Removes a node and promotes any waiting duplicate identity registration. */
  unregisterNode(node: NodeState): void {
    this.#nodes.delete(node);
    this.#notifyNodes();
    this.#unindex(
      this.#nodesById,
      node.nodeId,
      node,
      this.#nodes,
      (n) => n.nodeId,
    );
  }

  /** Registers an endpoint and schedules settlement of component declarations. */
  registerConnector(connector: ConnectorState): void {
    this.#connectors.add(connector);
    this.#index(this.#connectorsById, connector.connectorId, connector, {
      connectorId: connector.connectorId,
    });
    this.scheduleReconciliation();
  }

  /** Removes an endpoint and schedules convergence for records that become latent. */
  unregisterConnector(connector: ConnectorState): void {
    this.#connectors.delete(connector);
    this.#unindex(
      this.#connectorsById,
      connector.connectorId,
      connector,
      this.#connectors,
      (c) => c.connectorId,
    );
    // The graph checks missing endpoints after the complete component commit.
    this.scheduleReconciliation();
  }

  /** Every line starts life as a preview until it settles against a target. */
  registerLine(line: LineState): void {
    this.notifyLines();
    this.#previewLines.add(line);
  }

  /** A line gained a settled target: index it by its stable line ID. */
  settleLine(line: LineState): void {
    this.notifyLines();
    this.#previewLines.delete(line);
    this.#index(this.#linesById, line.lineId, line, { lineId: line.lineId });
  }

  /** A settled line lost its target (reconnect pickup): back to preview. */
  unsettleLine(line: LineState): void {
    this.notifyLines();
    if (this.#linesById.get(line.lineId) === line) {
      this.#linesById.delete(line.lineId);
    }
    this.#duplicateErrors.delete(line);
    this.#previewLines.add(line);
  }

  /** Removes a preview or settled line and promotes any waiting duplicate settled identity. */
  unregisterLine(line: LineState): void {
    this.notifyLines();
    this.#previewLines.delete(line);
    this.#duplicateErrors.delete(line);
    if (this.#linesById.get(line.lineId) !== line) return;
    this.#linesById.delete(line.lineId);
    // First-wins retry: promote a formerly duplicate settled line, if any.
    for (const [candidate, error] of this.#duplicateErrors) {
      if (error.code === "duplicate-id" && error.lineId === line.lineId) {
        this.#linesById.set(line.lineId, candidate as LineState);
        this.#duplicateErrors.delete(candidate);
        return;
      }
    }
  }

  // Live states in registration order. Always copies, never internal state.
  get nodes(): readonly NodeState[] {
    return [...this.#nodes];
  }

  get connectors(): readonly ConnectorState[] {
    return [...this.#connectors];
  }

  /** Settled lines only; previews are listed separately. */
  get lines(): readonly LineState[] {
    return [...this.#linesById.values()];
  }

  get previewLines(): readonly LineState[] {
    return [...this.#previewLines];
  }

  /** Returns the indexed node for a domain ID, or null when no state is mounted. */
  node(id: NodeId): NodeState | null {
    return this.#nodesById.get(id) ?? null;
  }

  /** Returns the indexed connector for a domain ID, or null when no endpoint is mounted. */
  connector(id: ConnectorId): ConnectorState | null {
    return this.#connectorsById.get(id) ?? null;
  }

  /** Returns the indexed settled line for a domain ID, excluding incomplete connections. */
  line(id: LineId): LineState | null {
    return this.#linesById.get(id) ?? null;
  }

  /** Copies current identity conflicts and derived declaration errors. */
  diagnostics(): readonly ReconciliationError[] {
    return [...this.#duplicateErrors.values(), ...this.#reconciliationErrors];
  }

  /** @internal Reconciler-only: replace the derived per-pass error set.
   * Returns whether the contents changed (shallow, order-insensitive on the
   * code+id triple). */
  setReconciliationErrors(errors: readonly ReconciliationError[]): boolean {
    const key = (error: ReconciliationError) =>
      `${error.code}|${error.lineId ?? ""}|${error.connectorId ?? ""}|${error.nodeId ?? ""}`;
    const previous = this.#reconciliationErrors.map(key).sort();
    const next = errors.map(key).sort();
    this.#reconciliationErrors = [...errors];
    return (
      previous.length !== next.length ||
      previous.some((entry, index) => entry !== next[index])
    );
  }

  /** Preserves the first live identity owner and records later conflicting registrations. */
  #index<T extends object>(
    map: Map<string, T>,
    id: string,
    item: T,
    ref: Pick<ReconciliationError, "nodeId" | "connectorId" | "lineId">,
  ): void {
    const existing = map.get(id);
    if (existing === undefined) {
      map.set(id, item);
      return;
    }
    if (existing === item) return;
    this.#duplicateErrors.set(item, {
      code: "duplicate-id",
      ...ref,
      message: `SnapLine: duplicate id "${id}" — the first registration keeps the index entry; this state stays unindexed until the conflict resolves.`,
    });
  }

  /** Removes an identity owner and promotes the next live registration with that ID. */
  #unindex<T extends object>(
    map: Map<string, T>,
    id: string,
    item: T,
    live: Set<T>,
    idOf: (item: T) => string,
  ): void {
    this.#duplicateErrors.delete(item);
    if (map.get(id) !== item) return;
    map.delete(id);
    // First-wins retry: if a formerly duplicate live state carries this id,
    // it takes over the index entry and its diagnostic clears.
    for (const candidate of live) {
      if (candidate !== item && idOf(candidate) === id) {
        map.set(id, candidate);
        this.#duplicateErrors.delete(candidate);
        return;
      }
    }
  }
}
