"use client";
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
} from "react";
import { edgesToCss } from "@snap-engine/core/geometry";
import {
  stockInsertionMarkerRectOptions,
  type GhostState,
  type InsertionMarkerRectOptions,
} from "@snap-engine/snapsort";
import {
  ghostOverlayKind,
  ghostRenderRect,
} from "../internal/ghost-presentation";

export interface GhostProps extends HTMLAttributes<HTMLDivElement> {
  ghost: GhostState;
  insertionMarker?: InsertionMarkerRectOptions;
}

/** Renders a transient entry while React retains structural DOM ownership. */
export const Ghost = forwardRef<HTMLDivElement, GhostProps>(function Ghost(
  {
    children,
    className = "",
    ghost,
    id = "spacer",
    insertionMarker,
    style,
    ...divProps
  },
  ref,
) {
  const elementRef = useRef<HTMLDivElement>(null);
  const original = ghost.original.dragSnapshot?.box ?? ghost.original.box;
  const ghostItem = ghost.ghostItem;
  const rect = ghostRenderRect(
    ghost,
    insertionMarker ?? stockInsertionMarkerRectOptions,
  );
  const overlayKind = ghostOverlayKind(ghost);
  const overlay = overlayKind !== undefined;
  const marker = ghost.type === "insertion-marker";

  useImperativeHandle(ref, () => {
    const element = elementRef.current;
    if (!element) {
      throw new Error("SnapSort Ghost: the element is not mounted.");
    }
    return element;
  }, []);

  const bindGhostElement = useCallback(
    (element: HTMLDivElement | null) => {
      const previousElement = elementRef.current;
      elementRef.current = element;
      if (element) {
        ghostItem.element = element;
        ghostItem.hydrate();
      } else if (previousElement) {
        ghostItem.detachElement(previousElement);
      }
    },
    [ghostItem],
  );

  return (
    <div
      {...divProps}
      id={id}
      className={`snapsort-ghost ${className}`.trim()}
      data-snapsort-ghost={overlayKind}
      data-snapsort-ghost-entry={ghost.type}
      data-snapsort-ghost-item-count={ghost.items.length}
      ref={bindGhostElement}
      style={{
        boxSizing: "border-box",
        background: marker ? "currentColor" : undefined,
        border: marker ? 0 : undefined,
        borderRadius: marker ? "999px" : undefined,
        color: marker ? "rgb(37, 99, 235)" : undefined,
        height: rect.height,
        left: overlay ? rect.x : undefined,
        margin: overlay ? 0 : edgesToCss(original.margin),
        pointerEvents: overlay ? "none" : undefined,
        position: overlay ? "absolute" : undefined,
        top: overlay ? rect.y : undefined,
        width: rect.width,
        zIndex: overlay ? 1000 : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
});
