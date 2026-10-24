import type { Container } from "../container";
import type { Item } from "../item";
import {
  determineDropTarget,
  determineInsertionDropTarget,
  determineProgressiveDropTarget,
  determineSwapDropTarget,
  type ResolvedDropTarget,
} from "../algorithm";
import type { DragLifecycleStrategy } from "./lifecycle";
import type { DragSessionController as DragSession } from "./session";
import { FlowGhostLifecycle } from "./flow-ghost";
import { InsertionMarkerLifecycle } from "./insertion-marker";
import { SwapLifecycle } from "./swap";

export type SortMode = "euclidean" | "progressive" | "insertion" | "swap";

/**
 * Picks a drop candidate (container + index) given the dragged item's current
 * position. A custom resolver owns its complete destination-policy behavior
 * before returning a candidate.
 */
export interface DropTargetStrategy {
  resolve(
    item: Item,
    root: Container,
    session: DragSession | null,
  ): ResolvedDropTarget | null;
}

/** The full pair of behaviors that make up a sort mode: how to resolve drop targets, and how to manage the drag/ghost lifecycle. */
export interface SortStrategy {
  readonly mode: SortMode;
  readonly dropTarget: DropTargetStrategy;
  readonly lifecycle: DragLifecycleStrategy;
}

export const euclideanDropTarget: DropTargetStrategy = {
  resolve: determineDropTarget,
};

export const progressiveDropTarget: DropTargetStrategy = {
  resolve: determineProgressiveDropTarget,
};

export const insertionDropTarget: DropTargetStrategy = {
  resolve: determineInsertionDropTarget,
};

export const swapDropTarget: DropTargetStrategy = {
  resolve: determineSwapDropTarget,
};

const flowGhostLifecycle = new FlowGhostLifecycle();
const insertionMarkerLifecycle = new InsertionMarkerLifecycle();
const swapLifecycle = new SwapLifecycle();

export const builtinStrategies: Record<SortMode, SortStrategy> = {
  euclidean: {
    mode: "euclidean",
    dropTarget: euclideanDropTarget,
    lifecycle: flowGhostLifecycle,
  },
  progressive: {
    mode: "progressive",
    dropTarget: progressiveDropTarget,
    lifecycle: flowGhostLifecycle,
  },
  insertion: {
    mode: "insertion",
    dropTarget: insertionDropTarget,
    lifecycle: insertionMarkerLifecycle,
  },
  swap: {
    mode: "swap",
    dropTarget: swapDropTarget,
    lifecycle: swapLifecycle,
  },
};

/** Resolve the internal strategy pair for a public sort mode. */
export function resolveSortStrategy(mode: SortMode | undefined): SortStrategy {
  return builtinStrategies[mode ?? "euclidean"];
}
