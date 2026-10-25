"use client";
import { mountObject } from "@snap-engine/core/internal";

import {
  RuntimeParentContext,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  createContext,
  forwardRef,
  useContext,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Item as ItemObject, type ItemMetadata } from "@snap-engine/snapsort";
import { useSnapEngine } from "@snap-engine/core/react";
import { ContainerObjectContext } from "./Container";

export const ItemObjectContext = createContext<ItemObject | null>(null);

export interface ItemProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  children: ReactNode;
  className?: string;
  item?: ItemObject | null;
  itemId: string;
  metadata?: ItemMetadata;
  /** Consumer-owned selection flag — see `Item.selected` in `@snap-engine/snapsort`. */
  selected?: boolean;
}

/** Binds an owned or adopted item; React owns its element's structural lifetime. */
export const Item = forwardRef<ItemObject, ItemProps>(function SnapSortItem(
  {
    children,
    className = "",
    item: providedItem = null,
    itemId,
    metadata,
    selected,
    style,
    ...divProps
  },
  ref,
) {
  const engine = useSnapEngine();
  const container = useContext(ContainerObjectContext);
  const itemDomRef = useRef<HTMLDivElement>(null);
  const initial = useRef({
    item: providedItem,
    itemId,
    ownsItem: providedItem == null,
  }).current;
  if (!container) {
    throw new Error("SnapSort Item: must be rendered inside a Container.");
  }
  if (providedItem !== initial.item) {
    throw new Error(
      "SnapSort Item: the `item` prop cannot change after mount.",
    );
  }
  if (!initial.itemId) {
    throw new Error("SnapSort Item: missing required `itemId` prop.");
  }
  if (itemId !== initial.itemId) {
    throw new Error(
      "SnapSort Item: the `itemId` prop cannot change after mount. Remount the Item with a new key.",
    );
  }
  if (metadata && "itemId" in metadata) {
    throw new Error(
      "SnapSort Item: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.",
    );
  }
  const parent = container;
  const item = useObject(
    () =>
      initial.item ??
      new ItemObject(engine, parent, { itemId: initial.itemId }),
  );
  useClientLayoutEffect(() => {
    if (!item) return;
    if (metadata !== undefined) item.metadata = metadata;
    if (selected !== undefined) item.selected = selected;
  });
  useClientLayoutEffect(
    () =>
      mountObject(
        item,
        container,
        () => {
          if (item.engine !== engine || item.itemId !== initial.itemId)
            throw new Error(
              "The supplied Item must match its Engine and itemId.",
            );
          if (!initial.ownsItem && item.parent !== parent)
            throw new Error(
              "The supplied Item must belong to its surrounding Container.",
            );
          item.element = itemDomRef.current!;
          item.hydrate();
          if (!parent.itemOrderedList.includes(item)) parent.attachItem(item);

          return () => {
            item.detachElement();
          };
        },
        initial.ownsItem,
        itemDomRef.current,
      ),
    [item, container],
  );

  useImperativeHandle(ref, () => item!, [item]);

  return (
    <RuntimeParentContext.Provider value={item}>
      <ItemObjectContext.Provider value={item}>
        <div
          {...divProps}
          ref={itemDomRef}
          className={`snapsort-item ${className}`.trim()}
          data-snapsort-item-id={initial.itemId}
          style={{
            alignItems: "center",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: 4,
            ...style,
          }}
        >
          {children}
        </div>
      </ItemObjectContext.Provider>
    </RuntimeParentContext.Provider>
  );
});
