import type { Axis, Dimension, Point, Rect } from "../geometry";
import {
  childRelativeOffset,
  LAYOUT_LINE_BREAK_TOLERANCE,
  median,
} from "./measurement";
import type {
  LayoutEntry,
  LayoutNode,
  LayoutPositions,
  VirtualInsertion,
} from "./model";

// Maximum variation in cross-line gaps that still indicates content-sized lines.
const slotLineResidualTolerance = 0.75;

interface SlotAxes {
  readonly fill: Axis;
  readonly cross: Axis;
  readonly crossSize: Dimension;
}

interface MeasuredSlot extends Rect {
  readonly lineIndex: number;
}

interface SlotLine {
  readonly crossStart: number;
  readonly maxItemCrossSize: number;
  readonly slotCount: number;
}

interface SlotEntryRect extends MeasuredSlot {
  readonly crossOffset: number;
}

export interface SlotBackendPlan {
  readonly kind: "slots";
  readonly axes: SlotAxes;
  readonly slots: readonly MeasuredSlot[];
  readonly lines: readonly SlotLine[];
  readonly slotsPerLine: number;
  readonly contentSizedLines: boolean;
  readonly crossGap: number;
}

/** Infers the measured fill direction, defaulting to horizontal for a single slot. */
function inferSlotAxes(slots: readonly Rect[]): SlotAxes {
  let fill: Axis = "x";
  if (slots.length >= 2) {
    const horizontalStep = Math.abs(slots[1].x - slots[0].x);
    const verticalStep = Math.abs(slots[1].y - slots[0].y);
    if (verticalStep > horizontalStep) fill = "y";
  }
  return Object.freeze({
    fill,
    cross: fill === "x" ? "y" : "x",
    crossSize: fill === "x" ? "height" : "width",
  });
}

/**
 * Groups content-relative slots into measured lines, retaining slot membership
 * and each line's start, maximum item size, and length. All children participate,
 * including excluded ones whose measured tracks still receive shifted entries.
 */
function collectSlotLines(rects: readonly Rect[], axes: SlotAxes) {
  const lines: Array<{
    crossStart: number;
    maxItemCrossSize: number;
    slotCount: number;
  }> = [];
  const slots: MeasuredSlot[] = [];
  let slotsPerLine = 0;

  for (let index = 0; index < rects.length; index++) {
    const rect = rects[index];
    const startsNewLine =
      index === 0 ||
      rect[axes.fill] <
        rects[index - 1][axes.fill] - LAYOUT_LINE_BREAK_TOLERANCE;
    if (startsNewLine) {
      lines.push({
        crossStart: rect[axes.cross],
        maxItemCrossSize: rect[axes.crossSize],
        slotCount: 0,
      });
    }

    const lineIndex = lines.length - 1;
    const line = lines[lineIndex];
    line.crossStart = Math.min(line.crossStart, rect[axes.cross]);
    line.maxItemCrossSize = Math.max(
      line.maxItemCrossSize,
      rect[axes.crossSize],
    );
    line.slotCount++;
    slotsPerLine = Math.max(slotsPerLine, line.slotCount);
    slots.push(Object.freeze({ ...rect, lineIndex }));
  }

  return {
    slots: Object.freeze(slots),
    lines: Object.freeze(lines.map((line) => Object.freeze(line))),
    slotsPerLine,
  };
}

/**
 * Infers whether line starts follow their largest item's size or fixed tracks.
 * Similar residual gaps indicate content-sized lines. The median gap, clamped
 * to zero, is reused when projected entries change a line's maximum size.
 */
function inferSlotLineSizing(lines: readonly SlotLine[]) {
  const residuals: number[] = [];
  for (let index = 0; index < lines.length - 1; index++) {
    const line = lines[index];
    residuals.push(
      lines[index + 1].crossStart - line.crossStart - line.maxItemCrossSize,
    );
  }

  const contentSizedLines =
    residuals.length === 0 ||
    residuals.every(
      (residual) =>
        Math.abs(residual - residuals[0]) <= slotLineResidualTolerance,
    );
  const crossGap = residuals.length > 0 ? Math.max(0, median(residuals)) : 0;
  return { contentSizedLines, crossGap };
}

/**
 * Prepares reusable grid geometry from a nonempty measured container. Track
 * positions are content-relative and include excluded children, while projected
 * entries may later compact into those tracks without remeasuring the tree.
 */
export function createSlotBackendPlan<N extends LayoutNode<N>>(
  container: N,
): SlotBackendPlan {
  const rects = container.children.map((child) => ({
    ...childRelativeOffset(container.box, child.box),
    width: child.box.width,
    height: child.box.height,
  }));
  const axes = inferSlotAxes(rects);
  const measured = collectSlotLines(rects, axes);
  const sizing = inferSlotLineSizing(measured.lines);
  return Object.freeze({ kind: "slots", axes, ...measured, ...sizing });
}

/**
 * Resolves an entry's measured slot or extrapolates from the preceding line.
 * Measured alignment offsets survive line movement; extrapolated slots start
 * at the new line's origin. Extrapolation requires an existing source slot.
 */
function slotForEntry(backend: SlotBackendPlan, index: number): SlotEntryRect {
  if (index < backend.slots.length) {
    const slot = backend.slots[index];
    return {
      ...slot,
      crossOffset:
        slot[backend.axes.cross] - backend.lines[slot.lineIndex].crossStart,
    };
  }

  const sourceIndex = Math.max(0, index - backend.slotsPerLine);
  const source = backend.slots[sourceIndex];
  return { ...source, lineIndex: source.lineIndex + 1, crossOffset: 0 };
}

/**
 * Resolves projected line starts without changing measured tracks. Content-sized
 * lines follow the largest current entry; fixed lines keep their measured starts
 * and advance an appended line using the final measured track spacing.
 */
function resolveLineCrossStarts<N>(
  backend: SlotBackendPlan,
  entries: readonly LayoutEntry<N>[],
  entrySlots: readonly SlotEntryRect[],
): number[] {
  let lineCount = 0;
  for (const slot of entrySlots) {
    lineCount = Math.max(lineCount, slot.lineIndex + 1);
  }
  const crossStarts: number[] = [];

  if (backend.contentSizedLines) {
    const maxEntryCrossSizes = Array.from({ length: lineCount }, () => 0);
    for (let index = 0; index < entries.length; index++) {
      const lineIndex = entrySlots[index].lineIndex;
      maxEntryCrossSizes[lineIndex] = Math.max(
        maxEntryCrossSizes[lineIndex],
        entries[index][backend.axes.crossSize],
      );
    }
    let cursor = backend.lines[0]?.crossStart ?? 0;
    for (const maxCrossSize of maxEntryCrossSizes) {
      crossStarts.push(cursor);
      cursor += maxCrossSize + backend.crossGap;
    }
    return crossStarts;
  }

  for (let index = 0; index < lineCount; index++) {
    if (index < backend.lines.length) {
      crossStarts.push(backend.lines[index].crossStart);
      continue;
    }
    const lastIndex = backend.lines.length - 1;
    const lastLine = backend.lines[lastIndex];
    const advance =
      lastIndex > 0
        ? lastLine.crossStart - backend.lines[lastIndex - 1].crossStart
        : lastLine.maxItemCrossSize + backend.crossGap;
    crossStarts.push(lastLine.crossStart + advance);
  }
  return crossStarts;
}

/**
 * Projects entries into measured grid slots from the supplied content-box origin.
 * Real items receive positions; virtual entries also receive track-sized rects,
 * using their own cross size when lines are content-sized. Results are fresh.
 */
export function materializeSlotLayout<N extends LayoutNode<N>>(
  backend: SlotBackendPlan,
  startX: number,
  startY: number,
  entries: readonly LayoutEntry<N>[],
): LayoutPositions<N> {
  const entrySlots = entries.map((_, index) => slotForEntry(backend, index));
  const crossStarts = resolveLineCrossStarts(backend, entries, entrySlots);
  const itemPositions = new Map<N, Point>();
  const virtualRects = new Map<VirtualInsertion<N>, Rect>();

  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const slot = entrySlots[index];
    const main = slot[backend.axes.fill];
    const cross = crossStarts[slot.lineIndex] + slot.crossOffset;
    const position =
      backend.axes.fill === "x"
        ? { x: startX + main, y: startY + cross }
        : { x: startX + cross, y: startY + main };

    if (entry.kind === "item") {
      itemPositions.set(entry.item, position);
      continue;
    }

    let width = slot.width;
    let height = slot.height;
    if (backend.contentSizedLines) {
      if (backend.axes.fill === "x") height = entry.height;
      else width = entry.width;
    }
    virtualRects.set(entry.insertion, { ...position, width, height });
  }
  return { itemPositions, virtualRects };
}
