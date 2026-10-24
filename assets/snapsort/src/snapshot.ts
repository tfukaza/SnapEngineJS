import type { ElementBox } from "@snap-engine/core";
import type {
  LayoutDirection,
  LayoutMainAxisAlign,
  LayoutModel,
  LayoutNode,
  LayoutWrap,
} from "@snap-engine/core/layout";

export type ItemId = string;

export type ItemMetadata = Readonly<Record<string, unknown>>;

/** A frozen item's measured box and layout, captured at drag start. */
export interface ItemSnapshot<T> extends LayoutNode<ItemSnapshot<T>> {
  value: T;
  itemId: ItemId;
  metadata: ItemMetadata;
  direction: LayoutDirection;
  mainAxisAlign: LayoutMainAxisAlign;
  layoutModel: LayoutModel;
  wrap: LayoutWrap;
  stretchItems: boolean;
  locked: boolean;
  box: ElementBox;
  children: ItemSnapshot<T>[];
}

/**
 * Index a captured tree by its live values without changing any snapshot.
 * The index is local to one prediction pass and preserves snapshot identity.
 */
export function indexSnapshotItems<T>(
  root: ItemSnapshot<T>,
): Map<T, ItemSnapshot<T>> {
  const byItem = new Map<T, ItemSnapshot<T>>();
  const visit = (snapshot: ItemSnapshot<T>) => {
    byItem.set(snapshot.value, snapshot);
    for (const child of snapshot.children) visit(child);
  };
  visit(root);
  return byItem;
}
