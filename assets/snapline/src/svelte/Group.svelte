<script lang="ts">
  import { mountObject } from "@snap-engine/core/internal";
  import {
    getRuntimeParent,
    provideRuntimeParent,
  } from "@snap-engine/core/internal/svelte";

  import {
    distinctHandlersAllow,
    notifyDistinctHandlers,
  } from "../internal/binding-callbacks";
  import {
    GroupNodeMirror,
    type GroupCallbacks,
    type GroupContainEvent,
    type GroupMembershipEvent,
    type GeometryChangeEvent,
    type SnapLineMetadata,
  } from "@snap-engine/snapline";
  import type { Engine } from "@snap-engine/core";
  import {
    onMount,
    getContext,
    setContext,
    tick,
    untrack,
    type Snippet,
  } from "svelte";
  import { resizeRegionOwnerContext } from "./resize-region-context";

  let {
    id = undefined,
    className = "",
    groupObject = null,
    x = 0,
    y = 0,
    width = 400,
    height = 300,
    title = "Group",
    headerContent = undefined,
    // Min sizes default in core (DEFAULT_GROUP_CONFIG); undefined passes through.
    minWidth = undefined,
    minHeight = undefined,
    metadata = {},
    callbacks = {},
    groupCallbacks = {},
    canContain = undefined,
    edgePan = true,
    onMembershipChange = undefined,
    onGeometryCommit = undefined,
    children = undefined,
  }: {
    /** Stable domain identity; minted when omitted (supply for persistence). */
    id?: string;
    className?: string;
    groupObject?: GroupNodeMirror | null;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    title?: string;
    /** Consumer-rendered header contents. `title` remains the fallback. */
    headerContent?: Snippet;
    minWidth?: number;
    minHeight?: number;
    metadata?: SnapLineMetadata;
    callbacks?: import("@snap-engine/snapline").NodeCallbacks;
    groupCallbacks?: GroupCallbacks;
    canContain?: (event: GroupContainEvent) => boolean;
    edgePan?: boolean;
    onMembershipChange?: (event: GroupMembershipEvent) => void;
    onGeometryCommit?: (event: GeometryChangeEvent) => void;
    children?: any;
  } = $props();

  let boxDOM: HTMLDivElement | null = null;
  let headerEl: HTMLElement | null = null;
  let engine: Engine = getContext("engine");
  const ownsGroup = untrack(() => groupObject == null);
  const suppliedObject = untrack(() => groupObject);
  let initialGeometry = $state(untrack(() => ({ x, y, width, height })));
  let mounted = $state(false);
  $effect(() => {
    if (!mounted) initialGeometry = { x, y, width, height };
  });
  let unregisterHeader: (() => void) | null = null;
  let originalCallbacks: import("@snap-engine/snapline").NodeCallbacks = {};
  let originalGroupCallbacks: GroupCallbacks = {};

  const runtimeGroup = untrack(
    () =>
      suppliedObject ??
      new GroupNodeMirror(engine, null, {
        id,
        width,
        height,
        minWidth,
        minHeight,
        metadata,
        callbacks: {},
        groupCallbacks: {},
        canContain,
        edgePan,
      }),
  );
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtimeGroup,
      runtimeParent,
      () => {
        if (runtimeGroup.engine !== engine)
          throw new Error("The supplied Group belongs to another Engine.");
        mounted = true;
        runtimeGroup.worldTransform = { x, y };
        runtimeGroup.element = boxDOM as HTMLElement;
        runtimeGroup.hydrate();
        runtimeGroup.writeTransform();
        originalCallbacks = { ...runtimeGroup.callbacks };
        originalGroupCallbacks = { ...runtimeGroup.groupCallbacks };
        runtimeGroup.callbacks.canStartDrag = (event) =>
          distinctHandlersAllow(
            event,
            originalCallbacks.canStartDrag,
            callbacks.canStartDrag,
          );
        runtimeGroup.callbacks.resolveSelectionMode = (event) =>
          callbacks.resolveSelectionMode?.(event) ??
          originalCallbacks.resolveSelectionMode?.(event) ??
          "replace";
        runtimeGroup.callbacks.resolveNewLine = (event) => {
          const resolver =
            callbacks.resolveNewLine ?? originalCallbacks.resolveNewLine;
          return resolver?.(event);
        };
        runtimeGroup.callbacks.onDragStart = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onDragStart,
            callbacks.onDragStart,
          );
        runtimeGroup.callbacks.onDrag = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onDrag,
            callbacks.onDrag,
          );
        runtimeGroup.callbacks.onSelectionChange = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onSelectionChange,
            callbacks.onSelectionChange,
          );
        runtimeGroup.groupCallbacks.onMembershipChange = (event) =>
          notifyDistinctHandlers(
            event,
            originalGroupCallbacks.onMembershipChange,
            groupCallbacks.onMembershipChange,
            onMembershipChange,
          );
        // Resize is handled by the core edge/corner hitboxes and writes live size
        // directly; the consumer persists the committed size.
        runtimeGroup.callbacks.onSizeChange = (event) => {
          notifyDistinctHandlers(
            event,
            originalCallbacks.onSizeChange,
            callbacks.onSizeChange,
          );
        };
        runtimeGroup.callbacks.onGeometryCommit = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onGeometryCommit,
            callbacks.onGeometryCommit,
            onGeometryCommit,
          );
        // Register the header after element ownership so its move alias wins.
        // The mounted geometry effect seeds collision dimensions and the first paint.
        void tick().then(() => {
          if (!mounted || !runtimeGroup.element) return;
          if (headerEl)
            unregisterHeader = runtimeGroup.registerDragHandle(headerEl);
          // Seed membership once siblings have mounted, positioned, and had their
          // hit boxes measured (a WRITE stage runs after READ_1's measure).
          runtimeGroup.schedule(() => runtimeGroup.refreshMembership(true), {
            stage: "WRITE_3",
            queueId: `${runtimeGroup.id}-seed`,
          });
        });

        return () => {
          mounted = false;
          unregisterHeader?.();
          unregisterHeader = null;
          runtimeGroup.callbacks.canStartDrag = originalCallbacks.canStartDrag;
          runtimeGroup.callbacks.resolveSelectionMode =
            originalCallbacks.resolveSelectionMode;
          runtimeGroup.callbacks.resolveNewLine =
            originalCallbacks.resolveNewLine;
          runtimeGroup.callbacks.onDragStart = originalCallbacks.onDragStart;
          runtimeGroup.callbacks.onDrag = originalCallbacks.onDrag;
          runtimeGroup.callbacks.onGeometryCommit =
            originalCallbacks.onGeometryCommit;
          runtimeGroup.callbacks.onSelectionChange =
            originalCallbacks.onSelectionChange;
          runtimeGroup.callbacks.onSizeChange = originalCallbacks.onSizeChange;
          runtimeGroup.groupCallbacks.onMembershipChange =
            originalGroupCallbacks.onMembershipChange;
          if (boxDOM) runtimeGroup.detachElement(boxDOM);
        };
      },
      ownsGroup,
      boxDOM,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("nodeObject", runtimeGroup);
  setContext(resizeRegionOwnerContext, runtimeGroup);
  provideRuntimeParent(runtimeGroup);
  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });

  // One engine commit keeps position and size in the same painted frame.
  $effect(() => {
    const nextX = x;
    const nextY = y;
    const nextWidth = width;
    const nextHeight = height;
    if (!mounted) return;
    const object = untrack(() => runtimeGroup);
    object.worldTransform = { x: nextX, y: nextY };
    object.setSizeState(nextWidth, nextHeight);
    object.scheduleGeometryWrite();
  });

  /** Returns the mirror owned or adopted by this mounted group binding. */
  export function getNodeObject() {
    return runtimeGroup;
  }
</script>

<div
  bind:this={boxDOM}
  data-snapline-type="group"
  class={`snapline-group ${className}`}
  style={`transform:translate(${initialGeometry.x}px, ${initialGeometry.y}px);position: absolute; transform-origin: top left; will-change: transform; width: ${initialGeometry.width}px; height: ${initialGeometry.height}px;`}
>
  <header
    bind:this={headerEl}
    class="snapline-group-header"
    data-snapline-part="group-header"
  >
    {#if headerContent}
      {@render headerContent()}
    {:else}
      <span>{title}</span>
    {/if}
  </header>
  <div class="snapline-group-body">
    {@render children?.()}
  </div>
</div>

<style>
  /* The box sits behind its members and must not steal their pointer events. */
  .snapline-group {
    box-sizing: border-box;
    pointer-events: none;
  }
  .snapline-group-header {
    pointer-events: auto;
    cursor: grab;
  }
  .snapline-group-body {
    pointer-events: none;
  }
</style>
