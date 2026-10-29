<script lang="ts">
  import { getContext, untrack } from "svelte";
  import { Container, Ghost, Handle, Item } from "@snap-engine/snapsort/svelte";
  import {
    createSortEntries,
    createSortTree,
    defaultAnimations,
    applySortChange,
    type SortChange,
  } from "@snap-engine/snapsort";

  let { id, horizontal = false, insertion = false }: {
    id: string;
    horizontal?: boolean;
    insertion?: boolean;
  } = $props();
  const motion = getContext<{ reduced: boolean }>("snapsort-motion");

  const labels = ["Try dragging", "these items", "up and down", "and drop."];
  let tree = $state.raw(createSortTree(createSortEntries(
    untrack(() => labels.map((label, index) => ({ id: `${id}-${index}`, label }))),
    (item) => item.id,
  )));

  /** Commits items and ghosts synchronously through Svelte's render tree. */
  function reduce(event: SortChange) {
    tree = applySortChange(tree, event);
  }

  const callbacks = {
    onItemMove: reduce,
    onGhostChange: reduce,
  };
</script>

<Container
  itemId={`${id}-root`}
  className={`sort-list ${horizontal ? "horizontal-list" : "vertical-list"} ${insertion ? "insertion-list" : ""}`}
  config={{
    direction: horizontal ? "row" : "column",
    mode: insertion ? "insertion" : "euclidean",
    animation: motion.reduced ? {} : defaultAnimations,
    callbacks,
  }}
  data-sort-demo={id}
  aria-label={horizontal ? "Reorder horizontal tiles" : "Reorder list items"}
>
  {#each tree.entries as entry (entry.itemId)}
    {#if entry.isGhost}
      <Ghost ghost={entry.ghost} className="sort-ghost" insertionMarker={{ thickness: 2, startInset: 0, endInset: 0 }} />
    {:else}
      <Item itemId={entry.itemId} className="sort-item" data-sort-id={entry.itemId}>
        <Handle className="sort-item-handle" aria-label={`Drag ${horizontal ? `tile ${labels.indexOf(entry.value.label) + 1}` : entry.value.label}`}>
          <span class="sort-grip" aria-hidden="true"></span>
          {#if !horizontal}<span>{entry.value.label}</span>{/if}
        </Handle>
      </Item>
    {/if}
  {/each}
</Container>
