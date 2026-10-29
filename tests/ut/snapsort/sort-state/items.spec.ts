import { expect, test } from "bun:test";
import {
  Container,
  createSortEntry,
  createSortTree,
  applySortChange,
  type SortEntry,
} from "@snap-engine/snapsort";
import {
  buildDragLocation,
  buildGhostInsertEvent,
  buildGhostMoveEvent,
} from "../../../../assets/snapsort/src/event-builders";
import {
  placeItemAt,
  releaseItem,
} from "../../../../assets/snapsort/src/internal/tree-mutation";
import {
  childTree,
  createBoardState,
  createInsertionMarker,
  createMoveEvent,
  createRemoveEvent,
  createSortTreeHarness,
  createSpacer,
  createSwapEvent,
  ordinaryIds,
  requireItem,
} from "../_support/sort-state";

test("same-location insertion marker moves update presentation and replay idempotently", () => {
  const harness = createSortTreeHarness();
  try {
    const board = createBoardState([], ["remaining"]);
    const marker = createInsertionMarker(harness, harness.destination, 1, {
      gap: { orientation: "horizontal", x: 20, y: 44, length: 120 },
      isCurrentPlacement: true,
    });
    const inserted = applySortChange(
      board.tree,
      buildGhostInsertEvent(marker, null),
    );
    const previous = Object.freeze({
      item: marker.original,
      itemId: marker.originalItemId,
      itemMetadata: marker.originalMetadata,
      rect: Object.freeze({ x: 20, y: 48, width: 120, height: 40 }),
    });
    const moved = Object.freeze({
      ...marker,
      gap: Object.freeze({
        orientation: "horizontal",
        x: 20,
        y: 92,
        length: 120,
      }),
      previous,
      isCurrentPlacement: false,
    });
    const event = buildGhostMoveEvent(marker, moved, null);
    const updated = applySortChange(inserted, event);
    const rendered = childTree(updated, "destination").entries.find(
      (entry) => entry.itemId === marker.ghostItemId,
    );
    if (!rendered?.isGhost || rendered.ghost.type !== "insertion-marker") {
      throw new Error("Expected the moved insertion marker entry.");
    }

    expect(updated).not.toBe(inserted);
    expect(rendered.ghost).toBe(moved);
    expect(rendered.ghost).toMatchObject({
      gap: { orientation: "horizontal", x: 20, y: 92, length: 120 },
      previous: { itemId: marker.originalItemId },
      next: null,
      isCurrentPlacement: false,
    });
    expect(rendered.ghost.previous?.item).toBe(marker.original);
    expect(applySortChange(updated, event)).toBe(updated);

    const equivalent = Object.freeze({
      ...moved,
      gap: Object.freeze({ ...moved.gap }),
      previous: Object.freeze({
        ...previous,
        rect: Object.freeze({ ...previous.rect }),
      }),
    });
    expect(
      applySortChange(updated, buildGhostMoveEvent(moved, equivalent, null)),
    ).toBe(updated);
  } finally {
    harness.cleanup();
  }
});

test("core removal callbacks reduce Items after root ownership is released", () => {
  const harness = createSortTreeHarness();
  try {
    let tree = createBoardState(["dragged"]).tree;
    harness.root.callbacks = {
      onItemRemove(event) {
        tree = applySortChange(tree, event);
      },
      onGhostChange(event) {
        tree = applySortChange(tree, event);
      },
    };

    const ghost = createSpacer(harness, harness.source, 0);
    harness.source.insertGhost(ghost.ghostItem);
    expect(
      childTree(tree, "source").entries.map((entry) => entry.itemId),
    ).toEqual(["dragged", ghost.ghostItemId]);

    expect(() => ghost.ghostItem.removeGhost()).not.toThrow();
    expect(ordinaryIds(childTree(tree, "source"))).toEqual(["dragged"]);
    expect(childTree(tree, "source").entries).toHaveLength(1);

    expect(harness.source.removeItem("dragged")).toBe(true);
    expect(childTree(tree, "source").entries).toEqual([]);
  } finally {
    harness.cleanup();
  }
});

test("item move supports ordered multi-source runs and structural sharing", () => {
  const harness = createSortTreeHarness(["a", "b", "c", "d"]);
  try {
    const board = createBoardState(["a", "b", "c"], ["d"]);
    const a = requireItem(harness, "a");
    const c = requireItem(harness, "c");
    const event = createMoveEvent(
      [a, c],
      [
        buildDragLocation(harness.source, 0),
        buildDragLocation(harness.source, 2),
      ],
      buildDragLocation(harness.destination, 1),
    );
    const next = applySortChange(board.tree, event);

    expect(ordinaryIds(childTree(next, "source"))).toEqual(["b"]);
    expect(ordinaryIds(childTree(next, "destination"))).toEqual([
      "d",
      "a",
      "c",
    ]);
    expect(childTree(next, "source")).not.toBe(board.sourceTree);
    expect(childTree(next, "destination")).not.toBe(board.destinationTree);
    expect(childTree(next, "unrelated")).toBe(board.unrelatedTree);
  } finally {
    harness.cleanup();
  }
});

test("moving a nested Container entry carries its child tree across transient topology", () => {
  const harness = createSortTreeHarness(["leaf"]);
  try {
    const board = createBoardState(["leaf"]);
    // Core commits before the framework callback. Runtime topology already
    // has the new parent while this SortTree still describes the old one.
    placeItemAt(harness.unrelated, harness.source, 0);
    const event = createMoveEvent(
      [harness.source],
      [buildDragLocation(harness.root, 0)],
      buildDragLocation(harness.unrelated, 0),
    );
    const next = applySortChange(board.tree, event);
    const unrelated = childTree(next, "unrelated");
    const movedEntry = unrelated.entries[0];

    expect(ordinaryIds(next)).toEqual(["destination", "unrelated"]);
    expect(movedEntry.isGhost).toBe(false);
    if (movedEntry.isGhost) throw new Error("Expected an ordinary entry.");
    expect(movedEntry.childTree).toBe(board.sourceTree);
    if (movedEntry.childTree === null) {
      throw new Error("Expected the moved entry to retain its child tree.");
    }
    expect(ordinaryIds(movedEntry.childTree)).toEqual(["leaf"]);
  } finally {
    harness.cleanup();
  }
});

test("item event validation rejects non-parallel runs and mismatched identities", () => {
  const harness = createSortTreeHarness(["a", "b"]);
  try {
    const board = createBoardState(["a", "b"]);
    const a = requireItem(harness, "a");
    const b = requireItem(harness, "b");
    const event = createMoveEvent(
      [a, b],
      [
        buildDragLocation(harness.source, 0),
        buildDragLocation(harness.source, 1),
      ],
      buildDragLocation(harness.destination, 0),
    );
    expect(() =>
      applySortChange(board.tree, { ...event, froms: [event.from] }),
    ).toThrow(/source fields must be parallel/);
    expect(() =>
      applySortChange(board.tree, {
        ...event,
        itemIds: ["a", "wrong"],
      }),
    ).toThrow(/does not match its event Item/);
  } finally {
    harness.cleanup();
  }
});

test("item swap exchanges complete entries atomically", () => {
  const harness = createSortTreeHarness();
  try {
    const board = createBoardState(["a"], ["b"]);
    const event = createSwapEvent(
      { item: harness.source, container: harness.root, index: 0 },
      { item: harness.destination, container: harness.root, index: 1 },
    );
    const next = applySortChange(board.tree, event);

    expect(ordinaryIds(next)).toEqual(["destination", "source", "unrelated"]);
    expect(childTree(next, "source")).toBe(board.sourceTree);
    expect(childTree(next, "destination")).toBe(board.destinationTree);
  } finally {
    harness.cleanup();
  }
});

test("detached item removal removes complete subtrees and preserves other branches", () => {
  const harness = createSortTreeHarness();
  try {
    const nested = new Container(harness.engine, harness.source, {
      itemId: "nested",
    });
    nested.hydrate();
    const nestedTree = createSortTree<string>();
    const sourceTree = createSortTree([
      createSortEntry("Nested", "nested", nestedTree),
    ]);
    const destinationTree = createSortTree<string>();
    const unrelatedTree = createSortTree<string>();
    const tree = createSortTree([
      createSortEntry("Source", "source", sourceTree),
      createSortEntry("Destination", "destination", destinationTree),
      createSortEntry("Unrelated", "unrelated", unrelatedTree),
    ]);

    // ItemRemove fires after core recursively releases runtime ownership.
    releaseItem(harness.source);
    expect(harness.source.rootContainer).toBe(harness.source);
    expect(nested.rootContainer).toBe(nested);
    const next = applySortChange(
      tree,
      createRemoveEvent(harness.root, [harness.source]),
    );

    expect(ordinaryIds(next)).toEqual(["destination", "unrelated"]);
    expect(childTree(next, "destination")).toBe(destinationTree);
    expect(childTree(next, "unrelated")).toBe(unrelatedTree);
  } finally {
    harness.cleanup();
  }
});

test("render state values remain immutable through reducer updates", () => {
  const harness = createSortTreeHarness(["a"]);
  try {
    const value = { id: "a", label: "A" };
    const source = createSortTree([createSortEntry(value, value.id)]);
    const destination = createSortTree<typeof value>();
    const tree = createSortTree([
      createSortEntry(value, "source", source),
      createSortEntry(value, "destination", destination),
    ]);
    const originalEntry: SortEntry<typeof value> = source.entries[0];
    const next = applySortChange(
      tree,
      createMoveEvent(
        [requireItem(harness, "a")],
        [buildDragLocation(harness.source, 0)],
        buildDragLocation(harness.destination, 0),
      ),
    );

    expect(childTree(next, "destination").entries[0]).toBe(originalEntry);
    expect(value).toEqual({ id: "a", label: "A" });
  } finally {
    harness.cleanup();
  }
});
