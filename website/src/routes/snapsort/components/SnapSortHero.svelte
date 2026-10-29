<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as SnapEngine } from "@snap-engine/core";
  import ToucanLessonDemo from "$lib/demos/ToucanLessonDemo.svelte";

  let { debugLayout, engine = $bindable<SnapEngine | null>(null) }: {
    debugLayout: boolean;
    engine?: SnapEngine | null;
  } = $props();
</script>

<section class="snapsort-hero" aria-labelledby="snapsort-heading">
  <div class="snapsort-hero-copy">
    <h1 id="snapsort-heading">Smooth and<br />Snappy<br />Draggable UI</h1>
  </div>
  <div class="snapsort-hero-demo">
    <Engine id="snapsort-lesson" bind:engine debug={debugLayout} className="snapsort-lesson-engine">
      <ToucanLessonDemo autoplay={false} embedded />
    </Engine>
  </div>
</section>
