<script lang="ts">
  import { pixelIconPath } from "./pixel-icons";

  let { icon, progress = 1 }: { icon: number; progress?: number } = $props();
  const path = $derived(pixelIconPath(icon, progress));
</script>

<svg viewBox="0 0 32 32" fill="#000" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
  <path d={path} />
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
</style>
