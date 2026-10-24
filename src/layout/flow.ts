import type { Point, Rect } from "../geometry";
import { pointFromAxes } from "./measurement";
import type {
  FlowAxes,
  LayoutContainerPlan,
  LayoutEntry,
  LayoutNode,
  LayoutPositions,
  VirtualInsertion,
} from "./model";

export interface FlowBackendPlan {
  readonly kind: "flow";
  readonly canWrap: boolean;
  readonly mainCapacity: number;
  readonly wrapTolerance: number;
}

interface FlowLine<N> {
  entries: LayoutEntry<N>[];
  mainSize: number;
  crossSize: number;
}

/** Returns the entry's trailing margin along the container's main axis. */
function trailingMainMargin<N extends LayoutNode<N>>(
  entry: LayoutEntry<N>,
  axes: FlowAxes,
): number {
  const margin =
    entry.kind === "item"
      ? entry.item.box.margin
      : entry.insertion.entry.margin;
  return axes.main === "x" ? margin.right : margin.bottom;
}

/**
 * Reports whether projected flow may create additional visual lines. Rows wrap
 * unless disabled; columns require evidence of multiple measured lines so a
 * growing vertical list does not gain an unintended horizontal wrap boundary.
 */
export function flowLayoutCanWrap<N extends LayoutNode<N>>(
  container: N,
  axes: FlowAxes,
  measuredLineCount: number,
): boolean {
  return (
    container.wrap !== "nowrap" &&
    (axes.direction === "row" || measuredLineCount > 1)
  );
}

/** Prepares wrap capacity calibrated to what the measured container actually fits. */
export function createFlowBackendPlan<N extends LayoutNode<N>>(
  plan: LayoutContainerPlan<N>,
  wrapTolerance: number,
): FlowBackendPlan {
  const { container, axes, metrics, contentSize } = plan;
  return Object.freeze({
    kind: "flow",
    canWrap: flowLayoutCanWrap(container, axes, metrics.lineCount),
    mainCapacity: Math.max(
      contentSize[axes.mainSize],
      metrics.measuredMainExtent,
    ),
    wrapTolerance,
  });
}

/**
 * Groups projected entries into flow lines using cached gaps and calibrated
 * capacity. Trailing margins participate in wrap decisions, while line size
 * accumulates entry sizes and intervening gaps. The input entries are unchanged.
 */
function collectFlowLines<N extends LayoutNode<N>>(
  plan: LayoutContainerPlan<N>,
  backend: FlowBackendPlan,
  entries: readonly LayoutEntry<N>[],
): FlowLine<N>[] {
  const { axes, metrics } = plan;
  const lines: FlowLine<N>[] = [];
  let currentLine: FlowLine<N> = { entries: [], mainSize: 0, crossSize: 0 };

  for (const entry of entries) {
    const entryMainSize = entry[axes.mainSize];
    const entryCrossSize = entry[axes.crossSize];
    const entryTrailingMainMargin = trailingMainMargin(entry, axes);
    const nextMainEnd =
      metrics.mainStart +
      currentLine.mainSize +
      metrics.mainGap +
      entryMainSize +
      entryTrailingMainMargin;
    if (
      backend.canWrap &&
      currentLine.entries.length > 0 &&
      nextMainEnd > backend.mainCapacity + backend.wrapTolerance
    ) {
      lines.push(currentLine);
      currentLine = { entries: [], mainSize: 0, crossSize: 0 };
    }
    currentLine.mainSize +=
      currentLine.entries.length === 0
        ? entryMainSize
        : metrics.mainGap + entryMainSize;
    currentLine.crossSize = Math.max(currentLine.crossSize, entryCrossSize);
    currentLine.entries.push(entry);
  }
  if (currentLine.entries.length > 0) lines.push(currentLine);
  return lines;
}

/**
 * Projects flow entries from the supplied content-box origin, preserving their
 * dimensions and applying measured gaps and row centering. Returns fresh maps
 * and geometry without changing the cached plan or caller-owned entries.
 */
export function materializeFlowLayout<N extends LayoutNode<N>>(
  plan: LayoutContainerPlan<N>,
  backend: FlowBackendPlan,
  startX: number,
  startY: number,
  entries: readonly LayoutEntry<N>[],
): LayoutPositions<N> {
  const { axes, contentSize, metrics, container } = plan;
  const lines = collectFlowLines(plan, backend, entries);
  const itemPositions = new Map<N, Point>();
  const virtualRects = new Map<VirtualInsertion<N>, Rect>();
  const origin = { x: startX, y: startY };
  let cursorCross = origin[axes.cross] + metrics.crossStart;
  for (const line of lines) {
    let cursorMain = origin[axes.main] + metrics.mainStart;
    if (axes.direction === "row" && container.mainAxisAlign === "center") {
      const centeredOffset = Math.max(
        0,
        (contentSize[axes.mainSize] - line.mainSize) / 2,
      );
      cursorMain = origin[axes.main] + centeredOffset;
    }
    for (const entry of line.entries) {
      const position = pointFromAxes(axes, cursorMain, cursorCross);
      if (entry.kind === "virtual") {
        virtualRects.set(entry.insertion, {
          ...position,
          width: entry.width,
          height: entry.height,
        });
      } else {
        itemPositions.set(entry.item, position);
      }
      cursorMain += entry[axes.mainSize] + metrics.mainGap;
    }
    cursorCross += line.crossSize + metrics.crossGap;
  }
  return { itemPositions, virtualRects };
}
