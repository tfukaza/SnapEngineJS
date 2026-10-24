import {
  contentOffset,
  contentRect,
  type BoxModel,
  type Point,
  type Size,
} from "../geometry";
import type {
  FlowAxes,
  FlowMetrics,
  LayoutDirection,
  LayoutNode,
  LayoutWrap,
  VirtualEntry,
  VisualLine,
} from "./model";

// CSS-pixel wrap tolerance; see the layout reference's measurement rationale.
export const LAYOUT_WRAP_TOLERANCE = 0.05;

// Backward main-axis movement beyond this amount starts a measured visual line.
export const LAYOUT_LINE_BREAK_TOLERANCE = 1;

/** Detects a measured line break while absorbing subpixel main-axis jitter. */
export function startsNewVisualLine(
  wrap: LayoutWrap,
  previousMainStart: number,
  nextMainStart: number,
): boolean {
  return (
    wrap !== "nowrap" &&
    nextMainStart < previousMainStart - LAYOUT_LINE_BREAK_TOLERANCE
  );
}

/** Returns axis and dimension names for the container's main-axis direction. */
export function flowAxesForDirection(direction: LayoutDirection): FlowAxes {
  if (direction === "row") {
    return {
      direction,
      main: "x",
      cross: "y",
      mainSize: "width",
      crossSize: "height",
    };
  }

  return {
    direction,
    main: "y",
    cross: "x",
    mainSize: "height",
    crossSize: "width",
  };
}

/** Converts main/cross coordinates to a point without changing their space or units. */
export function pointFromAxes(
  axes: FlowAxes,
  main: number,
  cross: number,
): Point {
  return axes.main === "x" ? { x: main, y: cross } : { x: cross, y: main };
}

/**
 * Returns the child's offset from the container's content-box origin. Both
 * inputs must use the same coordinate space and units; neither is modified.
 */
export function childRelativeOffset(container: BoxModel, child: Point): Point {
  const offset = contentOffset(container);
  return {
    x: child.x - container.x - offset.x,
    y: child.y - container.y - offset.y,
  };
}

/**
 * Groups measured children into visual lines in content-relative coordinates.
 * Each line includes its cross-axis extent and nodes in measured order. The
 * returned records and arrays are frozen; referenced nodes remain caller-owned.
 */
export function inferVisualLines<N extends LayoutNode<N>>(
  container: N,
  axes: FlowAxes,
): readonly VisualLine<N>[] {
  const lines: Array<{
    nodes: N[];
    crossStart: number;
    crossEnd: number;
  }> = [];
  let previousMainStart: number | null = null;

  for (const node of container.children) {
    const offset = childRelativeOffset(container.box, node.box);
    const mainStart = offset[axes.main];
    const startsNewLine =
      previousMainStart !== null &&
      startsNewVisualLine(container.wrap, previousMainStart, mainStart);
    const crossStart = offset[axes.cross];
    const crossEnd = crossStart + node.box[axes.crossSize];

    if (lines.length === 0 || startsNewLine) {
      lines.push({ nodes: [node], crossStart, crossEnd });
    } else {
      const line = lines[lines.length - 1];
      line.nodes.push(node);
      line.crossStart = Math.min(line.crossStart, crossStart);
      line.crossEnd = Math.max(line.crossEnd, crossEnd);
    }
    previousMainStart = mainStart;
  }

  return Object.freeze(
    lines.map((line) =>
      Object.freeze({
        nodes: Object.freeze([...line.nodes]),
        crossStart: line.crossStart,
        crossSize: Math.max(0, line.crossEnd - line.crossStart),
      }),
    ),
  );
}

/** Returns the median without changing the input, or zero for an empty sample. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middleIndex = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middleIndex - 1] + sorted[middleIndex]) / 2
    : sorted[middleIndex];
}

/**
 * Returns a virtual entry's border-box size for its destination container.
 * Stretching fills the content cross axis minus the entry's cross margins,
 * clamped to zero, while preserving its main-axis size. Otherwise the base
 * dimensions pass through. Both inputs remain unchanged.
 */
export function virtualEntrySizeFor<N extends LayoutNode<N>>(
  container: N,
  base: VirtualEntry,
): Size {
  if (!container.stretchItems) {
    return { width: base.width, height: base.height };
  }
  const axes = flowAxesForDirection(container.direction);
  const content = contentRect(container.box);
  const crossMargins =
    axes.cross === "x"
      ? base.margin.left + base.margin.right
      : base.margin.top + base.margin.bottom;
  const crossSize = Math.max(0, content[axes.crossSize] - crossMargins);
  return axes.cross === "x"
    ? { width: crossSize, height: base.height }
    : { width: base.width, height: crossSize };
}

/**
 * Infers content-relative starts, median gaps, and visual-line sizes from the
 * original measured children, including nodes later excluded from projection.
 * The measured main extent includes trailing margins to establish a capacity
 * lower bound. Empty containers yield zero metrics; the input is unchanged.
 */
export function inferFlowLayoutMetrics<N extends LayoutNode<N>>(
  container: N,
  axes: FlowAxes,
): FlowMetrics {
  const ordered = container.children;
  if (ordered.length === 0) {
    return {
      mainStart: 0,
      crossStart: 0,
      mainGap: 0,
      crossGap: 0,
      lineCrossSize: 0,
      lineCount: 0,
      measuredMainExtent: 0,
    };
  }

  const firstOffset = childRelativeOffset(container.box, ordered[0].box);
  const mainGaps: number[] = [];
  const visualLines = inferVisualLines(container, axes);
  let measuredMainExtent = 0;

  for (const line of visualLines) {
    for (let index = 0; index < line.nodes.length; index++) {
      const item = line.nodes[index];
      const offset = childRelativeOffset(container.box, item.box);

      const trailingMargin =
        axes.main === "x" ? item.box.margin.right : item.box.margin.bottom;
      measuredMainExtent = Math.max(
        measuredMainExtent,
        offset[axes.main] + item.box[axes.mainSize] + trailingMargin,
      );

      const next = line.nodes[index + 1];
      if (!next) continue;
      const nextOffset = childRelativeOffset(container.box, next.box);
      const gap =
        nextOffset[axes.main] - (offset[axes.main] + item.box[axes.mainSize]);
      if (gap >= 0) mainGaps.push(gap);
    }
  }

  const crossGaps: number[] = [];
  for (let index = 0; index < visualLines.length - 1; index++) {
    const gap =
      visualLines[index + 1].crossStart -
      (visualLines[index].crossStart + visualLines[index].crossSize);
    if (gap >= 0) crossGaps.push(gap);
  }

  return {
    mainStart: firstOffset[axes.main],
    crossStart: firstOffset[axes.cross],
    mainGap: median(mainGaps),
    crossGap: median(crossGaps),
    lineCrossSize: median(visualLines.map((line) => line.crossSize)),
    lineCount: visualLines.length,
    measuredMainExtent,
  };
}
