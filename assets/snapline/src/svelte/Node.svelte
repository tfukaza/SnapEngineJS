<script lang="ts">
  import { useNodeGraph } from "./graph-context";
  import { mountObject } from "@snap-engine/core/internal";
  import {
    getRuntimeParent,
    provideRuntimeParent,
  } from "@snap-engine/core/internal/svelte";

  import { replaceCallbacks } from "../internal/binding-callbacks";
  import {
    NodeState,
    type NodeCallbacks,
    type SnapLineMetadata,
    type InitialNodeGeometry,
  } from "@snap-engine/snapline";
  import type { Engine } from "@snap-engine/core";

  import { onMount, setContext, getContext, tick, untrack } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { resizeRegionOwnerContext } from "./resize-region-context";

  let {
    id,
    className = "",
    initialGeometry: seed,
    minWidth = undefined,
    minHeight = undefined,
    metadata = {},
    callbacks = {},
    edgePan = true,
    elementProps = {},
    children,
  }: {
    /** Stable, application-supplied domain identity within this graph. */
    id: string;
    className?: string;
    initialGeometry: InitialNodeGeometry;
    minWidth?: number;
    minHeight?: number;
    metadata?: SnapLineMetadata;
    callbacks?: NodeCallbacks;
    edgePan?: boolean;
    /** Framework-native attributes and events for the outer node element. */
    elementProps?: HTMLAttributes<HTMLDivElement>;
    children: any;
  } = $props();
  const hostAttributes = $derived.by(() => {
    const attributes = { ...elementProps };
    delete attributes.style;
    return attributes;
  });
  let nodeDOM = $state.raw<HTMLDivElement | null>(null);
  let engine: Engine = getContext("engine");
  const identity = untrack(() => id);
  $effect(() => { if (id !== identity) throw new Error("SnapLine identity cannot change after mount; remount with a new key."); });
  let initialGeometry = $state.raw(untrack(() => ({ ...seed })));
  let activated = false;
  $effect(() => { if (!activated) initialGeometry = { ...seed }; });
  let mounted = $state(false);

  const runtimeNode = untrack(
    () =>
      new NodeState(engine, useNodeGraph(), {
        id,
        initialGeometry,
        minWidth,
        minHeight,
        metadata,
        callbacks: { ...callbacks },
        edgePan,
      }),
  );
  $effect(() => replaceCallbacks(runtimeNode.callbacks, callbacks));
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtimeNode,
      runtimeParent,
      () => {
        mounted = true;
        if (!activated) {
          runtimeNode.applyInitialGeometry(initialGeometry);
          activated = true;
        }
        runtimeNode.element = nodeDOM as HTMLElement;
        runtimeNode.hydrate();
        void tick().then(() => {
          if (mounted && runtimeNode.element)
            runtimeNode.scheduleGeometryUpdate();
        });

        return () => {
          mounted = false;
          runtimeNode.detachElement();
        };
      },
      true,
      nodeDOM,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("nodeState", runtimeNode);
  setContext(resizeRegionOwnerContext, runtimeNode);
  provideRuntimeParent(runtimeNode);
  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });

  /** Merges presentation changes without replaying mount seeds over engine-owned geometry. */
  function hostStyle(presentation: string | null | undefined): string {
    const geometry = activated ? runtimeNode.captureGeometry() : initialGeometry;
    const painted = activated ? nodeDOM?.style : null;
    const transform = painted?.transform || `translate(${geometry.x}px, ${geometry.y}px)`;
    const width = geometry.width !== undefined
      ? `width:${painted?.width || `${geometry.width}px`};` : "";
    const height = geometry.height !== undefined
      ? `height:${painted?.height || `${geometry.height}px`};` : "";
    return `${presentation ?? ""};position:absolute;left:0;top:0;transform-origin:top left;will-change:transform;transform:${transform};${width}${height}`;
  }

</script>

<div
  {...hostAttributes}
  bind:this={nodeDOM}
  data-snapline-type="node"
  class={className}
  style={hostStyle(elementProps.style)}
>
  {@render children()}
</div>
