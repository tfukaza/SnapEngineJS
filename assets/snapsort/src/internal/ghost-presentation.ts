import type { Rect } from "@snap-engine/core/geometry";
import type { GhostState } from "../events";
import {
  insertionMarkerRect,
  toContainerLocalRect,
  type InsertionMarkerRectOptions,
} from "../insertion-geometry";

/**
 * Returns dimensions for a flow spacer or container-local coordinates for an
 * overlay. Presentation options affect insertion markers only.
 */
export function ghostRenderRect(
  ghost: GhostState,
  insertionMarker: InsertionMarkerRectOptions,
): Rect {
  if (ghost.type === "insertion-marker") {
    return insertionMarkerRect(ghost, insertionMarker);
  }
  if (ghost.type === "pointer-preview") {
    return toContainerLocalRect(ghost.rect, ghost.location.container);
  }
  return ghost.rect;
}

/** Identifies positioned overlays; flow spacers have no overlay kind. */
export function ghostOverlayKind(
  ghost: GhostState,
): "insertion" | "pointer" | undefined {
  if (ghost.type === "insertion-marker") return "insertion";
  if (ghost.type === "pointer-preview") return "pointer";
  return undefined;
}
