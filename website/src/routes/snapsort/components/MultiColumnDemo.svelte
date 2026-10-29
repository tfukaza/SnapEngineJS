<script lang="ts">
  import { getContext } from "svelte";
  import { Container, Ghost, Handle, Item } from "@snap-engine/snapsort/svelte";
  import {
    createSortEntries,
    createSortEntry,
    createSortTree,
    defaultAnimations,
    applySortChange,
    type SortChange,
  } from "@snap-engine/snapsort";
  import { rejectDrop } from "@snap-engine/snapsort/callbacks";

  type ColumnValue = { id: string; label: string };
  const motion = getContext<{ reduced: boolean }>("snapsort-motion");
  let tree = $state.raw(createSortTree<ColumnValue>(
    ["left", "right"].map((column, index) => createSortEntry(
      { id: `column-${column}`, label: column },
      `column-${column}`,
      createSortTree(createSortEntries([
        { id: `column-item-${index * 2}`, label: "Try dragging" },
        { id: `column-item-${index * 2 + 1}`, label: "between columns" },
      ], (item) => item.id)),
    )),
  ));

  /** Keeps cross-column mutations atomic in the framework-owned collection. */
  function reduce(event: SortChange) {
    tree = applySortChange(tree, event);
  }
  const callbacks = {
    getDropPriority: rejectDrop,
    onItemMove: reduce,
    onGhostChange: reduce,
  };
</script>

<Container itemId="columns-root" className="sort-columns" config={{ direction: "row", callbacks }}>
  {#each tree.entries as column (column.itemId)}
    {#if !column.isGhost && column.childTree}
      <Container
        itemId={column.itemId}
        className="sort-column"
        config={{ direction: "column", animation: motion.reduced ? {} : defaultAnimations }}
        data-sort-column={column.value.label}
        aria-label={`${column.value.label} column`}
      >
        {#each column.childTree.entries as entry (entry.itemId)}
          {#if entry.isGhost}
            <Ghost ghost={entry.ghost} className="sort-ghost" />
          {:else}
            <Item itemId={entry.itemId} className="sort-item" data-sort-id={entry.itemId}>
              <Handle className="sort-item-handle" aria-label={`Drag ${entry.value.label}`}>
                <span class="sort-grip" aria-hidden="true"></span>
                <span>{entry.value.label}</span>
              </Handle>
            </Item>
          {/if}
        {/each}
      </Container>
    {/if}
  {/each}
</Container>
