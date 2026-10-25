import { type Engine } from "@snap-engine/core";
import type { ElementBox } from "@snap-engine/core/geometry";
import type {
  DragLocation,
  GhostState,
  InsertionGapSegment,
  InsertionMarkerNeighbor,
  ItemInsertEvent,
  ItemMoveEvent,
  ItemRemoveEvent,
  ItemSwapEvent,
} from "@snap-engine/snapsort";
import {
  Container,
  createRenderEntries,
  createRenderEntry,
  createRenderTree,
  Item,
  type RenderTree,
} from "@snap-engine/snapsort";
import { builtinStrategies } from "../../../../assets/snapsort/src/drag/drop-strategy";
import {
  type DragSession,
  DragSessionController,
} from "../../../../assets/snapsort/src/drag/session";
import {
  buildDragLocation,
  buildGhostOverlayLocation,
  buildGhostSlotLocation,
} from "../../../../assets/snapsort/src/event-builders";
import { createEngineEnvironment } from "../../_support/engine";

export interface RenderTreeHarness {
  engine: Engine;
  root: Container;
  source: Container;
  destination: Container;
  unrelated: Container;
  items: Map<string, Item>;
  session: DragSession;
  ghostSession: DragSessionController;
  cleanup(): void;
}

export interface BoardState {
  tree: RenderTree<string>;
  sourceTree: RenderTree<string>;
  destinationTree: RenderTree<string>;
  unrelatedTree: RenderTree<string>;
}

export function createRenderTreeHarness(
  itemIds = ["dragged"],
): RenderTreeHarness {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const root = new Container(engine, null, { itemId: "root" });
  root.hydrate();
  const source = new Container(engine, root, { itemId: "source" });
  source.hydrate();
  const destination = new Container(engine, root, { itemId: "destination" });
  destination.hydrate();
  const unrelated = new Container(engine, root, { itemId: "unrelated" });
  unrelated.hydrate();
  const items = new Map<string, Item>();
  for (const itemId of itemIds) {
    const item = new Item(engine, source, { itemId });
    item.hydrate();
    items.set(itemId, item);
  }
  const originals = [...items.values()];
  const sources = originals.map((_, index) => buildDragLocation(source, index));
  const ghostSession = new DragSessionController(
    root,
    originals,
    sources,
    builtinStrategies.euclidean,
    {
      inputType: "direct",
      initiatingItemId: originals[0].itemId,
    },
  );
  ghostSession.phase = "active";
  const session: DragSession = ghostSession;

  return {
    engine,
    root,
    source,
    destination,
    unrelated,
    items,
    session,
    ghostSession,
    cleanup: environment.cleanup,
  };
}

export function stubMeasuredBox(object: object, box: ElementBox): void {
  Object.defineProperty(object, "box", { configurable: true, value: box });
}

export function requireItem(harness: RenderTreeHarness, itemId: string): Item {
  const existing = harness.items.get(itemId);
  if (existing) return existing;
  const item = new Item(harness.engine, harness.source, { itemId });
  item.hydrate();
  harness.items.set(itemId, item);
  return item;
}

export function createBoardState(
  sourceValues: readonly string[] = [],
  destinationValues: readonly string[] = [],
  unrelatedValues: readonly string[] = [],
): BoardState {
  const sourceTree = createRenderTree(
    createRenderEntries(sourceValues, (value) => value),
  );
  const destinationTree = createRenderTree(
    createRenderEntries(destinationValues, (value) => value),
  );
  const unrelatedTree = createRenderTree(
    createRenderEntries(unrelatedValues, (value) => value),
  );
  const tree = createRenderTree([
    createRenderEntry("Source", "source", sourceTree),
    createRenderEntry("Destination", "destination", destinationTree),
    createRenderEntry("Unrelated", "unrelated", unrelatedTree),
  ]);
  return { tree, sourceTree, destinationTree, unrelatedTree };
}

export function ordinaryIds<T>(tree: RenderTree<T>): string[] {
  return tree.entries
    .filter((entry) => !entry.isGhost)
    .map((entry) => entry.itemId);
}

export function childTree<T>(
  tree: RenderTree<T>,
  itemId: string,
): RenderTree<T> {
  const entry = tree.entries.find(
    (candidate) => !candidate.isGhost && candidate.itemId === itemId,
  );
  if (!entry || entry.isGhost || entry.childTree === null) {
    throw new Error(`Missing child RenderTree "${itemId}".`);
  }
  return entry.childTree;
}

export function requireGhost<State extends GhostState["type"]>(
  ghostItem: Item,
  type: State,
): Extract<GhostState, { type: State }> {
  const state = ghostItem.ghostState;
  if (state === null || state.type !== type) {
    throw new Error(`Expected a ${type} GhostState.`);
  }
  return state as Extract<GhostState, { type: State }>;
}

export function createSpacer(
  harness: RenderTreeHarness,
  container: Container,
  index: number,
  originalId = "dragged",
): Extract<GhostState, { type: "target-spacer" }> {
  const original = requireItem(harness, originalId);
  const ghostItem = original.createGhostItem(harness.ghostSession, {
    type: "target-spacer",
    location: buildGhostSlotLocation(container, index),
    rect: { x: 0, y: 0, width: 40, height: 40 },
  });
  return requireGhost(ghostItem, "target-spacer");
}

export function createSourceSpacer(
  harness: RenderTreeHarness,
  container: Container,
  index: number,
  originalId = "dragged",
): Extract<GhostState, { type: "source-spacer" }> {
  const original = requireItem(harness, originalId);
  const ghostItem = original.createGhostItem(harness.ghostSession, {
    type: "source-spacer",
    location: buildGhostSlotLocation(container, index),
    rect: { x: 0, y: 0, width: 40, height: 40 },
  });
  return requireGhost(ghostItem, "source-spacer");
}

export function moveSpacer(
  ghost: Extract<GhostState, { type: "target-spacer" }>,
  container: Container,
  index: number,
): Extract<GhostState, { type: "target-spacer" }> {
  return { ...ghost, location: buildGhostSlotLocation(container, index) };
}

export function createPointerPreview(
  harness: RenderTreeHarness,
  container: Container,
): Extract<GhostState, { type: "pointer-preview" }> {
  const original = harness.session.primaryItem;
  const ghostItem = original.createGhostItem(harness.ghostSession, {
    type: "pointer-preview",
    location: buildGhostOverlayLocation(container),
    rect: { x: 8, y: 12, width: 40, height: 40 },
  });
  return requireGhost(ghostItem, "pointer-preview");
}

export interface InsertionMarkerFixtureOptions {
  gap: InsertionGapSegment;
  previous?: InsertionMarkerNeighbor | null;
  next?: InsertionMarkerNeighbor | null;
  isCurrentPlacement?: boolean;
}

export function createInsertionMarker(
  harness: RenderTreeHarness,
  container: Container,
  index: number,
  options: InsertionMarkerFixtureOptions,
): Extract<GhostState, { type: "insertion-marker" }> {
  const original = requireItem(harness, "dragged");
  const ghostItem = original.createGhostItem(harness.ghostSession, {
    type: "insertion-marker",
    location: buildGhostSlotLocation(container, index),
    gap: Object.freeze({ ...options.gap }),
    previous: options.previous ?? null,
    next: options.next ?? null,
    isCurrentPlacement: options.isCurrentPlacement ?? false,
  });
  return requireGhost(ghostItem, "insertion-marker");
}

export function createMoveEvent(
  items: readonly Item[],
  froms: readonly DragLocation[],
  to: DragLocation,
): ItemMoveEvent {
  return {
    session: null,
    item: items[0],
    itemId: items[0].itemId,
    itemMetadata: items[0].metadata,
    items: [...items],
    itemIds: items.map((item) => item.itemId),
    itemsMetadata: items.map((item) => item.metadata),
    from: froms[0],
    froms: [...froms],
    to,
    beforeElement: null,
  };
}

export function createRemoveEvent(
  container: Container,
  items: readonly Item[],
): ItemRemoveEvent {
  return {
    session: null,
    item: items[0],
    itemId: items[0].itemId,
    itemMetadata: items[0].metadata,
    items: [...items],
    itemIds: items.map((item) => item.itemId),
    itemsMetadata: items.map((item) => item.metadata),
    container,
    containerMetadata: container.metadata,
  };
}

export function createInsertEvent(
  container: Container,
  items: readonly Item[],
  index: number,
): ItemInsertEvent {
  return {
    ...createRemoveEvent(container, items),
    index,
    beforeElement: null,
  };
}

export function createSwapEvent(
  a: { item: Item; container: Container; index: number },
  b: { item: Item; container: Container; index: number },
): ItemSwapEvent {
  return {
    session: null,
    a: {
      item: a.item,
      itemId: a.item.itemId,
      itemMetadata: a.item.metadata,
      container: a.container,
      containerMetadata: a.container.metadata,
      index: a.index,
    },
    b: {
      item: b.item,
      itemId: b.item.itemId,
      itemMetadata: b.item.metadata,
      container: b.container,
      containerMetadata: b.container.metadata,
      index: b.index,
    },
  };
}
