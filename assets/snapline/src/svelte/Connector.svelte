<script lang="ts">
  import { mountObject } from "@snap-engine/core/internal";

  import {
    NodeState,
    ConnectorState,
    type ConnectorRules,
    type ConnectorCallbacks,
    type ConnectorSurfaceStrategy,
    type SnapLineMetadata,
  } from "@snap-engine/snapline";
  import type { Engine } from "@snap-engine/core";
  import { getContext, onDestroy, untrack, type Snippet } from "svelte";

  type ConnectorAction = (element: HTMLElement | SVGElement) => {
    destroy(): void;
  };

  let {
    id,
    name,
    rules = undefined,
    metadata = {},
    callbacks = {},
    edgePan = true,
    surfaceStrategies = [],
    children = undefined,
    colliderRadius = undefined,
    data = {},
  }: {
    /** Required stable domain identity, unique across the enclosing graph. */
    id: string;
    name: string;
    rules?: Partial<ConnectorRules>;
    metadata?: SnapLineMetadata;
    callbacks?: ConnectorCallbacks;
    edgePan?: boolean;
    surfaceStrategies?: readonly ConnectorSurfaceStrategy[];
    /** Custom connector root. Apply the snippet argument with `use:`. */
    children?: Snippet<[ConnectorAction]>;
    colliderRadius?: number;
    data?: Record<string, string>;
  } = $props();

  let engine: Engine = getContext("engine");
  const owner = getContext<NodeState>("nodeState");
  if (!owner)
    throw new Error("Connector must be rendered inside a Node or Group.");
  let connector = $state.raw<ConnectorState | null>(null);

  const node = owner;
  const identity = untrack(() => id);
  $effect(() => {
    if (id !== identity)
      throw new Error(
        "Connector id cannot change after mount; remount with a new key.",
      );
  });
  const runtime = untrack(
    () =>
      new ConnectorState(engine, node, {
        id,
        name,
        rules,
        metadata,
        callbacks,
        edgePan,
        surfaceStrategies,
        colliderRadius,
      }),
  );
  // The component owns state; individual actions only own their DOM attachment.
  let releaseActiveBinding: (() => void) | undefined;
  onDestroy(() => {
    releaseActiveBinding?.();
    runtime.destroy(false);
  });

  /** Binds one input root and releases only that element when its action ends. */
  function bindConnectorElement(element: HTMLElement | SVGElement) {
    releaseActiveBinding?.();
    const release = mountObject(
      runtime,
      owner,
      () => {
        runtime.bindElement(element);
        runtime.hydrate();
        connector = runtime;

        return () => {
          connector = null;
          runtime.bindElement(null);
        };
      },
      false,
      element,
    );
    releaseActiveBinding = release;
    return {
      destroy() {
        if (releaseActiveBinding !== release) return;
        release();
        releaseActiveBinding = undefined;
      },
    };
  }

  $effect(() => {
    connector?.updateConfig({
      rules,
      metadata,
      callbacks,
      edgePan,
      surfaceStrategies,
      colliderRadius,
    });
  });
</script>

{#if children}
  {@render children(bindConnectorElement)}
{:else}
  <div
    use:bindConnectorElement
    data-snapline-type="connector"
    data-snapline-part="connector-surface"
    style:pointer-events="auto"
    data-snapline-name={name}
    {...Object.fromEntries(
      Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
    )}
    class={`connector ${(rules?.maxOutgoing ?? "unlimited") !== 0 ? "right" : "left"}`}
  ></div>
{/if}
