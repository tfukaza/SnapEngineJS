<script lang="ts">
  import { NodeGraph } from "@snap-engine/snapline/svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera } from "@snap-engine/snapzap/svelte";
  import { CameraControl } from "@snap-engine/snapzap";
  import { Group, Minimap, Node, ResizeRegion } from "@snap-engine/snapline/svelte";
  import { minimapTheme } from "../../../../shared/minimap";
  let engine = $state<import("@snap-engine/core").Engine | null>(null);
  const camera = () => engine?.query.get(CameraControl);
  let visible = $state(true);
  let wide = $state(false);
  let large = $state(false);
  let extra = $state(false);
  let alternate = $state(false);
</script>

<div class="controls">
  <button onclick={() => camera()?.setCameraPosition(1000, 1000)}>Pan away</button>
  <button onclick={() => camera()?.setCameraPosition(0, 0)}>Reset view</button>
  <button onclick={() => camera()?.zoomBy(-0.25)}>Zoom out</button>
  <button onclick={() => visible = !visible}>Toggle minimap</button>
  <button onclick={() => wide = !wide}>Resize minimap</button>
  <button onclick={() => large = !large}>Resize node</button>
  <button onclick={() => extra = !extra}>Toggle node</button>
  <button onclick={() => alternate = !alternate}>Change theme</button>
</div>
<Engine bind:engine id="minimap-demo" style="position:relative;width:800px;height:550px;overflow:hidden;background:#f1f5f9">
<NodeGraph>

  <Camera cameraConfig={{ initialOrigin: "top-left" }}>
    <Group initialGeometry={{ x: 50, y: 50, width: 600, height: 350 }} id="map-group"     title="Workspace" />
    <Node initialGeometry={{ x: 100, y: 100 }} id="map-a"   className={`map-node ${large ? "map-large" : ""}`}>
      Node A
      <ResizeRegion handle="se" style="position:absolute;right:0;bottom:0;width:14px;height:14px;background:#94a3b8" />
    </Node>
    <Node initialGeometry={{ x: 400, y: 250 }} id="map-b"   className="map-node">Node B</Node>
    {#if extra}<Node initialGeometry={{ x: 800, y: 100 }} id="map-extra"   className="map-node">Extra</Node>{/if}
  </Camera>
  {#if visible}
    <Minimap padding={10} theme={{ ...minimapTheme, nodeFill: alternate ? "#9333ea" : minimapTheme.nodeFill }}
      style={`position:absolute;right:12px;bottom:12px;width:${wide ? 320 : 220}px;height:140px`} />
  {/if}
</NodeGraph>
</Engine>

<style>
  .controls { display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px; }
  :global(.map-large) { width:180px !important; }
  :global(.map-node) { width:100px;height:60px; background:white;border:1px solid #64748b;box-sizing:border-box;padding:12px; }
</style>
