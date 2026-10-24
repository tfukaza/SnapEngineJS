<script lang="ts">
  import { getContext, setContext, onDestroy, untrack } from "svelte";
  import { Item as SnapSortItem } from "@snap-engine/snapsort";
  import type {
    Container,
    ItemMetadata,
  } from "@snap-engine/snapsort";
  import type { Engine } from "@snap-engine/core";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type ItemProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children: Snippet;
    className?: string;
    item?: SnapSortItem | null;
    itemId: string;
    metadata?: ItemMetadata;
    selected?: boolean;
  };

  let {
    children,
    itemId,
    style = "",
    class: classValue = "",
    className = "",
    item = $bindable<SnapSortItem | null>(null),
    metadata,
    selected,
    ...divProps
  }: ItemProps = $props();

  const engine: Engine = getContext("engine");
  const container: Container | null = getContext("container");
  const initial = untrack(() => ({ item, itemId, metadata, selected }));

  if (!container) {
    throw new Error("SnapSort Item: must be rendered inside a Container.");
  }
  if (initial.metadata && "itemId" in initial.metadata) {
    throw new Error("SnapSort Item: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.");
  }
  if (!initial.itemId) {
    throw new Error("SnapSort Item: missing required `itemId` prop.");
  }

  const ownsItem = initial.item == null;
  const resolvedItem =
    initial.item ??
    new SnapSortItem(engine, container, { itemId: initial.itemId });
  const mergedClass = $derived(`snapsort-item ${classValue} ${className}`.trim());

  if (resolvedItem.engine !== engine) {
    throw new Error("SnapSort Item: the supplied `item` belongs to another Engine.");
  }
  if (!ownsItem && resolvedItem.parent !== container) {
    throw new Error(
      "SnapSort Item: the supplied `item` must already belong to the surrounding Container.",
    );
  }
  if (!ownsItem && resolvedItem.itemId !== initial.itemId) {
    throw new Error(
      "SnapSort Item: the supplied `item` ID must exactly match the `itemId` prop.",
    );
  }
  item = resolvedItem;
  setContext("item", resolvedItem);

  if (initial.metadata !== undefined) {
    resolvedItem.metadata = initial.metadata;
  }
  if (initial.selected !== undefined) {
    resolvedItem.selected = initial.selected;
  }

  $effect(() => {
    if (item !== resolvedItem) {
      throw new Error("SnapSort Item: the `item` prop cannot change after mount.");
    }
    if (itemId !== initial.itemId) {
      throw new Error(
        "SnapSort Item: the `itemId` prop cannot change after mount. Remount the Item with a new key.",
      );
    }
    if (metadata !== undefined) {
      if ("itemId" in metadata) {
        throw new Error("SnapSort Item: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.");
      }
      resolvedItem.metadata = metadata;
    }
    if (selected !== undefined) {
      resolvedItem.selected = selected;
    }
  });

  /** Binds the DOM element and synchronizes adopted ordering during Svelte's commit. */
  function bindItemElement(element: HTMLDivElement) {
    resolvedItem.element = element;
    if (
      !ownsItem &&
      resolvedItem.parent === container &&
      !container!.itemOrderedList.includes(resolvedItem)
    ) {
      // Adopted items must enter live ordering now so drag-start handoff can
      // activate a newly mounted replacement immediately.
      container!.attachItem(resolvedItem);
    }
    return {
      /** Releases only the association; Svelte removes its own element. */
      destroy() {
        resolvedItem.detachElement(element);
      },
    };
  }

  onDestroy(() => {
    if (ownsItem) {
      resolvedItem.destroy(false);
    }
  });
</script>

<div
  {...divProps}
  class={mergedClass}
  data-snapsort-item-id={resolvedItem.itemId}
  use:bindItemElement
  {style}
>
  {@render children()}
</div>

<style>
  .snapsort-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--size-4);
    box-sizing: border-box;
  }
</style>
