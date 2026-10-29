<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import {
    createSortEntries,
    createSortTree,
    applySortChange,
    type ContainerCallbacks,
    type GhostChangeEvent,
    type ItemMoveEvent,
  } from "@snap-engine/snapsort";
  import { Container, Ghost, Item } from "@snap-engine/snapsort/svelte";

  type Task = { id: string; label: string };

  let todos = $state.raw(
    createSortTree(
      createSortEntries<Task>(
        [
          { id: "buy-milk", label: "Buy milk" },
          { id: "walk-dog", label: "Walk the dog" },
        ],
        (todo) => todo.id,
      ),
    ),
  );

  function onItemMove(event: ItemMoveEvent) {
    todos = applySortChange(todos, event);
  }

  function onGhostChange(event: GhostChangeEvent) {
    todos = applySortChange(todos, event);
  }

  const callbacks = {
    onItemMove,
    onGhostChange,
  } satisfies ContainerCallbacks;
</script>

<Engine id="container-intro-basic">
  <Container itemId="container-intro-basic-root" config={{ callbacks }}>
    {#each todos.entries as entry (entry.itemId)}
      {#if entry.isGhost}
        <Ghost ghost={entry.ghost} />
      {:else}
        <Item itemId={entry.itemId}>{entry.value.label}</Item>
      {/if}
    {/each}
  </Container>
</Engine>
