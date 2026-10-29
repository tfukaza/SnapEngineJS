<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import { Container, Ghost } from "@snap-engine/snapsort/svelte";
  import {
    createSortEntry, createSortTree, applySortChange, defaultAnimations,
    DROP_REJECT_PRIORITY, type ContainerCallbacks, type DropPriorityEvent,
    type SortEntry, type SortChange,
  } from "@snap-engine/snapsort";
  import NestedInsertionNode from "./NestedInsertionNode.svelte";

  /** Every tab can receive children, including initially empty tabs. */
  function tab(id: string, children: Extract<SortEntry<string>, { isGhost: false }>[] = []) {
    return createSortEntry(id, id, createSortTree(children));
  }

  let tree = $state.raw(createSortTree([
    tab("tab-1"), tab("tab-2"),
    tab("tab-3", [tab("subtab-1"), tab("subtab-2")]),
    tab("tab-4"),
  ]));
  let collapsed = $state(new Set<string>());

  /** Apply structural commands to framework state before the next layout read. */
  function reduce(event: SortChange) {
    tree = applySortChange(tree, event);
  }

  /** Keep expansion state attached to stable tab identity across moves. */
  function toggle(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    collapsed = next;
  }

  /** Collapsed tabs reject children; all other destinations use default targeting. */
  function rejectCollapsed(event: DropPriorityEvent) {
    return collapsed.has(String(event.containerMetadata.tabId)) ? DROP_REJECT_PRIORITY : undefined;
  }

  const nestedCallbacks = { getDropPriority: rejectCollapsed } satisfies ContainerCallbacks;
  const callbacks = {
    ...nestedCallbacks,
    onItemMove: reduce,
    onGhostChange: reduce,
  } satisfies ContainerCallbacks;
</script>

<div class="insertion-tree-demo">
  <h1>Nested insertion targeting</h1>
  <p>Move the pointer left or right at a shared gap to choose its nesting depth.</p>
  <Engine id="nested-insertion-engine">
    <Container itemId="tree-root" className="insertion-tree" data-tree-root
      config={{ mode: "insertion", direction: "column", callbacks, animation: defaultAnimations }}>
      {#each tree.entries as entry (entry.itemId)}
        {#if entry.isGhost}
          <Ghost ghost={entry.ghost} insertionMarker={{ thickness: 2, startInset: 0, endInset: 0 }} />
        {:else}
          <NestedInsertionNode {entry} {collapsed} callbacks={nestedCallbacks} {toggle} />
        {/if}
      {/each}
    </Container>
  </Engine>
</div>

<style>
  .insertion-tree-demo { padding: 40px; }
  :global(.insertion-tree-demo .snapsort-container) {
    display: flex;
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    gap: 0;
    margin: 0;
    padding: 0;
    border: 0;
    min-height: 0;
    box-sizing: border-box;
  }
  :global(.insertion-tree-demo .insertion-tree) { width: 320px; }
  :global(.insertion-tree-demo .tree-node) { width: 100%; }
  :global(.insertion-tree-demo .tree-node > .tree-node) {
    margin-left: 16px;
    width: calc(100% - 16px);
  }
  :global(.insertion-tree-demo .tree-row) {
    display: flex;
    height: 34px;
    box-sizing: border-box;
    border: 1px solid #aaa;
    background: white;
  }
  :global(.insertion-tree-demo .tree-toggle) { width: 24px; padding: 0; }
  :global(.insertion-tree-demo .tree-handle) {
    display: flex;
    align-items: center;
    flex: 1;
    cursor: grab;
    touch-action: none;
  }
</style>
