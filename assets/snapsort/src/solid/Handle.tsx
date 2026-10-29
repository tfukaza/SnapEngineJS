import { onCleanup, splitProps, useContext, type JSX } from "solid-js";
import { ItemObjectContext } from "./Item";
export type HandleProps = JSX.HTMLAttributes<HTMLDivElement>;

/** Registers the Solid-owned element as an input alias of its enclosing item. */
export function Handle(props: HandleProps): JSX.Element {
  const [local, attributes] = splitProps(props, ["class", "ref"]);
  const item = useContext(ItemObjectContext);
  let host!: HTMLDivElement;
  const element = (
    <div
      {...attributes}
      class={`snapsort-handle ${local.class ?? ""}`.trim()}
      ref={(value) => {
        host = value;
        item?.addInputAlias(value);
        if (typeof local.ref === "function") local.ref(value);
      }}
    />
  );
  onCleanup(() => item?.removeInputAlias(host));
  return element;
}
