<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Circle from "./Circle.svelte";
  import Slot from "./Slot.svelte";
  import {
    defaultToggleMaterialSettings,
    type MaterialSettings,
  } from "./materialSurface";

  type ToggleProps = Omit<
    HTMLButtonAttributes,
    "children" | "class" | "aria-checked"
  > & {
    checked?: boolean;
    class?: string;
    className?: string;
    accentColor?: string;
    material?: MaterialSettings;
  };

  let {
    checked = $bindable(false),
    class: classValue = "",
    className = "",
    accentColor = "var(--color-primary)",
    material = defaultToggleMaterialSettings,
    disabled = false,
    type = "button",
    onclick,
    ...buttonProps
  }: ToggleProps = $props();

  const mergedClass = $derived(
    `toggle ${checked ? "checked" : ""} ${classValue} ${className}`.trim(),
  );
  const visualScale = 0.8;
  const surfaceMaterial = $derived<MaterialSettings>({
    ...material,
    shadowDistance: material.shadowDistance * visualScale,
    shadowBlur: material.shadowBlur * visualScale,
    rimWidth: material.rimWidth * visualScale,
    rimBlur: material.rimBlur * visualScale,
  });

  function handleClick(
    event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    checked = !checked;
    onclick?.(event);
  }
</script>

<button
  {...buttonProps}
  {type}
  {disabled}
  class={mergedClass}
  role="switch"
  aria-checked={checked}
  onclick={handleClick}
  style:--toggle-accent-color={accentColor}
  style:--toggle-scale={visualScale}
>
  <Slot width={36 * visualScale} height={22 * visualScale} material={surfaceMaterial}>
    <span class="toggle-track-fill" aria-hidden="true"></span>
  </Slot>
  <span class="toggle-thumb-clip" aria-hidden="true">
    <span class="toggle-thumb" aria-hidden="true">
      <Circle
        size={18 * visualScale}
        material={surfaceMaterial}
        style="
          --circle-color: var(--toggle-thumb-color);
          --circle-shadow-far: hsl(from var(--toggle-thumb-color) h s calc(l - 27) / 0.7);
          --circle-shadow-near: hsl(from var(--toggle-thumb-color) h s calc(l - 22) / 0.58);
          --circle-shadow-light: hsl(from var(--toggle-thumb-color) h s calc(l + 15) / 0.42);
        "
      />
    </span>
  </span>
  <span class="toggle-rim-reflection" aria-hidden="true"></span>
</button>

<style>
  .toggle {
    --toggle-width: calc(36px * var(--toggle-scale));
    --toggle-height: calc(22px * var(--toggle-scale));
    --toggle-radius: calc(11px * var(--toggle-scale));
    --toggle-thumb-size: calc(18px * var(--toggle-scale));
    --toggle-thumb-offset: calc(1.5px * var(--toggle-scale));
    --toggle-thumb-travel: calc(14px * var(--toggle-scale));
    --toggle-thumb-center-start: calc(10.5px * var(--toggle-scale));
    --toggle-track-overhang: calc(1px * var(--toggle-scale));
    --toggle-thumb-color: var(--toggle-accent-color);
    --toggle-track-on-color: var(--toggle-accent-color);
    --toggle-reflection-width: calc(1px * var(--toggle-scale));
    --toggle-reflection-blur: calc(0.5px * var(--toggle-scale));

    position: relative;
    display: inline-flex;
    width: var(--toggle-width);
    height: var(--toggle-height);
    padding: 0;
    border: 0;
    border-radius: var(--toggle-radius);
    background: transparent;
    cursor: pointer;
  }

  .toggle-track-fill {
    position: absolute;
    z-index: 0;
    top: 0;
    bottom: 0;
    left: calc(0px - var(--toggle-track-overhang));
    width: calc(
      var(--toggle-thumb-center-start) + var(--toggle-track-overhang)
    );
    border-radius: 999px 0 0 999px;
    background: var(--toggle-track-on-color);
    transition: width 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    pointer-events: none;
  }

  .toggle.checked .toggle-track-fill {
    width: calc(
      var(--toggle-thumb-center-start) + var(--toggle-thumb-travel) +
        var(--toggle-track-overhang)
    );
  }

  .toggle-thumb-clip {
    position: absolute;
    z-index: 1;
    inset: calc(0.5px * var(--toggle-scale));
    overflow: hidden;
    border-radius: calc(var(--toggle-radius) - 0.5px * var(--toggle-scale));
    pointer-events: none;
  }

  .toggle-thumb {
    position: absolute;
    z-index: 1;
    top: var(--toggle-thumb-offset);
    left: var(--toggle-thumb-offset);
    width: var(--toggle-thumb-size);
    height: var(--toggle-thumb-size);
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .toggle.checked .toggle-thumb {
    transform: translateX(var(--toggle-thumb-travel));
  }

  .toggle-rim-reflection {
    position: absolute;
    z-index: 2;
    inset: calc(0px - var(--toggle-reflection-width));
    padding: calc(var(--toggle-reflection-width) + var(--toggle-reflection-width));
    box-sizing: border-box;
    border-radius: calc(
      var(--toggle-radius) + var(--toggle-reflection-width)
    );
    background-image: radial-gradient(
      circle at 50% 50%,
      color-mix(in srgb, var(--toggle-thumb-color), #fff 24%) 0%,
      hsl(from var(--toggle-thumb-color) h s l / 0.62) 38%,
      hsl(from var(--toggle-thumb-color) h s l / 0) 78%
    );
    background-position: 0 50%;
    background-size: calc(24px * var(--toggle-scale)) 100%;
    background-repeat: no-repeat;
    mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    mask-composite: exclude;
    -webkit-mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    filter: blur(var(--toggle-reflection-blur));
    pointer-events: none;
    transition: background-position 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .toggle.checked .toggle-rim-reflection {
    background-position: var(--toggle-thumb-travel) 50%;
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle-track-fill,
    .toggle-thumb,
    .toggle-rim-reflection {
      transition: none;
    }
  }

  .toggle:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .toggle:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
</style>
