import {
  determineInsertionDropTarget,
  type ResolvedDropTarget,
  virtualLayoutRecursive,
} from "../../../../assets/snapsort/src/algorithm";
import type { InsertionMarkerPresentation } from "../../../../assets/snapsort/src/events";
import type { ItemSnapshot } from "../../../../assets/snapsort/src/snapshot";
import { makeBox } from "../../../shared/layout";

export type Rect = { x: number; y: number; width: number; height: number };

export type MockItem = Record<string, any>;

export function mockItem(
  id: string,
  rect: Rect,
  options: {
    children?: MockItem[];
    container?: boolean;
    locked?: boolean;
    engine?: Record<string, unknown>;
    direction?: "row" | "column";
    wrap?: "auto" | "nowrap";
  } = {},
): MockItem {
  const children = options.children ?? [];
  const box = makeBox(rect);
  const counters = {
    addDebugCircle: 0,
    addDebugLine: 0,
    addDebugRect: 0,
    addDebugText: 0,
    clearDebugMarker: 0,
  };
  const item: MockItem = {
    id,
    itemId: id,
    metadata: {},
    mainAxisAlign: "start",
    locked: options.locked ?? false,
    isGhost: false,
    parent: null,
    callbacks: undefined,
    dropPriority: 0,
    box,
    itemOrderedList: children,
    children,
    direction: options.direction ?? "column",
    worldTransform: { x: rect.x, y: rect.y, scaleX: 1, scaleY: 1 },
    dragPositionX: rect.x,
    dragPositionY: rect.y,
    dragPointerPosition: null,
    depth: 0,
    engine: options.engine ?? {},
    debugCounters: counters,
    addDebugCircle: () => counters.addDebugCircle++,
    addDebugLine: () => counters.addDebugLine++,
    addDebugRect: () => counters.addDebugRect++,
    addDebugText: () => counters.addDebugText++,
    clearDebugMarker: () => counters.clearDebugMarker++,
  };
  if (options.container) {
    item.config = {};
    item.name = id;
    item.numberOfItems = children.length;
  }
  item.getIndexAndContainer = () => ({
    container: item.parent,
    index: item.parent ? item.parent.itemOrderedList.indexOf(item) : -1,
  });
  item.dragSnapshot = {
    value: item,
    itemId: id,
    metadata: {},
    direction: options.direction ?? "column",
    mainAxisAlign: "start",
    layoutModel: "flow",
    wrap: options.wrap ?? "auto",
    stretchItems: false,
    locked: item.locked,
    box,
    children: children.map(
      (child) => child.dragSnapshot as ItemSnapshot<MockItem>,
    ),
  } satisfies ItemSnapshot<MockItem>;
  for (const child of children) {
    child.parent = item;
    child.depth = item.depth + 1;
  }
  return item;
}

export interface MockDragLocation {
  container: MockItem;
  containerMetadata: Record<string, unknown>;
  index: number;
}

export interface MockInsertionSession {
  items: MockItem[];
  sources: MockDragLocation[];
  activeSources: MockDragLocation[];
  itemSet: Set<MockItem>;
  snapshotItemSet: Set<MockItem>;
  pointer: { x: number; y: number };
}

export function mockDragLocation(
  container: MockItem,
  index: number,
): MockDragLocation {
  return { container, containerMetadata: container.metadata, index };
}

export function mockInsertionSession(
  items: MockItem[],
  sources: MockDragLocation[],
  pointer: { x: number; y: number },
  snapshotItems: MockItem[] = items,
): MockInsertionSession {
  return {
    items,
    sources,
    activeSources: sources,
    itemSet: new Set(items),
    snapshotItemSet: new Set(snapshotItems),
    pointer,
  };
}

export function resolveMockInsertionTarget(
  dragged: MockItem,
  root: MockItem,
  session: MockInsertionSession | null = null,
): ResolvedDropTarget | null {
  // @ts-expect-error The fixture implements the resolver surface without Item's private fields.
  return determineInsertionDropTarget(dragged, root, session);
}

export function requireInsertionTarget(
  target: ResolvedDropTarget | null,
): ResolvedDropTarget & { insertion: InsertionMarkerPresentation } {
  if (!target?.insertion) {
    throw new Error("Expected an insertion-marker drop target.");
  }
  // The guard above proved `insertion` is present; optional chaining on
  // `target` does not narrow the property type for the return.
  return target as ResolvedDropTarget & {
    insertion: InsertionMarkerPresentation;
  };
}

export function flowTargets(
  root: MockItem,
  dragged: MockItem,
  onNodeVisit?: (snapshot: ItemSnapshot<MockItem>) => void,
) {
  return virtualLayoutRecursive(
    root as never,
    root.dragSnapshot.box.x,
    root.dragSnapshot.box.y,
    dragged as never,
    dragged.dragSnapshot.box.width,
    dragged.dragSnapshot.box.height,
    dragged.dragPositionX + dragged.dragSnapshot.box.width / 2,
    dragged.dragPositionY + dragged.dragSnapshot.box.height / 2,
    null,
    false,
    onNodeVisit ? { onNodeVisit } : undefined,
  ).candidates.map((candidate) => candidate.target);
}
