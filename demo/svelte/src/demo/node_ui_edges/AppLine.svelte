<script lang="ts">
  import type { LineRecord } from "@snap-engine/snapline";
  import { Line } from "@snap-engine/snapline/svelte";
  let { line }: { line: LineRecord } = $props();
  const execution = $derived(typeof line.payload === "object" && line.payload !== null && "kind" in line.payload && line.payload.kind === "execution");
</script>
<Line {...line} pathStyle={execution ? "stroke:#f97316" : ""} showArrow={!execution} />
