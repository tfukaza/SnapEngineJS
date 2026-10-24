import type { Container } from "./container";
import type { Item } from "./item";
import type {
  GhostInsertEvent,
  InsertionMarkerState,
  GhostLifecycleEvent,
  GhostMoveEvent,
  GhostRemoveEvent,
  GhostState,
  ItemMoveEvent,
  ItemRemoveEvent,
  ItemSwapEvent,
} from "./events";
import { sameInsertionMarkerPresentation } from "./insertion-geometry";
import { isFlowSpacerState } from "./internal/flow-slots";
import type { ItemId } from "./snapshot";
import {
  assertItemId,
  indexRenderTree,
  materializeEntries,
  ordinaryEntries,
  ghostStates,
  setTreeEntries,
  applyTreeUpdates,
  requireTreeForContainer,
  assertNoGhosts,
  assertSubtreeHasNoGhosts,
  assertNoSelectedAncestor,
  assertDestinationOutsideSelection,
  type GhostRecord,
  type RenderTreeIndex,
} from "./internal/render-tree";

/** One framework-owned sortable collection under one independent root. */
export interface RenderTree<T> {
  readonly entries: readonly RenderEntry<T>[];
}

export type OrdinaryRenderEntry<T> = {
  readonly isGhost: false;
  readonly itemId: ItemId;
  readonly value: T;
  readonly childTree: RenderTree<T> | null;
};

export type GhostRenderEntry = {
  readonly isGhost: true;
  readonly itemId: ItemId;
  readonly ghost: GhostState;
};

/** One framework render entry. Nested Containers are ordinary entries. */
export type RenderEntry<T> = OrdinaryRenderEntry<T> | GhostRenderEntry;

type RenderTreeItemRemoveEvent = ItemRemoveEvent & {
  readonly index?: never;
};

/** Events whose application state transition is fully described by SnapSort. */
export type RenderTreeEvent =
  | GhostLifecycleEvent
  | ItemMoveEvent
  | ItemSwapEvent
  | RenderTreeItemRemoveEvent;

interface GhostTransition<T> {
  readonly record: GhostRecord<T>;
  readonly next: GhostState;
}

/** Create one ordinary render entry. A non-null child tree renders a Container. */
export function createRenderEntry<T>(
  value: T,
  itemId: ItemId,
  childTree: RenderTree<T> | null = null,
): OrdinaryRenderEntry<T> {
  assertItemId(itemId);
  return {
    isGhost: false,
    itemId,
    value,
    childTree,
  };
}

/** Create ordinary leaf entries from one flat application collection. */
export function createRenderEntries<T>(
  values: readonly T[],
  getId: (value: T) => ItemId,
): OrdinaryRenderEntry<T>[] {
  const ids = new Set<ItemId>();
  return values.map((value) => {
    const entry = createRenderEntry(value, getId(value));
    if (ids.has(entry.itemId)) {
      throw new Error(`SnapSort: duplicate Item ID "${entry.itemId}".`);
    }
    ids.add(entry.itemId);
    return entry;
  });
}

/**
 * Copies the initial entry list and validates one framework-owned tree. Values,
 * entries, and child collections retain their identities and are not deep-frozen.
 */
export function createRenderTree<T = never>(
  entries: readonly OrdinaryRenderEntry<T>[] = [],
): RenderTree<T> {
  const tree: RenderTree<T> = {
    entries: [...entries],
  };
  indexRenderTree(tree, null, null);
  return tree;
}

/** Compares ghost owners and slot positions without comparing render geometry. */
function sameLocation(
  a: GhostState["location"],
  b: GhostState["location"],
): boolean {
  if (a.type !== b.type || a.container !== b.container) return false;
  return a.type === "overlay" || (b.type === "slot" && a.index === b.index);
}

/** Reports whether a marker has the same destination and visible presentation. */
function sameInsertionMarkerStatePresentation(
  a: InsertionMarkerState,
  b: InsertionMarkerState,
): boolean {
  return (
    sameLocation(a.location, b.location) &&
    sameInsertionMarkerPresentation(a, b)
  );
}

/** Rejects an event whose destination disagrees with the supplied ghost state. */
function assertGhostAtLocation(
  ghost: GhostState,
  location: GhostState["location"],
): void {
  if (!sameLocation(ghost.location, location)) {
    throw new Error(
      `SnapSort: ghost "${ghost.ghostItemId}" does not match its event location.`,
    );
  }
}

/** Validates a move's recorded source and stable ghost identity. */
function assertSameGhost(
  previous: GhostState,
  next: GhostState,
  from: GhostState["location"],
): void {
  if (!sameLocation(previous.location, from)) {
    throw new Error(
      `SnapSort: ghost "${next.ghostItemId}" moved from a stale location.`,
    );
  }
  assertSameGhostIdentity(previous, next);
}

/** Rejects replacing a ghost's kind, runtime item, or owning session during a move. */
function assertSameGhostIdentity(previous: GhostState, next: GhostState): void {
  if (
    previous.type !== next.type ||
    previous.ghostItem !== next.ghostItem ||
    previous.session !== next.session
  ) {
    throw new Error(
      `SnapSort: ghost "${next.ghostItemId}" changed identity while moving.`,
    );
  }
}

/** Validates the event's ordered item identities and parallel source fields. */
function assertItemRun(event: ItemMoveEvent | ItemRemoveEvent): void {
  if (
    event.itemIds.length === 0 ||
    event.itemId !== event.itemIds[0] ||
    event.item !== event.items[0]
  ) {
    throw new Error(
      "SnapSort: an item event requires a non-empty ordered run.",
    );
  }
  if (
    event.items.length !== event.itemIds.length ||
    event.itemsMetadata.length !== event.itemIds.length
  ) {
    throw new Error("SnapSort: item event run fields must be parallel.");
  }
  if ("froms" in event) {
    if (
      event.froms.length !== event.itemIds.length ||
      event.from.container !== event.froms[0].container ||
      event.from.index !== event.froms[0].index
    ) {
      throw new Error(
        "SnapSort: ItemMoveEvent source fields must be parallel.",
      );
    }
  }

  const ids = new Set<ItemId>();
  event.itemIds.forEach((id, itemIndex) => {
    if (ids.has(id)) {
      throw new Error(`SnapSort: Item ID "${id}" appears twice in one event.`);
    }
    ids.add(id);
    if (event.items[itemIndex].itemId !== id) {
      throw new Error(
        `SnapSort: Item ID "${id}" does not match its event Item.`,
      );
    }
  });
}

/** Validates root ownership, allowing a detached item only during removal callbacks. */
function assertItemEventRoot(
  item: Item,
  expectedRoot: Container,
  allowReleased: boolean,
): void {
  // A removed Item deliberately falls back to itself after core releases its
  // root ownership and before the synchronous framework callback runs.
  const actualRoot: Item = item.rootContainer;
  if (
    actualRoot === expectedRoot ||
    (allowReleased && item.parent === null && actualRoot === item)
  ) {
    return;
  }
  throw new Error(
    `SnapSort: Item "${item.itemId}" belongs to a different independent root than this event.`,
  );
}

/** Checks every event participant against the independent root that owns the event. */
function assertEventItemRoots(
  event: RenderTreeEvent,
  expectedRoot: Container,
): void {
  if ("operation" in event) {
    for (const item of event.ghost.items) {
      assertItemEventRoot(item, expectedRoot, false);
    }
    assertItemEventRoot(event.ghost.original, expectedRoot, false);
    assertItemEventRoot(
      event.ghost.ghostItem,
      expectedRoot,
      event.operation === "remove",
    );
    return;
  }
  if ("a" in event) {
    assertItemEventRoot(event.a.item, expectedRoot, false);
    assertItemEventRoot(event.b.item, expectedRoot, false);
    return;
  }

  const allowReleased = !("froms" in event);
  assertItemEventRoot(event.item, expectedRoot, allowReleased);
  for (const item of event.items) {
    assertItemEventRoot(item, expectedRoot, allowReleased);
  }
}

/** Inserts one transient representation while preserving ordinary application entries. */
function reduceGhostInsert<T>(
  tree: RenderTree<T>,
  index: RenderTreeIndex<T>,
  event: GhostInsertEvent,
): RenderTree<T> {
  assertGhostAtLocation(event.ghost, event.to);
  if (index.ghostsById.has(event.ghost.ghostItemId)) {
    throw new Error(
      `SnapSort: ghost "${event.ghost.ghostItemId}" is already present.`,
    );
  }
  if (index.itemsById.has(event.ghost.ghostItemId)) {
    throw new Error(
      `SnapSort: duplicate RenderEntry ID "${event.ghost.ghostItemId}".`,
    );
  }
  const destination = requireTreeForContainer(index, event.to.container);
  const ghosts = [...ghostStates(destination.entries), event.ghost];
  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  setTreeEntries(
    updates,
    destination,
    materializeEntries(
      index,
      destination,
      ordinaryEntries(destination.entries),
      ghosts,
    ),
  );
  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, index.expectedRoot, null);
  return next;
}

/**
 * Collects the live states committed by one flow-run move. The first callback
 * synchronizes the entire run so intermediate framework state cannot share slots.
 */
function ghostTransitionsForMove<T>(
  index: RenderTreeIndex<T>,
  record: GhostRecord<T>,
  next: GhostState,
): GhostTransition<T>[] {
  if (!isFlowSpacerState(next)) return [{ record, next }];

  const transitions: GhostTransition<T>[] = [];
  for (const candidates of index.ghostsById.values()) {
    const candidate = candidates[0];
    const previous = candidate.entry.ghost;
    if (
      !isFlowSpacerState(previous) ||
      previous.type !== next.type ||
      previous.session !== next.session
    ) {
      continue;
    }
    if (candidate === record) {
      transitions.push({ record: candidate, next });
      continue;
    }

    const live = previous.ghostItem.ghostState;
    if (live === null) {
      throw new Error(
        `SnapSort: flow ghost "${previous.ghostItemId}" has no live state while synchronizing its run.`,
      );
    }
    assertSameGhostIdentity(previous, live);
    if (!isFlowSpacerState(live)) {
      throw new Error(
        `SnapSort: ghost "${live.ghostItemId}" changed identity while moving.`,
      );
    }
    transitions.push({ record: candidate, next: live });
  }
  return transitions;
}

/**
 * Moves a ghost or its entire committed flow run between framework collections.
 * Equivalent presentation retains the existing tree identity.
 */
function reduceGhostMove<T>(
  tree: RenderTree<T>,
  index: RenderTreeIndex<T>,
  event: GhostMoveEvent,
): RenderTree<T> {
  assertGhostAtLocation(event.ghost, event.to);
  const source = requireTreeForContainer(index, event.from.container);
  requireTreeForContainer(index, event.to.container);
  const records = index.ghostsById.get(event.ghost.ghostItemId) ?? [];
  if (records.length === 0) {
    throw new Error(
      `SnapSort: cannot move absent ghost "${event.ghost.ghostItemId}".`,
    );
  }
  if (records.length !== 1) {
    throw new Error(
      `SnapSort: ghost "${event.ghost.ghostItemId}" appears more than once.`,
    );
  }

  const record = records[0];
  const liveState = record.entry.ghost.ghostItem.ghostState;
  if (
    record.entry.ghost.type === "insertion-marker" &&
    event.ghost.type === "insertion-marker" &&
    sameInsertionMarkerStatePresentation(record.entry.ghost, event.ghost)
  ) {
    assertSameGhostIdentity(record.entry.ghost, event.ghost);
    return tree;
  }
  if (
    record.entry.ghost.type !== "insertion-marker" &&
    (record.entry.ghost === event.ghost || liveState === event.ghost) &&
    sameLocation(record.entry.ghost.location, event.to)
  ) {
    assertSameGhostIdentity(record.entry.ghost, event.ghost);
    return tree;
  }

  assertSameGhost(record.entry.ghost, event.ghost, event.from);
  if (record.tree !== source) {
    throw new Error(
      `SnapSort: ghost "${event.ghost.ghostItemId}" moved from the wrong Container.`,
    );
  }

  const transitions = ghostTransitionsForMove(index, record, event.ghost);
  const transitioningIds = new Set(
    transitions.map(
      ({ record: transitionRecord }) =>
        transitionRecord.entry.ghost.ghostItemId,
    ),
  );
  const routedTransitions = transitions.map((transition) => ({
    ...transition,
    destination: requireTreeForContainer(
      index,
      transition.next.location.container,
    ),
  }));
  const ghostsByTree = new Map<RenderTree<T>, GhostState[]>();

  /** Gets a mutable working copy with all relocating ghosts removed. */
  function ghostsForTree(affected: RenderTree<T>): GhostState[] {
    let ghosts = ghostsByTree.get(affected);
    if (!ghosts) {
      ghosts = ghostStates(affected.entries).filter(
        (ghost) => !transitioningIds.has(ghost.ghostItemId),
      );
      ghostsByTree.set(affected, ghosts);
    }
    return ghosts;
  }

  for (const transition of routedTransitions) {
    ghostsForTree(transition.record.tree);
    ghostsForTree(transition.destination).push(transition.next);
  }

  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  for (const [affected, ghosts] of ghostsByTree) {
    setTreeEntries(
      updates,
      affected,
      materializeEntries(
        index,
        affected,
        ordinaryEntries(affected.entries),
        ghosts,
      ),
    );
  }

  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, index.expectedRoot, null);
  return next;
}

/**
 * Removes the represented flow run together, or one overlay, and tolerates repeated
 * teardown callbacks for ghosts that the earlier callback already removed.
 */
function reduceGhostRemove<T>(
  tree: RenderTree<T>,
  event: GhostRemoveEvent,
  expectedRoot: Container,
): RenderTree<T> {
  assertGhostAtLocation(event.ghost, event.from);
  const index = indexRenderTree(tree, expectedRoot, event.ghost.ghostItemId);
  requireTreeForContainer(index, event.from.container);
  const records = index.ghostsById.get(event.ghost.ghostItemId) ?? [];
  if (records.length === 0) return tree;

  const removedIds = new Set<ItemId>([event.ghost.ghostItemId]);
  if (isFlowSpacerState(event.ghost)) {
    // Core tears down a flow run through ordered member callbacks. Remove the
    // represented run at once so a trailing member never keeps a stale slot.
    for (const [id, candidates] of index.ghostsById) {
      if (
        candidates.some(
          ({ entry }) =>
            isFlowSpacerState(entry.ghost) &&
            entry.ghost.type === event.ghost.type &&
            entry.ghost.session === event.ghost.session,
        )
      ) {
        removedIds.add(id);
      }
    }
  }

  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  const affectedTrees = new Set(
    [...index.ghostsById]
      .filter(([id]) => removedIds.has(id))
      .flatMap(([, candidates]) =>
        candidates.map((candidate) => candidate.tree),
      ),
  );
  for (const affected of affectedTrees) {
    const remainingGhosts = ghostStates(affected.entries).filter(
      (ghost) => !removedIds.has(ghost.ghostItemId),
    );
    setTreeEntries(
      updates,
      affected,
      materializeEntries(
        index,
        affected,
        ordinaryEntries(affected.entries),
        remainingGhosts,
      ),
    );
  }
  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, expectedRoot, null);
  return next;
}

/**
 * Moves an ordered application run after validating source locations and destination
 * ancestry. All moved entries and unchanged subtrees retain their identities.
 */
function reduceItemMove<T>(
  tree: RenderTree<T>,
  index: RenderTreeIndex<T>,
  event: ItemMoveEvent,
): RenderTree<T> {
  assertItemRun(event);
  const selectedIds = new Set(event.itemIds);
  const records = event.itemIds.map((id) => {
    const record = index.itemsById.get(id);
    if (record) return record;
    throw new Error(`SnapSort: cannot move absent Item "${id}".`);
  });
  assertNoSelectedAncestor(selectedIds, records, index);

  records.forEach((record, itemIndex) => {
    const from = event.froms[itemIndex];
    const source = requireTreeForContainer(index, from.container);
    assertNoGhosts(source, "move items");
    if (record.tree !== source || record.index !== from.index) {
      throw new Error(
        `SnapSort: Item "${record.entry.itemId}" moved from a stale location.`,
      );
    }
    assertSubtreeHasNoGhosts(record.entry.childTree, "move items");
  });

  const destination = requireTreeForContainer(index, event.to.container);
  assertNoGhosts(destination, "move items");
  assertDestinationOutsideSelection(destination, selectedIds, index);

  const affectedTrees = new Set(records.map((record) => record.tree));
  affectedTrees.add(destination);
  const ordinaryByTree = new Map<RenderTree<T>, OrdinaryRenderEntry<T>[]>();
  for (const affected of affectedTrees) {
    ordinaryByTree.set(affected, ordinaryEntries(affected.entries));
  }
  for (const [affected, entries] of ordinaryByTree) {
    ordinaryByTree.set(
      affected,
      entries.filter((entry) => !selectedIds.has(entry.itemId)),
    );
  }

  const destinationEntries = ordinaryByTree.get(destination);
  if (!destinationEntries) {
    throw new Error("SnapSort: destination RenderTree state is unavailable.");
  }
  if (
    !Number.isInteger(event.to.index) ||
    event.to.index < 0 ||
    event.to.index > destinationEntries.length
  ) {
    throw new Error(
      `SnapSort: Item move has invalid destination index ${String(event.to.index)}.`,
    );
  }
  destinationEntries.splice(
    event.to.index,
    0,
    ...records.map((record) => record.entry),
  );

  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  for (const [affected, entries] of ordinaryByTree) {
    setTreeEntries(updates, affected, entries);
  }
  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, index.expectedRoot, null);
  return next;
}

/**
 * Exchanges two ordinary entries across or within collections after validating both
 * source locations and rejecting ancestor/descendant pairs.
 */
function reduceItemSwap<T>(
  tree: RenderTree<T>,
  index: RenderTreeIndex<T>,
  event: ItemSwapEvent,
): RenderTree<T> {
  if (event.a.itemId === event.b.itemId) {
    throw new Error("SnapSort: ItemSwapEvent requires two different Items.");
  }
  const a = index.itemsById.get(event.a.itemId);
  const b = index.itemsById.get(event.b.itemId);
  if (!a || !b) {
    throw new Error("SnapSort: cannot swap an absent Item.");
  }
  if (
    event.a.item.itemId !== event.a.itemId ||
    event.b.item.itemId !== event.b.itemId
  ) {
    throw new Error("SnapSort: a swap participant does not match its Item ID.");
  }
  const aTree = requireTreeForContainer(index, event.a.container);
  const bTree = requireTreeForContainer(index, event.b.container);
  assertNoGhosts(aTree, "swap items");
  assertNoGhosts(bTree, "swap items");
  if (a.tree !== aTree || a.index !== event.a.index) {
    throw new Error(
      `SnapSort: Item "${a.entry.itemId}" has a stale swap location.`,
    );
  }
  if (b.tree !== bTree || b.index !== event.b.index) {
    throw new Error(
      `SnapSort: Item "${b.entry.itemId}" has a stale swap location.`,
    );
  }
  assertSubtreeHasNoGhosts(a.entry.childTree, "swap items");
  assertSubtreeHasNoGhosts(b.entry.childTree, "swap items");

  const selectedIds = new Set([a.entry.itemId, b.entry.itemId]);
  assertNoSelectedAncestor(selectedIds, [a, b], index);

  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  if (aTree === bTree) {
    const entries = ordinaryEntries(aTree.entries);
    entries[a.index] = b.entry;
    entries[b.index] = a.entry;
    setTreeEntries(updates, aTree, entries);
  } else {
    const aEntries = ordinaryEntries(aTree.entries);
    const bEntries = ordinaryEntries(bTree.entries);
    aEntries[a.index] = b.entry;
    bEntries[b.index] = a.entry;
    setTreeEntries(updates, aTree, aEntries);
    setTreeEntries(updates, bTree, bEntries);
  }

  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, index.expectedRoot, null);
  return next;
}

/** Removes application entries from their declared owner and rematerializes its ghosts. */
function reduceItemRemove<T>(
  tree: RenderTree<T>,
  index: RenderTreeIndex<T>,
  event: ItemRemoveEvent,
): RenderTree<T> {
  const source = requireTreeForContainer(index, event.container);
  const removedIds = new Set(event.itemIds);
  for (const id of event.itemIds) {
    const record = index.itemsById.get(id);
    if (!record)
      throw new Error(`SnapSort: cannot remove absent Item "${id}".`);
    if (record.tree !== source) {
      throw new Error(
        `SnapSort: Item "${id}" is not owned by the removal Container.`,
      );
    }
  }

  const entries = ordinaryEntries(source.entries).filter(
    (entry) => !removedIds.has(entry.itemId),
  );
  const updates = new Map<RenderTree<T>, readonly RenderEntry<T>[]>();
  setTreeEntries(
    updates,
    source,
    materializeEntries(index, source, entries, ghostStates(source.entries)),
  );
  const next = applyTreeUpdates(tree, updates);
  indexRenderTree(next, index.expectedRoot, null);
  return next;
}

/** Resolves the independent root from the session or the event's semantic containers. */
function eventRoot(event: RenderTreeEvent): Container {
  if ("operation" in event) return event.ghost.session.root;
  if ("a" in event)
    return event.session?.root ?? event.a.container.rootContainer;
  if ("froms" in event) {
    return event.session?.root ?? event.to.container.rootContainer;
  }
  return event.session?.root ?? event.container.rootContainer;
}

/**
 * Applies one explicit state event without mutating the caller's tree or values.
 * Changed ancestor paths are copied; unaffected subtrees keep their identities.
 * Insert events cannot be reduced because they carry no application value.
 */
export function reduceRenderTree<T>(
  tree: RenderTree<T>,
  event: RenderTreeEvent,
): RenderTree<T> {
  if ("index" in event) {
    throw new Error(
      "SnapSort: reduceRenderTree cannot materialize an ItemInsertEvent application value.",
    );
  }
  const expectedRoot = eventRoot(event);
  if (expectedRoot.rootContainer !== expectedRoot) {
    throw new Error(
      "SnapSort: a RenderTree event root must be an independent root Container.",
    );
  }
  assertEventItemRoots(event, expectedRoot);

  if ("operation" in event) {
    if (event.operation === "remove") {
      return reduceGhostRemove(tree, event, expectedRoot);
    }
    const index = indexRenderTree(tree, expectedRoot, null);
    if (event.operation === "insert") {
      return reduceGhostInsert(tree, index, event);
    }
    return reduceGhostMove(tree, index, event);
  }

  if ("a" in event) {
    return reduceItemSwap(
      tree,
      indexRenderTree(tree, expectedRoot, null),
      event,
    );
  }
  if ("froms" in event) {
    return reduceItemMove(
      tree,
      indexRenderTree(tree, expectedRoot, null),
      event,
    );
  }
  assertItemRun(event);
  const index = indexRenderTree(tree, expectedRoot, null);
  return reduceItemRemove(tree, index, event);
}
