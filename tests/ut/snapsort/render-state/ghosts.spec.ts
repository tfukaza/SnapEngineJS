import { expect, test } from "bun:test";
import { reduceRenderTree } from "@snap-engine/snapsort";
import {
  buildDragLocation,
  buildGhostInsertEvent,
  buildGhostMoveEvent,
  buildGhostRemoveEvent,
  buildGhostSlotLocation,
} from "../../../../assets/snapsort/src/event-builders";
import {
  childTree,
  createBoardState,
  createMoveEvent,
  createPointerPreview,
  createRemoveEvent,
  createRenderTreeHarness,
  createSourceSpacer,
  createSpacer,
  moveSpacer,
  requireItem,
} from "../_support/render-state";

test("ghost insert routes by logical Container ID and preserves unrelated branches", () => {
  const harness = createRenderTreeHarness();
  try {
    const board = createBoardState(["dragged"], ["remaining"]);
    const ghost = createSpacer(harness, harness.destination, 0);
    const next = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(ghost, null),
    );
    const nextDestination = childTree(next, "destination");

    expect(next).not.toBe(board.tree);
    expect(childTree(next, "source")).toBe(board.sourceTree);
    expect(childTree(next, "unrelated")).toBe(board.unrelatedTree);
    expect(nextDestination).not.toBe(board.destinationTree);
    expect(nextDestination.entries.map((entry) => entry.itemId)).toEqual([
      ghost.ghostItemId,
      "remaining",
    ]);
  } finally {
    harness.cleanup();
  }
});

test("ghost move relocates state across nested Containers and validates identity", () => {
  const harness = createRenderTreeHarness();
  try {
    const board = createBoardState([], ["remaining"]);
    const previous = createSpacer(harness, harness.source, 0);
    const inserted = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(previous, null),
    );
    const moved = moveSpacer(previous, harness.destination, 1);
    const next = reduceRenderTree(
      inserted,
      buildGhostMoveEvent(previous, moved, null),
    );

    expect(childTree(next, "source").entries).toEqual([]);
    expect(
      childTree(next, "destination").entries.map((entry) => entry.itemId),
    ).toEqual(["remaining", moved.ghostItemId]);

    const stale = moveSpacer(moved, harness.destination, 0);
    expect(() =>
      reduceRenderTree(
        next,
        buildGhostMoveEvent(stale, moveSpacer(stale, harness.source, 0), null),
      ),
    ).toThrow(/stale location/);
  } finally {
    harness.cleanup();
  }
});

test("one flow move atomically synchronizes a live multi-ghost run", () => {
  const harness = createRenderTreeHarness(["a", "b"]);
  try {
    const board = createBoardState(["a", "b"], ["tail"]);
    const first = createSpacer(harness, harness.destination, 0, "a");
    const second = createSpacer(harness, harness.destination, 1, "b");

    const withFirst = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(first, null),
    );
    const inserted = reduceRenderTree(
      withFirst,
      buildGhostInsertEvent(second, null),
    );
    const movedFirst = moveSpacer(first, harness.destination, 1);
    const movedSecond = moveSpacer(second, harness.destination, 2);
    first.ghostItem.ghostState = movedFirst;
    second.ghostItem.ghostState = movedSecond;

    const moved = reduceRenderTree(
      inserted,
      buildGhostMoveEvent(first, movedFirst, null),
    );
    expect(
      childTree(moved, "destination").entries.map((entry) => entry.itemId),
    ).toEqual(["tail", first.ghostItemId, second.ghostItemId]);
    const movedSecondEntry = childTree(moved, "destination").entries.find(
      (entry) => entry.itemId === second.ghostItemId,
    );
    if (!movedSecondEntry?.isGhost) {
      throw new Error("Expected the second synchronized ghost entry.");
    }
    Object.defineProperty(movedSecondEntry, "ghost", {
      value: { ...movedSecond, location: { ...movedSecond.location } },
    });
    expect(
      reduceRenderTree(moved, buildGhostMoveEvent(second, movedSecond, null)),
    ).toBe(moved);

    const crossFirst = moveSpacer(movedFirst, harness.source, 0);
    const crossSecond = moveSpacer(movedSecond, harness.source, 1);
    first.ghostItem.ghostState = crossFirst;
    second.ghostItem.ghostState = crossSecond;
    const crossed = reduceRenderTree(
      moved,
      buildGhostMoveEvent(movedFirst, crossFirst, null),
    );
    expect(
      childTree(crossed, "destination").entries.map((entry) => entry.itemId),
    ).toEqual(["tail"]);
    expect(
      childTree(crossed, "source").entries.map((entry) => entry.itemId),
    ).toEqual(["a", "b", first.ghostItemId, second.ghostItemId]);
    expect(
      reduceRenderTree(
        crossed,
        buildGhostMoveEvent(movedSecond, crossSecond, null),
      ),
    ).toBe(crossed);

    const removed = reduceRenderTree(
      crossed,
      buildGhostRemoveEvent(crossFirst),
    );
    expect(
      childTree(removed, "source").entries.map((entry) => entry.itemId),
    ).toEqual(["a", "b"]);
    expect(reduceRenderTree(removed, buildGhostRemoveEvent(crossSecond))).toBe(
      removed,
    );
  } finally {
    harness.cleanup();
  }
});

test("ghost removal globally and idempotently purges stale copies", () => {
  const harness = createRenderTreeHarness();
  try {
    const board = createBoardState();
    const ghost = createSpacer(harness, harness.source, 0);
    const inserted = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(ghost, null),
    );
    const source = childTree(inserted, "source");
    const destination = childTree(inserted, "destination");
    const unrelated = childTree(inserted, "unrelated");
    const ghostEntry = source.entries[0];
    if (!ghostEntry.isGhost) throw new Error("Expected a ghost entry.");
    const sourceCopy = {
      ...ghostEntry.ghost,
      location: buildGhostSlotLocation(harness.source, 0),
    };
    const misroutedCopy = {
      ...ghostEntry.ghost,
      location: buildGhostSlotLocation(harness.destination, 0),
    };
    Object.defineProperty(destination, "entries", {
      value: [{ ...ghostEntry, ghost: sourceCopy }],
    });
    Object.defineProperty(unrelated, "entries", {
      value: [{ ...ghostEntry, ghost: misroutedCopy }],
    });

    const removed = reduceRenderTree(inserted, buildGhostRemoveEvent(ghost));
    expect(childTree(removed, "source").entries).toEqual([]);
    expect(childTree(removed, "destination").entries).toEqual([]);
    expect(childTree(removed, "unrelated").entries).toEqual([]);
    expect(reduceRenderTree(removed, buildGhostRemoveEvent(ghost))).toBe(
      removed,
    );
  } finally {
    harness.cleanup();
  }
});

test("ghost materialization preserves source anchors and retained dragged entries", () => {
  const harness = createRenderTreeHarness(["B"]);
  try {
    const board = createBoardState(["A", "B", "C"]);
    const source = createSourceSpacer(harness, harness.source, 1, "B");
    const withSource = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(source, null),
    );
    const target = createSpacer(harness, harness.source, 0, "B");
    const withTarget = reduceRenderTree(
      withSource,
      buildGhostInsertEvent(target, null),
    );

    expect(
      childTree(withTarget, "source").entries.map((entry) => entry.itemId),
    ).toEqual([target.ghostItemId, "A", "B", source.ghostItemId, "C"]);
  } finally {
    harness.cleanup();
  }
});

test("ghost materialization appends overlays and rejects invalid slots", () => {
  const harness = createRenderTreeHarness(["a", "b"]);
  try {
    const board = createBoardState([], ["remaining"]);
    const preview = createPointerPreview(harness, harness.destination);
    const withPreview = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(preview, null),
    );
    expect(
      childTree(withPreview, "destination").entries.map(
        (entry) => entry.itemId,
      ),
    ).toEqual(["remaining", preview.ghostItemId]);

    const first = createSpacer(harness, harness.destination, 0, "a");
    const withFirst = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(first, null),
    );
    const collision = createSpacer(harness, harness.destination, 0, "b");
    expect(() =>
      reduceRenderTree(withFirst, buildGhostInsertEvent(collision, null)),
    ).toThrow(/share slot 0/);

    const unreachable = createSpacer(harness, harness.destination, 2, "a");
    expect(() =>
      reduceRenderTree(board.tree, buildGhostInsertEvent(unreachable, null)),
    ).toThrow(/invalid slot 2/);
  } finally {
    harness.cleanup();
  }
});

test("item move rejects stale sources, active ghosts, and recursive destinations", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const board = createBoardState(["a"]);
    const a = requireItem(harness, "a");
    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [a],
          [buildDragLocation(harness.source, 1)],
          buildDragLocation(harness.destination, 0),
        ),
      ),
    ).toThrow(/stale location/);

    const ghost = createSpacer(harness, harness.source, 0, "a");
    const withGhost = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(ghost, null),
    );
    expect(() =>
      reduceRenderTree(
        withGhost,
        createMoveEvent(
          [a],
          [buildDragLocation(harness.source, 0)],
          buildDragLocation(harness.destination, 0),
        ),
      ),
    ).toThrow(/still renders ghosts/);

    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [harness.source],
          [buildDragLocation(harness.root, 0)],
          buildDragLocation(harness.source, 1),
        ),
      ),
    ).toThrow(/own child tree/);
  } finally {
    harness.cleanup();
  }
});

test("item removal rematerializes ghosts around remaining ordinary entries", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const b = requireItem(harness, "b");
    const board = createBoardState(["a", "b"]);
    const ghost = createSpacer(harness, harness.source, 0, "a");
    const withGhost = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(ghost, null),
    );
    const ghostEntry = childTree(withGhost, "source").entries.find(
      (entry) => entry.isGhost,
    );
    const next = reduceRenderTree(
      withGhost,
      createRemoveEvent(harness.source, [b]),
    );

    expect(
      childTree(next, "source").entries.map((entry) => entry.itemId),
    ).toEqual(["a", ghost.ghostItemId]);
    expect(
      childTree(next, "source").entries.find((entry) => entry.isGhost),
    ).toBe(ghostEntry);
  } finally {
    harness.cleanup();
  }
});
