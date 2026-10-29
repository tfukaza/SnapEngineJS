<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { linePath, savedLineSnapshot } from "../line-presentation";
  import type { GeometryWriter, LineGeometrySnapshot, LineRecord, LineState, SavedLineGeometry } from "@snap-engine/snapline";
  import { useNodeGraph } from "./graph-context";
  let { id, fromConnectorId, toConnectorId, payload, initialGeometry = null, className = "",
    pathClassName = "sl-connector-line", pathStyle = "", showArrow = true, data = {}, children, geometryWriter }: LineRecord & {
    initialGeometry?: SavedLineGeometry | null; className?: string; pathClassName?: string; pathStyle?: string;
    showArrow?: boolean; data?: Record<string, string>; children?: Snippet; geometryWriter?: GeometryWriter<LineGeometrySnapshot>;
  } = $props();
  const graph = useNodeGraph();
  const instanceId = $props.id();
  const markerId = `snapline-arrow-${instanceId}`;
  const identity = untrack(() => id);
  const seed = untrack(() => initialGeometry && initialGeometry.lineId === id &&
    initialGeometry.fromConnectorId === fromConnectorId && initialGeometry.toConnectorId === toConnectorId
    ? savedLineSnapshot(initialGeometry) : null);
  let lineState = $state.raw<LineState | null>(null);
  let declaration: ReturnType<typeof graph.declareLine> | null = null;
  let svg = $state<SVGSVGElement>();
  let path = $state<SVGPathElement>();
  onMount(() => {
    declaration = graph.declareLine({ id, fromConnectorId, toConnectorId, payload });
    const stop = declaration.subscribe(next => { lineState = next; });
    return () => { stop(); declaration?.destroy(); declaration = null; };
  });
  $effect(() => {
    if (id !== identity) throw new Error("Line id cannot change after mount; remount with a new key.");
    declaration?.update({ id, fromConnectorId, toConnectorId, payload });
  });
  $effect(() => {
    if (children && !geometryWriter) throw new Error("Custom Line children require geometryWriter.");
  });
  /** Paints retained elements after declaration or custom content changes. */
  function paint(geometry: LineGeometrySnapshot): void {
    if (!lineState?.geometryReady) return;
    if (geometryWriter) { geometryWriter(geometry); return; }
    if (!svg || !path) return;
    svg.style.visibility = "visible";
    svg.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
    path.setAttribute("d", linePath(geometry));
  }

  $effect(() => {
    const runtime = lineState;
    if (!runtime) return;
    return untrack(() => runtime.bindGeometryWriter(paint));
  });
  $effect(() => {
    void payload;
    void children;
    void geometryWriter;
    void svg;
    void path;
    const runtime = lineState;
    if (runtime?.geometryReady) untrack(() => paint(runtime.geometrySnapshot));
  });
</script>

{#if seed || lineState}
  {#if children}
    {@render children()}
  {:else}
    <svg bind:this={svg} data-snapline-type="connector-line" data-snapline-part="line" data-line-id={id}
      class={className} {...Object.fromEntries(Object.entries(data).map(([key, value]) => [`data-${key}`, value]))}
      width="4" height="4" style={`position:absolute;left:0;top:0;overflow:visible;pointer-events:none;will-change:transform;visibility:${seed ? "visible" : "hidden"};${seed ? `transform:translate3d(${seed.start.x}px,${seed.start.y}px,0);` : ""}`}>
      <path bind:this={path} data-snapline-part="line-path" class={pathClassName} style={pathStyle}
        d={seed ? linePath(seed) : undefined} marker-end={showArrow ? `url(#${markerId})` : undefined} />
      {#if showArrow}
        <marker id={markerId} viewBox="0 0 24 24" refX="0" refY="12" orient="auto">
          <polygon data-snapline-part="line-arrow" points="4,4 20,12 4,22" />
        </marker>
      {/if}
    </svg>
  {/if}
{/if}
