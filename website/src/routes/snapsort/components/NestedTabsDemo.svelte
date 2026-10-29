<script lang="ts">
  import { getContext } from "svelte";
  import { Container, Ghost } from "@snap-engine/snapsort/svelte";
  import {
    createSortEntry,
    createSortTree,
    defaultAnimations,
    applySortChange,
    type ContainerCallbacks,
    type DropPriorityEvent,
    type SortEntry,
    type SortTree,
    type SortChange,
  } from "@snap-engine/snapsort";
  import { rejectDrop } from "@snap-engine/snapsort/callbacks";
  import TabNode, { type TabValue } from "./TabNode.svelte";
  const motion = getContext<{ reduced: boolean }>("snapsort-motion");

  /** Builds a tab that can receive subtabs even when initially empty. */
  function tab(id: string, label: string, children: Extract<SortEntry<TabValue>, { isGhost: false }>[] = []) {
    return createSortEntry({ id, label }, id, createSortTree(children));
  }

  let tree = $state.raw(createSortTree([
    tab("tab-1", "Tab 1"),
    tab("tab-2", "Tab 2"),
    tab("tab-3", "Tab 3", [tab("subtab-1", "Subtab 1"), tab("subtab-2", "Subtab 2")]),
    tab("tab-4", "Tab 4"),
  ]));
  let collapsed = $state(new Set<string>());
  let selected = $state("tab-1");

  /** Finds a stable tab identity anywhere in the framework-owned hierarchy. */
  function find(current: SortTree<TabValue>, id: string): Extract<SortEntry<TabValue>, { isGhost: false }> | null {
    for (const entry of current.entries) {
      if (entry.isGhost) continue;
      if (entry.itemId === id) return entry;
      const child = entry.childTree ? find(entry.childTree, id) : null;
      if (child) return child;
    }
    return null;
  }

  /** Applies each SnapSort structural command before the next layout read. */
  function reduce(event: SortChange) {
    tree = applySortChange(tree, event);
  }

  /** Keeps expansion attached to tab identity when a subtree moves. */
  function toggle(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    collapsed = next;
  }

  /** Rejects cycles and collapsed destinations while leaving placement to insertion targeting. */
  function rejectInvalidDestination(event: DropPriorityEvent): number | undefined {
    const id = event.containerMetadata.tabId;
    if (typeof id !== "string") return undefined;
    for (const itemId of event.itemIds) {
      const entry = find(tree, itemId);
      const containsTarget = entry?.childTree && find(entry.childTree, id);
      if (entry && (itemId === id || containsTarget)) return rejectDrop(event);
    }
    if (collapsed.has(id)) return rejectDrop(event);
    return undefined;
  }

  const nestedCallbacks = {
    getDropPriority: rejectInvalidDestination,
    getItemHitbox: (event) => ({ shape: "rect", rect: { ...event.defaultRect, height: 34 } }),
  } satisfies ContainerCallbacks;
  const rootCallbacks = {
    ...nestedCallbacks,
    onItemMove: reduce,
    onGhostChange: reduce,
  } satisfies ContainerCallbacks;
</script>

<Container
  itemId="tabs-root"
  className="sort-tabs"
  config={{
    mode: "insertion",
    direction: "column",
    callbacks: rootCallbacks,
    animation: motion.reduced ? {} : defaultAnimations,
  }}
  aria-label="Document tabs and subtabs"
  data-sort-demo="nested"
>
  {#each tree.entries as entry (entry.itemId)}
    {#if entry.isGhost}
      <Ghost ghost={entry.ghost} className="sort-ghost" insertionMarker={{ thickness: 2, startInset: 0, endInset: 0 }} />
    {:else}
      <TabNode {entry} {collapsed} {selected} callbacks={nestedCallbacks} ontoggle={toggle} onselect={(id) => { selected = id; }} />
    {/if}
  {/each}
</Container>
