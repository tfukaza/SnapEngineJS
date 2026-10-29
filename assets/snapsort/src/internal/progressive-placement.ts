import {
  rectsIntersect,
  type Point,
  type Rect,
} from "@snap-engine/core/geometry";
import {
  startsNewVisualLine,
  type FlowAxes,
  type LayoutWrap,
} from "@snap-engine/core/layout";

interface ProjectedLine {
  firstIndex: number;
  lastIndex: number;
  crossStart: number;
  crossEnd: number;
}

interface ProgressivePlacement {
  readonly rects: readonly Rect[];
  readonly draggedRects: readonly Rect[];
  readonly center: Point;
  readonly axes: FlowAxes;
  readonly wrap: LayoutWrap;
  readonly eligibleSlots: ReadonlySet<number>;
}

/** Groups the ghost-free projected items into their visual flow lines. */
function projectedLines(
  rects: readonly Rect[],
  axes: FlowAxes,
  wrap: LayoutWrap,
): ProjectedLine[] {
  const lines: ProjectedLine[] = [];
  for (let index = 0; index < rects.length; index++) {
    const rect = rects[index];
    const crossStart = rect[axes.cross];
    const crossEnd = crossStart + rect[axes.crossSize];
    if (
      index === 0 ||
      startsNewVisualLine(wrap, rects[index - 1][axes.main], rect[axes.main])
    ) {
      lines.push({ firstIndex: index, lastIndex: index, crossStart, crossEnd });
    } else {
      const line = lines[lines.length - 1];
      line.lastIndex = index;
      line.crossStart = Math.min(line.crossStart, crossStart);
      line.crossEnd = Math.max(line.crossEnd, crossEnd);
    }
  }
  return lines;
}

/** Measures distance to a visual line's cross-axis band, including its edges. */
function distanceToLine(cross: number, line: ProjectedLine): number {
  return Math.max(line.crossStart - cross, cross - line.crossEnd, 0);
}

/** Resolves empty space by reading order, using the aim tile's center in world units. */
function whitespaceSlot(
  rects: readonly Rect[],
  center: Point,
  axes: FlowAxes,
  wrap: LayoutWrap,
): number {
  if (rects.length === 0) return 0;
  const lines = projectedLines(rects, axes, wrap);
  const cross = center[axes.cross];
  if (cross < lines[0].crossStart) return 0;
  if (cross > lines[lines.length - 1].crossEnd) return rects.length;

  let nearest = lines[0];
  for (const line of lines.slice(1)) {
    if (distanceToLine(cross, line) < distanceToLine(cross, nearest)) {
      nearest = line;
    }
  }
  for (let index = nearest.firstIndex; index <= nearest.lastIndex; index++) {
    const rect = rects[index];
    if (center[axes.main] <= rect[axes.main] + rect[axes.mainSize] / 2) {
      return index;
    }
  }
  return nearest.lastIndex + 1;
}

/**
 * Selects the first legal collision boundary in a ghost-free world-space layout.
 * Dragged members collide individually, so holes between them stay empty.
 * With no legal collision, whitespace follows flow order and snaps to the nearest
 * eligible logical boundary; equal distances preserve the earlier boundary.
 */
export function selectProgressiveSlot({
  rects,
  draggedRects,
  center,
  axes,
  wrap,
  eligibleSlots,
}: ProgressivePlacement): number | null {
  for (let index = 0; index < rects.length; index++) {
    if (
      eligibleSlots.has(index) &&
      draggedRects.some((draggedRect) =>
        rectsIntersect(rects[index], draggedRect),
      )
    ) {
      return index;
    }
  }

  const requested = whitespaceSlot(rects, center, axes, wrap);
  let best: number | null = null;
  for (const index of eligibleSlots) {
    if (
      best === null ||
      Math.abs(index - requested) < Math.abs(best - requested) ||
      (Math.abs(index - requested) === Math.abs(best - requested) &&
        index < best)
    ) {
      best = index;
    }
  }
  return best;
}
