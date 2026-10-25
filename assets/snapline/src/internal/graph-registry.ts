import type { ConnectorMirror } from "../connector";
import type { NodeMirror } from "../node";
import type { LineMirror } from "../line";
import type { GroupNodeMirror, GroupMembershipResolver } from "../group";
import type {
  ConnectorId,
  GraphBatch,
  LineChangeRequest,
  LineId,
  NodeId,
  ReconciliationError,
} from "../types";

// The structural contract keeps registry consumers independent of reconciler value imports.
export interface GraphReconcilerLike {
  /** Run one reconciliation pass against the latest canonical state. Invoked
   * by the registry's coalescing, batch-aware scheduler. */
  reconcile?(): void;
  /** Forward a gesture's atomic proposal to the application. Present only on
   * the controlled bridge; its presence routes gesture drops. */
  dispatchLineChangeRequest?(request: LineChangeRequest): void;
}

/** Mint a domain ID for a mirror created without an application-supplied id. */
export function mintDomainId(
  kind: "node" | "connector" | "line",
  global: { createId(): string },
): string {
  return `${kind}-${global.createId()}`;
}

// Engine-scoped live mirrors, interaction state, and first-registration identity indexes.
// getGraphRegistry creates this lazily; conflicting IDs remain unindexed with diagnostics.
export class GraphRegistry {
  readonly engine: unknown;
  #nodes = new Set<NodeMirror>();
  #connectors = new Set<ConnectorMirror>();
  #nodesById = new Map<NodeId, NodeMirror>();
  #connectorsById = new Map<ConnectorId, ConnectorMirror>();
  #linesById = new Map<LineId, LineMirror>();
  #lineObservers = new Set<() => void>();
  #lineNotificationPending = false;

  /** Observes structural and semantic line changes, coalesced after mirror mutations finish. */
  observeLines(callback: () => void): () => void {
    this.#lineObservers.add(callback);
    return () => {
      this.#lineObservers.delete(callback);
    };
  }

  /** Publishes completed line mutations without exposing partially constructed mirrors. */
  notifyLines(): void {
    if (this.#lineNotificationPending) return;
    this.#lineNotificationPending = true;
    queueMicrotask(() => {
      this.#lineNotificationPending = false;
      for (const callback of this.#lineObservers) callback();
    });
  }

  #previewLines = new Set<LineMirror>();
  #duplicateErrors = new Map<object, ReconciliationError>();
  #reconciliationErrors: readonly ReconciliationError[] = [];

  // attachControlledGraph installs the owner used by gesture dispatch and scheduling.
  reconciler: GraphReconcilerLike | null = null;

  #reconciliationQueued = false;
  #batchDepth = 0;
  #batchDirty = false;

  /**
   * Coalescing, batch-aware reconciliation trigger: registrations, canonical
   * snapshot changes, and dispatched requests all funnel here. One microtask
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
      this.reconciler?.reconcile?.();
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

  /** Scoped batch — exception-safe by construction. */
  async runBatch<T>(fn: () => T | Promise<T>): Promise<T> {
    const batch = this.beginBatch();
    try {
      return await fn();
    } finally {
      batch.end();
    }
  }

  // Interaction owners mutate these engine-scoped collections in place.

  /** Currently-selected nodes (multi-select drag moves all of them). */
  readonly selection: NodeMirror[] = [];
  /** Live groups on this engine, in registration order. The type-only group
   * import keeps node.ts (which reads this) free of any group value import. */
  readonly groups: GroupNodeMirror[] = [];
  /** The node mid-resize, so an unrelated pointerUp doesn't click-select. */
  resizingNode: NodeMirror | null = null;
  /** Direct parent group per node — settled geometric membership. */
  readonly parentGroups = new WeakMap<NodeMirror, GroupNodeMirror>();
  /** Optional membership resolver overriding the smallest-eligible default. */
  membershipResolver: GroupMembershipResolver | null = null;
  /** Re-entrancy guard for group membership reconciliation. */
  reconcilingMembership = false;

  /** Creates an empty mirror and interaction registry for one engine. */
  constructor(engine: unknown) {
    this.engine = engine;
  }

  /** Registers a live node and indexes its domain ID with first-registration priority. */
  registerNode(node: NodeMirror): void {
    this.#nodes.add(node);
    this.#index(this.#nodesById, node.nodeId, node, { nodeId: node.nodeId });
  }

  /** Removes a node and promotes any waiting duplicate identity registration. */
  unregisterNode(node: NodeMirror): void {
    this.#nodes.delete(node);
    this.#unindex(
      this.#nodesById,
      node.nodeId,
      node,
      this.#nodes,
      (n) => n.nodeId,
    );
  }

  /** Registers an endpoint and schedules convergence for previously latent canonical lines. */
  registerConnector(connector: ConnectorMirror): void {
    this.#connectors.add(connector);
    this.#index(this.#connectorsById, connector.connectorId, connector, {
      connectorId: connector.connectorId,
    });
    this.scheduleReconciliation();
  }

  /** Removes an endpoint and schedules convergence for records that become latent. */
  unregisterConnector(connector: ConnectorMirror): void {
    this.#connectors.delete(connector);
    this.#unindex(
      this.#connectorsById,
      connector.connectorId,
      connector,
      this.#connectors,
      (c) => c.connectorId,
    );
    // A departed endpoint can make canonical lines latent; let the reconciler
    // converge (idempotent — teardown already removed the mirror's lines).
    this.scheduleReconciliation();
  }

  /** Every line starts life as a preview until it settles against a target. */
  registerLine(line: LineMirror): void {
    this.notifyLines();
    this.#previewLines.add(line);
  }

  /** A line gained a settled target: index it by its stable line ID. */
  settleLine(line: LineMirror): void {
    this.notifyLines();
    this.#previewLines.delete(line);
    this.#index(this.#linesById, line.lineId, line, { lineId: line.lineId });
  }

  /** A settled line lost its target (reconnect pickup): back to preview. */
  unsettleLine(line: LineMirror): void {
    this.notifyLines();
    if (this.#linesById.get(line.lineId) === line) {
      this.#linesById.delete(line.lineId);
    }
    this.#duplicateErrors.delete(line);
    this.#previewLines.add(line);
  }

  /** Removes a preview or settled line and promotes any waiting duplicate settled identity. */
  unregisterLine(line: LineMirror): void {
    this.notifyLines();
    this.#previewLines.delete(line);
    this.#duplicateErrors.delete(line);
    if (this.#linesById.get(line.lineId) !== line) return;
    this.#linesById.delete(line.lineId);
    // First-wins retry: promote a formerly duplicate settled line, if any.
    for (const [candidate, error] of this.#duplicateErrors) {
      if (error.code === "duplicate-id" && error.lineId === line.lineId) {
        this.#linesById.set(line.lineId, candidate as LineMirror);
        this.#duplicateErrors.delete(candidate);
        return;
      }
    }
  }

  // Live mirrors in registration order. Always copies, never internal state.
  get nodes(): readonly NodeMirror[] {
    return [...this.#nodes];
  }

  get connectors(): readonly ConnectorMirror[] {
    return [...this.#connectors];
  }

  /** Settled lines only; previews are listed separately. */
  get lines(): readonly LineMirror[] {
    return [...this.#linesById.values()];
  }

  get previewLines(): readonly LineMirror[] {
    return [...this.#previewLines];
  }

  /** Returns the indexed node for a domain ID, or null when no mirror is mounted. */
  node(id: NodeId): NodeMirror | null {
    return this.#nodesById.get(id) ?? null;
  }

  /** Returns the indexed connector for a domain ID, or null when no endpoint is mounted. */
  connector(id: ConnectorId): ConnectorMirror | null {
    return this.#connectorsById.get(id) ?? null;
  }

  /** Returns the indexed settled line for a canonical ID, excluding previews. */
  line(id: LineId): LineMirror | null {
    return this.#linesById.get(id) ?? null;
  }

  /** Copies current identity conflicts and derived canonical-record errors. */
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
      message: `SnapLine: duplicate id "${id}" — the first registration keeps the index entry; this mirror stays unindexed until the conflict resolves.`,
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
    // First-wins retry: if a formerly duplicate live mirror carries this id,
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
