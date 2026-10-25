<script lang="ts">
  import { getContext, onDestroy } from "svelte";
  import type { Engine } from "@snap-engine/core";
  import { Item as ItemObject, type Container } from "@snap-engine/snapsort";
  import { Item, Handle } from "@snap-engine/snapsort/svelte";
  const engine = getContext<Engine>("engine");
  const container = getContext<Container>("container");
  const adopted = new ItemObject(engine, container, { itemId: "first" });
  adopted.metadata = { saved: true };
  let visible = $state(true);
  let selected = $state(false);
  let report = $state("");
  onDestroy(() => adopted.destroy(false));
</script>

<button id="toggle-item" onclick={() => (visible = !visible)}
  >Toggle item</button
>
<button id="select-item" onclick={() => (selected = true)}>Select item</button>
<button
  id="inspect-item"
  onclick={() =>
    (report = JSON.stringify({
      active: adopted.hydrated,
      destroyed: adopted.destroyed,
      selected: adopted.selected,
      saved: adopted.metadata.saved,
      members: container.itemOrderedList.filter((item) => item === adopted)
        .length,
    }))}>Inspect item</button
>
<output id="item-report">{report}</output>
{#if visible}
  <Item item={adopted} itemId="first" {selected}
    ><Handle>First saved item</Handle></Item
  >
{/if}
<Item itemId="second">Second saved item</Item>
