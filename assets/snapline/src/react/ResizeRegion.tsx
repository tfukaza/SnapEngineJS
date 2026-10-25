"use client";
import { mountObject } from "@snap-engine/core/internal";

import {
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  forwardRef,
  useContext,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { ResizeRegionMirror, type ResizeHandle } from "@snap-engine/snapline";
import { NodeMirrorContext } from "./Node";

export interface ResizeRegionProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  handle: ResizeHandle;
  children?: ReactNode;
}

/** Binds a stable node resize direction to a framework-owned DOM surface. */
export const ResizeRegion = forwardRef<ResizeRegionMirror, ResizeRegionProps>(
  function ResizeRegion({ handle, children, style, ...elementProps }, ref) {
    const node = useContext(NodeMirrorContext);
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
      () => new ResizeRegionMirror(owner.engine, owner, handle),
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
    useImperativeHandle(ref, () => region!, [region]);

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
  },
);
