<script lang="ts">
  import { applyLineConnect, applyLineRemove, GraphController, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { tick, untrack } from "svelte";
  import { Node } from "@snap-engine/snapline/svelte";
  import type { GeometryChangeEvent, LineRecord } from "@snap-engine/snapline";
  import GraphViewport from "./GraphViewport.svelte";
  import GraphLine from "./GraphLine.svelte";
  import Port from "./Port.svelte";
  import { savedWires } from "./graph";

  const initial = [
    { id: "word-node", text: "Node", x: -225, y: -95, width: 180, height: 64 },
    { id: "word-ui", text: "UI", x: 0, y: -95, width: 88, height: 64 },
    { id: "word-and", text: "and", x: -280, y: 0, width: 120, height: 56 },
    { id: "word-then", text: "then", x: -50, y: 130, width: 132, height: 64 },
    { id: "word-some", text: "some", x: 220, y: 110, width: 156, height: 64 },
  ];
  let lines = $state.raw<readonly LineRecord[]>(initial.slice(0, -1).map((node, index) => ({ id: `word-wire-${index}`, fromConnectorId: `${node.id}:out`, toConnectorId: `${initial[index + 1].id}:in` })));
  const anchors = Object.fromEntries(initial.flatMap((node) => [
    [`${node.id}:in`, { x: node.x, y: node.y + node.height / 2 }],
    [`${node.id}:out`, { x: node.x + node.width, y: node.y + node.height / 2 }],
  ]));
  let nodes = $state(initial.map((node) => ({ ...node })));
  let compact = $state(false);
  let engine = $state<import("@snap-engine/core").Engine | null>(null);
  let viewport = $state<GraphViewport>();

  /** Rearranges the word sequence at the mobile breakpoint without shrinking the text. */
  function freshLayout() {
    if (!compact) return initial.map((node) => ({ ...node }));
    const positions = [[-135, -140, 130], [45, -140, 75], [-135, -10, 100], [15, -10, 115], [-30, 120, 140]];
    return initial.map((node, index) => ({ ...node, x: positions[index][0], y: positions[index][1], width: positions[index][2] }));
  }

  $effect(() => {
    void compact;
    untrack(() => { nodes = freshLayout(); });
    void tick().then(() => {
      engine?.query.get(GraphController)?.restoreGeometry({ nodes: nodes.map(node => ({ nodeId: node.id, geometry: node })), lines: [] });
      viewport?.fit();
    });
  });

  /** Retains committed positions so Fit uses the moved composition. */
  function remember(event: GeometryChangeEvent): void {
    nodes = nodes.map((node) => {
      const moved = event.nodes.find((entry) => entry.node.nodeId === node.id);
      return moved ? { ...node, x: moved.x, y: moved.y } : node;
    });
  }

  /** Restores the original composition and its fitted view. */
  async function reset(): Promise<void> {
    nodes = freshLayout();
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

<section class="hero" class:compact aria-label="Node UI and then some">
  <h1 class="sr-only">Node UI and then some</h1>
    <GraphViewport bind:engine callbacks={graphCallbacks} bind:this={viewport} bind:compact label="Node UI hero" hero>

{#each lines as line (line.id)}<GraphLine {line} initialGeometry={(savedWires(lines, anchors)).find((saved) => saved.lineId === line.id)} />{/each}

        {#each nodes as node, index (node.id)}
          <Node initialGeometry={{ ...node }} {...node} className="word-node" edgePan={false}>
            <span>{node.text}</span>
            {#if index > 0}<Port id={`${node.id}:in`} name="input" label={node.text} input inert />{/if}
            {#if index < nodes.length - 1}<Port id={`${node.id}:out`} name="output" label={node.text} inert />{/if}
          </Node>
        {/each}

    </GraphViewport>
  <div class="hero-caption"><span>Drag the words. Stay connected.</span><button onclick={reset}>Reset</button></div>
</section>

<style>
  .hero { position: relative; width: 100%; margin: 0; border: 1px solid #ccc; }
  .hero :global(.word-node) { display: grid; place-items: center; box-sizing: border-box; border: 1px solid #999; background: #fff; font: 500 48px/1 var(--font-body); letter-spacing: -0.065em; color: #000; cursor: grab; user-select: none; touch-action: none; z-index: 2; }
  .hero :global(.word-node:active) { cursor: grabbing; }
  .compact :global(.word-node) { font-size: 36px; }
  .hero-caption { position: absolute; left: 18px; bottom: 19px; display: flex; align-items: center; gap: 16px; font: 11px var(--font-body); color: #888; }
  button { border: 0; background: none; font: inherit; color: #555; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  button:focus-visible { outline: 2px solid #111; outline-offset: 3px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (max-width: 600px) { .hero-caption { max-width: calc(100% - 132px); flex-direction: column; gap: 8px; align-items: start; } }
</style>
