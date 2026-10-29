<script lang="ts">
  import { Container, Ghost, Handle } from "@snap-engine/snapsort/svelte";
  import { defaultAnimations, type ContainerCallbacks, type SortEntry } from "@snap-engine/snapsort";
  import NestedInsertionNode from "./NestedInsertionNode.svelte";

  let { entry, collapsed, callbacks, toggle, parent = "root" }: {
    entry: Extract<SortEntry<string>, { isGhost: false }>;
    collapsed: Set<string>;
    callbacks: Pick<ContainerCallbacks, "getDropPriority">;
    toggle: (id: string) => void;
    parent?: string;
  } = $props();
  const open = $derived(!collapsed.has(entry.itemId));
  const hasChildren = $derived(entry.childTree?.entries.some(child => !child.isGhost));
</script>

<Container itemId={entry.itemId} className="tree-node" locked={false}
  metadata={{ tabId: entry.itemId }} data-tree-item={entry.itemId} data-tree-parent={parent}
  config={{ mode: "insertion", direction: "column", callbacks, animation: defaultAnimations }}>
  <div class="tree-row">
    <button class="tree-toggle" disabled={!hasChildren} aria-label={`Toggle ${entry.itemId}`}
      aria-expanded={hasChildren ? open : undefined}
      onpointerdown={event => event.stopPropagation()} onclick={() => toggle(entry.itemId)}>{open ? "−" : "+"}</button>
    <Handle className="tree-handle">{entry.value}</Handle>
  </div>
  {#if open && entry.childTree}
    {#each entry.childTree.entries as child (child.itemId)}
      {#if child.isGhost}
        <Ghost ghost={child.ghost} insertionMarker={{ thickness: 2, startInset: 16, endInset: 0 }} />
      {:else}
        <NestedInsertionNode entry={child} {collapsed} {callbacks} {toggle} parent={entry.itemId} />
      {/if}
    {/each}
  {/if}
</Container>
