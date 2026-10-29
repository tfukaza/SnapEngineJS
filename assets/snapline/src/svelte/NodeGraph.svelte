<script lang="ts">
  import { flushSync, onMount, untrack, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { useSnapEngine } from "@snap-engine/core/svelte";
  import { mountObject } from "@snap-engine/core/internal";
  import { getRuntimeParent, provideRuntimeParent } from "@snap-engine/core/internal/svelte";
  import { GraphController, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { provideNodeGraph } from "./graph-context";

  let { children, callbacks = {}, style = "", ...props }: HTMLAttributes<HTMLDivElement> & {
    children?: Snippet; callbacks?: NodeGraphCallbacks;
  } = $props();
  const engine = useSnapEngine();
  const parent = getRuntimeParent();
  const callbackRecord = untrack(() => ({ ...callbacks }));
  let host: HTMLDivElement;
  const graph = new GraphController(engine, null, {
    adapter: { commit: (change) => flushSync(change) }, callbacks: callbackRecord,
  });
  $effect(() => { graph.callbacks = callbacks; });
  provideNodeGraph(graph);
  provideRuntimeParent(graph);
  onMount(() => mountObject(graph, parent, () => { graph.element = host; graph.hydrate(); return () => graph.detachElement(); }, true, host));
</script>

<div {...props} bind:this={host} data-snapline-type="graph" style={`position:absolute;inset:0;${style}`}>
  {@render children?.()}
</div>
