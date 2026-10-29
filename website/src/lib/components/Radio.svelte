<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import Slot from "./Slot.svelte";
  import {
    defaultToggleMaterialSettings,
    type MaterialSettings,
  } from "./materialSurface";

  type RadioProps = Omit<
    HTMLInputAttributes,
    "type" | "checked" | "value" | "class" | "size"
  > & {
    group?: string;
    value: string;
    size?: number;
    indicatorSize?: number;
    accentColor?: string;
    material?: MaterialSettings;
    class?: string;
    className?: string;
  };

  let {
    group = $bindable(""),
    value,
    size = 16,
    indicatorSize = 8.8,
    accentColor = "var(--color-primary)",
    material = defaultToggleMaterialSettings,
    disabled = false,
    class: classValue = "",
    className = "",
    onchange,
    ...inputProps
  }: RadioProps = $props();

  const checked = $derived(group === value);
  const mergedClass = $derived(
    `snap-radio ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} ${classValue} ${className}`.trim(),
  );
  const slotScale = $derived(Math.max(0, size) / 22);
  const slotMaterial = $derived<MaterialSettings>({
    ...material,
    shadowDistance: Math.min(material.shadowDistance, 4.5 * slotScale),
    shadowBlur: Math.min(material.shadowBlur, 4 * slotScale),
    rimWidth: Math.min(material.rimWidth, 0.4 * slotScale),
    rimBlur: Math.min(material.rimBlur, 0.25 * slotScale),
  });
  function handleChange(
    event: Event & { currentTarget: EventTarget & HTMLInputElement },
  ) {
    if (event.currentTarget.checked) group = value;
    onchange?.(event);
  }
</script>

<span
  class={mergedClass}
  style:--radio-size={`${size}px`}
  style:--radio-accent-color={accentColor}
>
  <Slot
    width={size}
    height={size}
    material={slotMaterial}
    creviceOutline={false}
    className="radio-slot"
  >
    <span class="radio-indicator" aria-hidden="true">
      <span
        class="radio-shape"
        style:width={`${indicatorSize}px`}
        style:height={`${indicatorSize}px`}
      ></span>
    </span>
  </Slot>

  <input
    {...inputProps}
    type="radio"
    {value}
    {disabled}
    {checked}
    onchange={handleChange}
  />
</span>

<style>
  .snap-radio {
    position: relative;
    display: inline-flex;
    width: var(--radio-size);
    height: var(--radio-size);
    flex: none;
    border-radius: 50%;
    cursor: pointer;
  }

  :global(.radio-slot) {
    pointer-events: none;
  }

  .radio-indicator {
    position: absolute;
    inset: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    overflow: hidden;
    border-radius: 50%;
  }

  .radio-shape {
    flex: none;
    border-radius: 50%;
    background: var(--radio-accent-color);
    transform: translateX(calc(-50% - var(--radio-size) / 2));
    transition: transform 180ms ease;
  }

  .checked .radio-shape {
    transform: translateX(0);
  }

  input {
    position: absolute;
    z-index: 3;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }

  .snap-radio:has(input:focus-visible) {
    outline: 2px solid var(--color-primary);
    outline-offset: 3px;
  }

  .disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .radio-shape {
      transition: none;
    }
  }
</style>
