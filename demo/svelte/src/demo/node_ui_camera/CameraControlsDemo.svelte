<script lang="ts">
  import { GraphController } from "@snap-engine/snapline";
  import { NodeGraph } from "@snap-engine/snapline/svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { Camera } from "@snap-engine/snapzap/svelte";
  import { CameraControl } from "@snap-engine/snapzap";
  import { CameraControls, GraphCamera, Node } from "@snap-engine/snapline/svelte";
  import {
    GraphCameraController,
    NodeState,
    type CameraActionResult,
    type GraphCameraConfig,
    type GraphCameraSnapshot,
  } from "@snap-engine/snapline";

  const params = new URLSearchParams(globalThis.location?.search ?? "");
  const defaultActions = params.get("defaults") === "1";
  const customContent = params.get("custom") === "1";
  let engine = $state.raw<CoreEngine | null>(null);
  let camera = $state.raw<CameraControl | null>(null);
  let graphCamera = $state.raw<GraphCameraController | null>(null);
  let visible = $state(true);
  let smooth = $state(false);
  let moved = $state(false);
  let large = $state(false);
  let extra = $state(false);
  let controlState = $state.raw<GraphCameraSnapshot | null>(null);
  let zoom = $state(1);
  let result = $state<CameraActionResult | null>(null);
  const config = $derived<GraphCameraConfig>({
    zoomStep: 0.15, fitPadding: 32, maxFitZoom: 1, animation: smooth,
    callbacks: {
      onActionStart: () => { result = null; },
      onActionEnd: (event) => { result = { action: event.action, status: event.status, reason: event.reason }; },
    },
  });

  $effect(() => { if (!engine) return; return engine.query.subscribe(CameraControl, () => { camera = engine?.query.get(CameraControl) ?? null; }); });
  $effect(() => { if (!engine) return; return engine.query.subscribe(GraphCameraController, () => { graphCamera = engine?.query.get(GraphCameraController) ?? null; }); });

  $effect(() => {
    if (!graphCamera) return;
    const stopState = graphCamera.subscribeSnapshot((next) => { controlState = next; });
    const stopView = graphCamera.subscribeView((view) => { if (view) zoom = view.zoom; });
    return () => { stopState(); stopView(); };
  });

  /** Shows completion from the same headless action a keyboard shortcut can invoke. */
  async function applicationFit(selection = false): Promise<void> {
    const pending = selection ? graphCamera?.fitSelection() : graphCamera?.fit();
    if (pending) result = await pending;
  }

  /** Makes selection a public application action independent of pointer modifiers. */
  function selectFirst(): void {
    if (!engine) return;
    for (const node of engine.query.all(NodeState)) node.setSelected(false);
    engine.query.all(NodeState).find(node => node.nodeId === "controls-a")?.setSelected(true);
  }

  /** Installs one example shortcut in the application, rather than in the library. */
  function shortcut(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== "f" || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
    event.preventDefault();
    void applicationFit(event.shiftKey);
  }
  $effect(() => {
    const targetMoved = moved;
    const targetLarge = large;
    if (!engine) return;
    const current = engine;
    return current.query.subscribe(GraphController, () => {
      const graph = current.query.get(GraphController);
      if (!graph) return;
      const snapshot = graph.captureGeometry();
      graph.restoreGeometry({ ...snapshot, nodes: snapshot.nodes.map(entry => entry.nodeId === "controls-a" ? { ...entry, geometry: { x: targetMoved ? 250 : 100, y: targetMoved ? 150 : 100, width: targetLarge ? 240 : 120, height: 80 } } : entry) });
    });
  });
</script>

<svelte:window onkeydown={shortcut} />

<div class="camera-demo-actions">
  <button onclick={() => void applicationFit()}>Fit from application</button>
  <button onclick={() => void applicationFit(true)}>Fit selection from application</button>
  <button onclick={selectFirst}>Select first node</button>
  <button onclick={() => { if (engine) for (const node of engine.query.all(NodeState)) node.setSelected(false); }}>Clear selection</button>
  <button onclick={() => camera?.setCameraPosition(1000, 1000)}>Pan away</button>
  <button onclick={() => moved = !moved}>Move node</button>
  <button onclick={() => large = !large}>Resize node</button>
  <button onclick={() => extra = !extra}>Toggle extra node</button>
  <button onclick={() => visible = !visible}>Toggle controls</button>
  <button aria-pressed={smooth} onclick={() => smooth = !smooth}>Smooth camera</button>
</div>
<output data-testid="camera-state" data-ready={controlState?.ready ?? false}
  data-animating={controlState?.animating ?? false} data-zoom={zoom}
  data-status={result?.status ?? ""} data-action={result?.action ?? ""} data-reason={result?.reason ?? ""}>
  Zoom {zoom.toFixed(2)} · {controlState?.animating ? "Moving" : "Idle"}
</output>

<Engine id="camera-controls-demo" bind:engine
  style="position:relative;width:800px;height:500px;overflow:hidden;background:#f1f5f9">
<NodeGraph>

  <Camera cameraConfig={{ initialOrigin: "top-left", zoomBounds: { min: 0.2, max: 3 } }}>
    <Node initialGeometry={{ x: moved ? 250 : 100, y: moved ? 150 : 100, width: large ? 240 : 120, height: 80 }} id="controls-a"
        className="camera-demo-node">Node A</Node>
    <Node initialGeometry={{ x: 500, y: 300, width: 160, height: 100 }} id="controls-b"     className="camera-demo-node">Node B</Node>
    {#if extra}
      <Node initialGeometry={{ x: 1000, y: 600, width: 100, height: 80 }} id="controls-extra"     className="camera-demo-node">Extra</Node>
    {/if}
  </Camera>
  <GraphCamera {config} />
  {#if visible}
    <CameraControls label="Graph view" actions={defaultActions ? undefined : ["zoomOut", "fit", "zoomIn", "fitSelection"]}
      style="position:absolute;right:12px;bottom:12px;z-index:5">
      {#snippet children(button)}{customContent ? `Custom ${button.label}` : button.text}{/snippet}
    </CameraControls>
    {#if params.get("shared") === "1"}<CameraControls label="Second graph view" actions={["zoomOut", "zoomIn"]} style="position:absolute;left:12px;bottom:12px" />{/if}
  {/if}
</NodeGraph>
</Engine>

<p>Drag the nodes, use the view controls, or press F to fit and Shift+F to fit the selection.</p>

<style>
  .camera-demo-actions { display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px; }
  .camera-demo-actions label { display:flex;align-items:center;gap:4px; }
  output { display:block;margin-bottom:8px; }
  :global(.camera-demo-node) { display:grid;place-items:center;box-sizing:border-box;background:white;border:1px solid #64748b;font:16px sans-serif;cursor:grab;user-select:none; }
  :global(.camera-demo-node[data-selected="true"]) { outline:2px solid #2563eb;outline-offset:2px; }
</style>
