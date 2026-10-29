<script lang="ts">
  import { untrack } from "svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { Container, Ghost, Handle, Item } from "@snap-engine/snapsort/svelte";
  import {
    createSortEntries,
    createSortTree,
    defaultAnimations,
    applySortChange,
    type SortChange,
  } from "@snap-engine/snapsort";
  import Toggle from "$lib/components/Toggle.svelte";
  import PixelIcon from "./PixelIcon.svelte";
  import { initialHeadlineLines, initialIconOrder, pixelIconNames, type HeadlineLine } from "./headline-content";

  let { mode, id, lines = initialHeadlineLines, selected = [], iconOrder = initialIconOrder, ontoggle, onreorder, ondragging }: {
    mode: "list" | "grid";
    id: string;
    lines?: readonly HeadlineLine[];
    selected?: readonly boolean[];
    iconOrder?: readonly number[];
    ontoggle?: (icon: number) => void;
    onreorder?: (itemIds: string[]) => void;
    ondragging?: (dragging: boolean) => void;
  } = $props();
  const initialItems = untrack(() => mode === "list" ? lines.map((line) => line.id) : iconOrder.map(String));
  let order = $state.raw(createSortTree(createSortEntries(initialItems, (value) => `${id}-${value}`)));

  $effect(() => {
    const next = mode === "list" ? lines.map((line) => line.id) : iconOrder.map(String);
    const current = untrack(() => order.entries.filter((entry) => !entry.isGhost).map((entry) => entry.value));
    if (next.join("|") !== current.join("|")) order = createSortTree(createSortEntries(next, (value) => `${id}-${value}`));
  });

  /** Commits drag mutations synchronously so Svelte owns all item and ghost elements. */
  function applyMutation(event: SortChange) {
    order = applySortChange(order, event);
  }

  const callbacks = {
    onItemMove: applyMutation,
    onGhostChange: applyMutation,
    onDragStart: () => { ondragging?.(true); },
    onDragEnd: () => {
      onreorder?.(order.entries.filter((entry) => !entry.isGhost).map((entry) => entry.value));
      ondragging?.(false);
    },
  };
</script>

<div class="sort-preview" class:grid-preview={mode === "grid"} style:--row-count={lines.length}>
  <div class="panel-label card">SnapSort</div>
  <Engine {id} className="hero-sort-engine" style="height:calc(100% - 54px)">
    <Container
      itemId={`${id}-root`}
      className={`preview-layout ${mode === "grid" ? "tiles" : ""}`}
      config={{ direction: mode === "list" ? "column" : "row", mode: "euclidean", animation: defaultAnimations, callbacks }}
      aria-label={mode === "list" ? "Reorder headline lines" : "Reorder the icon tiles"}
    >
      {#each order.entries as entry (entry.itemId)}
        {#if entry.isGhost}
          <Ghost ghost={entry.ghost} className="preview-ghost" />
        {:else}
          <Item itemId={entry.itemId} className="preview-item" data-value={entry.value} aria-label={mode === "list" ? `Reorder ${lines.find((line) => line.id === entry.value)?.label ?? "line"}` : `Reorder ${pixelIconNames[Number(entry.value)]}`}>
            <Handle className={mode === "list" ? "row-grip" : "tile-grip"}>
              <span class="grip" aria-hidden="true"></span>
            </Handle>
            {#if mode === "list"}
              <span class="row-label">{lines.find((line) => line.id === entry.value)?.label}</span>
            {:else}
              <span class="tile-icon"><PixelIcon icon={Number(entry.value)} /></span>
              <span class="tile-toggle"><Toggle checked={selected[Number(entry.value)] ?? false} onclick={() => ontoggle?.(Number(entry.value))} aria-label={`Add ${pixelIconNames[Number(entry.value)]} to headline`} /></span>
            {/if}
          </Item>
        {/if}
      {/each}
    </Container>
  </Engine>
</div>

<style>
  .sort-preview {
    position: relative;
    height: calc(54px + (100cqw - 10px) / 2);
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid #bfbfbf;
    border-top: 0;
    background: #ededed;

    isolation: isolate;
    overflow: hidden;
    box-shadow: none;
  }
  .sort-preview::after {
    content: "";
    position: absolute;
    z-index: 0;
    inset: 0;
    box-shadow:
      inset 7px 8px 14px rgb(0 0 0 / 28%),
      inset 2px 2px 4px rgb(0 0 0 / 20%);
    pointer-events: none;
  }
  .panel-label.card {
    --card-radius: 0px;
    --card-color: #f6f6f6;
    background: var(--card-color);
    border-bottom: 0;
    font-family: var(--font-label);
  }
  .sort-preview :global(.preview-layout) {
    gap: 1px;
    padding: 0;
    margin: 0;
    box-sizing: border-box;
  }
  .sort-preview :global(.preview-item) {
    z-index: 1;
    border: 0;
  }
  .sort-preview :global(.preview-item::before),
  .sort-preview :global(.preview-item::after) {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    pointer-events: none;
    transition: opacity 160ms ease;
  }
  .sort-preview :global(.preview-item::before) {
    box-shadow: 2px 4px 7px rgb(38 25 31 / 25%);
    opacity: 1;
  }
  .sort-preview :global(.preview-item::after) {
    box-shadow: 3px 6px 11px rgb(38 25 31 / 31%);
    opacity: 0;
  }
  .sort-preview :global(.preview-item:hover),
  .sort-preview :global(.preview-item:focus-visible) {
    z-index: 2;
  }
  .sort-preview :global(.preview-item:is(:hover, :focus-visible)::before) { opacity: 0; }
  .sort-preview :global(.preview-item:is(:hover, :focus-visible)::after) { opacity: 1; }
  .sort-preview :global(.preview-item:active::before) {
    box-shadow: 1px 2px 4px rgb(38 25 31 / 22%);
    opacity: 1;
  }
  .sort-preview :global(.preview-item:active::after) { opacity: 0; }
  .panel-label {
    position: relative;
    z-index: 1;
    height: 54px;
    padding: 12px 10px;
    box-sizing: border-box;
    border-bottom: 1px solid #ccc;
    background: #fff;
    color: #909090;
    font-size: 11px;
  }
  .sort-preview :global(.hero-sort-engine) {
    position: relative;
    overflow: clip;
    width: 100%;
    height: calc(100% - 54px);
  }
  .sort-preview :global(.preview-layout) {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
  }
  .sort-preview :global(.preview-layout.tiles) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: auto;
    align-content: start;
    height: auto;
  }
  .sort-preview :global(.preview-item) {
    position: relative;
    display: flex;
    width: 100%;
    height: min(53px, calc((100% - (var(--row-count) - 1) * 1px) / var(--row-count)));
    flex-direction: row;
    flex: none;
    align-items: center;
    justify-content: flex-start;
    padding: 0 10px;
    gap: 6px;
    box-sizing: border-box;
    border: 0;
    background: #fff;
    cursor: grab;
    touch-action: none;
  }
  .sort-preview :global(.tiles .preview-item) {
    height: auto;
    aspect-ratio: 1;
    min-height: 0;
    padding: 10px 3px 7px;
    flex-direction: column;
    justify-content: flex-end;
    gap: 5px;
  }
  .sort-preview :global(.preview-item:active) { cursor: grabbing; }
  .sort-preview :global(.preview-ghost) { background: rgb(0 0 0 / 4%); }
  .grip {
    display: block;
    width: 8px;
    height: 16px;
    background: radial-gradient(circle, #aaa 1.2px, transparent 1.5px) 0 0 / 4px 5px;
  }
  .sort-preview :global(.row-grip) { display: flex; align-items: center; justify-content: center; width: 16px; height: 100%; flex: none; cursor: grab; }
  .sort-preview :global(.tile-grip) { position: absolute; top: 3px; left: 3px; padding: 3px; cursor: grab; }
  .row-label { min-width: 0; font-family: var(--font-label); font-size: clamp(10px, 1vw, 13px); color: #4b4b4b; overflow-wrap: anywhere; }
  .tile-icon { width: 40%; aspect-ratio: 1; max-width: 36px; transform: translateY(-4px); }
  .tile-toggle { display: flex; justify-content: center; width: 28.8px; height: 17.6px; flex: none; }
  .grid-preview :global(.preview-layout.tiles) { min-height: 0; }
  .grid-preview { border-right: 0; }

  @container (max-width: 470px) {
    .sort-preview :global(.tiles .preview-item) { padding-block: 6px; gap: 3px; }
    .tile-icon { width: 33%; transform: translateY(-2px); }
  }
  @container (max-width: 380px) {
    .sort-preview :global(.tiles .preview-item) { padding-block: 4px; gap: 2px; }
    .tile-toggle { height: 12.8px; }
    .tile-toggle :global(.toggle) { transform: scale(0.72); transform-origin: center top; }
    .sort-preview :global(.tile-grip) { top: 0; left: 0; padding: 2px; }
    :global(.tile-grip) .grip { width: 4px; height: 9px; background: radial-gradient(circle, #aaa 0.6px, transparent 0.8px) 0 0 / 2px 3px; }
  }

  @media (max-width: 760px) {
    .sort-preview:not(.grid-preview) { border-left: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .sort-preview :global(.preview-item::before),
    .sort-preview :global(.preview-item::after) {
      transition: none;
    }
  }
</style>
