<script lang="ts">
  import { applyLineRemove, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { setContext, tick, untrack } from "svelte";
  import { pointerPositionFromScreen, type Engine } from "@snap-engine/core";
  import { Placement } from "@snap-engine/snapline/svelte";
  import { applyLineConnect, GraphController, PlacementController, type GeometryChangeEvent,  type LineRecord } from "@snap-engine/snapline";
  import GraphViewport from "./GraphViewport.svelte";
  import GraphLine from "./GraphLine.svelte";
  import DiagramNode, { type DiagramBox } from "./DiagramNode.svelte";
  import { boundary } from "./graph";

  const palette = [{ kind: "client", label: "Client" }, { kind: "api", label: "API" }, { kind: "cache", label: "Redis DB" }, { kind: "database", label: "Database" }] as const;
  type PaletteItem = typeof palette[number];
  const initialNodes: DiagramBox[] = [
    { id: "client", kind: "client", label: "Client", x: -215, y: -105, width: 132, height: 80 },
    { id: "api", kind: "api", label: "API", x: -15, y: -105, width: 132, height: 80 },
    { id: "cache", kind: "cache", label: "Redis DB", x: -110, y: 65, width: 132, height: 80 },
    { id: "database", kind: "database", label: "Database", x: 110, y: 65, width: 132, height: 80 },
  ];
  const initialLines: (LineRecord & { toConnectorId: string })[] = [
    { id: "client-api", fromConnectorId: "client:border", toConnectorId: "api:border", payload: { label: "request" } },
    { id: "api-cache", fromConnectorId: "api:border", toConnectorId: "cache:border", payload: { label: "cache" } },
    { id: "api-database", fromConnectorId: "api:border", toConnectorId: "database:border", payload: { label: "query" } },
  ];
  const initialGeometry = initialLines.map((line) => {
    const source = initialNodes.find((node) => `${node.id}:border` === line.fromConnectorId)!;
    const target = initialNodes.find((node) => `${node.id}:border` === line.toConnectorId)!;
    return { lineId: line.id, fromConnectorId: line.fromConnectorId, toConnectorId: line.toConnectorId, start: boundary(source, { x: target.x + target.width / 2, y: target.y + target.height / 2 }), end: boundary(target, { x: source.x + source.width / 2, y: source.y + source.height / 2 }) };
  });
  let nodes = $state<DiagramBox[]>(initialNodes.map((node) => ({ ...node })));
  let lines = $state.raw<readonly LineRecord[]>(initialLines.map((line) => ({ ...line })));
  let selected = $state<{ kind: "node" | "edge"; id: string } | null>(null);
  let engine = $state<Engine | null>(null);
  let armed = $state<string | null>(null);
  let compact = $state(false);
  let nextId = 1;
  let stage: HTMLElement;
  let viewport = $state<GraphViewport>();
  const selectedNode = $derived(selected?.kind === "node" ? nodes.find((node) => node.id === selected?.id) : null);
  const selectedEdge = $derived(selected?.kind === "edge" ? lines.find((line) => line.id === selected?.id) : null);
  const placementConfig: import("@snap-engine/snapline").PlacementConfig<PaletteItem> = {
    screenToWorld: ({ x, y }) => engine?.camera ? pointerPositionFromScreen(engine.camera, x, y) : null,
    callbacks: {
      canPlace: ({ screen, originalEvent }) => {
        const target = originalEvent?.target;
        if (target instanceof Element && target.closest("button, input, select, textarea, .view-controls")) return false;
        const rect = engine?.containerElement?.getBoundingClientRect();
        return !!rect && screen.x >= rect.left && screen.x <= rect.right && screen.y >= rect.top && screen.y <= rect.bottom;
      },
      onCommit: ({ payload, position }) => {
        const id = `placed-${nextId++}`;
        nodes = [...nodes, { id, kind: payload.kind, label: payload.label, ...position, width: 132, height: 80 }];
        selected = { kind: "node", id };
        stage?.focus({ preventScroll: true });
      },
      onChange: (snapshot) => { armed = snapshot.active ? snapshot.payload?.kind ?? null : null; },
    },
  };

  setContext("snapline-showcase-diagram", {
    select: (id: string) => { selected = { kind: "edge", id }; },
    label: edgeLabel,
    selected: (id: string) => selected?.kind === "edge" && selected.id === id,
  });

  $effect(() => {
    void compact;
    untrack(() => { nodes = freshLayout(); });
    void tick().then(() => viewport?.fit());
  });

  /** Keeps the document intact while rearranging its seed nodes at a viewport breakpoint. */
  function freshLayout(): DiagramBox[] {
    const positions = [[-140, -125], [20, -125], [-140, 45], [20, 45]];
    return nodes.map((node) => {
      const index = initialNodes.findIndex((seed) => seed.id === node.id);
      if (index < 0) return node;
      const seed = initialNodes[index];
      return { ...node, x: compact ? positions[index][0] : seed.x, y: compact ? positions[index][1] : seed.y };
    });
  }

  /** Reads labels from the application-owned wire document. */
  function edgeLabel(id: string): string {
    const payload = lines.find((line) => line.id === id)?.payload;
    if (!payload || typeof payload !== "object" || !("label" in payload)) return "";
    return typeof payload.label === "string" ? payload.label : "";
  }


  /** Publishes toolbar edits explicitly to the retained graph presentation. */
  function commit(next: LineRecord[]): void {
    lines = next;
  }

  /** Keeps fitted document bounds synchronized with node drags. */
  function remember(event: GeometryChangeEvent): void {
    nodes = nodes.map((node) => {
      const moved = event.nodes.find((entry) => entry.node.nodeId === node.id);
      return moved ? { ...node, x: moved.x, y: moved.y } : node;
    });
  }

  /** Arms a preview without adding a node until canvas placement. */
  function arm(item: PaletteItem, event: MouseEvent): void {
    if (armed === item.kind) { engine?.query.get(PlacementController<PaletteItem>)?.cancel("cancel"); return; }
    engine?.query.get(PlacementController<PaletteItem>)?.begin(item, { width: 132, height: 80 }, { screen: { x: event.clientX, y: event.clientY } });
  }

  /** Changes the selected node's name or selected connection's label. */
  function rename(value: string): void {
    if (selectedNode) nodes = nodes.map((node) => node.id === selectedNode.id ? { ...node, label: value } : node);
    if (selectedEdge) commit(lines.map((line) => line.id === selectedEdge.id ? { ...line, payload: { label: value } } : line));
  }

  /** Deletes selected topology and all connections incident to a deleted node. */
  function removeSelection(): void {
    if (!selected) return;
    const selection = selected;
    if (selection.kind === "node") {
      nodes = nodes.filter((node) => node.id !== selection.id);
      commit(lines.filter((line) => line.fromConnectorId !== `${selection.id}:border` && line.toConnectorId !== `${selection.id}:border`));
    } else commit(lines.filter((line) => line.id !== selection.id));
    selected = null;
  }

  /** Handles shortcuts only inside this diagram, excluding text controls. */
  function keydown(event: KeyboardEvent): void {
    if (!stage?.contains(document.activeElement)) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); removeSelection(); }
    if (event.key === "Escape") { selected = null; engine?.query.get(PlacementController<PaletteItem>)?.cancel("escape"); }
  }

  /** Focuses the editor for scoped shortcuts while preserving form-control focus. */
  function focusEditor(event: PointerEvent): void {
    if (event.target instanceof Element && event.target.closest("input, button, select")) return;
    stage?.focus({ preventScroll: true });
  }

  /** Restores the original system diagram and releases pending placement. */
  async function reset(): Promise<void> {
    engine?.query.get(PlacementController<PaletteItem>)?.cancel("cancel");
    selected = null;
    nodes = initialNodes.map((node) => ({ ...node }));
    nodes = freshLayout();
    commit(initialLines.map((line) => ({ ...line })));
    await tick();
    engine?.query.get(GraphController)?.restoreGeometry({ nodes: nodes.map(node => ({ nodeId: node.id, geometry: node })), lines: [] });
    viewport?.fit();
  }

  const graphCallbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
    onLineConnect: event => { lines = applyLineConnect(lines, event); },
    onLineRemove: event => { lines = applyLineRemove(lines, event); },
    onGeometryCommit: remember,
  };
</script>

<svelte:window onkeydown={keydown} />

<div bind:this={stage} class="diagram-editor" role="group" aria-label="Diagram editor" tabindex="-1" onpointerdowncapture={focusEditor}>
  <div class="demo-toolbar"><span>Build a system, one connection at a time.</span><button onclick={reset}>Reset</button></div>
  <div class="palette" role="toolbar" aria-label="Add diagram nodes">
    <span>Add</span>
    {#each palette as item}<button class:armed={armed === item.kind} aria-pressed={armed === item.kind} onclick={(event) => arm(item, event)}>{item.label}</button>{/each}
  </div>
    <GraphViewport callbacks={graphCallbacks} bind:this={viewport} bind:engine bind:compact label="Diagram">

{#each lines as line (line.id)}<GraphLine {line} initialGeometry={(initialGeometry).find((saved) => saved.lineId === line.id)} />{/each}

        {#each nodes as node (node.id)}
          <DiagramNode {node} selected={selected?.kind === "node" && selected.id === node.id} select={(id) => selected = { kind: "node", id }} {remember} />
        {/each}
        <Placement config={placementConfig} cancelOnOutside={false}>
          {#snippet preview(snapshot)}<div class="placement-ghost">{snapshot.payload?.label}</div>{/snippet}
        </Placement>

    </GraphViewport>
  <div class="selection-toolbar">
    {#if selectedNode || selectedEdge}
      <label for="diagram-selection-label">{selectedNode ? "Node" : "Wire"}</label>
      <input id="diagram-selection-label" autocomplete="off" aria-label={selectedNode ? "Node name" : "Connection label"} value={selectedNode?.label ?? edgeLabel(selectedEdge?.id ?? "")} oninput={(event) => rename(event.currentTarget.value)} />
      <button onclick={removeSelection}>Delete</button>
    {:else}<span>{armed ? "Click the canvas to place. Escape cancels." : "Select a node or wire to edit it."}</span>{/if}
  </div>
  <p class="demo-hint">Drag a border to connect. Drag empty space to pan. Pinch or Ctrl/⌘ + scroll to zoom.</p>
</div>

<style>
  .diagram-editor { outline-offset: -2px; }
  .diagram-editor:focus { outline: none; }
  .diagram-editor:focus-visible { outline: 2px solid #111; }
  .demo-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 46px; padding: 0 20px; border-top: 1px solid #ddd; background: #fafafa; color: #777; font: 12px var(--font-body); }
  button { background: none; border: 0; color: #555; font: inherit; cursor: pointer; }
  .demo-toolbar button, .selection-toolbar button { text-decoration: underline; text-underline-offset: 3px; }
  .palette { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-height: 48px; box-sizing: border-box; padding: 10px 16px; background: #f0eeee; font: 11px var(--font-body); }
  .palette > span { margin-right: 4px; color: #888; }
  .palette button { padding: 6px 8px; border: 1px solid #ccc; background: #fff; }
  .palette button:hover, .palette button.armed { border-color: #111; color: #000; }
  .selection-toolbar { display: flex; align-items: center; gap: 10px; min-height: 48px; box-sizing: border-box; padding: 0 20px; border-top: 1px solid #ddd; font: 11px var(--font-body); color: #777; }
  .selection-toolbar input { flex: 1; min-width: 0; max-width: 230px; border: 1px solid #ccc; border-radius: 0; padding: 5px 8px; color: #111; background: #fff; font: 12px var(--font-body); }
  .placement-ghost { display: grid; place-items: center; width: 132px; height: 80px; border: 1px dashed #777; background: #fff9; font: 12px var(--font-body); box-sizing: border-box; }
  .demo-hint { min-height: 64px; box-sizing: border-box; margin: 0; padding: 16px 20px; border-top: 1px solid #ddd; color: #777; font: 12px/1.5 var(--font-body); }
  button:focus-visible, input:focus-visible { outline: 2px solid #111; outline-offset: 3px; }
</style>
