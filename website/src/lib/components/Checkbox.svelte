<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import Slot from "./Slot.svelte";
  import {
    defaultToggleMaterialSettings,
    type MaterialSettings,
  } from "./materialSurface";

  type CheckboxProps = Omit<
    HTMLInputAttributes,
    "type" | "checked" | "class" | "size"
  > & {
    checked?: boolean;
    size?: number;
    indicatorSize?: number;
    accentColor?: string;
    material?: MaterialSettings;
    class?: string;
    className?: string;
  };

  let {
    checked = $bindable(false),
    size = 16,
    indicatorSize = 11.2,
    accentColor = "var(--color-primary)",
    material = defaultToggleMaterialSettings,
    disabled = false,
    class: classValue = "",
    className = "",
    onchange,
    ...inputProps
  }: CheckboxProps = $props();

  const mergedClass = $derived(
    `snap-checkbox ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} ${classValue} ${className}`.trim(),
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
    onchange?.(event);
  }
</script>

<div
  class={mergedClass}
  style:--checkbox-size={`${size}px`}
  style:--checkbox-accent-color={accentColor}
  style:--checkbox-glyph-scale={indicatorSize / 14}
>
  <Slot
    width={size}
    height={size}
    radius={3 * slotScale}
    material={slotMaterial}
    creviceOutline={false}
    className="checkbox-slot"
  >
    <div class="checkbox-indicator" aria-hidden="true">
      <div
        class="checkbox-shape"
        style:width={`${indicatorSize}px`}
        style:height={`${indicatorSize}px`}
        style:border-radius={`${Math.max(0, indicatorSize) / 8}px`}
      >
        <div class="checkbox-glyph">
          <div class="checkbox-check checkbox-check-short"></div>
          <div class="checkbox-check checkbox-check-long"></div>
        </div>
      </div>
    </div>
  </Slot>

  <input
    {...inputProps}
    type="checkbox"
    {disabled}
    bind:checked
    onchange={handleChange}
  />
</div>

<style>
  .snap-checkbox {
    position: relative;
    display: inline-flex;
    width: var(--checkbox-size);
    height: var(--checkbox-size);
    flex: none;
    border-radius: calc(var(--checkbox-size) * 0.15);
    cursor: pointer;
  }

  :global(.checkbox-slot) {
    pointer-events: none;
  }

  .checkbox-indicator {
    position: absolute;
    inset: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    overflow: hidden;
    border-radius: calc(var(--checkbox-size) * 0.1);
  }

  .checkbox-glyph {
    position: absolute;
    z-index: 1;
    top: 50%;
    left: 50%;
    width: 11px;
    height: 9px;
    transform: translate(-40%, -54%) scale(var(--checkbox-glyph-scale));
  }

  .checkbox-check {
    position: absolute;
    height: 2px;
    border-radius: 999px;
    background: #fff;
    transform-origin: left center;
  }

  .checkbox-check-short {
    width: 5px;
    top: 4px;
    left: 0;
    rotate: 45deg;
  }

  .checkbox-check-long {
    width: 9px;
    top: 7px;
    left: 3px;
    rotate: -48deg;
  }

  .checkbox-shape {
    position: relative;
    flex: none;
    background: var(--checkbox-accent-color);
    transform: translateX(calc(-50% - var(--checkbox-size) / 2));
    transition: transform 180ms ease;
  }

  .checked .checkbox-shape {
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

  .snap-checkbox:has(input:focus-visible) {
    outline: 2px solid var(--color-primary);
    outline-offset: 3px;
  }

  .disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .checkbox-shape {
      transition: none;
    }
  }
</style>
