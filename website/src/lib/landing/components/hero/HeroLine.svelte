<script lang="ts">
  import { untrack } from "svelte";
  import { Line } from "@snap-engine/snapline/svelte";
  import type { LineGeometrySnapshot, LineRecord } from "@snap-engine/snapline";
  import { graphGridSpacing } from "./graph-layout";

  let { line, initialGeometry = null }: { line: LineRecord; initialGeometry?: import("@snap-engine/snapline").SavedLineGeometry | null } = $props();
  const initial = untrack(() => initialGeometry ? { start: initialGeometry.start, end: initialGeometry.end, delta: { x: initialGeometry.end.x-initialGeometry.start.x, y: initialGeometry.end.y-initialGeometry.start.y } } : null);
  const inputOffsets: Record<string, number> = { "hero-color-input": graphGridSpacing * 0.5, "hero-size-input": graphGridSpacing * 1.5, "hero-font-input": graphGridSpacing * 2.5 };
  let svg: SVGElement;
  let path: SVGPathElement;

  /** Routes a thin connection through a rounded elbow between the two ports. */
  function elbowPath(geometry: LineGeometrySnapshot): string {
    const { x, y } = geometry.delta;
    if (x <= 0) return reversedElbowPath(geometry);
    const middle = x / 2;
    const radius = Math.min(8, Math.abs(x) / 4, Math.abs(y) / 2);
    const horizontal = Math.sign(x) * radius;
    const vertical = Math.sign(y) * radius;
    return `M0 0 H${middle - horizontal} Q${middle} 0 ${middle} ${vertical} V${y - vertical} Q${middle} ${y} ${middle + horizontal} ${y} H${x}`;
  }

  /** Keeps reversed connections leaving right and entering left, with four bends above both cards. */
  function reversedElbowPath(geometry: LineGeometrySnapshot): string {
    const { x, y } = geometry.delta;

    const sourceOffset = line.fromConnectorId === "hero-size-output" ? graphGridSpacing * 0.5 : graphGridSpacing * 1.5;
    const sourceTop = geometry.start.y - sourceOffset;
    const targetTop = geometry.end.y - (inputOffsets[line.toConnectorId ?? ""] ?? graphGridSpacing * 0.5);
    const viewportWidth = geometry.start.x + 32;
    const outgoing = Math.max(1, Math.min(24, viewportWidth - geometry.start.x - 2));
    const incoming = Math.max(1, Math.min(24, geometry.end.x - 2));
    const approach = x - incoming;
    const corridor = Math.min(sourceTop, targetTop) - geometry.start.y - 24;
    const radius = Math.min(8, outgoing / 2, incoming / 2, Math.abs(corridor) / 2, Math.abs(y - corridor) / 2);
    return `M0 0 H${outgoing - radius} Q${outgoing} 0 ${outgoing} ${-radius} V${corridor + radius} Q${outgoing} ${corridor} ${outgoing - radius} ${corridor} H${approach + radius} Q${approach} ${corridor} ${approach} ${corridor + radius} V${y - radius} Q${approach} ${y} ${approach + radius} ${y} H${x}`;
  }

  function paint(geometry: LineGeometrySnapshot): void {
    if (!svg || !path) return;
    svg.style.visibility = "visible";
    svg.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
    path.setAttribute("d", elbowPath(geometry));

  }
</script>

<Line {...line} {initialGeometry} geometryWriter={paint}>
<svg
  bind:this={svg}
  data-snapline-type="connector-line"
  data-line-id={line.id}
  width="4"
  height="4"
  aria-hidden="true"
  style:visibility={initial ? "visible" : "hidden"}
  style:transform={initial ? `translate3d(${initial.start.x}px, ${initial.start.y}px, 0)` : undefined}
>
  <path bind:this={path} d={initial ? elbowPath(initial) : undefined} />
</svg>
</Line>

<style>
  svg { position: absolute; z-index: 1; overflow: visible; pointer-events: none; }
  path { fill: none; stroke: #555; stroke-width: 1; stroke-linecap: round; }
</style>
