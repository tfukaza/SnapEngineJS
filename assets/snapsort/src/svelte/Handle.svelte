<script lang="ts">
  import { getContext, type Snippet } from "svelte";
  import type { Action } from "svelte/action";
  import type { HTMLAttributes } from "svelte/elements";
  import type { Item } from "@snap-engine/snapsort";

  type HandleProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children: Snippet;
    className?: string;
  };

  let {
    children,
    style = "",
    class: classValue = "",
    className = "",
    ...divProps
  }: HandleProps = $props();

  const item = getContext<Item | undefined>("item");
  if (!item)
    throw new Error(
      "SnapSort Handle must be rendered inside an Item or Container.",
    );
  const mergedClass = $derived(
    `snapsort-handle ${classValue} ${className}`.trim(),
  );

  /** Registers this handle for the mounted lifetime of its surrounding item. */
  const inputAlias: Action<HTMLElement> = (node) => {
    item.addInputAlias(node);
    return { destroy: () => item.removeInputAlias(node) };
  };
</script>

<div {...divProps} class={mergedClass} use:inputAlias {style}>
  {@render children()}
</div>
