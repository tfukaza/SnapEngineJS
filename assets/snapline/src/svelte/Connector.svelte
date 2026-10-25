<script lang="ts">
  import { mountObject } from "@snap-engine/core/internal";

  import {
    NodeMirror,
    ConnectorMirror,
    type ConnectorRules,
    type ConnectorCallbacks,
    type ConnectorSurfaceStrategy,
    type SnapLineMetadata,
  } from "@snap-engine/snapline";
  import type { Engine } from "@snap-engine/core";
  import { getContext, untrack, type Snippet } from "svelte";

  type ConnectorAction = (element: HTMLElement | SVGElement) => {
    destroy(): void;
  };

  let {
    id = undefined,
    name,
    rules = undefined,
    metadata = {},
    callbacks = {},
    edgePan = true,
    surfaceStrategies = [],
    children = undefined,
    colliderRadius = undefined,
    connectorObject = null,
    data = {},
  }: {
    /** Stable domain identity; minted when omitted (supply for persistence). */
    id?: string;
    name: string;
    rules?: Partial<ConnectorRules>;
    metadata?: SnapLineMetadata;
    callbacks?: ConnectorCallbacks;
    edgePan?: boolean;
    surfaceStrategies?: readonly ConnectorSurfaceStrategy[];
    /** Custom connector root. Apply the snippet argument with `use:`. */
    children?: Snippet<[ConnectorAction]>;
    colliderRadius?: number;
    connectorObject?: ConnectorMirror | null;
    data?: Record<string, string>;
  } = $props();

  let engine: Engine = getContext("engine");
  const owner = getContext<NodeMirror>("nodeObject");
  if (!owner)
    throw new Error("Connector must be rendered inside a Node or Group.");
  const suppliedConnector = untrack(() => connectorObject);
  const ownsConnector = suppliedConnector == null;
  let connector = $state.raw<ConnectorMirror | null>(null);
  let inputElement: HTMLElement | SVGElement;

  const node = owner;
  const runtime = untrack(
    () =>
      connectorObject ??
      new ConnectorMirror(engine, node, {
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
  const runtimeParent = owner;
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtime,
      runtimeParent,
      () => {
        if (runtime.engine !== engine)
          throw new Error("The supplied Connector belongs to another Engine.");

        runtime.bindElement(inputElement);
        runtime.hydrate();
        connector = runtime;

        return () => {
          connector = null;
          runtime.bindElement(null);
        };
      },
      ownsConnector,
      inputElement,
    );
    return () => {
      releaseBinding?.();
    };
  }

  /** Returns the connector mirror used by this binding. */
  export function object(): ConnectorMirror | null {
    return connector;
  }

  /** Binds one input root and releases only that element when its action ends. */
  function bindConnectorElement(element: HTMLElement | SVGElement) {
    inputElement = element;
    mountBinding();
    return { destroy: () => releaseBinding?.() };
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
    data-snapline-name={name}
    {...Object.fromEntries(
      Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
    )}
    class={`connector ${(rules?.maxOutgoing ?? "unlimited") !== 0 ? "right" : "left"}`}
  ></div>
{/if}

<style>
  .connector {
    width: 14px;
    height: 14px;
    border: 2px solid #ffffff;
    border-radius: 999px;
    background: #4f46e5;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
    cursor: crosshair;
    pointer-events: auto;
  }
</style>
