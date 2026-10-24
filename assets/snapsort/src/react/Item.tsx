import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Item as ItemObject, type ItemMetadata } from "@snap-engine/snapsort";
import { useSnapSortEngine } from "./Engine";
import { ContainerObjectContext } from "./Container";

export const ItemObjectContext = createContext<ItemObject | null>(null);

export interface ItemProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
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
  const engine = useSnapSortEngine();
  const container = useContext(ContainerObjectContext);
  const itemDomRef = useRef<HTMLDivElement>(null);
  const initial = useRef({
    item: providedItem,
    itemId,
    ownsItem: providedItem == null,
  }).current;
  const itemRef = useRef<ItemObject | null>(providedItem);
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
  if (!itemRef.current) {
    itemRef.current = new ItemObject(engine, null, {
      itemId: initial.itemId,
    });
  }
  const item = itemRef.current;
  if (item.engine !== engine) {
    throw new Error(
      "SnapSort Item: the supplied `item` belongs to another Engine.",
    );
  }
  if (!initial.ownsItem && item.parent !== container) {
    throw new Error(
      "SnapSort Item: the supplied `item` must already belong to the surrounding Container.",
    );
  }
  if (!initial.ownsItem && item.itemId !== initial.itemId) {
    throw new Error(
      "SnapSort Item: the supplied `item` ID must exactly match the `itemId` prop.",
    );
  }
  if (metadata !== undefined) {
    item.metadata = metadata;
  }
  if (selected !== undefined) {
    item.selected = selected;
  }

  useImperativeHandle(ref, () => item, [item]);

  const setItemElement = useCallback(
    (element: HTMLDivElement | null) => {
      const previousElement = itemDomRef.current;
      itemDomRef.current = element;
      if (element) {
        item.element = element;
        if (
          !initial.ownsItem &&
          item.parent === container &&
          !container.itemOrderedList.includes(item)
        ) {
          // Synchronize adopted ordering in the commit so drag-start handoff
          // can use a fresh replacement before passive effects.
          container.attachItem(item);
        }
      } else if (previousElement) {
        item.detachElement(previousElement);
      }
    },
    [container, item, initial],
  );

  useEffect(() => {
    if (initial.ownsItem && item.parent !== container) {
      container.attachItem(item);
    } else if (
      item.parent === container &&
      !container.itemOrderedList.includes(item)
    ) {
      container.attachItem(item);
    }
    return () => {
      if (initial.ownsItem) {
        item.destroy(false);
      }
    };
  }, [container, item, initial]);

  return (
    <ItemObjectContext.Provider value={item}>
      <div
        {...divProps}
        ref={setItemElement}
        className={`snapsort-item ${className}`.trim()}
        data-snapsort-item-id={item.itemId}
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
  );
});
