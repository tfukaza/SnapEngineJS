<script lang="ts">
  import { edgesToCss } from "@snap-engine/core/geometry";
  import {
    stockInsertionMarkerRectOptions,
    type GhostState,
    type InsertionMarkerRectOptions,
  } from "@snap-engine/snapsort";
  import {
    ghostOverlayKind,
    ghostRenderRect,
  } from "../internal/ghost-presentation";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type GhostProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    ghost: GhostState;
    children?: Snippet;
    className?: string;
    insertionMarker?: InsertionMarkerRectOptions;
  };

  let {
    ghost,
    children,
    class: classValue = "",
    className = "",
    insertionMarker,
    style = "",
    id = "spacer",
    ...divProps
  }: GhostProps = $props();

  const ghostStyle = $derived.by(() => {
    const rect = ghostRenderRect(
      ghost,
      insertionMarker ?? stockInsertionMarkerRectOptions,
    );
    if (ghostOverlayKind(ghost) !== undefined) {
      const marker = ghost.type === "insertion-marker";
      return (
        `position:absolute;left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;` +
        `height:${rect.height}px;margin:0;` +
        "pointer-events:none;box-sizing:border-box;z-index:1000;" +
        (marker
          ? "border:0;border-radius:999px;background:currentColor;color:rgb(37, 99, 235);"
          : "")
      );
    }
    const originalBox = ghost.original.dragSnapshot?.box ?? ghost.original.box;
    return (
      `width:${rect.width}px;height:${rect.height}px;` +
      `margin:${edgesToCss(originalBox.margin)};` +
      "box-sizing:border-box;"
    );
  });
  const mergedStyle = $derived(`${ghostStyle}${style}`);
  const mergedClass = $derived(
    `snapsort-ghost ${classValue} ${className}`.trim(),
  );

  /** Associates the framework element with its current transient runtime item. */
  function bindGhostElement(
    node: HTMLElement,
    initialGhostItem: GhostState["ghostItem"],
  ) {
    let ghostItem = initialGhostItem;
    ghostItem.element = node;
    ghostItem.hydrate();
    return {
      /** Transfers the element association when framework state replaces the ghost. */
      update(nextGhostItem: GhostState["ghostItem"]) {
        if (nextGhostItem === ghostItem) return;
        ghostItem.detachElement(node);
        ghostItem = nextGhostItem;
        ghostItem.element = node;
        ghostItem.hydrate();
      },
      /** Releases the runtime association before Svelte removes the element. */
      destroy() {
        ghostItem.detachElement(node);
      },
    };
  }
</script>

<div
  {...divProps}
  {id}
  class={mergedClass || undefined}
  data-snapsort-ghost={ghostOverlayKind(ghost)}
  data-snapsort-ghost-entry={ghost.type}
  data-snapsort-ghost-item-count={ghost.items.length}
  style={mergedStyle}
  use:bindGhostElement={ghost.ghostItem}
>
  {@render children?.()}
</div>
