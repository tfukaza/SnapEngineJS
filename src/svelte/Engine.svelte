<script lang="ts">
  import { observeHydration } from "../internal";
  import {
    onDestroy,
    onMount,
    setContext,
    type Snippet,
    untrack,
  } from "svelte";
  import { provideRuntimeParent } from "./internal";
  import type { HTMLAttributes } from "svelte/elements";
  import { Engine as CoreEngine, type EngineFailure } from "@snap-engine/core";
  import { DebugRenderer } from "@snap-engine/core/debug";
  import { CollisionEngine } from "@snap-engine/core/collision";

  type EngineProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children: Snippet;
    className?: string;
    engine?: CoreEngine | null;
    debug?: boolean;
    autoHydrate?: boolean;
    ssr?: boolean;
  };

  let {
    children,
    class: classValue = "",
    className = "",
    debug = false,
    autoHydrate = true,
    ssr = true,
    engine = $bindable<CoreEngine | null>(null),
    id = "snap-canvas",
    style = "",
    ...divProps
  }: EngineProps = $props();

  const ownsEngine = engine == null;
  const resolvedEngine = engine ?? new CoreEngine();
  engine = resolvedEngine;
  setContext("engine", resolvedEngine);
  provideRuntimeParent(resolvedEngine);
  const initialSsr = untrack(() => ssr);
  let ready = $state(false);

  if (resolvedEngine && !resolvedEngine.collisionEngine) {
    resolvedEngine.setCollisionEngine(new CollisionEngine());
  }

  let canvas: HTMLDivElement | null = null;
  let mounted = $state(false);
  let failure = $state.raw<{ reason: EngineFailure; height: number } | null>(
    resolvedEngine.failure
      ? { reason: resolvedEngine.failure, height: 0 }
      : null,
  );
  let pendingDebugEnable = $state(false);
  const mergedClass = $derived(
    `snap-engine-canvas ${classValue} ${className}`.trim(),
  );
  const mergedStyle = $derived(
    `height:100%;overflow:visible;position:relative;${style ?? ""}`,
  );

  onMount(() => {
    if (!resolvedEngine || !canvas) return;
    if (resolvedEngine.failure) return;
    resolvedEngine.assignDom(canvas, {
      renderFailure: (reason, contentHeight) => {
        failure = { reason, height: contentHeight };
      },
    });
    const unsubscribe = observeHydration(resolvedEngine, () => {
      ready = resolvedEngine.hydrated;
    });
    mounted = true;
    if (autoHydrate) resolvedEngine.hydrate();

    if (pendingDebugEnable && !resolvedEngine.failure) {
      resolvedEngine.enableDebug(new DebugRenderer());
      pendingDebugEnable = false;
    }
    ready = resolvedEngine.hydrated;
    return unsubscribe;
  });

  onDestroy(() => {
    if (!resolvedEngine) return;
    resolvedEngine.disableDebug();
    if (ownsEngine) {
      // Child onDestroy callbacks must unregister their objects first.
      queueMicrotask(() => resolvedEngine.destroy());
    }
  });

  $effect(() => {
    if (ssr !== initialSsr)
      throw new Error("Changing Engine.ssr requires remounting.");
    if (failure) return;
    if (mounted && autoHydrate) resolvedEngine.hydrate();
    if (resolvedEngine.failure) return;
    if (debug) {
      if (mounted) {
        resolvedEngine.enableDebug(new DebugRenderer());
      } else {
        pendingDebugEnable = true;
      }
    } else {
      resolvedEngine.disableDebug();
      pendingDebugEnable = false;
    }
  });

  export function enableDebug() {
    if (!resolvedEngine || resolvedEngine.failure) return;
    if (mounted) {
      resolvedEngine.enableDebug(new DebugRenderer());
    } else {
      pendingDebugEnable = true;
    }
  }

  export function disableDebug() {
    if (!resolvedEngine) return;
    resolvedEngine.disableDebug();
    pendingDebugEnable = false;
  }
</script>

<div
  {...divProps}
  {id}
  class={mergedClass || undefined}
  bind:this={canvas}
  style={mergedStyle}
>
  {#if failure}
    <div
      role="alert"
      style={`display:grid;place-items:center;width:100%;height:100%;min-height:${failure.height ? `${failure.height}px` : "1.5em"}`}
    >
      Aw, Snap (Engine)
    </div>
  {:else if initialSsr || ready}
    {@render children()}
  {/if}
</div>
