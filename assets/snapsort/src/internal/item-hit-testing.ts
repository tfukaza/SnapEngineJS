import {
  freezeRect,
  pointIntersectsCircle,
  pointIntersectsRect,
  rectArea,
  type Rect,
} from "@snap-engine/core/geometry";
import type { Container } from "../container";
import type { Item as ItemBase } from "../item";
import type { DragSessionController as DragSession } from "../drag/session";
import type { ItemHitbox, ItemHitboxEvent } from "../events";

/** Reject malformed consumer hitboxes before they enter pointer comparisons. */
function assertRect(
  value: unknown,
  callbackName: string,
  container: Container,
): asserts value is Rect {
  const x =
    typeof value === "object" && value !== null && "x" in value
      ? value.x
      : undefined;
  const y =
    typeof value === "object" && value !== null && "y" in value
      ? value.y
      : undefined;
  const width =
    typeof value === "object" && value !== null && "width" in value
      ? value.width
      : undefined;
  const height =
    typeof value === "object" && value !== null && "height" in value
      ? value.height
      : undefined;
  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    typeof width !== "number" ||
    !Number.isFinite(width) ||
    typeof height !== "number" ||
    !Number.isFinite(height) ||
    width < 0 ||
    height < 0
  ) {
    throw new TypeError(
      `SnapSort Container ${container.id}: ${callbackName} must return finite x, y, width, and height values with nonnegative dimensions.`,
    );
  }
}

/**
 * Resolve the direct owner's world-space hitbox policy for one frozen item.
 * The returned geometry is detached from consumer-owned mutable objects.
 */
function resolveItemHitbox(
  draggedItem: ItemBase,
  item: ItemBase,
  container: Container,
  session: DragSession,
): ItemHitbox {
  const box = item.dragSnapshot?.box;
  if (!box) {
    throw new Error(`SnapSort Item ${item.id}: missing drag snapshot box.`);
  }
  const defaultRect = freezeRect(box);
  const callback = container.callbacks?.getItemHitbox;
  if (!callback) return { shape: "rect", rect: defaultRect };

  const hitbox = callback({
    session,
    item: draggedItem,
    itemId: draggedItem.itemId,
    itemMetadata: draggedItem.metadata,
    overItem: item,
    overItemId: item.itemId,
    overItemMetadata: item.metadata,
    container,
    containerMetadata: container.metadata,
    pointer: { x: session.pointer.x, y: session.pointer.y },
    defaultRect,
  } satisfies ItemHitboxEvent);

  if (hitbox?.shape === "rect") {
    assertRect(hitbox.rect, "getItemHitbox", container);
    return { shape: "rect", rect: freezeRect(hitbox.rect) };
  }
  const circle = hitbox?.shape === "circle" ? hitbox.circle : null;
  if (
    circle &&
    Number.isFinite(circle.x) &&
    Number.isFinite(circle.y) &&
    Number.isFinite(circle.radius) &&
    circle.radius >= 0
  ) {
    return {
      shape: "circle",
      circle: Object.freeze({
        x: circle.x,
        y: circle.y,
        radius: circle.radius,
      }),
    };
  }
  throw new TypeError(
    `SnapSort Container ${container.id}: getItemHitbox must return a finite rectangle or circle with nonnegative dimensions.`,
  );
}

interface HoveredItemCandidate {
  readonly item: ItemBase;
  readonly area: number;
}

/** Return a pointer hit with its area, excluding active participants and ghosts. */
function hoveredItemCandidate(
  draggedItem: ItemBase,
  item: ItemBase,
  owner: Container,
  session: DragSession,
): HoveredItemCandidate | null {
  if (session.itemSet.has(item) || item.isGhost) return null;
  const hitbox = resolveItemHitbox(draggedItem, item, owner, session);
  if (hitbox.shape === "circle") {
    if (!pointIntersectsCircle(session.pointer, hitbox.circle)) return null;
    return { item, area: Math.PI * hitbox.circle.radius ** 2 };
  }
  if (!pointIntersectsRect(session.pointer, hitbox.rect)) return null;
  return { item, area: rectArea(hitbox.rect) };
}

/** Prefer the smaller hitbox; equal-area matches preserve traversal order. */
function preferMoreSpecificHoveredItem(
  current: HoveredItemCandidate | null,
  candidate: HoveredItemCandidate | null,
): HoveredItemCandidate | null {
  if (!candidate || (current && current.area <= candidate.area)) return current;
  return candidate;
}

/**
 * Find which of `container`'s direct children (excluding `draggedItem` and
 * ghosts) the drag pointer's hitbox currently matches, if any. Distinct from
 * drop-target resolution (`determine*DropTarget`): this answers "which item
 * is the pointer over," not "where would a move/insert land." Ties (nested
 * or overlapping hitboxes) favor the smallest-area item as the most specific
 * match. Used to drive `onDragItemEnter`/`Move`/`Leave` and swap mode.
 */
export function findHoveredItem(
  draggedItem: ItemBase,
  container: Container,
  session: DragSession,
): ItemBase | null {
  if (!container.dragSnapshot) return null;

  let best: HoveredItemCandidate | null = null;
  for (const child of container.dragSnapshot.children.map(
    (snapshot) => snapshot.value,
  )) {
    best = preferMoreSpecificHoveredItem(
      best,
      hoveredItemCandidate(draggedItem, child, container, session),
    );
  }
  return best?.item ?? null;
}

/**
 * Resolve hover feedback for a placement target. Direct children remain the
 * first candidates, then a nested destination may match as an Item through
 * its actual owner. Checking the destination last makes an equal-area direct
 * child the stable, more specific result. Swap mode deliberately continues to
 * use `findHoveredItem` and its direct-child-only contract.
 * @internal
 */
export function findPlacementHoveredItem(
  draggedItem: ItemBase,
  container: Container,
  session: DragSession,
): ItemBase | null {
  if (!container.dragSnapshot) return null;

  let best: HoveredItemCandidate | null = null;
  for (const child of container.dragSnapshot.children.map(
    (snapshot) => snapshot.value,
  )) {
    best = preferMoreSpecificHoveredItem(
      best,
      hoveredItemCandidate(draggedItem, child, container, session),
    );
  }

  const owner = container.getIndexAndContainer().container;
  if (owner) {
    best = preferMoreSpecificHoveredItem(
      best,
      hoveredItemCandidate(draggedItem, container, owner, session),
    );
  }
  return best?.item ?? null;
}
