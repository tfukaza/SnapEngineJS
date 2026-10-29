import { createRenderEffect, splitProps, useContext, type JSX } from "solid-js";
import { createAttachment } from "@snap-engine/core/internal/solid";
import { ResizeRegionState, type ResizeHandle } from "@snap-engine/snapline";
import { NodeStateContext } from "./Node";
export interface ResizeRegionProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style" | "ref"
> {
  handle: ResizeHandle;
  style?: JSX.CSSProperties;
}

/** Binds a stable resize direction to a Solid-owned input surface. */
export function ResizeRegion(props: ResizeRegionProps): JSX.Element {
  const [local, attributes] = splitProps(props, ["handle", "style"]);
  const node = useContext(NodeStateContext);
  if (!node)
    throw new Error("ResizeRegion must be rendered inside Node or Group.");
  const handle = local.handle;
  const region = new ResizeRegionState(node.engine, node, handle);
  createRenderEffect(() => {
    if (handle !== local.handle)
      throw new Error("Changing ResizeRegion.handle requires remounting.");
  });
  let host!: HTMLDivElement;
  const element = (
    <div
      {...attributes}
      ref={host}
      data-snapline-part="resize-region"
      data-handle={handle}
      style={{
        ...local.style,
        "pointer-events": "auto",
        "touch-action": "none",
      }}
    />
  );
  createAttachment(
    region,
    node,
    () => host,
    () => {
      region.element = host;
      region.hydrate();
      return () => region.detachElement();
    },
  );
  return element;
}
