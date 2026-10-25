<script lang="ts">
  import { getContext, onMount, setContext } from "svelte";
  import { mountObject } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { Background as BackgroundObject } from "@snap-engine/snapzap";
  import type { Engine } from "@snap-engine/core";

  type BackgroundProps = HTMLAttributes<HTMLDivElement> & {
    backgroundObject?: BackgroundObject | null;
    className?: string;
  };

  let {
    backgroundObject = $bindable<BackgroundObject | null>(null),
    class: classValue = "",
    className = "",
    id = "sl-background",
    style = "",
    ...divProps
  }: BackgroundProps = $props();

  const engine: Engine | null = getContext("engine");
  if (!engine) {
    throw new Error(
      "SnapEngine Svelte background consumers must be rendered inside <Engine>.",
    );
  }

  const ownsBackground = backgroundObject == null;
  const suppliedBackground = backgroundObject;

  const background = suppliedBackground ?? new BackgroundObject(engine, null);
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      background,
      runtimeParent,
      () => {
        if (background.engine !== engine)
          throw new Error("The injected Background belongs to another Engine.");
        background.element = backgroundElement!;
        background.hydrate();
        backgroundObject = background;

        return () => {
          backgroundObject = null;
          background.detachElement();
        };
      },
      ownsBackground,
      backgroundElement,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("bg", background);

  let backgroundElement: HTMLDivElement | null = null;
  const mergedClass = $derived(`${classValue} ${className}`.trim());
  const mergedStyle = $derived(
    `position:absolute;inset:0;background-size:40px 40px;background-color:#fff;background-image:radial-gradient(circle, #cccccc 2px, transparent 1px);user-select:none;${style ?? ""}`,
  );

  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });
</script>

<div
  {...divProps}
  {id}
  class={mergedClass || undefined}
  bind:this={backgroundElement}
  style={mergedStyle}
></div>
