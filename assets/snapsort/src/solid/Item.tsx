import {
  createContext,
  createRenderEffect,
  splitProps,
  useContext,
  type JSX,
} from "solid-js";
import {
  createAttachment,
  RuntimeParentContext,
} from "@snap-engine/core/internal/solid";
import { useSnapEngine } from "@snap-engine/core/solid";
import { Item as ItemObject, type ItemMetadata } from "@snap-engine/snapsort";
import { ContainerObjectContext } from "./Container";

export const ItemObjectContext = createContext<ItemObject>();
export interface ItemProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style" | "ref"
> {
  style?: JSX.CSSProperties;
  item?: ItemObject | null;
  itemId: string;
  metadata?: ItemMetadata;
  selected?: boolean;
  ref?: (item: ItemObject) => void;
}

/** Binds one stable item while Solid owns its structural lifetime. */
export function Item(props: ItemProps): JSX.Element {
  const [local, attributes] = splitProps(props, [
    "children",
    "class",
    "style",
    "item",
    "itemId",
    "metadata",
    "selected",
    "ref",
  ]);
  const engine = useSnapEngine();
  const parent = useContext(ContainerObjectContext);
  if (!parent)
    throw new Error("SnapSort Item must be rendered inside a Container.");
  const supplied = local.item;
  const identity = local.itemId;
  if (!identity) throw new Error("SnapSort Item requires itemId.");
  const item = supplied ?? new ItemObject(engine, parent, { itemId: identity });
  if (
    item.engine !== engine ||
    item.itemId !== identity ||
    item.parent !== parent
  )
    throw new Error(
      "The supplied Item must match its Engine, itemId, and surrounding Container.",
    );
  createRenderEffect(() => {
    if (local.itemId !== identity || local.item !== supplied)
      throw new Error("Changing Item identity requires remounting.");
    if (local.metadata && "itemId" in local.metadata)
      throw new Error("Pass itemId as a prop, not metadata.");
    if (local.metadata !== undefined) item.metadata = local.metadata;
    if (local.selected !== undefined) item.selected = local.selected;
  });
  local.ref?.(item);
  let host!: HTMLDivElement;
  const element = (
    <RuntimeParentContext.Provider value={item}>
      <ItemObjectContext.Provider value={item}>
        <div
          {...attributes}
          ref={host}
          class={`snapsort-item ${local.class ?? ""}`.trim()}
          data-snapsort-item-id={identity}
          style={{
            "align-items": "center",
            "box-sizing": "border-box",
            display: "flex",
            "flex-direction": "column",
            "justify-content": "center",
            padding: "4px",
            ...local.style,
          }}
        >
          {local.children}
        </div>
      </ItemObjectContext.Provider>
    </RuntimeParentContext.Provider>
  );
  createAttachment(
    item,
    parent,
    () => host,
    () => {
      item.element = host;
      item.hydrate();
      if (!parent.itemOrderedList.includes(item)) parent.attachItem(item);
      return () => item.detachElement();
    },
    !supplied,
  );
  return element;
}
