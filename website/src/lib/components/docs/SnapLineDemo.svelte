<script lang="ts">
  import { Line } from "@snap-engine/snapline/svelte";
  import { applyLineRemove, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { Engine } from "@snap-engine/core/svelte";
  import {
    pointerPositionFromScreen,
    type Engine as CoreEngine,
  } from "@snap-engine/core";
  import { PlacementController, RESIZE_HANDLES, applyLineConnect } from "@snap-engine/snapline";
  import {
    Connector,
    Group,
    Node,
    Placement,
    ResizeRegion,
    Select,
  } from "@snap-engine/snapline/svelte";
  import { NodeGraph } from "@snap-engine/snapline/svelte";
  import type { LineRecord } from "@snap-engine/snapline";
  import ClientDemoFrame from "$lib/components/ClientDemoFrame.svelte";

  let {
    mode,
  }: {
    mode: "connections" | "selection" | "groups" | "placement";
  } = $props();

  const plusGridCells = Array.from({ length: 240 }, (_, index) => index);
  let engine = $state<CoreEngine | null>(null);
  // Topology is always controlled: the demo owns its line document and
  // accepts every atomic proposal.
  let lines = $state.raw<readonly LineRecord[]>([]);
  let placedNodes = $state<Array<{ id: number; x: number; y: number }>>([]);
  let nextPlacedId = 1;

  const placementConfig: import("@snap-engine/snapline").PlacementConfig<string> = {
      screenToWorld(screen) {
        if (!engine?.camera) return null;
        return pointerPositionFromScreen(engine.camera, screen.x, screen.y);
      },
      callbacks: {
        canPlace(event) {
          const bounds = engine?.containerElement?.getBoundingClientRect();
          return Boolean(
            bounds &&
              event.screen.x >= bounds.left &&
              event.screen.x <= bounds.right &&
              event.screen.y >= bounds.top &&
              event.screen.y <= bounds.bottom,
          );
        },
        onCommit(event) {
          placedNodes = [
            ...placedNodes,
            {
              id: nextPlacedId++,
              x: event.position.x,
              y: event.position.y,
            },
          ];
        },
      },
  };

  function beginPlacement(event: MouseEvent): void {
    engine?.query.get(PlacementController<string>)?.begin("Node", { width: 108, height: 54 }, {
      screen: { x: event.clientX, y: event.clientY },
    });
  }

  const graphCallbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
    onLineConnect: event => { lines = applyLineConnect(lines, event); },
    onLineRemove: event => { lines = applyLineRemove(lines, event); },
  };
</script>

{#snippet resizeRegions()}
  {#each RESIZE_HANDLES as handle}
    <ResizeRegion {handle} class="doc-resize-region" />
  {/each}
{/snippet}

<figure class="snapline-demo" aria-label={`Interactive SnapLine ${mode} example`}>
  <ClientDemoFrame className="snapline-demo-skeleton">
    <div class="demo-shell slot shallow">
      {#if mode === "placement"}
        <button class="palette-button button small" type="button" onclick={beginPlacement}>
          Place a node
        </button>
      {/if}
      <Engine bind:engine id={`snapline-doc-${mode}`} className="demo-engine">
<NodeGraph callbacks={graphCallbacks}>

        <div class="grid" data-demo-background aria-hidden="true">
          {#each plusGridCells as cell (cell)}
            <span>+</span>
          {/each}
        </div>
        {#if mode === "connections"}

{#each lines as line (line.id)}<Line {...line} />{/each}

          <Node id="snaplinedemo-0" initialGeometry={{ x: 55, y: 80 }} className="doc-node card shallow"  >
            <strong>Source</strong>
            <span>Drag the port</span>
            <div class="port right"><Connector id="source:value" name="value" rules={{ maxIncoming: 0 }} /></div>
          </Node>
          <Node id="snaplinedemo-1" initialGeometry={{ x: 310, y: 155 }} className="doc-node card shallow"  >
            <strong>Result</strong>
            <span>Drop it here</span>
            <div class="port left">
              <Connector id="result:value" name="value" rules={{ maxOutgoing: 0, maxIncoming: 1, onFull: "replace-oldest" }} />
            </div>
          </Node>

        {:else if mode === "selection"}
          <!-- minWidth/minHeight must match .doc-node.compact's CSS floor: the
               engine clamps against these, and a smaller clamp would let it
               author sizes the stylesheet refuses to render, drifting the
               anchored edge on a north or west resize. -->
          <Select className="doc-selection" />
          <Node id="snaplinedemo-2" initialGeometry={{ x: 65, y: 70 }} className="doc-node compact card shallow"   minWidth={108} minHeight={54}><strong>One</strong>{@render resizeRegions()}</Node>
          <Node id="snaplinedemo-3" initialGeometry={{ x: 245, y: 105 }} className="doc-node compact card shallow"   minWidth={108} minHeight={54}><strong>Two</strong>{@render resizeRegions()}</Node>
          <Node id="snaplinedemo-4" initialGeometry={{ x: 155, y: 210 }} className="doc-node compact card shallow"   minWidth={108} minHeight={54}><strong>Three</strong>{@render resizeRegions()}</Node>
        {:else if mode === "groups"}
          <Group id="snaplinedemo-5" initialGeometry={{ x: 28, y: 35, width: 430, height: 245 }} className="doc-group outer"     title="Outer group" />
          <Group id="snaplinedemo-6" initialGeometry={{ x: 90, y: 95, width: 235, height: 130 }} className="doc-group inner"     title="Nested group" />
          <Node id="snaplinedemo-7" initialGeometry={{ x: 130, y: 145 }} className="doc-node compact card shallow"  ><strong>Nested</strong></Node>
          <Node id="snaplinedemo-8" initialGeometry={{ x: 350, y: 150 }} className="doc-node compact card shallow"  ><strong>Direct</strong></Node>
        {:else if mode === "placement"}
            <Placement config={placementConfig} cancelOnOutside={false}>
              {#snippet preview(snapshot)}
                <div class="placement-preview card shallow">Node</div>
              {/snippet}
            </Placement>
          {#each placedNodes as placed (placed.id)}
            <Node id="snaplinedemo-9" initialGeometry={{ x: placed.x, y: placed.y }} className="doc-node compact card shallow"  >
              <strong>Node {placed.id}</strong>
            </Node>
          {/each}
        {/if}
      </NodeGraph>
</Engine>
      <p class="hint">
        {mode === "connections"
          ? "Drag the source port to the input port."
          : mode === "selection"
            ? "Drag empty space to select; use a selected node's edges to resize."
            : mode === "groups"
              ? "Drag either group header; the outer group carries the complete subtree."
              : "Choose Place a node, move over the canvas, then click to commit."}
      </p>
    </div>
  </ClientDemoFrame>
</figure>

<style>
  .snapline-demo {
    width: min(100%, var(--doc-reading-width, 700px));
    margin: var(--size-24) auto var(--size-48);
  }

  .demo-shell {
    position: relative;
    overflow: hidden;
    min-height: 22rem;
    border-radius: var(--ui-radius);
    background: var(--color-background-tint);
    color: var(--color-text);
    font-family: var(--font-body);
  }

  :global(.demo-engine) {
    min-height: 19rem;
    touch-action: none;
  }

  .grid {
    position: absolute;
    inset: var(--size-8);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(36px, 1fr));
    grid-auto-rows: 36px;
    overflow: hidden;
    pointer-events: auto;
    color: rgb(0 0 0 / 8%);
    font-family: var(--font-label);
    font-size: 10px;
    font-weight: 300;
    line-height: 1;
    place-items: center;
    user-select: none;
    mask-image: linear-gradient(to bottom, rgb(0 0 0 / 78%), rgb(0 0 0 / 28%));
  }

  .grid span {
    margin: 0;
    color: inherit;
    font: inherit;
    pointer-events: none;
  }

  :global(.doc-node) {
    --card-color: var(--color-background);
    --card-radius: var(--ui-radius);

    box-sizing: border-box;
    display: grid;
    width: 145px;
    min-height: 72px;
    gap: var(--size-4);
    align-content: center;
    padding: var(--size-12) var(--size-16);
    color: var(--color-text);
    pointer-events: auto;
    user-select: none;
  }

  :global(.doc-node.compact) {
    width: 108px;
    min-height: 54px;
  }

  :global(.doc-resize-region) {
    --resize-size: 12px;
    position: absolute;
  }
  :global(.doc-resize-region[data-handle="n"]),
  :global(.doc-resize-region[data-handle="s"]) {
    left: var(--resize-size);
    right: var(--resize-size);
    height: var(--resize-size);
    cursor: ns-resize;
  }
  :global(.doc-resize-region[data-handle="e"]),
  :global(.doc-resize-region[data-handle="w"]) {
    top: var(--resize-size);
    bottom: var(--resize-size);
    width: var(--resize-size);
    cursor: ew-resize;
  }
  :global(.doc-resize-region[data-handle^="n"]) { top: -6px; }
  :global(.doc-resize-region[data-handle^="s"]) { bottom: -6px; }
  :global(.doc-resize-region[data-handle$="e"]) { right: -6px; }
  :global(.doc-resize-region[data-handle$="w"]) { left: -6px; }
  :global(.doc-resize-region[data-handle="ne"]),
  :global(.doc-resize-region[data-handle="se"]),
  :global(.doc-resize-region[data-handle="sw"]),
  :global(.doc-resize-region[data-handle="nw"]) {
    width: var(--resize-size);
    height: var(--resize-size);
  }
  :global(.doc-resize-region[data-handle="ne"]),
  :global(.doc-resize-region[data-handle="sw"]) { cursor: nesw-resize; }
  :global(.doc-resize-region[data-handle="nw"]),
  :global(.doc-resize-region[data-handle="se"]) { cursor: nwse-resize; }

  :global(.doc-node[data-selected="true"]) {
    outline: 3px solid color-mix(in srgb, var(--color-primary) 38%, transparent);
    outline-offset: 3px;
  }

  :global(.doc-node strong) {
    color: var(--color-text);
    font-family: var(--font-label);
    font-size: 0.9rem;
    font-weight: 350;
    line-height: var(--leading-label);
  }

  :global(.doc-node span) {
    color: var(--color-text-muted);
    font-family: var(--font-body);
    font-size: var(--type-caption);
    line-height: var(--leading-caption);
  }

  .port {
    position: absolute;
    top: calc(50% - 9px);
  }

  .port.left {
    left: -9px;
  }

  .port.right {
    right: -9px;
  }

  .snapline-demo :global([data-snapline-type="connector"]) {
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    border: 3px solid var(--color-background);
    border-radius: 999px;
    background: var(--color-primary);
    cursor: crosshair;
    box-shadow:
      2px 2px 3px -1px rgb(31 30 41 / 28%),
      1px 1px 1px rgb(255 255 255 / 38%) inset;
  }

  .snapline-demo :global([data-snapline-type="connector"]:focus-visible) {
    outline: 2px solid var(--color-action);
    outline-offset: 3px;
  }

  .snapline-demo :global([data-snapline-type="connector-line"] path) {
    fill: none;
    stroke: var(--color-primary);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
    filter: drop-shadow(1px 2px 1.5px rgb(31 30 41 / 18%));
  }

  .snapline-demo :global([data-snapline-type="connector-line"]) {
    z-index: 1000;
  }

  .snapline-demo :global([data-snapline-type="connector-line"] marker polygon) {
    fill: var(--color-primary);
  }

  :global(.doc-group) {
    border: 1px solid color-mix(in srgb, var(--color-primary) 44%, transparent);
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--color-primary) 7%, transparent);
    user-select: none;
  }

  :global(.doc-group.inner) {
    border-color: color-mix(in srgb, var(--color-secondary-1) 44%, transparent);
    background: color-mix(in srgb, var(--color-secondary-1) 7%, transparent);
  }

  :global(.doc-group [data-snapline-part="group-header"]) {
    cursor: grab;
    display: flex;
    width: 100%;
    min-height: 30px;
    align-items: center;
    padding: 0 var(--size-12);
    border-radius: calc(var(--ui-radius) - 1px) calc(var(--ui-radius) - 1px) 0 0;
    background: var(--color-primary);
    color: white;
    font-family: var(--font-label);
    font-size: 0.8rem;
    font-weight: 350;
    line-height: var(--leading-label);
    box-sizing: border-box;
    box-shadow:
      1px 1px 1px rgb(255 255 255 / 35%) inset,
      2px 2px 4px -2px rgb(31 30 41 / 30%);
    user-select: none;
  }

  :global(.doc-group.inner [data-snapline-part="group-header"]) {
    background: var(--color-secondary-1);
  }

  :global(.doc-selection) {
    border: 1px solid var(--color-primary);
    border-radius: var(--size-4);
    background: color-mix(in srgb, var(--color-primary) 14%, transparent);
  }

  .palette-button {
    position: absolute;
    z-index: 5;
    top: var(--size-12);
    left: var(--size-12);
    font-family: var(--font-body);
  }

  .placement-preview {
    --card-color: color-mix(in srgb, var(--color-background) 92%, transparent);
    --card-radius: var(--ui-radius);

    position: absolute;
    z-index: 4;
    display: grid;
    width: 108px;
    height: 54px;
    place-items: center;
    padding: 0;
    border: 1px dashed var(--color-primary);
    color: var(--color-text);
    font-family: var(--font-label);
    font-size: 0.9rem;
    font-weight: 350;
    pointer-events: none;
  }

  :global([data-snapline-type="placement-preview"][data-allowed="false"]) .placement-preview {
    border-color: var(--color-secondary-1);
    color: color-mix(in srgb, var(--color-secondary-1) 72%, var(--color-text));
  }

  .hint {
    min-height: 3rem;
    margin: 0;
    padding: var(--size-12) var(--size-16);
    border-top: 1px solid
      color-mix(in srgb, var(--color-background-dark) 18%, transparent);
    background: color-mix(in srgb, var(--color-background) 72%, transparent);
    color: var(--color-text-muted);
    font-family: var(--font-body);
    font-size: var(--type-caption);
    line-height: var(--leading-caption);
    box-sizing: border-box;
  }

  @media (max-width: 640px) {
    .snapline-demo {
      margin-bottom: var(--size-32);
    }

    .demo-shell {
      min-height: 20rem;
    }

    :global(.demo-engine) {
      min-height: 17rem;
    }
  }
</style>
