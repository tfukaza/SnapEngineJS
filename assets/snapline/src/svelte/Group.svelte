<script lang="ts">
  import { useNodeGraph } from "./graph-context";
  import { mountObject } from "@snap-engine/core/internal";
  import {
    getRuntimeParent,
    provideRuntimeParent,
  } from "@snap-engine/core/internal/svelte";

  import { replaceCallbacks } from "../internal/binding-callbacks";
  import {
    GroupState,
    type GroupCallbacks,
    type GroupContainEvent,
    type SnapLineMetadata,
    type InitialNodeGeometry,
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
    id,
    className = "",
    initialGeometry: seed,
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
    children = undefined,
  }: {
    /** Stable, application-supplied domain identity within this graph. */
    id: string;
    className?: string;
    initialGeometry: InitialNodeGeometry;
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
    children?: any;
  } = $props();

  let boxDOM: HTMLDivElement | null = null;
  let headerEl: HTMLElement | null = null;
  let engine: Engine = getContext("engine");
  const identity = untrack(() => id);
  $effect(() => { if (id !== identity) throw new Error("SnapLine identity cannot change after mount; remount with a new key."); });
  let initialGeometry = $state.raw(untrack(() => ({ ...seed })));
  let activated = false;
  $effect(() => { if (!activated) initialGeometry = { ...seed }; });
  let mounted = $state(false);
  let unregisterHeader: (() => void) | null = null;

  const runtimeGroup = untrack(
    () =>
      new GroupState(engine, useNodeGraph(), {
        id,
        initialGeometry,
        minWidth,
        minHeight,
        metadata,
        callbacks: { ...callbacks },
        groupCallbacks: { ...groupCallbacks },
        canContain,
        edgePan,
      }),
  );
  $effect(() => replaceCallbacks(runtimeGroup.callbacks, callbacks));
  $effect(() => replaceCallbacks(runtimeGroup.groupCallbacks, groupCallbacks));
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtimeGroup,
      runtimeParent,
      () => {
        mounted = true;
        if (!activated) {
          runtimeGroup.applyInitialGeometry(initialGeometry);
          activated = true;
        }
        runtimeGroup.element = boxDOM as HTMLElement;
        runtimeGroup.hydrate();
        void tick().then(() => {
          if (!mounted || !runtimeGroup.element) return;
          if (headerEl)
            unregisterHeader = runtimeGroup.registerDragHandle(headerEl);
          // Seed membership once siblings have mounted, positioned, and had their
          // hit boxes measured (a WRITE stage runs after READ_1's measure).
          runtimeGroup.schedule(() => runtimeGroup.refreshMembership(true), {
            stage: "WRITE_3",
            taskId: `${runtimeGroup.id}-seed`,
          });
        });

        return () => {
          mounted = false;
          unregisterHeader?.();
          unregisterHeader = null;
          if (boxDOM) runtimeGroup.detachElement(boxDOM);
        };
      },
      true,
      boxDOM,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("nodeState", runtimeGroup);
  setContext(resizeRegionOwnerContext, runtimeGroup);
  provideRuntimeParent(runtimeGroup);
  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });

</script>

<div
  bind:this={boxDOM}
  data-snapline-type="group"
  class={`snapline-group ${className}`}
  style={`transform:translate(${initialGeometry.x}px, ${initialGeometry.y}px);position: absolute; left:0; top:0; transform-origin: top left; will-change: transform; width: ${initialGeometry.width}px; height: ${initialGeometry.height}px;`}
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
  }
  .snapline-group-body {
    pointer-events: none;
  }
</style>
