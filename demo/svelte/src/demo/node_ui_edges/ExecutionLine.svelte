<script lang="ts">
  import type { LineRecord } from "@snap-engine/snapline";
  import { Line } from "@snap-engine/snapline/svelte";

  let { line, color }: { line: LineRecord; color: string } = $props();
</script>

<Line {...line} pathStyle={`stroke:${color}`} showArrow={false} />
