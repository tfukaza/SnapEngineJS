"use client";
import { mountObject } from "@snap-engine/core/internal";

import {
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import { useContext, useRef, type HTMLAttributes, type ReactNode } from "react";
import { ResizeRegionState, type ResizeHandle } from "@snap-engine/snapline";
import { NodeStateContext } from "./Node";

export interface ResizeRegionProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  handle: ResizeHandle;
  children?: ReactNode;
}

/** Binds a stable node resize direction to a framework-owned DOM surface. */
export function ResizeRegion({
  handle,
  children,
  style,
  ...elementProps
}: ResizeRegionProps) {
  const node = useContext(NodeStateContext);
  if (!node) {
    throw new Error("ResizeRegion must be rendered inside a Node or Group.");
  }

  const elementRef = useRef<HTMLDivElement>(null);
  const initialHandle = useRef(handle).current;
  if (handle !== initialHandle)
    throw new Error(
      "ResizeRegion handle cannot change; remount with a new key.",
    );
  const owner = node;
  const region = useObject(
    () => new ResizeRegionState(owner.engine, owner, handle),
  );
  useClientLayoutEffect(
    () =>
      mountObject(
        region,
        node,
        () => {
          region.element = elementRef.current!;
          region.hydrate();
          return () => {
            region.detachElement();
          };
        },
        true,
        elementRef.current,
      ),
    [region, node],
  );

  return (
    <div
      {...elementProps}
      ref={elementRef}
      data-snapline-part="resize-region"
      data-handle={handle}
      style={{
        ...style,
        pointerEvents: "auto",
        touchAction: "none",
      }}
    >
      {children}
    </div>
  );
}
