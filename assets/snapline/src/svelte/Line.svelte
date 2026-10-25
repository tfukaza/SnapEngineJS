<script lang="ts">
  import { linePath as pathForGeometry } from "../line-presentation";
  import type { LineRenderEntry } from "@snap-engine/snapline";
  import { untrack } from "svelte";
  let {
    line,
    className = "",
    pathClassName = "sl-connector-line",
    pathStyle = "",
    showArrow = true,
    data = {},
  }: {
    line: LineRenderEntry;
    className?: string;
    pathClassName?: string;
    pathStyle?: string;
    showArrow?: boolean;
    data?: Record<string, string>;
  } = $props();

  let lineDOM: SVGElement | null = null;
  let pathDOM: SVGPathElement | null = null;
  const initialGeometry = untrack(() => line.initialGeometry);

  $effect(() => {
    return line.mirror?.bindGeometryWriter((geometry) => {
      if (!line.mirror?.geometryReady) return;
      if (!lineDOM || !pathDOM) return;
      lineDOM.style.visibility = "visible";
      lineDOM.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
      pathDOM.setAttribute("d", pathForGeometry(geometry));
    });
  });
</script>

<svg
  data-snapline-type="connector-line"
  data-line-id={line.id}
  class={className}
  {...Object.fromEntries(
    Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
  )}
  width="4"
  height="4"
  style={`position:absolute;overflow:visible;pointer-events:none;will-change:transform;visibility:${initialGeometry ? "visible" : "hidden"};${initialGeometry ? `transform:translate3d(${initialGeometry.start.x}px, ${initialGeometry.start.y}px, 0);` : ""}`}
  bind:this={lineDOM}
>
  <path
    bind:this={pathDOM}
    class={pathClassName}
    style={pathStyle}
    d={initialGeometry ? pathForGeometry(initialGeometry) : undefined}
    marker-end={showArrow ? `url(#arrow-${line.id})` : undefined}
  />
  {#if showArrow}
    <marker
      id={`arrow-${line.id}`}
      viewBox="0 0 24 24"
      refX="0"
      refY="12"
      orient="auto"
    >
      <polygon points="4,4 20,12 4,22" fill="#545454" />
    </marker>
  {/if}
</svg>

<style>
  svg {
    z-index: 1000;
  }
  path {
    fill: none;
    stroke: #545454;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
