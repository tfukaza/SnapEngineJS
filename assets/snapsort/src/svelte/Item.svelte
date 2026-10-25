<script lang="ts">
  import { mountObject } from "@snap-engine/core/internal";
  import { provideRuntimeParent } from "@snap-engine/core/internal/svelte";
  import { getContext, setContext, untrack } from "svelte";
  import { Item as SnapSortItem } from "@snap-engine/snapsort";
  import type { Container, ItemMetadata } from "@snap-engine/snapsort";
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
  const container = getContext<Container | undefined>("container");
  const initial = untrack(() => ({ item, itemId, metadata, selected }));

  if (!container) {
    throw new Error("SnapSort Item: must be rendered inside a Container.");
  }
  if (initial.metadata && "itemId" in initial.metadata) {
    throw new Error(
      "SnapSort Item: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.",
    );
  }
  if (!initial.itemId) {
    throw new Error("SnapSort Item: missing required `itemId` prop.");
  }

  const ownsItem = initial.item == null;
  const mergedClass = $derived(
    `snapsort-item ${classValue} ${className}`.trim(),
  );
  let resolvedItem = $state.raw<SnapSortItem | null>(null);
  let element: HTMLDivElement;

  const parent = container;
  const runtime = untrack(
    () =>
      initial.item ??
      new SnapSortItem(engine, parent, { itemId: initial.itemId }),
  );
  const runtimeParent = container;
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtime,
      runtimeParent,
      () => {
        if (runtime.engine !== engine || runtime.itemId !== initial.itemId) {
          throw new Error(
            "SnapSort Item: the supplied item must match its Engine and itemId.",
          );
        }
        if (!ownsItem && runtime.parent !== parent) {
          throw new Error(
            "SnapSort Item: the supplied item must belong to its surrounding Container.",
          );
        }
        if (metadata !== undefined) runtime.metadata = metadata;
        if (selected !== undefined) runtime.selected = selected;
        runtime.element = element;
        runtime.hydrate();
        if (!parent.itemOrderedList.includes(runtime))
          parent.attachItem(runtime);
        resolvedItem = runtime;
        item = runtime;

        return () => {
          resolvedItem = null;
          item = null;
          runtime.detachElement(element);
        };
      },
      ownsItem,
      element,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("item", runtime);
  provideRuntimeParent(runtime);

  $effect(() => {
    if (!resolvedItem) return;
    if (item !== resolvedItem) {
      throw new Error(
        "SnapSort Item: the `item` prop cannot change after mount.",
      );
    }
    if (itemId !== initial.itemId) {
      throw new Error(
        "SnapSort Item: the `itemId` prop cannot change after mount. Remount the Item with a new key.",
      );
    }
    if (metadata !== undefined) {
      if ("itemId" in metadata) {
        throw new Error(
          "SnapSort Item: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.",
        );
      }
      resolvedItem.metadata = metadata;
    }
    if (selected !== undefined) {
      resolvedItem.selected = selected;
    }
  });

  /** Binds the mirror during the same commit that renders an adopted replacement. */
  function bindItemElement(node: HTMLDivElement) {
    element = node;
    mountBinding();
    return { destroy: () => releaseBinding?.() };
  }
</script>

<div
  {...divProps}
  class={mergedClass}
  data-snapsort-item-id={initial.itemId}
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
