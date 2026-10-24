import {
  boundingRect,
  contentOffset,
  contentRect,
  freezeRect,
  projectRects,
  type Rect,
} from "@snap-engine/core/geometry";
import {
  virtualEntrySizeFor,
  createLayoutResolutionPlan,
  type VirtualInsertion,
  type LayoutResolutionPlan,
} from "@snap-engine/core/layout";
import {
  createDirectInsertionTarget,
  layoutWrapToleranceFor,
  type ResolvedDropTarget,
} from "../algorithm";
import type { DragLocation, InsertionMarkerPresentation } from "../events";
import {
  indexSnapshotItems,
  type ItemId,
  type ItemSnapshot,
} from "../snapshot";
import { Container } from "../container";
import type { Item } from "../item";
import { buildDragLocation } from "../event-builders";
import type { DragSessionController } from "./session";

interface DirectLayoutSnapshot {
  readonly root: ItemSnapshot<Item>;
  readonly byItem: ReadonlyMap<Item, ItemSnapshot<Item>>;
}

interface DirectCandidateBase {
  readonly target: Readonly<ResolvedDropTarget>;
  /** Projected world-space border boxes, ordered to parallel session.items. */
  readonly memberRects: readonly Readonly<Rect>[];
}

export interface DirectFlowCandidate extends DirectCandidateBase {
  readonly kind: "flow";
}

export interface DirectInsertionCandidate extends DirectCandidateBase {
  readonly kind: "insertion";
  readonly target: Readonly<ResolvedDropTarget> & {
    readonly insertion: InsertionMarkerPresentation;
  };
}

export interface DirectSwapCandidate extends DirectCandidateBase {
  readonly kind: "swap";
  readonly targetItemId: ItemId;
}

export interface DirectCandidateGeometry {
  readonly pointer: Readonly<{
    x: number;
    y: number;
  }>;
  readonly dragRect: Readonly<Rect>;
  readonly memberRects: readonly Readonly<Rect>[];
}

export type DirectCandidate =
  | DirectFlowCandidate
  | DirectInsertionCandidate
  | DirectSwapCandidate;

/** Require captured drag geometry and index it for direct destination lookup. */
function createDirectLayoutSnapshot(root: Container): DirectLayoutSnapshot {
  const rootSnapshot = root.dragSnapshot;

  if (!rootSnapshot) {
    throw new Error(
      "SnapSort: direct candidates require an active drag snapshot.",
    );
  }

  return {
    root: rootSnapshot,
    byItem: indexSnapshotItems(rootSnapshot),
  };
}

/**
 * Enumerate insertion slots in document order, entering nested containers
 * before their following parent slot. Dragged subtrees have no destinations.
 */
function collectDirectSlotTargets(
  session: DragSessionController,
  rootSnapshot: ItemSnapshot<Item>,
): readonly ResolvedDropTarget[] {
  const targets: ResolvedDropTarget[] = [];

  const visit = (containerSnapshot: ItemSnapshot<Item>): void => {
    const container = containerSnapshot.value;

    if (!(container instanceof Container)) {
      throw new Error(
        "SnapSort: direct candidate traversal expected a container.",
      );
    }

    const retainedChildren = containerSnapshot.children.filter(
      (child) => !session.itemSet.has(child.value),
    );

    targets.push({
      container,
      index: 0,
    });

    retainedChildren.forEach((child, index) => {
      if (child.value instanceof Container) {
        visit(child);
      }

      targets.push({
        container,
        index: index + 1,
      });
    });
  };

  visit(rootSnapshot);

  return targets;
}

/** Project each retained flow slot into a frozen destination for the complete run. */
export function createDirectFlowCandidates(
  session: DragSessionController,
): readonly DirectCandidate[] {
  const snapshot = createDirectLayoutSnapshot(session.root);
  const targets = collectDirectSlotTargets(session, snapshot.root);

  const candidates = targets.map(
    (target): DirectFlowCandidate => ({
      kind: "flow",
      target: {
        container: target.container,
        index: target.index,
      },
      memberRects: projectDirectRects(session, snapshot, target),
    }),
  );

  return freezeDirectCandidates(candidates);
}

/** Pair every semantic gap with the run geometry direct input will display there. */
export function createDirectInsertionCandidates(
  session: DragSessionController,
): readonly DirectCandidate[] {
  const snapshot = createDirectLayoutSnapshot(session.root);

  const slots = collectDirectSlotTargets(session, snapshot.root);

  const candidates = slots.map(
    ({ container, index }): DirectInsertionCandidate => {
      const target = createDirectInsertionTarget(session, container, index);

      return {
        kind: "insertion",
        target,
        memberRects: projectDirectRects(session, snapshot, target),
      };
    },
  );

  return freezeDirectCandidates(candidates);
}

/** Reserve one destination-sized virtual entry per dragged participant. */
function createDirectInsertionRun(
  session: DragSessionController,
  containerSnapshot: ItemSnapshot<Item>,
  index: number,
): readonly VirtualInsertion<ItemSnapshot<Item>>[] {
  return Object.freeze(
    session.items.map((item, offset) => {
      const box = session.dragBoxFor(item);
      const size = virtualEntrySizeFor(containerSnapshot, box);

      return Object.freeze({
        container: containerSnapshot,
        index: index + offset,
        entry: Object.freeze({
          width: size.width,
          height: size.height,
          margin: box.margin,
        }),
      });
    }),
  );
}

/** Enumerate ordinary swap targets while retaining one source candidate as home. */
export function createDirectSwapCandidates(
  session: DragSessionController,
  initiatingItemId: ItemId,
): readonly DirectCandidate[] {
  const snapshot = createDirectLayoutSnapshot(session.root);

  const homeItem =
    session.items.find((item) => item.itemId === initiatingItemId) ??
    session.pressedItem;

  const candidates: DirectSwapCandidate[] = [];

  const visit = (containerSnapshot: ItemSnapshot<Item>): void => {
    const container = containerSnapshot.value;

    if (!(container instanceof Container)) {
      throw new Error("SnapSort: direct swap traversal expected a container.");
    }

    containerSnapshot.children.forEach((child, index) => {
      const item = child.value;

      if (item.isGhost) {
        return;
      }

      if (session.itemSet.has(item)) {
        if (item === homeItem) {
          candidates.push({
            kind: "swap",
            target: {
              container,
              index,
            },
            targetItemId: item.itemId,
            memberRects: projectRectsIntoTarget(session, child.box),
          });
        }

        // Never descend into a dragged Container.
        return;
      }

      candidates.push({
        kind: "swap",
        target: {
          container,
          index,
        },
        targetItemId: item.itemId,
        memberRects: projectRectsIntoTarget(session, child.box),
      });

      if (item instanceof Container) {
        visit(child);
      }
    });
  };

  visit(snapshot.root);

  return freezeDirectCandidates(candidates);
}

/** Capture the immutable destinations supported by the session's built-in mode. */
export function createDirectCandidates(
  session: DragSessionController,
  initiatingItemId: ItemId,
): readonly DirectCandidate[] {
  switch (session.strategy.mode) {
    case "euclidean":
    case "progressive":
      return createDirectFlowCandidates(session);

    case "insertion":
      return createDirectInsertionCandidates(session);

    case "swap":
      return createDirectSwapCandidates(session, initiatingItemId);
  }
}

/** Return the snapshot ancestry through the target, or an empty path when absent. */
function snapshotPathTo(
  root: ItemSnapshot<Item>,
  target: ItemSnapshot<Item>,
): readonly ItemSnapshot<Item>[] {
  if (root === target) {
    return [root];
  }

  for (const child of root.children) {
    const childPath = snapshotPathTo(child, target);

    if (childPath.length > 0) {
      return [root, ...childPath];
    }
  }

  return [];
}

/** Preserve each member's relative geometry while fitting its group into a target. */
function projectRectsIntoTarget(
  session: DragSessionController,
  target: Readonly<Rect>,
): readonly Readonly<Rect>[] {
  const sourceRects = session.startMemberRects();
  const sourceGroup = boundingRect(sourceRects);
  if (!sourceGroup) {
    throw new Error(
      "SnapSort: cannot calculate a direct candidate without projected items.",
    );
  }
  return Object.freeze(
    projectRects(sourceRects, sourceGroup, target).map(freezeRect),
  );
}

/** Derive a candidate's virtual pointer from the pressed member's world-space delta. */
export function directCandidateGeometry(
  session: DragSessionController,
  candidate: DirectCandidate,
): DirectCandidateGeometry {
  const sourceRects = session.startMemberRects();
  const pressedIndex = session.items.indexOf(session.pressedItem);
  const primaryIndex = session.items.indexOf(session.primaryItem);
  const pressedStart = sourceRects[pressedIndex];
  const pressedTarget = candidate.memberRects[pressedIndex];
  const primaryTarget = candidate.memberRects[primaryIndex];

  if (
    candidate.memberRects.length !== session.items.length ||
    !pressedStart ||
    !pressedTarget ||
    !primaryTarget
  ) {
    throw new Error(
      "SnapSort: direct candidate geometry requires one projected rectangle per participant.",
    );
  }

  const delta = {
    x: pressedTarget.x - pressedStart.x,
    y: pressedTarget.y - pressedStart.y,
  };

  return Object.freeze({
    pointer: Object.freeze({
      x: session.visualStart.x + delta.x,
      y: session.visualStart.y + delta.y,
    }),
    dragRect: primaryTarget,
    memberRects: candidate.memberRects,
  });
}

/** Resolve a nested destination's world-space content origin in the simulated tree. */
function projectedContentOrigin(
  layoutPlan: LayoutResolutionPlan<ItemSnapshot<Item>>,
  path: readonly ItemSnapshot<Item>[],
): Readonly<{ x: number; y: number }> {
  const rootSnapshot = path[0];

  if (!rootSnapshot) {
    throw new Error(
      "SnapSort: direct candidate target is outside the drag snapshot.",
    );
  }

  const rootContent = contentRect(rootSnapshot.box);
  let origin = { x: rootContent.x, y: rootContent.y };

  for (let index = 1; index < path.length; index += 1) {
    const parent = path[index - 1];
    const child = path[index];

    const parentLayout = layoutPlan.layoutPositions(parent, origin.x, origin.y);

    const childPosition = parentLayout.itemPositions.get(child);

    if (!childPosition) {
      throw new Error(
        "SnapSort: layout did not project a direct candidate container.",
      );
    }

    const offset = contentOffset(child.box);
    origin = { x: childPosition.x + offset.x, y: childPosition.y + offset.y };
  }

  return Object.freeze(origin);
}

/** Simulate the whole run at one destination without changing the frozen tree. */
function projectDirectRects(
  session: DragSessionController,
  snapshot: DirectLayoutSnapshot,
  target: ResolvedDropTarget,
): readonly Readonly<Rect>[] {
  const targetSnapshot = snapshot.byItem.get(target.container);

  if (!targetSnapshot) {
    throw new Error(
      "SnapSort: direct candidate target is outside the drag snapshot.",
    );
  }

  const insertionRun = createDirectInsertionRun(
    session,
    targetSnapshot,
    target.index,
  );

  const layoutPlan = createLayoutResolutionPlan(snapshot.root, {
    exclude: (node) => session.itemSet.has(node.value),
    insertions: insertionRun,
    wrapTolerance: layoutWrapToleranceFor(target.container),
  });

  const path = snapshotPathTo(snapshot.root, targetSnapshot);
  const targetOrigin = projectedContentOrigin(layoutPlan, path);

  const result = layoutPlan.layoutPositions(
    targetSnapshot,
    targetOrigin.x,
    targetOrigin.y,
    insertionRun,
  );

  const memberRects = insertionRun.map((insertion) => {
    const rect = result.virtualRects.get(insertion);

    if (!rect) {
      throw new Error(
        "SnapSort: layout did not project a direct candidate item.",
      );
    }

    return rect;
  });

  return Object.freeze(memberRects.map(freezeRect));
}

/** Detach insertion presentation and adjacent rectangles from mutable source data. */
function freezeInsertion(
  insertion: InsertionMarkerPresentation,
): InsertionMarkerPresentation {
  const freezeNeighbor = (neighbor: InsertionMarkerPresentation["previous"]) =>
    neighbor
      ? Object.freeze({
          ...neighbor,
          rect: freezeRect(neighbor.rect),
        })
      : null;

  return Object.freeze({
    gap: Object.freeze({ ...insertion.gap }),
    previous: freezeNeighbor(insertion.previous),
    next: freezeNeighbor(insertion.next),
    isCurrentPlacement: insertion.isCurrentPlacement,
  });
}

/** Freeze one destination's semantic target and each participant's projected box. */
export function freezeDirectCandidate(
  candidate: DirectCandidate,
): DirectCandidate {
  const memberRects = Object.freeze(candidate.memberRects.map(freezeRect));

  switch (candidate.kind) {
    case "flow":
      return Object.freeze({
        kind: candidate.kind,
        target: Object.freeze({
          container: candidate.target.container,
          index: candidate.target.index,
        }),
        memberRects,
      });

    case "insertion":
      return Object.freeze({
        kind: candidate.kind,
        target: Object.freeze({
          container: candidate.target.container,
          index: candidate.target.index,
          insertion: freezeInsertion(candidate.target.insertion),
        }),
        memberRects,
      });

    case "swap":
      return Object.freeze({
        kind: candidate.kind,
        target: Object.freeze({
          container: candidate.target.container,
          index: candidate.target.index,
        }),
        targetItemId: candidate.targetItemId,
        memberRects,
      });
  }
}

/** Return an independent immutable candidate list for one drag's lifetime. */
export function freezeDirectCandidates(
  candidates: readonly DirectCandidate[],
): readonly DirectCandidate[] {
  return Object.freeze(candidates.map(freezeDirectCandidate));
}

/** Expose logical locations without leaking the candidate geometry representation. */
export function directCandidateLocations(
  candidates: readonly DirectCandidate[],
): readonly DragLocation[] {
  return Object.freeze(
    candidates.map((candidate) =>
      Object.freeze(
        buildDragLocation(candidate.target.container, candidate.target.index),
      ),
    ),
  );
}
