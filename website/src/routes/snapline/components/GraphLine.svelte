<script lang="ts">
  import { Line } from "@snap-engine/snapline/svelte";
  import { getContext, untrack } from "svelte";
  import type { LineGeometrySnapshot, LineRecord } from "@snap-engine/snapline";

  let { line, initialGeometry = null }: { line: LineRecord; initialGeometry?: import("@snap-engine/snapline").SavedLineGeometry | null } = $props();
  const initial = untrack(() => initialGeometry ? { start: initialGeometry.start, end: initialGeometry.end, delta: { x: initialGeometry.end.x-initialGeometry.start.x, y: initialGeometry.end.y-initialGeometry.start.y } } : null);
  const diagram = getContext<{
    select: (id: string) => void;
    label: (id: string) => string;
    selected: (id: string) => boolean;
  } | undefined>("snapline-showcase-diagram");
  let svg: SVGSVGElement;
  let path: SVGPathElement;
  let hit = $state<SVGPathElement>();
  let label = $state<SVGTextElement>();
  let arrow = $state<SVGPathElement>();

  /** Draws rounded right-angle connections, including a corridor for reversed wires. */
  function route({ delta: { x, y } }: LineGeometrySnapshot): string {
    if (diagram) return `M0 0 L${x} ${y}`;
    const middle = x > 32 ? x / 2 : 28;
    const r = Math.min(7, Math.abs(y) / 2, Math.abs(middle) / 2);
    const sy = Math.sign(y);
    if (x <= 32) return `M0 0 H${middle} V${y / 2} H${x - 28} V${y} H${x}`;
    return `M0 0 H${middle - r} Q${middle} 0 ${middle} ${sy * r} V${y - sy * r} Q${middle} ${y} ${middle + r} ${y} H${x}`;
  }

  /** Keeps a small arrow behind the target boundary instead of covering the node. */
  function arrowPath({ delta: { x, y } }: LineGeometrySnapshot): string {
    const angle = Math.atan2(y, x);
    const backX = x - 8 * Math.cos(angle);
    const backY = y - 8 * Math.sin(angle);
    return `M${backX + 3 * Math.sin(angle)} ${backY - 3 * Math.cos(angle)} L${x} ${y} L${backX - 3 * Math.sin(angle)} ${backY + 3 * Math.cos(angle)}`;
  }

  function paint(geometry: LineGeometrySnapshot): void {
    if (!svg || !path) return;
    svg.style.visibility = "visible";
    svg.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
    path.setAttribute("d", route(geometry));
    hit?.setAttribute("d", route(geometry));
    arrow?.setAttribute("d", arrowPath(geometry));
    label?.setAttribute("x", String(geometry.delta.x / 2));
    label?.setAttribute("y", String(geometry.delta.y / 2 - 9));

  }
</script>

<Line {...line} {initialGeometry} geometryWriter={paint}>
<svg bind:this={svg} class:selected={diagram?.selected(line.id)} class:interactive={!!diagram} data-line-id={line.id} width="4" height="4" style:visibility={initial ? "visible" : "hidden"} style:transform={initial ? `translate3d(${initial.start.x}px, ${initial.start.y}px, 0)` : undefined} aria-hidden={!diagram}>
  <path bind:this={path} d={initial ? route(initial) : undefined} />
  {#if diagram}
    <path bind:this={arrow} d={initial ? arrowPath(initial) : undefined} />
    <path bind:this={hit} class="hit" role="button" tabindex="0" aria-label={`Edit connection ${diagram.label(line.id) || line.id}`} onkeydown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); diagram.select(line.id); } }} d={initial ? route(initial) : undefined} onpointerdown={(event) => { event.stopPropagation(); diagram.select(line.id); }} />
    <text bind:this={label} x={initial ? initial.delta.x / 2 : 0} y={initial ? initial.delta.y / 2 - 9 : 0}>{diagram.label(line.id)}</text>
  {/if}
</svg>
</Line>

<style>
  svg { position: absolute; left: 0; top: 0; z-index: 1; overflow: visible; pointer-events: none; }
  path { fill: none; stroke: #999; stroke-width: 1; stroke-linecap: round; stroke-linejoin: round; }
  .hit { stroke: transparent; stroke-width: 16; pointer-events: stroke; cursor: pointer; }
  .hit:focus-visible { outline: none; stroke: #0003; }
  .selected path:not(.hit) { stroke: #000; stroke-width: 1.5; }
  text { fill: #555; font: 11px var(--font-body); text-anchor: middle; paint-order: stroke; stroke: #f0eeee; stroke-width: 5px; stroke-linejoin: round; }
</style>
