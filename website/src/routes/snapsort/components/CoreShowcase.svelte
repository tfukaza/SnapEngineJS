<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as SnapEngine } from "@snap-engine/core";
  import ListDemo from "./ListDemo.svelte";
  import NestedTabsDemo from "./NestedTabsDemo.svelte";
  import MultiColumnDemo from "./MultiColumnDemo.svelte";
  import { onMount, setContext } from "svelte";

  let { debugLayout, engine = $bindable<SnapEngine | null>(null) }: {
    debugLayout: boolean;
    engine?: SnapEngine | null;
  } = $props();

  const motion = $state({ reduced: false });
  setContext("snapsort-motion", motion);
  onMount(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { motion.reduced = query.matches; };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  });
</script>

<section class="snapsort-examples" aria-label="SnapSort building blocks">
  <h2 class="snapsort-introduction">Building blocks for any kind<br />of drag-and-drop interfaces</h2>
  <Engine id="snapsort-examples" bind:engine debug={debugLayout}>
    <div class="sort-demo-grid">
      <article class="sort-demo-card">
        <h3>Vertical List</h3>
        <div class="sort-demo-surface"><ListDemo id="vertical" /></div>
      </article>
      <article class="sort-demo-card">
        <h3>Horizontal List</h3>
        <div class="sort-demo-surface"><ListDemo id="horizontal" horizontal /></div>
      </article>
      <article class="sort-demo-card">
        <h3>Insert Mode</h3>
        <div class="sort-demo-surface"><ListDemo id="insert" insertion /></div>
      </article>
      <article class="sort-demo-card">
        <h3>Nested Trees</h3>
        <div class="sort-demo-surface"><NestedTabsDemo /></div>
      </article>
      <article class="sort-demo-card sort-demo-wide">
        <h3>Multi-Column</h3>
        <div class="sort-demo-surface"><MultiColumnDemo /></div>
      </article>
    </div>
  </Engine>
</section>
