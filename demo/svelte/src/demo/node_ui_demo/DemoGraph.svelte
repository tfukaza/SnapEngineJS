<script lang="ts">
  import type { Snippet } from "svelte";
  import { NodeGraph, Line } from "@snap-engine/snapline/svelte";
  import { applyLineConnect, applyLineRemove, type LineRecord, type NodeGraphCallbacks } from "@snap-engine/snapline";
  let { children }: { children?: Snippet } = $props();
  let lines = $state.raw<readonly LineRecord[]>([]);
  const callbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
    onLineConnect: event => { lines = applyLineConnect(lines, event); },
    onLineRemove: event => { lines = applyLineRemove(lines, event); },
  };
</script>
<NodeGraph {callbacks}>
  {#each lines as line (line.id)}<Line {...line} />{/each}
  {@render children?.()}
</NodeGraph>
