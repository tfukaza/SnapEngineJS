import type { Container } from "../container";
import type { GhostState } from "../events";
import type { ItemId } from "../snapshot";
import type {
  OrdinaryRenderEntry,
  GhostRenderEntry,
  RenderEntry,
  RenderTree,
} from "../render-state";
import { isFlowSpacerState } from "./flow-slots";

type FlowSpacerState = Extract<
  GhostState,
  { type: "source-spacer" | "target-spacer" }
>;

export interface ItemRecord<T> {
  readonly entry: OrdinaryRenderEntry<T>;
  readonly tree: RenderTree<T>;
  readonly index: number;
}

export interface GhostRecord<T> {
  readonly entry: GhostRenderEntry;
  readonly tree: RenderTree<T>;
}

interface TreeParent<T> {
  readonly tree: RenderTree<T>;
  readonly entry: OrdinaryRenderEntry<T>;
}

export interface RenderTreeIndex<T> {
  readonly root: RenderTree<T>;
  readonly expectedRoot: Container | null;
  readonly childTreesByItemId: ReadonlyMap<ItemId, RenderTree<T>>;
  readonly itemsById: ReadonlyMap<ItemId, ItemRecord<T>>;
  readonly ghostsById: ReadonlyMap<ItemId, readonly GhostRecord<T>[]>;
  readonly parentByTree: ReadonlyMap<RenderTree<T>, TreeParent<T> | null>;
}

/** Rejects missing or empty application identities before indexing a tree. */
export function assertItemId(itemId: unknown): asserts itemId is ItemId {
  if (typeof itemId !== "string" || itemId.length === 0) {
    throw new TypeError("SnapSort: itemId must be a non-empty string.");
  }
}

/** Indexes one immutable tree snapshot and validates unique identities, tree ownership,
 * and ghost locations. A removal may repair duplicates of its own ghost ID. */
export function indexRenderTree<T>(
  root: RenderTree<T>,
  expectedRoot: Container | null,
  removableDuplicateGhostId: ItemId | null,
): RenderTreeIndex<T> {
  if (expectedRoot && expectedRoot.rootContainer !== expectedRoot) {
    throw new Error(
      "SnapSort: a RenderTree event root must be an independent root Container.",
    );
  }

  const childTreesByItemId = new Map<ItemId, RenderTree<T>>();
  const itemsById = new Map<ItemId, ItemRecord<T>>();
  const ghostsById = new Map<ItemId, GhostRecord<T>[]>();
  const parentByTree = new Map<RenderTree<T>, TreeParent<T> | null>();

  /** Registers one collection and rejects aliases before descending into children. */
  const visit = (tree: RenderTree<T>, parent: TreeParent<T> | null): void => {
    if (parentByTree.has(tree)) {
      throw new Error(
        "SnapSort: a RenderTree cannot be reused or contain a recursive cycle.",
      );
    }
    parentByTree.set(tree, parent);

    tree.entries.forEach((entry, index) => {
      assertItemId(entry.itemId);
      if (entry.isGhost) {
        if (entry.itemId !== entry.ghost.ghostItemId) {
          throw new Error(
            `SnapSort: ghost entry "${entry.itemId}" does not match its GhostState ID.`,
          );
        }
        if (itemsById.has(entry.itemId)) {
          throw new Error(
            `SnapSort: duplicate RenderEntry ID "${entry.itemId}".`,
          );
        }
        const records = ghostsById.get(entry.itemId) ?? [];
        records.push({ entry, tree });
        ghostsById.set(entry.itemId, records);
        return;
      }

      if (itemsById.has(entry.itemId) || ghostsById.has(entry.itemId)) {
        throw new Error(`SnapSort: duplicate Item ID "${entry.itemId}".`);
      }
      itemsById.set(entry.itemId, { entry, tree, index });
      if (entry.childTree) {
        childTreesByItemId.set(entry.itemId, entry.childTree);
        visit(entry.childTree, { tree, entry });
      }
    });
  };

  visit(root, null);

  if (
    expectedRoot &&
    (itemsById.has(expectedRoot.itemId) || ghostsById.has(expectedRoot.itemId))
  ) {
    throw new Error(
      `SnapSort: root Container Item ID "${expectedRoot.itemId}" collides with a RenderEntry ID.`,
    );
  }

  for (const [id, records] of ghostsById) {
    if (records.length <= 1 || id === removableDuplicateGhostId) continue;
    throw new Error(`SnapSort: ghost "${id}" appears more than once.`);
  }

  const index: RenderTreeIndex<T> = {
    root,
    expectedRoot,
    childTreesByItemId,
    itemsById,
    ghostsById,
    parentByTree,
  };

  if (expectedRoot) {
    for (const [id, records] of ghostsById) {
      if (id === removableDuplicateGhostId) continue;
      for (const record of records) {
        const owner = requireTreeForContainer(
          index,
          record.entry.ghost.location.container,
        );
        if (owner !== record.tree) {
          throw new Error(
            `SnapSort: ghost "${id}" belongs to a different Container.`,
          );
        }
      }
    }
  }

  return index;
}

/** Interleaves a spacer run with ordinary entries using materialized flow slots.
 * Dragged entries remain rendered but do not consume a slot. */
function materializeFlowSpacers<T>(
  entries: readonly RenderEntry<T>[],
  ghosts: readonly FlowSpacerState[],
  draggedIds: ReadonlySet<ItemId>,
  renderGhost: (ghost: GhostState) => GhostRenderEntry,
): RenderEntry<T>[] {
  if (ghosts.length === 0) return [...entries];

  const slotsByIndex = new Map<number, FlowSpacerState>();
  for (const ghost of ghosts) {
    const index = ghost.location.index;
    if (!Number.isInteger(index) || index < 0) {
      throw new Error(
        `SnapSort: ghost "${ghost.ghostItemId}" has invalid slot ${String(index)}.`,
      );
    }
    const previous = slotsByIndex.get(index);
    if (previous) {
      throw new Error(
        `SnapSort: ghosts "${previous.ghostItemId}" and "${ghost.ghostItemId}" share slot ${index}.`,
      );
    }
    slotsByIndex.set(index, ghost);
  }

  const result: RenderEntry<T>[] = [];
  let slotIndex = 0;
  /** Consumes the contiguous spacer run beginning at the next materialized slot. */
  const appendGhostsAtCurrentSlot = (): void => {
    let ghost = slotsByIndex.get(slotIndex);
    while (ghost) {
      slotsByIndex.delete(slotIndex);
      result.push(renderGhost(ghost));
      slotIndex += 1;
      ghost = slotsByIndex.get(slotIndex);
    }
  };

  for (const entry of entries) {
    const occupiesFlowSlot = entry.isGhost || !draggedIds.has(entry.itemId);
    if (!occupiesFlowSlot) {
      result.push(entry);
      continue;
    }
    appendGhostsAtCurrentSlot();
    result.push(entry);
    slotIndex += 1;
  }
  appendGhostsAtCurrentSlot();

  const unreachable = slotsByIndex.values().next().value;
  if (unreachable) {
    throw new Error(
      `SnapSort: ghost "${unreachable.ghostItemId}" has invalid slot ${String(unreachable.location.index)}.`,
    );
  }
  return result;
}

/** Creates a framework entry retaining the supplied ghost state by identity. */
function createGhostRenderEntry(ghost: GhostState): GhostRenderEntry {
  return {
    isGhost: true,
    itemId: ghost.ghostItemId,
    ghost,
  };
}

/** Returns the ordinary entries in their current rendered order. */
export function ordinaryEntries<T>(
  entries: readonly RenderEntry<T>[],
): OrdinaryRenderEntry<T>[] {
  return entries.filter(
    (entry): entry is OrdinaryRenderEntry<T> => !entry.isGhost,
  );
}

/** Returns the ghost states represented directly by this collection. */
export function ghostStates<T>(
  entries: readonly RenderEntry<T>[],
): GhostState[] {
  return entries
    .filter((entry): entry is GhostRenderEntry => entry.isGhost)
    .map((entry) => entry.ghost);
}

/** Builds one container's entries from its ordinary items and ghost states.
 * Source spacers reserve slots before target spacers; overlays consume none. */
export function materializeEntries<T>(
  index: RenderTreeIndex<T>,
  tree: RenderTree<T>,
  items: readonly OrdinaryRenderEntry<T>[],
  ghosts: readonly GhostState[],
): RenderEntry<T>[] {
  for (const ghost of ghosts) {
    if (requireTreeForContainer(index, ghost.location.container) !== tree) {
      throw new Error(
        `SnapSort: ghost "${ghost.ghostItemId}" belongs to a different Container.`,
      );
    }
  }

  const slots = ghosts.filter(isFlowSpacerState);
  const existingGhosts = new Map<ItemId, GhostRenderEntry>();
  for (const entry of tree.entries) {
    if (entry.isGhost) existingGhosts.set(entry.itemId, entry);
  }
  /** Retains an existing entry when its ghost state object has not changed. */
  const renderGhost = (ghost: GhostState): GhostRenderEntry => {
    const existing = existingGhosts.get(ghost.ghostItemId);
    return existing?.ghost === ghost ? existing : createGhostRenderEntry(ghost);
  };
  const draggedIds = new Set<ItemId>();
  const representedSessions = new Set<GhostState["session"]>();
  for (const ghost of slots) {
    if (representedSessions.has(ghost.session)) continue;
    representedSessions.add(ghost.session);
    for (const id of ghost.itemIds) draggedIds.add(id);
  }

  const sourceSpacers = slots.filter(
    (ghost): ghost is Extract<GhostState, { type: "source-spacer" }> =>
      ghost.type === "source-spacer",
  );
  const targetSpacers = slots.filter(
    (ghost): ghost is Extract<GhostState, { type: "target-spacer" }> =>
      ghost.type === "target-spacer",
  );
  let result = materializeFlowSpacers(
    items,
    sourceSpacers,
    draggedIds,
    renderGhost,
  );
  result = materializeFlowSpacers(
    result,
    targetSpacers,
    draggedIds,
    renderGhost,
  );

  for (const ghost of ghosts) {
    if (isFlowSpacerState(ghost)) continue;
    result.push(renderGhost(ghost));
  }
  return result;
}

/** Compares ordered entry identities to detect an unchanged collection. */
function sameEntries<T>(
  a: readonly RenderEntry<T>[],
  b: readonly RenderEntry<T>[],
): boolean {
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

/** Records a replacement only when the collection's entry identities change. */
export function setTreeEntries<T>(
  updates: Map<RenderTree<T>, readonly RenderEntry<T>[]>,
  tree: RenderTree<T>,
  entries: readonly RenderEntry<T>[],
): void {
  if (sameEntries(tree.entries, entries)) {
    updates.delete(tree);
    return;
  }
  updates.set(tree, entries);
}

/** Applies collection replacements with structural sharing along changed ancestor
 * paths. Unchanged trees and entries retain their original identities. */
export function applyTreeUpdates<T>(
  tree: RenderTree<T>,
  updates: ReadonlyMap<RenderTree<T>, readonly RenderEntry<T>[]>,
): RenderTree<T> {
  const directEntries = updates.get(tree) ?? tree.entries;
  let childChanged = false;
  const rebuiltEntries = directEntries.map((entry): RenderEntry<T> => {
    if (entry.isGhost || entry.childTree === null) return entry;
    const childTree = applyTreeUpdates(entry.childTree, updates);
    if (childTree === entry.childTree) return entry;
    childChanged = true;
    return { ...entry, childTree };
  });
  const nextEntries = childChanged ? rebuiltEntries : directEntries;

  if (nextEntries === tree.entries) return tree;
  return { entries: nextEntries };
}

/** Resolves a runtime container to its framework collection within this event's
 * independent root. Rejects foreign roots and missing container entries. */
export function requireTreeForContainer<T>(
  index: RenderTreeIndex<T>,
  container: Container,
): RenderTree<T> {
  const expectedRoot = index.expectedRoot;
  if (expectedRoot === null) {
    throw new Error(
      "SnapSort: runtime Container routing requires an event root.",
    );
  }
  if (container === expectedRoot) return index.root;
  if (container.rootContainer !== expectedRoot) {
    throw new Error(
      `SnapSort: Container "${container.name}" belongs to a different independent root than this event.`,
    );
  }

  const itemId = container.itemId;
  const tree = index.childTreesByItemId.get(itemId);
  if (tree) return tree;
  if (index.itemsById.has(itemId)) {
    throw new Error(
      `SnapSort: Container "${container.name}" uses Item ID "${itemId}", but that entry has no child RenderTree.`,
    );
  }
  throw new Error(
    `SnapSort: Container "${container.name}" with Item ID "${itemId}" is not represented within this RenderTree.`,
  );
}

/** Rejects item movement while this collection still renders transient ghosts. */
export function assertNoGhosts<T>(
  tree: RenderTree<T>,
  operation: string,
): void {
  if (tree.entries.some((entry) => entry.isGhost)) {
    throw new Error(
      `SnapSort: cannot ${operation} while the involved Container still renders ghosts.`,
    );
  }
}

/** Rejects an item operation if any descendant collection still renders ghosts. */
export function assertSubtreeHasNoGhosts<T>(
  tree: RenderTree<T> | null,
  operation: string,
): void {
  if (tree === null) return;
  assertNoGhosts(tree, operation);
  for (const entry of tree.entries) {
    if (!entry.isGhost) assertSubtreeHasNoGhosts(entry.childTree, operation);
  }
}

/** Rejects a moved run that includes both a container and one of its descendants. */
export function assertNoSelectedAncestor<T>(
  selectedIds: ReadonlySet<ItemId>,
  records: readonly ItemRecord<T>[],
  index: RenderTreeIndex<T>,
): void {
  for (const record of records) {
    let parent = index.parentByTree.get(record.tree) ?? null;
    while (parent) {
      if (selectedIds.has(parent.entry.itemId)) {
        throw new Error(
          "SnapSort: one item event cannot include both a container entry and its descendant.",
        );
      }
      parent = index.parentByTree.get(parent.tree) ?? null;
    }
  }
}

/** Rejects moving a container into any collection inside its own subtree. */
export function assertDestinationOutsideSelection<T>(
  destination: RenderTree<T>,
  selectedIds: ReadonlySet<ItemId>,
  index: RenderTreeIndex<T>,
): void {
  let tree: RenderTree<T> | null = destination;
  while (tree) {
    const parent: TreeParent<T> | null = index.parentByTree.get(tree) ?? null;
    if (parent === null) return;
    if (selectedIds.has(parent.entry.itemId)) {
      throw new Error(
        "SnapSort: a container entry cannot move into its own child tree.",
      );
    }
    tree = parent.tree;
  }
}
