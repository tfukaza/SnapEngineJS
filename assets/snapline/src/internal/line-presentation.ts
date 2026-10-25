import type { Engine } from "@snap-engine/core";
import { attachControlledGraph } from "../controlled-graph";
import {
  savedLineSnapshot,
  type LineRenderEntry,
  type SavedLineGeometry,
} from "../line-presentation";
import type {
  CanonicalGraphSnapshot,
  ControlledGraphCallbacks,
  ControlledGraphHandle,
} from "../types";
import { getGraphRegistry } from "./shared-data";

/** Projects one canonical document and its live mirrors into a single keyed line layer. */
export class LinePresentation {
  #snapshot: CanonicalGraphSnapshot;
  #saved: readonly SavedLineGeometry[];
  #liveIds = new Set<string>();
  #entries: readonly LineRenderEntry[] = [];
  #listeners = new Set<() => void>();
  #engine: Engine | null = null;
  #handle: ControlledGraphHandle | null = null;

  constructor(
    snapshot: CanonicalGraphSnapshot,
    saved: readonly SavedLineGeometry[],
  ) {
    this.#snapshot = snapshot;
    this.#saved = saved;
    this.#refresh();
  }

  get entries(): readonly LineRenderEntry[] {
    return this.#entries;
  }

  /** Subscribes to structural presentation changes, never per-frame geometry. */
  subscribe = (callback: () => void): (() => void) => {
    this.#listeners.add(callback);
    return () => {
      this.#listeners.delete(callback);
    };
  };

  /** Buffers document replacement before activation and forwards it after attachment. */
  setCanonicalGraph(snapshot: CanonicalGraphSnapshot): void {
    this.#snapshot = snapshot;
    this.#handle?.setCanonicalGraph(snapshot);
    this.#refresh();
  }

  /** Attaches the browser bridge and adopts gesture decisions in the same document projection. */
  attach(engine: Engine, callbacks: ControlledGraphCallbacks): () => void {
    this.#engine = engine;
    this.#handle = attachControlledGraph(engine, {
      ...callbacks,
      onLineChangeRequest: (request) => {
        const lines = callbacks.onLineChangeRequest(request);
        this.#snapshot = { lines };
        this.#refresh();
        return lines;
      },
    });
    const unsubscribe = getGraphRegistry(engine).observeLines(() =>
      this.#refresh(),
    );
    this.#handle.setCanonicalGraph(this.#snapshot);
    this.#refresh();
    return () => {
      unsubscribe();
      this.#handle?.dispose();
      this.#handle = null;
      this.#engine = null;
    };
  }

  /** Flushes pending browser reconciliation when attached. */
  flush(): void {
    this.#handle?.flush();
  }

  /** Merges by domain ID so a saved path gains its live mirror without replacing its SVG. */
  #refresh(): void {
    const entries = new Map<string, LineRenderEntry>();
    for (const record of this.#snapshot.lines) {
      if (entries.has(record.id)) continue;
      const saved = this.#saved.find(
        (value) =>
          value.lineId === record.id &&
          value.fromConnectorId === record.fromConnectorId &&
          value.toConnectorId === record.toConnectorId,
      );
      entries.set(record.id, {
        ...record,
        initialGeometry:
          saved && !this.#liveIds.has(record.id)
            ? savedLineSnapshot(saved)
            : null,
        mirror: null,
      });
    }
    if (this.#engine) {
      const registry = getGraphRegistry(this.#engine);
      for (const mirror of [...registry.lines, ...registry.previewLines]) {
        const canonical = entries.get(mirror.lineId);
        if (canonical?.initialGeometry) this.#liveIds.add(mirror.lineId);
        entries.set(mirror.lineId, {
          id: mirror.lineId,
          fromConnectorId: mirror.start.connectorId,
          toConnectorId: mirror.target?.connectorId ?? null,
          payload: canonical ? canonical.payload : mirror.payload,
          initialGeometry: canonical?.initialGeometry ?? null,
          mirror,
        });
      }
    }
    this.#entries = [...entries.values()].filter(
      (entry) => entry.initialGeometry !== null || entry.mirror !== null,
    );
    for (const callback of this.#listeners) callback();
  }
}
