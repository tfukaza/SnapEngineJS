import { expect, test } from "bun:test";
import {
  Container,
  createRenderEntries,
  createRenderEntry,
  createRenderTree,
  Item,
  reduceRenderTree,
} from "@snap-engine/snapsort";
import type { DragSession } from "../../../../assets/snapsort/src/drag/session";
import {
  buildDragLocation,
  buildGhostInsertEvent,
  buildGhostSlotLocation,
} from "../../../../assets/snapsort/src/event-builders";
import {
  childTree,
  createBoardState,
  createInsertEvent,
  createMoveEvent,
  createRemoveEvent,
  createRenderTreeHarness,
  createSpacer,
  ordinaryIds,
  requireItem,
} from "../_support/render-state";

test("render factories create leaf and nested entries with raw IDs", () => {
  const leaves = createRenderEntries(
    [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ],
    (value) => value.id,
  );
  const child = createRenderTree(leaves);
  const parent = createRenderEntry(
    { id: "group", label: "Group" },
    "group",
    child,
  );
  const root = createRenderTree([parent]);

  expect(leaves.map((entry) => entry.itemId)).toEqual(["a", "b"]);
  expect(parent.childTree).toBe(child);
  expect(root).toEqual({ entries: [parent] });
});

test("render factories reject duplicate IDs, reused subtrees, and cycles", () => {
  expect(() => createRenderEntry("empty", "")).toThrow(
    /itemId must be a non-empty string/,
  );
  expect(() => createRenderEntries([""], (value) => value)).toThrow(
    /itemId must be a non-empty string/,
  );
  expect(() =>
    createRenderEntries(["duplicate", "duplicate"], (value) => value),
  ).toThrow(/duplicate Item ID/);

  const duplicateChild = createRenderTree([
    createRenderEntry("duplicate", "duplicate"),
  ]);
  expect(() =>
    createRenderTree([
      createRenderEntry("parent", "parent", duplicateChild),
      createRenderEntry("duplicate", "duplicate"),
    ]),
  ).toThrow(/duplicate Item ID/);

  const child = createRenderTree<string>();
  expect(() =>
    createRenderTree([
      createRenderEntry("first", "first", child),
      createRenderEntry("second", "second", child),
    ]),
  ).toThrow(/reused or contain a recursive cycle/);

  const recursive = createRenderTree<string>();
  Object.defineProperty(recursive, "entries", {
    value: [createRenderEntry("recursive", "recursive", recursive)],
  });
  expect(() =>
    createRenderTree([createRenderEntry("parent", "parent", recursive)]),
  ).toThrow(/reused or contain a recursive cycle/);
});

test("logical routing rejects unknown IDs and entries without child trees", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const board = createBoardState(["a"]);
    const a = requireItem(harness, "a");
    const unknown = new Container(harness.engine, harness.root, {
      itemId: "missing",
    });
    unknown.hydrate();
    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [a],
          [buildDragLocation(harness.source, 0)],
          buildDragLocation(unknown, 0),
        ),
      ),
    ).toThrow(/not represented within this RenderTree/);

    const leaf = new Container(harness.engine, harness.root, { itemId: "a" });
    leaf.hydrate();
    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [a],
          [buildDragLocation(harness.source, 0)],
          buildDragLocation(leaf, 0),
        ),
      ),
    ).toThrow(/entry has no child RenderTree/);
  } finally {
    harness.cleanup();
  }
});

test("events reject mixed Container and Item roots", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const board = createBoardState(["a"]);
    const a = requireItem(harness, "a");
    const foreignRoot = new Container(harness.engine, null, {
      itemId: "foreign-root",
    });
    foreignRoot.hydrate();
    const foreignDestination = new Container(harness.engine, foreignRoot, {
      itemId: "destination",
    });
    foreignDestination.hydrate();
    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [a],
          [buildDragLocation(harness.source, 0)],
          buildDragLocation(foreignDestination, 0),
        ),
      ),
    ).toThrow(/different independent root/);

    const foreignSource = new Container(harness.engine, foreignRoot, {
      itemId: "source",
    });
    foreignSource.hydrate();
    expect(() =>
      reduceRenderTree(
        board.tree,
        createMoveEvent(
          [foreignSource],
          [buildDragLocation(harness.root, 0)],
          buildDragLocation(harness.unrelated, 0),
        ),
      ),
    ).toThrow(/Item "source" belongs to a different independent root/);

    const foreignA = new Item(harness.engine, foreignRoot, { itemId: "a" });
    foreignA.hydrate();
    expect(() =>
      reduceRenderTree(
        board.tree,
        createRemoveEvent(harness.source, [foreignA]),
      ),
    ).toThrow(/Item "a" belongs to a different independent root/);

    const ghost = createSpacer(harness, harness.source, 0, "a");
    const foreignGhostState = {
      ...ghost,
      original: foreignA,
      items: [foreignA],
    };
    expect(() =>
      reduceRenderTree(
        board.tree,
        buildGhostInsertEvent(foreignGhostState, null),
      ),
    ).toThrow(/Item "a" belongs to a different independent root/);
  } finally {
    harness.cleanup();
  }
});

test("logical routing trusts a self-consistent callback root", () => {
  const harness = createRenderTreeHarness();
  try {
    const board = createBoardState(["a"]);
    const callbackRoot = new Container(harness.engine, null, {
      itemId: "callback-root",
    });
    callbackRoot.hydrate();
    const callbackSource = new Container(harness.engine, callbackRoot, {
      itemId: "source",
    });
    callbackSource.hydrate();
    const callbackDestination = new Container(harness.engine, callbackRoot, {
      itemId: "destination",
    });
    callbackDestination.hydrate();
    const callbackItem = new Item(harness.engine, callbackSource, {
      itemId: "a",
    });
    callbackItem.hydrate();

    const next = reduceRenderTree(
      board.tree,
      createMoveEvent(
        [callbackItem],
        [buildDragLocation(callbackSource, 0)],
        buildDragLocation(callbackDestination, 0),
      ),
    );

    expect(ordinaryIds(childTree(next, "source"))).toEqual([]);
    expect(ordinaryIds(childTree(next, "destination"))).toEqual(["a"]);
  } finally {
    harness.cleanup();
  }
});

test("events reject a non-independent session root", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const board = createBoardState(["a"]);
    const a = requireItem(harness, "a");

    const nestedRootSession: DragSession = {
      ...harness.session,
      root: harness.source,
    };
    expect(() =>
      reduceRenderTree(board.tree, {
        ...createRemoveEvent(harness.source, [a]),
        session: nestedRootSession,
      }),
    ).toThrow(/event root must be an independent root/);
  } finally {
    harness.cleanup();
  }
});

test("RenderTree rejects a ghost stored under the wrong logical owner", () => {
  const harness = createRenderTreeHarness();
  try {
    const board = createBoardState(["dragged"]);
    const ghost = createSpacer(harness, harness.source, 0);
    const inserted = reduceRenderTree(
      board.tree,
      buildGhostInsertEvent(ghost, null),
    );
    const source = childTree(inserted, "source");
    Object.defineProperty(source, "entries", {
      value: source.entries.map((entry) =>
        entry.isGhost
          ? {
              ...entry,
              ghost: {
                ...entry.ghost,
                location: buildGhostSlotLocation(harness.destination, 0),
              },
            }
          : entry,
      ),
    });

    expect(() =>
      reduceRenderTree(
        inserted,
        createRemoveEvent(harness.source, [requireItem(harness, "dragged")]),
      ),
    ).toThrow(/belongs to a different Container/);
  } finally {
    harness.cleanup();
  }
});

test("render-tree reduction rejects ItemInsertEvent at the JavaScript boundary", () => {
  const harness = createRenderTreeHarness(["a"]);
  try {
    const board = createBoardState();
    const event = createInsertEvent(
      harness.destination,
      [requireItem(harness, "a")],
      0,
    );
    const reduceUnsupportedInsert = () =>
      // @ts-expect-error ItemInsertEvent cannot provide an application value.
      reduceRenderTree(board.tree, event);

    expect(reduceUnsupportedInsert).toThrow(
      /cannot materialize an ItemInsertEvent application value/,
    );
  } finally {
    harness.cleanup();
  }
});

test("RenderTree rejects Item and ghost collisions in the raw ID namespace", () => {
  const harness = createRenderTreeHarness();
  try {
    const ghost = createSpacer(harness, harness.destination, 0);
    const board = createBoardState([], [ghost.ghostItemId]);
    expect(() =>
      reduceRenderTree(board.tree, buildGhostInsertEvent(ghost, null)),
    ).toThrow(/duplicate RenderEntry ID/);
  } finally {
    harness.cleanup();
  }
});

test("RenderTree reserves the runtime root Item ID", () => {
  const harness = createRenderTreeHarness();
  try {
    const ordinaryCollision = createRenderTree([
      createRenderEntry("collision", harness.root.itemId),
    ]);
    const rootGhost = createSpacer(harness, harness.root, 0);
    expect(() =>
      reduceRenderTree(
        ordinaryCollision,
        buildGhostInsertEvent(rootGhost, null),
      ),
    ).toThrow(/root Container Item ID "root" collides/);

    Object.defineProperty(harness.ghostSession, "allocateGhostItemId", {
      value: () => harness.root.itemId,
    });
    const collidingGhost = createSpacer(harness, harness.root, 0);
    expect(() =>
      reduceRenderTree(
        createRenderTree(),
        buildGhostInsertEvent(collidingGhost, null),
      ),
    ).toThrow(/root Container Item ID "root" collides/);
  } finally {
    harness.cleanup();
  }
});
