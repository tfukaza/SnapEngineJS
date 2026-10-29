<script lang="ts">
  import { untrack } from "svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera } from "@snap-engine/snapzap/svelte";
  import { NodeGraph, Node } from "@snap-engine/snapline/svelte";
  import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/svelte";
  import { applySortChange, createSortEntry, defaultAnimations, type Container as ContainerObject, type SortChange } from "@snap-engine/snapsort";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { cardSizes, createScenarioTree } from "../../shared/sort-scenarios";
  let { url }: { url: string } = $props();
  const params = untrack(() => new URL(url, "http://localhost").searchParams);
  const wrapped = params.has("wrapped");
  let tree = $state.raw(createScenarioTree(wrapped));
  let visible = $state(true);
  let report = $state("");
  let root = $state.raw<ContainerObject | null>(null);
  let engine = $state.raw<CoreEngine | null>(null);
  $effect(() => { if (engine) Object.assign(window, { fixtureEngine: engine }); });
  /** Applies semantic callbacks through native application state. */
  function apply(event: SortChange) { tree = applySortChange(tree, event); }
</script>
{#snippet list()}
  <Container bind:container={root} itemId="scenario" data-testid="scenario-list" config={{ mode: params.get("mode") === "progressive" ? "progressive" : "euclidean", direction: wrapped ? "row" : "column", wrap: wrapped ? "auto" : "nowrap", animation: params.has("animated") ? defaultAnimations : null, callbacks: { onItemMove: apply, onItemRemove: apply, onItemSwap: apply, onGhostChange: apply } }} style={`width:${wrapped ? 360 : 180}px;gap:8px;align-items:flex-start;padding:10px;border:1px solid navy`}>
    {#each tree.entries as entry (entry.itemId)}{#if entry.isGhost}<Ghost ghost={entry.ghost} />{:else}<Item itemId={entry.itemId} style={`width:${wrapped ? cardSizes[entry.itemId].width : 160}px;height:${wrapped ? cardSizes[entry.itemId].height : 50}px;background:#cef;border:1px solid black;padding:0`}><Handle role="button" aria-label={`Card ${entry.itemId}`} style="width:100%;height:100%">{entry.value}</Handle></Item>{/if}{/each}
  </Container>
{/snippet}
<button id="move-end" onclick={() => report=String(root!.moveItem("a",root!,root!.itemOrderedList.length))}>Move a to end</button>
<button id="move-start" onclick={() => report=String(root!.moveItem("a",root!,0))}>Move a to start</button>
<button id="remove-a" onclick={() => report=String(root!.removeItem("a"))}>Remove a</button>
<button id="restore-a" onclick={() => tree={entries:[createSortEntry("a","a"),...tree.entries]}}>Restore a</button>
<button id="toggle-list" onclick={() => visible=!visible}>Toggle list</button>
<output id="command-result">{report}</output><output id="scenario-order">{tree.entries.filter(entry=>!entry.isGhost).map(entry=>entry.itemId).join(",")}</output>
<Engine bind:engine style="height:650px;width:1000px"><Camera panLock cameraConfig={{initialOrigin:"top-left"}}>
  {#if visible}{#if params.has("nested")}<NodeGraph><Node id="sort-node" initialGeometry={{x:180,y:100,width:230,height:330}} elementProps={{style:"background:#fed"}}><header data-testid="node-handle" style="height:40px">Drag node</header>{@render list()}</Node></NodeGraph>{:else}{@render list()}{/if}{/if}
</Camera></Engine>
