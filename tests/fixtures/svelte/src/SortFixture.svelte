<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import { Container } from "@snap-engine/snapsort/svelte";
  import {
    Container as ContainerObject,
    applySortChange,
    createSortEntries,
    createSortEntry,
    createSortTree,
    type SortMode,
    type SortChange,
  } from "@snap-engine/snapsort";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import Entries from "./Entries.svelte";
  let { mode }: { mode: SortMode } = $props();
  let tree = $state.raw(
    createSortTree([
      createSortEntry(
        "Left",
        "left",
        createSortTree(createSortEntries(["a", "b"], (value) => value)),
      ),
      createSortEntry(
        "Right",
        "right",
        createSortTree(createSortEntries(["c", "d"], (value) => value)),
      ),
    ]),
  );
  let engine = $state.raw<CoreEngine | null>(null);
  let root = $state.raw<ContainerObject | null>(null);
  let immediate = $state("");
  /** Applies semantic changes to the application-owned tree. */
  function apply(event: SortChange) {
    tree = applySortChange(tree, event);
  }
  /** Captures membership before the command returns. */
  function move(id: string) {
    const target = engine!.query
      .all(ContainerObject)
      .find((container) => container.itemId === id)!;
    root!.moveItem("a", target, 0);
    const item = target.itemOrderedList.find((item) => item.itemId === "a");
    immediate = `${item?.hydrated}:${item?.element?.isConnected}:${item?.element?.closest("[data-list]")?.getAttribute("data-list")}`;
  }
</script>

<button id="right" onclick={() => move("right")}>Right</button><button
  id="left"
  onclick={() => move("left")}>Left</button
><output id="immediate">{immediate}</output>
<Engine bind:engine style="height:500px"
  ><Container
    itemId="root"
    bind:container={root}
    config={{
      mode,
      direction: "row",
      callbacks: {
        onItemMove: apply,
        onItemSwap: apply,
        onItemRemove: apply,
        onGhostChange: apply,
      },
    }}
    style="gap:30px"><Entries {tree} /></Container
  ></Engine
>
