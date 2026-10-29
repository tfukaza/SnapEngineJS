<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { NodeGraph, CameraControls, GraphCamera } from "@snap-engine/snapline/svelte";
  import { GraphCameraController } from "@snap-engine/snapline";
  import { Camera } from "@snap-engine/snapzap/svelte";

  let {
    children,
    callbacks = {},
    label,
    hero = false,
    canvasHeight = 440,
    compact = $bindable(false),
    engine = $bindable<CoreEngine | null>(null),
  }: {
    children: Snippet;
    callbacks?: import("@snap-engine/snapline").NodeGraphCallbacks;
    label: string;
    hero?: boolean;
    canvasHeight?: number;
    compact?: boolean;
    engine?: CoreEngine | null;
  } = $props();
  let graphCamera = $state.raw<GraphCameraController | null>(null);
  let ready = $state(false);
  let width = $state(540);
  let height = $state(440);

  /** Requests fitting after the graph's pending geometry writes have settled. */
  export function fit(): void {
    void graphCamera?.fit();
  }

  $effect(() => {
    if (!engine) return;
    return engine.query.subscribe(GraphCameraController, () => { graphCamera = engine?.query.get(GraphCameraController) ?? null; });
  });

  $effect(() => graphCamera?.subscribeSnapshot((state) => {
    ready = state.ready && state.canFit;
  }));

  $effect(() => {
    compact = width < 430;
    if (ready && width && height) untrack(fit);
  });
</script>

<div class="viewport" class:hero style:height={`${hero ? 550 : canvasHeight}px`} bind:clientWidth={width} bind:clientHeight={height}>
  <Engine bind:engine id={`showcase-${label.toLowerCase().replaceAll(" ", "-")}`} className="showcase-engine">
    <NodeGraph {callbacks}>
    <Camera
      id={`showcase-${label.toLowerCase().replaceAll(" ", "-")}-camera`}
      className="showcase-camera"
      cameraConfig={{ initialOrigin: "center", zoomBounds: { min: 0.35, max: 2.5 } }}
      wheel={{ action: "zoom", zoomModifier: "ctrlOrMeta" }}
      pointer={{ panButton: "left" }}
      edgePan={{ enabled: false }}
      aria-label={label}
    >
      {@render children()}
    </Camera>
    <GraphCamera config={{ zoomStep: 0.15, fitPadding: 32, maxFitZoom: 1 }} />
    <CameraControls
      actions={["zoomOut", "fit", "zoomIn"]}
      className="view-controls"
      label={`${label} view`}
    />
    </NodeGraph>
  </Engine>
</div>

<style>
  .viewport { position: relative; height: 440px; overflow: hidden; background: #f0eeee; }
  .hero { background: #fff; }
  .viewport :global(.showcase-engine), .viewport :global(.showcase-camera) { width: 100%; height: 100%; }
  .viewport :global(.view-controls) { position: absolute; bottom: 14px; right: 14px; display: flex; border: 1px solid #ccc; background: #fff; z-index: 5; }
  .viewport :global(.view-controls button) { min-width: 30px; height: 28px; padding: 0 8px; border: 0; background: transparent; color: #555; font: 11px var(--font-body); cursor: pointer; }
  .viewport :global(.view-controls button + button) { border-left: 1px solid #ddd; }
  .viewport :global(.view-controls button:hover:not(:disabled)) { background: #eee; color: #000; }
  .viewport :global(.view-controls button:disabled) { color: #aaa; cursor: default; }
  .viewport :global(.view-controls button:focus-visible) { outline: 2px solid #111; outline-offset: 2px; }
</style>
