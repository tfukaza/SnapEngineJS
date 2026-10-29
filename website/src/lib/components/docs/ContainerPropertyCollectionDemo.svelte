<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import {
    createSortEntries,
    createSortTree,
    defaultAnimations,
    applySortChange,
    type ContainerCallbacks,
    type GhostChangeEvent,
    type ItemMoveEvent,
  } from "@snap-engine/snapsort";
  import { Container, Ghost, Item } from "@snap-engine/snapsort/svelte";

  type Task = { key: string; label: string };
  let tasks = $state.raw(
    createSortTree(
      createSortEntries<Task>(
        [
          { key: "write", label: "Write outline" },
          { key: "review", label: "Review draft" },
          { key: "publish", label: "Publish" },
        ],
        (task) => task.key,
      ),
    ),
  );

  function onItemMove(event: ItemMoveEvent) {
    tasks = applySortChange(tasks, event);
  }

  function onGhostChange(event: GhostChangeEvent) {
    tasks = applySortChange(tasks, event);
  }

  const callbacks = {
    onItemMove,
    onGhostChange,
  } satisfies ContainerCallbacks;
</script>

<Engine id="container-property-collection">
  <Container
    itemId="container-property-collection-root"
    className="property-list"
    config={{ animation: defaultAnimations, callbacks }}
  >
    {#each tasks.entries as entry (entry.itemId)}
      {#if entry.isGhost}
        <Ghost ghost={entry.ghost} />
      {:else}
        <Item itemId={entry.itemId} className="property-item">
          {entry.value.label}
        </Item>
      {/if}
    {/each}
  </Container>
</Engine>

<style>
  :global(.property-list) {
    gap: 0.5rem;
    width: min(100%, 22rem);
    margin: 0 auto;
  }

  :global(.property-item) {
    align-items: flex-start !important;
    padding: 0.7rem 0.85rem !important;
    border: 1px solid rgb(58 42 34 / 18%);
    border-radius: 8px;
    background: white;
    cursor: grab;
  }
</style>
