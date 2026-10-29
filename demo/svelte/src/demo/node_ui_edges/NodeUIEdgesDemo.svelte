<script lang="ts">
  import { untrack } from "svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { NodeGraph, Select } from "@snap-engine/snapline/svelte";
  import { applyLineConnect, applyLineRemove, GraphController, NodeState, LineState } from "@snap-engine/snapline";
  import type {
    NodeGraphCallbacks,
    LineRecord,
  } from "@snap-engine/snapline";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import EdgeNode from "./EdgeNode.svelte";
  import LineLabel from "./LineLabel.svelte";
  import AppLine from "./AppLine.svelte";

  // Application records own topology; keyed Line components declare their connections.
  let lines = $state.raw<readonly LineRecord[]>([]);
  let engine = $state<CoreEngine | null>(null);
  // An overlay library discovers lines through the read-only query facade
  // rather than holding records. Connected states appear one reconciliation
  // pass after the document changes, hence the microtask.
  let lineStates = $state<LineState[]>([]);

  // Application actions update their own records; mounted Lines declare them to SnapLine.
  function commit(next: readonly LineRecord[]): void {
    const graph = engine?.query.get(GraphController);
    historyGrouping = true;
    try { if (graph) graph.commit(() => { lines = next; }); else lines = next; }
    finally { historyGrouping = false; }
    checkpoint();
  }
  let connectIntents = $state(0);
  let disconnectIntents = $state(0);
  let intentLog = $state<string[]>([]);
  let rejectConnects = $state(false);
  let showNodeC = $state(true);

  function label(record: { fromConnectorId: string; toConnectorId: string | null }) {
    const node = (connectorId: string) => connectorId.split(":")[0];
    return `${node(record.fromConnectorId)}->${node(record.toConnectorId ?? "?")}`;
  }

  type Checkpoint = { document: { lines: readonly LineRecord[]; showNodeC: boolean }; geometry: import("@snap-engine/snapline").GraphGeometrySnapshot };
  let historyEntries: Checkpoint[] = [];
  let historyIndex = $state(-1);
  let historyGrouping = false;

  /** Records only completed application topology and engine geometry. */
  function checkpoint(): void {
    const graph = engine?.query.get(GraphController);
    if (!graph || historyGrouping) return;
    const document = structuredClone({ lines: lines.filter(line => line.toConnectorId !== null), showNodeC });
    historyEntries = [...historyEntries.slice(0, historyIndex + 1), { document, geometry: graph.captureGeometry() }];
    historyIndex = historyEntries.length - 1;
  }

  /** Restores application records and queued geometry as one synchronous projection. */
  function restoreHistory(delta: number): void {
    const entry = historyEntries[historyIndex + delta];
    const graph = engine?.query.get(GraphController);
    if (!entry || !graph) return;
    historyGrouping = true;
    try {
      graph.commit(() => {
        lines = structuredClone(entry.document.lines);
        showNodeC = entry.document.showNodeC;
        graph.restoreGeometry(entry.geometry);
      });
      historyIndex += delta;
    } finally { historyGrouping = false; }
  }

  /** Includes component removal and its incident-line requests in one history action. */
  function toggleNodeC(): void {
    const graph = engine?.query.get(GraphController);
    historyGrouping = true;
    try { if (graph) graph.commit(() => { showNodeC = !showNodeC; }); else showNodeC = !showNodeC; }
    finally { historyGrouping = false; }
    checkpoint();
  }

  $effect(() => {
    if (!engine) return;
    return untrack(() => engine!.query.subscribe(GraphController, () => { if (historyIndex < 0) checkpoint(); }));
  });

  const callbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onGeometryCommit: checkpoint,
    canConnect: () => !rejectConnects,
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null, payload: { kind: "execution" } }]; },
    onLineConnect: event => {
      const next = label(event.nextEndpoints);
      const description = event.displacedLines.length
        ? `replace:-${event.displacedLines.map(label).join(",")}+${next}`
        : `${event.previousEndpoints ? "reconnect" : "connect"}:${next}`;
      intentLog = [...intentLog, description];
      if (!event.previousEndpoints) connectIntents++;
      lines = applyLineConnect(lines, event);
      checkpoint();
    },
    onLineRemove: event => {
      const committed = event.lines.filter(line => line.toConnectorId !== null);
      if (committed.length) { disconnectIntents++; intentLog = [...intentLog, `disconnect:${committed.map(label).join(",")}`]; }
      lines = applyLineRemove(lines, event);
      if (committed.length) checkpoint();
    },
  };

  function addDocLine(record: LineRecord): void {
    if (lines.some((existing) => existing.id === record.id)) return;
    // Single-capacity inputs replace at the document level. This is the app's
    // own policy, not a request being applied, so it goes through commit().
    commit([
      ...lines.filter(
        (existing) => existing.toConnectorId !== record.toConnectorId,
      ),
      record,
    ]);
  }

  /** Replaces only presentation data, retaining each connection's identity. */
  function setLineKind(kind: "execution" | "data"): void {
    commit(lines.map((line) => ({ ...line, payload: { kind } })));
  }

  $effect(() => {
    void lines;
    queueMicrotask(() => {
      if (engine) lineStates = engine.query.all(LineState).filter(line => line.phase === "connected");
    });
  });

  $effect(() => {
    if (!engine) return;
    const currentEngine = engine;
    const target = window as unknown as { __snaplineTest?: unknown };
    target.__snaplineTest = {
      nodeRuntimeId: (element: Element) => currentEngine.query.all(NodeState).find(node => node.element === element)?.id,
      lineRuntimeId: (id: string) => currentEngine.query.all(LineState).find(line => line.lineId === id)?.id,
    };
    return () => { delete target.__snaplineTest; };
  });
  // Test hook: lets the e2e mutate the document mid-drag without a second
  // pointer interaction breaking the gesture.
  $effect(() => {
    (window as unknown as { __addTestEdge?: () => void }).__addTestEdge = () =>
      addDocLine({
        id: "doc-a-c",
        fromConnectorId: "a:output",
        toConnectorId: "c:input",
      });
    return () => {
      delete (window as unknown as { __addTestEdge?: () => void }).__addTestEdge;
    };
  });
</script>

<div class="edges-toolbar">
  <button
    data-testid="add-edge"
    onclick={() =>
      addDocLine({
        id: "doc-a-c",
        fromConnectorId: "a:output",
        toConnectorId: "c:input",
        payload: { kind: "execution" },
      })}
  >Add A→C</button>
  <button onclick={() => setLineKind("execution")}>Execution lines</button>
  <button onclick={() => setLineKind("data")}>Data lines</button>
  <button
    data-testid="remove-edge"
    onclick={() => commit(lines.slice(0, -1))}
  >Remove last</button>
  <button data-testid="reset-doc" onclick={() => commit([])}>Reset</button>
  <button
    data-testid="reject-connects"
    aria-pressed={rejectConnects}
    onclick={() => (rejectConnects = !rejectConnects)}
  >Reject: {rejectConnects ? "on" : "off"}</button>
  <button
    data-testid="show-node-c"
    aria-pressed={showNodeC}
    onclick={toggleNodeC}
  >Node C: {showNodeC ? "on" : "off"}</button>
  <button onclick={() => restoreHistory(-1)} disabled={historyIndex <= 0}>Undo</button>
  <button onclick={() => restoreHistory(1)} disabled={historyIndex + 1 >= historyEntries.length}>Redo</button>
  <button onclick={checkpoint}>Save checkpoint</button>
  <output data-testid="history-position">{historyIndex}</output>
  <span data-testid="connect-intents">{connectIntents}</span>
  <span data-testid="disconnect-intents">{disconnectIntents}</span>
  <span data-testid="edge-count">{lines.length}</span>
  <span data-testid="intent-log">{intentLog.join("|")}</span>
</div>

<Engine bind:engine id="node-ui-edges-canvas">
  <NodeGraph {callbacks}>
  <div id="node-ui-edges">
    <div id="sl-background"></div>
    <Select />
    {#each lineStates as lineState (lineState.lineId)}
      <LineLabel line={lineState} />
    {/each}
    {#each lines as line (line.id)}<AppLine {line} />{/each}
    <EdgeNode nodeId="a" title="Node A" x={120} y={120} />
    <EdgeNode
      nodeId="b"
      title="Node B"
      x={440}
      y={170}
      maxIncoming={1}
      canResize
    />
    {#if showNodeC}
      <EdgeNode nodeId="c" title="Node C" x={280} y={380} />
    {/if}

  </div>
  </NodeGraph>
</Engine>

<style>
  .edges-toolbar {
    position: absolute;
    top: 4px;
    left: 4px;
    z-index: 10;
    display: flex;
    gap: 8px;
    align-items: center;
    background: rgba(255, 255, 255, 0.9);
    padding: 4px 8px;
  }
  #node-ui-edges {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  :global(.node) {
    pointer-events: auto;
  }
  #sl-background {
    position: absolute;
    inset: 0;
    pointer-events: auto;
  }
</style>
