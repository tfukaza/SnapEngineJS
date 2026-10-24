import type { Container } from "../container";
import type { ItemPlacement } from "./tree-mutation";
import { Item } from "../item";
import type { ItemId } from "../snapshot";
import { getDragSessionController } from "../drag/session-store";

/** Select sortable children from the engine's complete object hierarchy. */
function logicalChildren(item: Item): Item[] {
  return item.children.filter((child): child is Item => child instanceof Item);
}

/** @internal Merge engine children with the sortable order without duplicates. */
export function normalizeLogicalChildren(item: Item): Item[] {
  const children = logicalChildren(item);
  const childSet = new Set(children);
  const seen = new Set<Item>();
  return [
    ...item.itemOrderedList.filter((child) => {
      if (!childSet.has(child) || seen.has(child)) return false;
      seen.add(child);
      return true;
    }),
    ...children.filter((child) => {
      if (seen.has(child)) return false;
      seen.add(child);
      return true;
    }),
  ];
}

/** Visit each logical item once, including temporarily unreconciled children. */
function visitItemSubtree(
  item: Item,
  visited: Set<Item>,
  visitor: (item: Item) => void,
): void {
  if (visited.has(item)) return;
  visited.add(item);
  visitor(item);
  for (const child of normalizeLogicalChildren(item)) {
    visitItemSubtree(child, visited, visitor);
  }
}

/** Add one logical identity, rejecting a different object with the same root ID. */
function addUniqueItemId(itemsById: Map<ItemId, Item>, item: Item): void {
  const existing = itemsById.get(item.itemId);
  if (existing && existing !== item) {
    throw new Error(
      `SnapSort: itemId "${item.itemId}" must be unique within one root tree.`,
    );
  }
  itemsById.set(item.itemId, item);
}

/** Include active participants and all ghost roles in root identity validation. */
function activeSessionItems(root: Container): Item[] {
  const session = getDragSessionController(root);
  if (!session) return [];
  return [
    ...session.items,
    ...session.flowGhostRun,
    ...session.sourceGhostRun,
    ...session.ghostsByChannel.values(),
  ].filter((item) => !item.isDeleteRequested);
}

/** Find registered root-owned items that have not begun destruction. */
function liveRootItems(root: Container): Item[] {
  const objectTable = root.global.getEngineObjectTable(root.engine);
  return Object.values(objectTable).filter(
    (object): object is Item =>
      object instanceof Item &&
      !object.isDeleteRequested &&
      object.rootContainer === root,
  );
}

/** Validate root IDs across attached, hoisted, and additional placement subtrees. */
function indexRootItemIds(
  root: Container,
  additionalItems: Iterable<Item> = [],
): Map<ItemId, Item> {
  const itemsById = new Map<ItemId, Item>();
  const visited = new Set<Item>();
  const addSubtree = (item: Item) =>
    visitItemSubtree(item, visited, (candidate) =>
      addUniqueItemId(itemsById, candidate),
    );

  addSubtree(root);
  for (const item of activeSessionItems(root)) addSubtree(item);
  for (const ghost of liveRootItems(root).filter((item) => item.isGhost)) {
    addSubtree(ghost);
  }
  for (const item of additionalItems) addSubtree(item);
  return itemsById;
}

/** @internal Assert the canonical item identity invariant for one root. */
export function assertRootItemIdsUnique(
  root: Container,
  additionalItems: Iterable<Item> = [],
): void {
  indexRootItemIds(root, additionalItems);
}

/** @internal Check an internally generated ID against all live root state. */
export function rootHasItemId(root: Container, itemId: ItemId): boolean {
  return liveRootItems(root).some((item) => item.itemId === itemId);
}

/** @internal Validate IDs for complete placement batches before mutation. */
export function assertPlacementItemIdsUnique(
  placements: readonly ItemPlacement[],
): void {
  const roots = new Map<
    Container,
    {
      itemsById: Map<ItemId, Item>;
      visited: Set<Item>;
    }
  >();

  for (const { container, item } of placements) {
    const root = container.rootContainer;
    let validation = roots.get(root);
    if (!validation) {
      validation = {
        itemsById: indexRootItemIds(root),
        visited: new Set<Item>(),
      };
      roots.set(root, validation);
    }
    const { itemsById, visited } = validation;
    visitItemSubtree(item, visited, (candidate) =>
      addUniqueItemId(itemsById, candidate),
    );
  }
}

/** @internal Reorder connected children by committed DOM while retaining elementless slots. */
export function committedChildrenInDomOrder(item: Item): Item[] {
  const logicalOrder = normalizeLogicalChildren(item);
  const connectedChildren: Array<{ item: Item; element: HTMLElement }> = [];
  for (const child of logicalOrder) {
    const element = child.element;
    if (element?.isConnected) connectedChildren.push({ item: child, element });
  }
  connectedChildren.sort((a, b) => {
    const comparison = a.element.compareDocumentPosition(b.element);
    if (comparison & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (comparison & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
  const connectedItems = new Set(
    connectedChildren.map(({ item: child }) => child),
  );
  const domOrder = connectedChildren.values();
  return logicalOrder.map((child) => {
    if (!connectedItems.has(child)) return child;
    const next = domOrder.next();
    if (next.done) {
      throw new Error("SnapSort: connected child order became inconsistent.");
    }
    return next.value.item;
  });
}

/** Refresh sortable order recursively from adapter-committed DOM structure. */
function reconcileSubtreeOrder(item: Item): void {
  const ordered = committedChildrenInDomOrder(item);
  item.itemOrderedList.splice(0, item.itemOrderedList.length, ...ordered);
  for (const child of ordered) reconcileSubtreeOrder(child);
}

/** @internal Reconcile one subtree from its adapter-committed DOM. */
export function reconcileSubtreeState(item: Item, root: Container): void {
  item.rootContainer = root;
  reconcileSubtreeOrder(item);
}

/** @internal Reconcile a complete SnapSort root after a synchronous commit. */
export function reconcileRootTreeState(root: Container): void {
  reconcileSubtreeState(root, root);
  assertRootItemIdsUnique(root);
}
