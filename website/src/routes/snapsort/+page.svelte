<script lang="ts">
  import SeoHead from "$lib/components/SeoHead.svelte";
  import type { Engine as SnapEngine } from "@snap-engine/core";
  import CoreShowcase from "./components/CoreShowcase.svelte";
  import DebugLayoutOverlay from "./components/DebugLayoutOverlay.svelte";
  import SnapSortHero from "./components/SnapSortHero.svelte";
  import { debugLayoutFooterControl } from "$lib/stores/debugLayoutFooter";
  import {
    collectDebugRects,
    type DebugOverlayRect,
  } from "./components/debugLayout";
  import "./components/snapsort-page.scss";


  let heroEngine: SnapEngine | null = $state(null);
  let examplesEngine: SnapEngine | null = $state(null);
  let debugLayout = $state(false);
  let debugRects: DebugOverlayRect[] = $state([]);

  $effect(() => {
    if (!debugLayout || typeof requestAnimationFrame === "undefined") {
      debugRects = [];
      return;
    }

    let frameId = 0;
    const updateDebugOverlay = () => {
      debugRects = collectDebugRects([
        { engine: heroEngine, id: "hero" },
        { engine: examplesEngine, id: "examples" },
      ]);
      frameId = requestAnimationFrame(updateDebugOverlay);
    };

    frameId = requestAnimationFrame(updateDebugOverlay);

    return () => {
      cancelAnimationFrame(frameId);
      debugRects = [];
    };
  });

  /** Toggles the optional footer geometry inspector. */
  function toggleDebugLayout() {
    debugLayout = !debugLayout;
  }

  $effect(() => {
    debugLayoutFooterControl.set({ debugLayout, onToggle: toggleDebugLayout });

    return () => {
      debugLayoutFooterControl.set(null);
    };
  });
</script>

<SeoHead
  title="SnapSort | Unstyled drag-and-drop primitives"
  description="Building blocks for smooth drag-and-drop interfaces. Try sortable lists, nested tabs, insertion mode, and multiple columns powered by SnapEngine."
  path="/snapsort"
  imageAlt="SnapSort drag and drop component preview"
/>
<DebugLayoutOverlay {debugLayout} rects={debugRects} />
<div class="snapsort-page">
  <SnapSortHero {debugLayout} bind:engine={heroEngine} />
  <CoreShowcase {debugLayout} bind:engine={examplesEngine} />
</div>
