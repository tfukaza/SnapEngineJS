<script lang="ts">
  import { applyLineRemove, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { onDestroy, untrack } from "svelte";
  import { Engine as CoreEngine } from "@snap-engine/core";
  import { Engine } from "@snap-engine/core/svelte";
  import { NodeGraph, Node } from "@snap-engine/snapline/svelte";
  import { applyLineConnect, GraphController, NodeState, type LineRecord, type NodeCallbacks, type NodePointerEvent } from "@snap-engine/snapline";
  import Radio from "$lib/components/Radio.svelte";
  import Slider from "$lib/components/Slider.svelte";
  import HeroLine from "./HeroLine.svelte";
  import HeroGraphPort from "./HeroGraphPort.svelte";
  import { graphGridOrigin, graphGridSpacing, initialHeroGraphLines, layoutHeroGraph, snapHeroNodePosition, type HeroGraphLayout } from "./graph-layout";

  const channels = ["color", "size", "font"] as const;
  const fonts = ["Geist", "Super Pixel", "Geist Mono"];
  const sizeSliderHeight = 16;
  // SSR fits the smallest supported graph; hydration expands to measured bounds.
  const initialViewport = { width: 286, height: 389 };
  const initialLineGeometry = initialHeroGraphLines(layoutHeroGraph(initialViewport.width, initialViewport.height));
  const graphEngine = new CoreEngine();
  let width = $state(initialViewport.width);
  let height = $state(initialViewport.height);
  let rgb = $state([0, 0, 0]);
  let font = $state("Geist");
  let size = $state(100);
  let nodeOrder = $state<(keyof HeroGraphLayout)[]>(["color", "font", "size", "output"]);
  const layers = $derived({
    color: 2 + nodeOrder.indexOf("color") * 2,
    font: 2 + nodeOrder.indexOf("font") * 2,
    size: 2 + nodeOrder.indexOf("size") * 2,
    output: 2 + nodeOrder.indexOf("output") * 2,
  });
  let layout = $state.raw(layoutHeroGraph(initialViewport.width, initialViewport.height));
  $effect(() => { layout = layoutHeroGraph(width || initialViewport.width, height || initialViewport.height); });
  let graphRoot = $state.raw<GraphController | null>(null);
  $effect(() => graphEngine.query.subscribe(GraphController, () => { graphRoot = graphEngine.query.get(GraphController); }));
  $effect(() => {
    const target = layout;
    const graph = graphRoot;
    if (!graph) return;
    untrack(() => graph.restoreGeometry({ nodes: Object.entries(target).map(([key, geometry]) => ({ nodeId: key === "color" ? "hero-rgb" : `hero-${key}`, geometry })), lines: [] }));
  });
  const callbacks = {
    color: callbacksFor("color"), font: callbacksFor("font"), size: callbacksFor("size"), output: callbacksFor("output"),
  };
  let lines = $state.raw<readonly LineRecord[]>(channels.map((channel) => ({
    id: `hero-${channel}-connection`,
    fromConnectorId: `hero-${channel}-output`,
    toConnectorId: `hero-${channel}-input`,
  })));

  /** Leaves form gestures to controls while allowing card padding to drag the node. */
  function canDragNode(event: NodePointerEvent): boolean {
    const target = event.originalEvent?.target;
    return !(target instanceof Element && target.closest("input, button, label, .slider, .snap-radio"));
  }

  /** Uses SnapLine's drag resolver for snapping and mirrors positions into the shared connector layer. */
  function callbacksFor(key: keyof HeroGraphLayout): NodeCallbacks {
    return {
      canStartDrag: (event) => { activateNode(key); return canDragNode(event); },
      resolveDragPosition: (event) => snapHeroNodePosition({ ...layout[key], x: event.x, y: event.y }, width || initialViewport.width, height || initialViewport.height),
    };
  }

  /** Raises a card and its connectors together without changing their scene identities. */
  function activateNode(key: keyof HeroGraphLayout) {
    if (nodeOrder.at(-1) === key) return;
    nodeOrder = [...nodeOrder.filter((entry) => entry !== key), key];
  }

  /** Keeps every selected node's root-layer ports synchronized during a shared drag. */
  function syncNodePositions() {
    const next = { ...layout };
    for (const key of ["color", "font", "size", "output"] as const) {
      const id = key === "color" ? "hero-rgb" : `hero-${key}`;
      const node = graphEngine.query.all(NodeState).find(value => value.nodeId === id);
      if (!node) continue;
      const { x, y } = node.worldTransform;
      next[key] = { ...layout[key], x, y };
    }
    layout = next;
  }

  /** Keeps committed RGB values finite bytes while allowing a temporarily empty editing draft. */
  function updateChannel(event: Event & { currentTarget: HTMLInputElement }, channel: number) {
    const value = event.currentTarget.valueAsNumber;
    if (!Number.isFinite(value)) return;
    const bounded = Math.round(Math.max(0, Math.min(255, value)));
    rgb[channel] = bounded;
    if (value !== bounded) event.currentTarget.value = String(bounded);
  }

  /** Restores the last valid channel value when an empty or invalid draft loses focus. */
  function settleChannel(event: FocusEvent & { currentTarget: HTMLInputElement }, channel: number) {
    event.currentTarget.value = String(rgb[channel]);
  }

  onDestroy(() => {
    queueMicrotask(() => {
      graphEngine.destroy();
    });
  });

  const graphCallbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onGeometryCommit: syncNodePositions,
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
    onLineConnect: event => { lines = applyLineConnect(lines, event); },
    onLineRemove: event => { lines = applyLineRemove(lines, event); },
  };
</script>

<div class="graph-preview" bind:clientWidth={width} bind:clientHeight={height} style:--hero-color-layer={layers.color} style:--hero-font-layer={layers.font} style:--hero-size-layer={layers.size} style:--hero-output-layer={layers.output}>
  <svg class="graph-grid" width="100%" height="100%" aria-hidden="true">
    <defs><pattern id="hero-node-grid" width={graphGridSpacing} height={graphGridSpacing} patternUnits="userSpaceOnUse"><text x={graphGridOrigin} y={graphGridOrigin} text-anchor="middle" dominant-baseline="central">+</text></pattern></defs>
    <rect width="100%" height="100%" fill="url(#hero-node-grid)" />
  </svg>
  <span class="panel-label">SnapLine</span>
  <Engine engine={graphEngine} id="hero-node-graph" className="hero-graph-engine">
    <NodeGraph callbacks={graphCallbacks}>
{#each lines as line (line.id)}<HeroLine {line} initialGeometry={(initialLineGeometry).find((saved) => saved.lineId === line.id)} />{/each}

      <Node initialGeometry={{ ...layout.color }} id="hero-rgb" className="hero-demo-node hero-rgb-node" {...layout.color} edgePan={false} callbacks={callbacks.color}>
        {#each ["R", "G", "B"] as channel, index}
          <label class="rgb-row">
            <span>{channel}</span>
            <input type="number" min="0" max="255" step="1" value={rgb[index]} aria-label={`${channel} color channel`} oninput={(event) => updateChannel(event, index)} onblur={(event) => settleChannel(event, index)} />
          </label>
        {/each}
      <HeroGraphPort id="hero-color-output" name="Color" x={layout.color.width} y={layout.color.height / 2} layer={layers.color + 1} onactivate={() => activateNode("color")} />
      </Node>
      <Node initialGeometry={{ ...layout.font }} id="hero-font" className="hero-demo-node hero-font-node" {...layout.font} edgePan={false} callbacks={callbacks.font}>
        {#each fonts as option}
          <label class="font-row"><Radio name="hero-font" value={option} bind:group={font} aria-label={option} /><span>{option}</span></label>
        {/each}
      <HeroGraphPort id="hero-font-output" name="Font" x={layout.font.width} y={layout.font.height / 2} layer={layers.font + 1} onactivate={() => activateNode("font")} />
      </Node>
      <Node initialGeometry={{ ...layout.size }} id="hero-size" className="hero-demo-node hero-size-node" {...layout.size} edgePan={false} callbacks={callbacks.size}>
        <Slider min={50} max={150} step={1} bind:value={size} height={sizeSliderHeight} width={layout.size.width - layout.size.height + sizeSliderHeight} aria-label="Text size" />
      <HeroGraphPort id="hero-size-output" name="Size" x={layout.size.width} y={layout.size.height / 2} layer={layers.size + 1} onactivate={() => activateNode("size")} />
      </Node>
      <Node initialGeometry={{ ...layout.output }} id="hero-output" className="hero-demo-node hero-output-node" {...layout.output} edgePan={false} callbacks={callbacks.output}>
        {#each channels as channel}
          <div class="output-row">
            {channel[0].toUpperCase() + channel.slice(1)}
          </div>
        {/each}
      {#each channels as channel, index}
          <HeroGraphPort id={`hero-${channel}-input`} name={channel} input x={0} y={graphGridSpacing * (index + 0.5)} layer={layers.output + 1} onactivate={() => activateNode("output")} />
        {/each}
      </Node>
    </NodeGraph>
  </Engine>
</div>

<style>
  .graph-preview {
    position: relative;
    width: 100%; height: 100%; box-sizing: border-box;
    border: 1px solid #bfbfbf; border-right: 0; border-bottom: 0;
    overflow: hidden; background: #ededed;
    user-select: none;
    -webkit-user-select: none;
    box-shadow: inset 4px 5px 12px rgb(38 25 31 / 16%);
    font-family: var(--font-label); color: #000;
  }
  .graph-grid { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
  .graph-grid text { fill: #ccc; font: 10px var(--font-code); }
  .panel-label { position: absolute; z-index: 2; top: 10px; left: 10px; color: #909090; font-size: 11px; pointer-events: none; }
  .graph-preview :global(.hero-graph-engine) { width: 100%; height: 100%; z-index: 1; isolation: isolate; }
  .graph-ports { position: absolute; inset: 0; pointer-events: none; }
  .graph-preview :global(.hero-demo-node) {
    opacity: 1 !important; filter: none !important;
    z-index: 2;
    box-sizing: border-box; border: 0; border-radius: 0;
    background: #fff; color: #000; font-family: var(--font-label); font-size: 12px; line-height: 1;
    cursor: grab; touch-action: none;
  }
  .graph-preview :global(.hero-demo-node)::before {
    content: "";
    position: absolute;
    inset: -0.5px;
    border: 1px solid #b8b8b8;
    pointer-events: none;
  }
  .graph-preview :global(.hero-rgb-node) { padding: 0 12px; z-index: var(--hero-color-layer); }
  .graph-preview :global(.hero-font-node) { padding: 0 10px; z-index: var(--hero-font-layer); }
  .graph-preview :global(.hero-size-node) { display: flex; align-items: center; justify-content: center; z-index: var(--hero-size-layer); }
  .graph-preview :global(.hero-output-node) { padding: 0; color: #555; z-index: var(--hero-output-layer); }
  .rgb-row { display: flex; align-items: center; justify-content: space-between; height: 32px; cursor: default; }
  .rgb-row input { width: 66px; height: 18px; padding: 1px 4px; border: 1px solid #ccc; border-radius: 0; box-sizing: border-box; background: #fff; color: #000; font: inherit; appearance: textfield; touch-action: auto; user-select: text; -webkit-user-select: text; }
  .rgb-row input::-webkit-inner-spin-button, .rgb-row input::-webkit-outer-spin-button { appearance: none; margin: 0; }
  .rgb-row input:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
  .font-row { display: flex; align-items: center; gap: 8px; height: 32px; white-space: nowrap; cursor: pointer; }
  .output-row { position: relative; display: flex; align-items: center; height: 32px; padding-left: 16px; }
  @media (max-width: 760px) { .graph-preview { border-left: 0; } }
</style>
