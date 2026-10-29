<script lang="ts">
  import { mountObject } from "@snap-engine/core/internal";
  import {
    getRuntimeParent,
    provideRuntimeParent,
  } from "@snap-engine/core/internal/svelte";
  import { Container as SnapSortContainer } from "@snap-engine/snapsort";
  import type {
    ContainerConfig,
    ItemMetadata,
    SnapSortAdapter,
  } from "@snap-engine/snapsort";

  import { flushSync, getContext, setContext, untrack } from "svelte";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { Engine } from "@snap-engine/core";

  type ContainerProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children?: Snippet;
    config?: ContainerConfig;
    itemId: string;
    container?: SnapSortContainer | null;
    locked?: boolean;
    selected?: boolean;
    className?: string;
    metadata?: ItemMetadata;
  };

  let {
    children,
    config = {},
    itemId,
    container = $bindable(),
    locked = true,
    selected = false,
    class: classValue = "",
    className = "",
    metadata = {},
    style = "",
    ...divProps
  }: ContainerProps = $props();
  const engine: Engine = getContext("engine");
  const parentContainer = getContext<SnapSortContainer | undefined>(
    "container",
  );
  const initial = untrack(() => ({
    config,
    itemId,
    locked,
    metadata,
    selected,
  }));

  /** Requires an application-owned atomic swap handler on a Svelte root. */
  function validateFrameworkConfig(value: ContainerConfig): void {
    if (
      !parentContainer &&
      value.mode === "swap" &&
      !value.callbacks?.onItemSwap
    ) {
      throw new Error(
        "SnapSort Container: swap mode in the Svelte adapter requires callbacks.onItemSwap so Svelte state can commit the pairwise exchange atomically.",
      );
    }
  }

  /** Keeps construction identity outside the consumer's metadata bag. */
  function validateMetadata(value: ItemMetadata): void {
    if ("itemId" in value) {
      throw new Error(
        "SnapSort Container: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.",
      );
    }
  }

  validateFrameworkConfig(initial.config);
  validateMetadata(initial.metadata);
  if (!initial.itemId) {
    throw new Error("SnapSort Container: missing required `itemId` prop.");
  }

  const parentAdapter: SnapSortAdapter | undefined =
    getContext("snapsort-adapter");
  const adapter: SnapSortAdapter = parentAdapter ?? {
    callbacks: {},
    commit: (mutation) => flushSync(mutation),
  };

  let element: HTMLDivElement;
  let itemContainer = $state.raw<SnapSortContainer | null>(null);

  const runtime = untrack(
    () =>
      new SnapSortContainer(engine, parentContainer ?? null, {
        ...config,
        itemId: initial.itemId,
        adapter,
      }),
  );
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      runtime,
      runtimeParent,
      () => {
        runtime.locked = locked;
        runtime.selected = selected;
        runtime.metadata = metadata;
        runtime.element = element;
        runtime.hydrate();
        itemContainer = runtime;
        container = runtime;
        if (!parentContainer) runtime.takeRootSnapshot();

        return () => {
          itemContainer = null;
          container = null;
        };
      },
      true,
      element,
    );
    return () => {
      releaseBinding?.();
    };
  }
  provideRuntimeParent(runtime);
  const direction = $derived(config.direction ?? "column");
  const justifyContent = $derived(
    config.mainAxisAlign === "center" ? "center" : "flex-start",
  );
  const mergedClass = $derived(
    `snapsort-container snapsort-mode-${config.mode ?? "euclidean"} ${classValue} ${className}`.trim(),
  );
  const mergedStyle = $derived(
    `flex-direction:${direction};justify-content:${justifyContent};${style ?? ""}`,
  );
  setContext("container", runtime);
  setContext("item", runtime);
  setContext("snapsort-adapter", adapter);

  $effect(() => {
    validateFrameworkConfig(config);
    validateMetadata(metadata);
    if (itemId !== initial.itemId) {
      throw new Error(
        "SnapSort Container: the `itemId` prop cannot change after mount. Remount the Container with a new key.",
      );
    }
    if (!itemContainer) return;
    itemContainer.locked = locked;
    itemContainer.selected = selected;
    itemContainer.metadata = metadata;
    itemContainer.mode = config.mode ?? itemContainer.mode;
    itemContainer.direction = direction;
    itemContainer.mainAxisAlign = config.mainAxisAlign ?? "start";
    itemContainer.wrap = config.wrap ?? "auto";
    itemContainer.stretchItems = config.stretchItems ?? false;
    itemContainer.dropPriority = config.dropPriority ?? 0;
    itemContainer.config.animation = config.animation;
    itemContainer.config.insertionTargeting = config.insertionTargeting;
    itemContainer.callbacks = config.callbacks ?? {};
  });

  /** Attaches during the DOM commit, including synchronous drag handoff renders. */
  function attachContainer(node: HTMLDivElement) {
    element = node;
    mountBinding();
    return { destroy: () => releaseBinding?.() };
  }
</script>

<div {...divProps} class={mergedClass} style={mergedStyle} use:attachContainer>
  {@render children?.()}
</div>

<style>
  .snapsort-container {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
  }
</style>
