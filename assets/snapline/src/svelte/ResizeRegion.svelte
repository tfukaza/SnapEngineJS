<script lang="ts">
  import { untrack } from "svelte";

  import { mountObject } from "@snap-engine/core/internal";

  import { ResizeRegionMirror, type ResizeHandle } from "@snap-engine/snapline";
  import { getContext, onMount, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    resizeRegionOwnerContext,
    type ResizeRegionOwner,
  } from "./resize-region-context";

  let {
    handle,
    children = undefined,
    style = undefined,
    ...elementProps
  }: Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    handle: ResizeHandle;
    children?: Snippet;
  } = $props();

  const node = getContext<ResizeRegionOwner>(resizeRegionOwnerContext);
  if (!node) {
    throw new Error("ResizeRegion must be rendered inside a Node or Group.");
  }

  let element: HTMLDivElement | null = null;

  const owner = node;
  const region = untrack(
    () => new ResizeRegionMirror(owner.engine, owner, handle),
  );
  const runtimeParent = node;
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      region,
      runtimeParent,
      () => {
        region.element = element;
        region.hydrate();

        return () => {
          region.detachElement();
        };
      },
      true,
      element,
    );
    return () => {
      releaseBinding?.();
    };
  }
  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });

  /** Returns this mounted resize surface's mirror. */
  export function getResizeRegionObject() {
    return region;
  }
</script>

<div
  {...elementProps}
  bind:this={element}
  data-snapline-part="resize-region"
  data-handle={handle}
  {style}
  style:pointer-events="auto"
  style:touch-action="none"
>
  {@render children?.()}
</div>
