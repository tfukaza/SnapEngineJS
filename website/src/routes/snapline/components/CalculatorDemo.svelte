<script lang="ts">
  import { applyLineRemove, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { tick, untrack } from "svelte";
  import { Node } from "@snap-engine/snapline/svelte";
  import { applyLineConnect, GraphController, type ConnectorRules, type GeometryChangeEvent, type LineRecord } from "@snap-engine/snapline";
  import GraphViewport from "./GraphViewport.svelte";
  import GraphLine from "./GraphLine.svelte";
  import Port from "./Port.svelte";
  import { calculate, savedWires, type Operation } from "./graph";

  const initialNodes = [
    { id: "number-a", x: -205, y: -135, width: 126, height: 90 },
    { id: "number-b", x: -205, y: 30, width: 126, height: 90 },
    { id: "math", x: -12, y: -75, width: 108, height: 132 },
    { id: "result", x: 150, y: -42, width: 126, height: 90 },
  ];
  const initialLines: LineRecord[] = [
    { id: "a-to-math", fromConnectorId: "number-a:out", toConnectorId: "math:a" },
    { id: "b-to-math", fromConnectorId: "number-b:out", toConnectorId: "math:b" },
    { id: "math-to-result", fromConnectorId: "math:out", toConnectorId: "result:in" },
  ];
  const initialGeometry = savedWires(initialLines, {
    "number-a:out": { x: -79, y: -90 }, "number-b:out": { x: -79, y: 75 },
    "math:a": { x: -12, y: -42 }, "math:b": { x: -12, y: 24 },
    "math:out": { x: 96, y: -9 }, "result:in": { x: 150, y: 3 },
  });
  let nodes = $state(initialNodes.map((node) => ({ ...node })));
  let lines = $state.raw<readonly LineRecord[]>(initialLines.map((line) => ({ ...line })));
  let drafts = $state<Record<string, string>>({ "number-a:out": "12", "number-b:out": "4" });
  let operation = $state<Operation>("+");
  let compact = $state(false);
  let engine = $state<import("@snap-engine/core").Engine | null>(null);
  let viewport = $state<GraphViewport>();
  const result = $derived(calculate(lines, drafts, operation));
  $effect(() => {
    void compact;
    untrack(() => { nodes = freshLayout(); });
    void tick().then(() => {
      engine?.query.get(GraphController)?.restoreGeometry({ nodes: nodes.map(node => ({ nodeId: node.id, geometry: node })), lines: [] });
      viewport?.fit();
    });
  });
  const valid: Partial<ConnectorRules> = {
    isValidConnection: ({ source, target }) => {
      const from = source.connectorId;
      const to = target.connectorId;
      const numberOutput = from === "number-a:out" || from === "number-b:out";
      const operationInput = to === "math:a" || to === "math:b";
      return (numberOutput && operationInput)
        || (from === "math:out" && to === "result:in");
    },
  };

  /** Uses two short rows on mobile so numbers and controls remain readable. */
  function freshLayout() {
    if (!compact) return initialNodes.map((node) => ({ ...node }));
    const positions = [[-140, -145], [20, -145], [-140, 25], [20, 45]];
    return initialNodes.map((node, index) => ({ ...node, x: positions[index][0], y: positions[index][1] }));
  }


  /** Saves moved positions for subsequent fit-view requests. */
  function remember(event: GeometryChangeEvent): void {
    nodes = nodes.map((node) => {
      const moved = event.nodes.find((entry) => entry.node.nodeId === node.id);
      return moved ? { ...node, x: moved.x, y: moved.y } : node;
    });
  }

  /** Recreates the initial connected calculation and camera view. */
  async function reset(): Promise<void> {
    nodes = freshLayout();
    lines = initialLines.map((line) => ({ ...line }));
    drafts = { "number-a:out": "12", "number-b:out": "4" };
    operation = "+";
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

<div class="demo-toolbar"><span>Make the numbers work.</span><button onclick={reset}>Reset</button></div>
  <GraphViewport callbacks={graphCallbacks} bind:engine bind:this={viewport} bind:compact label="Calculator" canvasHeight={536}>

{#each lines as line (line.id)}<GraphLine {line} initialGeometry={(initialGeometry).find((saved) => saved.lineId === line.id)} />{/each}

      {#each nodes as node (node.id)}
        <Node initialGeometry={{ ...node }} {...node} className={`calculator-node ${node.id === "result" ? "result-node" : ""}`} edgePan={false} callbacks={{ canStartDrag: ({ originalEvent }) => !(originalEvent?.target instanceof Element && originalEvent.target.closest("input, select")) }}>
          {#if node.id.startsWith("number")}
            <label for={`${node.id}-value`}>{node.id === "number-a" ? "Number A" : "Number B"}</label>
            <input id={`${node.id}-value`} type="number" step="any" value={drafts[`${node.id}:out`]} oninput={(event) => drafts[`${node.id}:out`] = event.currentTarget.value} />
            <Port id={`${node.id}:out`} name={node.id === "number-a" ? "Number A" : "Number B"} rules={valid} />
          {:else if node.id === "math"}
            <label for="calculator-operation">Operation</label>
            <select id="calculator-operation" bind:value={operation} aria-label="Calculation operation">
              {#each ["+", "−", "×", "÷"] as symbol}<option value={symbol}>{symbol}</option>{/each}
            </select>
            <span class="input-label first">A</span><span class="input-label second">B</span>
            <Port id="math:a" name="A" input top="25%" rules={valid} />
            <Port id="math:b" name="B" input top="75%" rules={valid} />
            <Port id="math:out" name="Calculation" rules={valid} />
          {:else}
            <span class="node-label">Result</span>
            <output class:message={result.length > 12} aria-live="polite" aria-atomic="true">{result}</output>
            <Port id="result:in" name="Result" input rules={valid} />
          {/if}
        </Node>
      {/each}

  </GraphViewport>
<p class="demo-hint">Edit a number or operation. Drag a wire from an input to reconnect it.</p>

<style>
  .demo-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 46px; padding: 0 20px; border-top: 1px solid #ddd; background: #fafafa; color: #777; font: 12px var(--font-body); }
  button { background: none; border: 0; color: #555; font: inherit; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  :global(.calculator-node) { z-index: 2; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 10px; box-sizing: border-box; border: 1px solid #b7b7b7; background: #fff; color: #000; font-family: var(--font-body); user-select: none; touch-action: none; cursor: grab; }
  label, .node-label { color: #777; font: 12px var(--font-label); }
  input { width: 88px; height: 32px; box-sizing: border-box; border: 1px solid #ddd; border-radius: 0; box-shadow: none; background: #fff; color: #000; text-align: center; font: 24px var(--font-body); letter-spacing: -0.04em; touch-action: auto; }
  select { height: 40px; width: 64px; border: 1px solid #ddd; border-radius: 0; box-shadow: none; background: #fff; color: #000; font: 26px var(--font-body); touch-action: auto; }
  select::picker-icon { color: #555; }
  select:focus { border-color: #111; box-shadow: none; }
  output { max-width: 110px; overflow-wrap: anywhere; font: 28px/1.1 var(--font-body); letter-spacing: -0.04em; }
  output.message { font-size: 13px; text-align: center; letter-spacing: 0; }
  .input-label { position: absolute; left: 10px; font-size: 10px; color: #999; transform: translateY(-50%); }
  .first { top: 25%; } .second { top: 75%; }
  .demo-hint { min-height: 64px; box-sizing: border-box; margin: 0; padding: 16px 20px; border-top: 1px solid #ddd; color: #777; font: 12px/1.5 var(--font-body); }
  button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid #111; outline-offset: 3px; }
</style>
