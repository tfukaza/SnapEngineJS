import type { LineMirror } from "../line";
import type {
  CanonicalGraphSnapshot,
  ControlledGraphCallbacks,
  LineChangeRequest,
  LineId,
  LineRecord,
  ReconciliationError,
} from "../types";
import type { GraphRegistry } from "./graph-registry";

/**
 * Projects canonical records onto engine-owned line mirrors without changing
 * application data. Missing endpoints remain latent; refused records produce
 * diagnostics and are retried when the graph changes.
 */
export class LineReconciler {
  #registry: GraphRegistry;
  #callbacks: ControlledGraphCallbacks;
  #snapshot: CanonicalGraphSnapshot = { lines: [] };
  #reconciling = false;
  #disposed = false;

  /** Connects canonical line ownership to one engine's mirror registry. */
  constructor(registry: GraphRegistry, callbacks: ControlledGraphCallbacks) {
    this.#registry = registry;
    this.#callbacks = callbacks;
  }

  /** Replaces the cached application snapshot and schedules a coalesced pass. */
  setCanonicalGraph(snapshot: CanonicalGraphSnapshot): void {
    this.#snapshot = snapshot;
    this.#registry.scheduleReconciliation();
  }

  /** Stops future reconciliation and releases this bridge's registry slot. */
  dispose(): void {
    this.#disposed = true;
    if (this.#registry.reconciler === this) this.#registry.reconciler = null;
  }

  /**
   * Asks the application to decide an atomic gesture proposal, then adopts its
   * returned line list. Returning the existing list rejects the proposal.
   */
  dispatchLineChangeRequest(request: LineChangeRequest): void {
    const lines = this.#callbacks.onLineChangeRequest(request);
    this.setCanonicalGraph({ lines });
  }

  /**
   * Converges settled and staged mirrors onto the current snapshot. Reentrant
   * passes are ignored; application callbacks receive changed diagnostics only
   * after the pass has released its reentrancy guard.
   */
  reconcile(): void {
    if (this.#reconciling || this.#disposed) return;
    this.#reconciling = true;
    const errors: ReconciliationError[] = [];

    try {
      const recordsById = this.#indexCanonicalRecords(errors);
      this.#pruneSettledLines(recordsById);
      const previewsById = new Map<LineId, LineMirror>();
      for (const preview of this.#registry.previewLines) {
        previewsById.set(preview.lineId, preview);
      }
      for (const record of recordsById.values()) {
        this.#convergeRecord(record, previewsById.get(record.id), errors);
      }
      this.#discardDeclinedPreviews(recordsById);
    } finally {
      this.#reconciling = false;
    }

    if (this.#registry.setReconciliationErrors(errors)) {
      this.#callbacks.onDiagnosticsChanged?.(this.#registry.diagnostics());
    }
  }

  /** Keeps the first canonical record for each ID and reports every duplicate. */
  #indexCanonicalRecords(
    errors: ReconciliationError[],
  ): Map<LineId, LineRecord> {
    const recordsById = new Map<LineId, LineRecord>();
    for (const record of this.#snapshot.lines) {
      if (recordsById.has(record.id)) {
        errors.push({
          code: "duplicate-id",
          lineId: record.id,
          message: `SnapLine: canonical snapshot contains line id "${record.id}" more than once; the first record wins.`,
        });
        continue;
      }
      recordsById.set(record.id, record);
    }
    return recordsById;
  }

  /**
   * Removes obsolete settled mirrors. A changed source also requires recreation
   * because a line's source connector is fixed at construction.
   */
  #pruneSettledLines(recordsById: ReadonlyMap<LineId, LineRecord>): void {
    for (const line of this.#registry.lines) {
      const record = recordsById.get(line.lineId);
      if (!record || line.start.connectorId !== record.fromConnectorId) {
        line.start.deleteLine(line, "programmatic");
      }
    }
  }

  /**
   * Preserves a settled mirror, settles an adopted preview, or creates a new
   * mirror for one record. Endpoint absence leaves the record latent.
   */
  #convergeRecord(
    record: LineRecord,
    preview: LineMirror | undefined,
    errors: ReconciliationError[],
  ): void {
    const existing = this.#registry.line(record.id);
    if (existing) {
      if (existing.target?.connectorId === record.toConnectorId) {
        existing.setPayload(record.payload);
        return;
      }
      const target = this.#registry.connector(record.toConnectorId);
      if (!target) {
        existing.start.deleteLine(existing, "programmatic");
        return;
      }
      const admission = existing.start.retargetSettledLineFromRecord(
        existing,
        target,
      );
      if (admission !== true) {
        existing.start.deleteLine(existing, "programmatic");
        errors.push(this.#ruleError(admission, record));
      }
      return;
    }

    if (preview) {
      if (preview.phase !== "staged") return;
      const target = this.#registry.connector(record.toConnectorId);
      if (preview.start.connectorId === record.fromConnectorId && target) {
        const admission = preview.start.settleStagedLineFromRecord(
          preview,
          target,
        );
        if (admission !== true) {
          preview.start.discardStagedLine(preview);
          errors.push(this.#ruleError(admission, record));
        } else {
          preview.setPayload(record.payload);
        }
        return;
      }
      // A normalized record that changes the staged shape needs a new mirror.
      preview.start.discardStagedLine(preview);
    }

    const source = this.#registry.connector(record.fromConnectorId);
    const target = this.#registry.connector(record.toConnectorId);
    if (!source || !target) return;

    const admission = source.createSettledLineFromRecord(target, record);
    if (typeof admission === "string") {
      errors.push(this.#ruleError(admission, record));
    }
  }

  /** Discards staged proposals whose IDs the canonical owner did not adopt. */
  #discardDeclinedPreviews(recordsById: ReadonlyMap<LineId, LineRecord>): void {
    for (const line of this.#registry.previewLines) {
      if (line.phase === "staged" && !recordsById.has(line.lineId)) {
        line.start.discardStagedLine(line);
      }
    }
  }

  /** Describes a refused record while preserving it in canonical application data. */
  #ruleError(
    code: "capacity-exceeded" | "connection-rejected",
    record: LineRecord,
  ): ReconciliationError {
    if (code === "capacity-exceeded") {
      return {
        code,
        lineId: record.id,
        connectorId: record.toConnectorId,
        message: `SnapLine: canonical line "${record.id}" exceeds a connector's capacity; the record is preserved but unrepresented.`,
      };
    }
    return {
      code,
      lineId: record.id,
      connectorId: undefined,
      message: `SnapLine: canonical line "${record.id}" was refused by connector rules; the record is preserved but unrepresented.`,
    };
  }
}
