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
    NodeMirror,
    type NodeCallbacks,
    type GeometryChangeEvent,
    type NodeResizeEvent,
    type SnapLineMetadata,
  } from "@snap-engine/snapline";
  import type { Engine } from "@snap-engine/core";

  import { onMount, setContext, getContext, tick, untrack } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { blur } from "svelte/transition";
  import { resizeRegionOwnerContext } from "./resize-region-context";

  let {
    id = undefined,
    className = "",
    nodeObject = null,
    x = 0,
    y = 0,
    width = undefined,
    height = undefined,
    minWidth = undefined,
    minHeight = undefined,
    metadata = {},
    callbacks = {},
    edgePan = true,
    onGeometryCommit = undefined,
    onSizeChange = undefined,
    elementProps = {},
    children,
  }: {
    /** Stable domain identity; minted when omitted (supply for persistence). */
    id?: string;
    className?: string;
    nodeObject?: NodeMirror | null;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    metadata?: SnapLineMetadata;
    callbacks?: NodeCallbacks;
    edgePan?: boolean;
    onGeometryCommit?: (event: GeometryChangeEvent) => void;
    onSizeChange?: (event: NodeResizeEvent) => void;
    /** Framework-native attributes and events for the outer node element. */
    elementProps?: HTMLAttributes<HTMLDivElement>;
    children: any;
  } = $props();
  let nodeDOM: HTMLDivElement | null = null;
  let engine: Engine = getContext("engine");
  const ownsNode = untrack(() => nodeObject == null);
  const suppliedObject = untrack(() => nodeObject);
  let initialGeometry = $state(untrack(() => ({ x, y, width, height })));
  let mounted = $state(false);
  $effect(() => {
    if (!mounted) initialGeometry = { x, y, width, height };
  });
  let originalCallbacks: NodeCallbacks = {};

  const runtimeNode = untrack(
    () =>
      suppliedObject ??
      new NodeMirror(engine, null, {
        id,
        minWidth,
        minHeight,
        metadata,
        callbacks: {},
        edgePan,
      }),
  );
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtimeNode,
      runtimeParent,
      () => {
        if (runtimeNode.engine !== engine)
          throw new Error("The supplied Node belongs to another Engine.");
        mounted = true;
        runtimeNode.worldTransform = { x, y };
        runtimeNode.element = nodeDOM as HTMLElement;
        runtimeNode.hydrate();
        runtimeNode.writeTransform();
        originalCallbacks = { ...runtimeNode.callbacks };
        runtimeNode.callbacks.canStartDrag = (event) =>
          distinctHandlersAllow(
            event,
            originalCallbacks.canStartDrag,
            callbacks.canStartDrag,
          );
        runtimeNode.callbacks.resolveDragPosition = (event) =>
          callbacks.resolveDragPosition?.(event) ??
          originalCallbacks.resolveDragPosition?.(event) ?? {
            x: event.x,
            y: event.y,
          };
        runtimeNode.callbacks.resolveSelectionMode = (event) =>
          callbacks.resolveSelectionMode?.(event) ??
          originalCallbacks.resolveSelectionMode?.(event) ??
          "replace";
        runtimeNode.callbacks.resolveNewLine = (event) => {
          const resolver =
            callbacks.resolveNewLine ?? originalCallbacks.resolveNewLine;
          return resolver?.(event);
        };
        runtimeNode.callbacks.onDragStart = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onDragStart,
            callbacks.onDragStart,
          );
        runtimeNode.callbacks.onDrag = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onDrag,
            callbacks.onDrag,
          );
        runtimeNode.callbacks.onSelectionChange = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onSelectionChange,
            callbacks.onSelectionChange,
          );
        runtimeNode.callbacks.onGeometryCommit = (event) =>
          notifyDistinctHandlers(
            event,
            originalCallbacks.onGeometryCommit,
            callbacks.onGeometryCommit,
            onGeometryCommit,
          );
        runtimeNode.callbacks.onSizeChange = (event) => {
          notifyDistinctHandlers(
            event,
            originalCallbacks.onSizeChange,
            callbacks.onSizeChange,
            onSizeChange,
          );
        };
        runtimeNode.callbacks.onLinesChanged = (event) => {
          notifyDistinctHandlers(
            event,
            originalCallbacks.onLinesChanged,
            callbacks.onLinesChanged,
          );
        };
        void tick().then(() => {
          if (mounted && runtimeNode.element)
            runtimeNode.remeasureDomGeometry();
        });

        return () => {
          mounted = false;
          runtimeNode.callbacks.canStartDrag = originalCallbacks.canStartDrag;
          runtimeNode.callbacks.resolveDragPosition =
            originalCallbacks.resolveDragPosition;
          runtimeNode.callbacks.resolveSelectionMode =
            originalCallbacks.resolveSelectionMode;
          runtimeNode.callbacks.resolveNewLine =
            originalCallbacks.resolveNewLine;
          runtimeNode.callbacks.onDragStart = originalCallbacks.onDragStart;
          runtimeNode.callbacks.onDrag = originalCallbacks.onDrag;
          runtimeNode.callbacks.onGeometryCommit =
            originalCallbacks.onGeometryCommit;
          runtimeNode.callbacks.onSelectionChange =
            originalCallbacks.onSelectionChange;
          runtimeNode.callbacks.onLinesChanged =
            originalCallbacks.onLinesChanged;
          runtimeNode.callbacks.onSizeChange = originalCallbacks.onSizeChange;
          runtimeNode.detachElement();
        };
      },
      ownsNode,
      nodeDOM,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("nodeObject", runtimeNode);
  setContext(resizeRegionOwnerContext, runtimeNode);
  provideRuntimeParent(runtimeNode);
  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });

  $effect(() => {
    const geometry = { x, y, width, height };
    if (!mounted) return;
    const object = untrack(() => runtimeNode);
    object.worldTransform = { x: geometry.x, y: geometry.y };
    if (geometry.width != null || geometry.height != null) {
      object.setSizeState(
        geometry.width ?? object.hitBox.width,
        geometry.height ?? object.hitBox.height,
      );
    }
    object.scheduleGeometryWrite();
  });

  /** Returns the mirror owned or adopted by this mounted node binding. */
  export function getNodeObject() {
    return runtimeNode;
  }
</script>

<div
  {...elementProps}
  bind:this={nodeDOM}
  data-snapline-type="node"
  class={className}
  style={`position:absolute;transform-origin:top left;will-change:transform;transform:translate(${initialGeometry.x}px, ${initialGeometry.y}px);`}
  style:width={initialGeometry.width != null
    ? `${initialGeometry.width}px`
    : undefined}
  style:height={initialGeometry.height != null
    ? `${initialGeometry.height}px`
    : undefined}
  transition:blur|global={{ duration: 200 }}
>
  {@render children()}
</div>
