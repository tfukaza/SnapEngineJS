<script lang="ts">
  import { Connector, Node } from "@snap-engine/snapline/svelte";
  import type { GeometryChangeEvent } from "@snap-engine/snapline";
  import { borderSurface, type GraphBox } from "./graph";

  export type DiagramBox = GraphBox & { label: string; kind: "client" | "api" | "cache" | "database" };
  let { node, selected, select, remember }: { node: DiagramBox; selected: boolean; select: (id: string) => void; remember: (event: GeometryChangeEvent) => void } = $props();
  const surface = borderSurface();
</script>

<Node initialGeometry={{ ...node }} {...node} className={`diagram-node ${selected ? "selected" : ""}`} edgePan={false} callbacks={{ canStartDrag: ({ originalEvent }) => !(originalEvent?.target instanceof Element && originalEvent.target.closest(".diagram-rim")) }} elementProps={{ role: "button", tabindex: 0, "aria-label": `Diagram node: ${node.label}`, onpointerdown: () => select(node.id), onkeydown: (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(node.id); } } }}>
  <div class="node-content">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
      {#if node.kind === "client"}<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 21h8m-4-5v5"/>
      {:else if node.kind === "api"}<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 9h16M4 15h16m-12-9h2m-2 6h2m-2 6h2"/>
      {:else if node.kind === "cache"}<path d="M13 2 5 13h6l-1 9 9-13h-7z"/>
      {:else}<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>{/if}
    </svg>
    <span>{node.label}</span>
  </div>
  <Connector
    id={`${node.id}:border`}
    name={node.label}
    colliderRadius={Math.hypot(node.width, node.height) / 2 + 18}
    edgePan={false}
    surfaceStrategies={[surface]}
    rules={{
      maxIncoming: "unlimited",
      maxOutgoing: "unlimited",
      reconnect: false,
      isValidConnection: ({ source, target }) => source.parent !== target.parent,
    }}
  >
    {#snippet children(bindConnector)}
      <div use:bindConnector class="border-connector" title="Drag a border to connect">
        {#each ["top", "right", "bottom", "left"] as side}<span class={`diagram-rim ${side}`}></span>{/each}
      </div>
    {/snippet}
  </Connector>
</Node>

<style>
  :global(.diagram-node) { z-index: 2; box-sizing: border-box; background: #fff; border: 1px solid #bbb; color: #111; font-family: var(--font-body); cursor: grab; user-select: none; touch-action: none; }
  :global(.diagram-node.selected) { outline: 1px solid #111; outline-offset: 3px; }
  .node-content { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; height: 100%; padding: 10px; box-sizing: border-box; }
  .node-content span { max-width: 100%; font-size: 14px; line-height: 1.2; text-align: center; overflow-wrap: anywhere; }
  .border-connector { position: absolute; inset: 0; pointer-events: none; }
  .diagram-rim { position: absolute; pointer-events: auto; cursor: crosshair; }
  .top, .bottom { left: -5px; right: -5px; height: 10px; }
  .top { top: -5px; } .bottom { bottom: -5px; }
  .left, .right { top: 5px; bottom: 5px; width: 10px; }
  .left { left: -5px; } .right { right: -5px; }
  .border-connector:hover { outline: 1px solid #777; }
</style>
