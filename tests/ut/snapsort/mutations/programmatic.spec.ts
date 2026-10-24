import { expect, test } from "bun:test";
import {
  getDragSessionController,
  installDragSession,
} from "../../../../assets/snapsort/src/drag/session-store";
import { drainFrames } from "../../_support/engine";
import {
  attemptItemDrag,
  createStateHarness,
  expectOrderedChildren,
  makeSession,
  mountContainer,
  mountItem,
  mountRoot,
} from "../_support/session";

test("framework adapters must commit synchronously and exactly once", () => {
  const harness = createStateHarness();
  try {
    const skipped = mountRoot(harness, "skipped", {
      adapter: { callbacks: {}, commit() {} },
    });
    expect(() => skipped.commitMutation(() => {})).toThrow("synchronously");

    const repeated = mountRoot(harness, "repeated", {
      adapter: {
        callbacks: {},
        commit(mutation) {
          mutation();
          mutation();
        },
      },
    });
    expect(() => repeated.commitMutation(() => {})).toThrow("exactly once");
  } finally {
    harness.cleanup();
  }
});

test("programmatic moves use the destination move animation channel", async () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const source = mountContainer(
      harness,
      root,
      "source",
      { x: 0, y: 0, width: 240, height: 240 },
      {
        animation: {
          move: { duration: 0 },
          reorder: null,
        },
      },
    );
    const destination = mountContainer(
      harness,
      root,
      "destination",
      { x: 260, y: 0, width: 240, height: 240 },
      {
        animation: {
          move: null,
          reorder: { duration: 0 },
        },
      },
    );
    const item = mountItem(harness, source, "item");

    expect(source.moveItem("item", destination, 0)).toBe(true);
    expect(item.parent).toBe(destination);

    expect(destination.moveItem("item", source, 0)).toBe(true);
    expect(item.parent).toBe(destination);

    await drainFrames(harness.global);
    expect(item.parent).toBe(source);
  } finally {
    harness.cleanup();
  }
});

test("same-destination programmatic moves share one animation transaction", async () => {
  const harness = createStateHarness();
  try {
    const movedIds: string[] = [];
    const root = mountRoot(harness, "root", {
      callbacks: {
        onItemMove(event) {
          movedIds.push(...event.itemIds);
          for (const item of event.items) {
            event.to.container.element?.insertBefore(
              item.element!,
              event.beforeElement,
            );
          }
        },
      },
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(
      harness,
      root,
      "destination",
      undefined,
      { animation: { move: { duration: 100 } } },
    );
    const first = mountItem(harness, source, "first");
    const second = mountItem(harness, source, "second");

    expect(source.moveItem(first.itemId, destination, 0)).toBe(true);
    expect(source.moveItem(first.itemId, destination, 1)).toBe(false);
    expect(source.removeItem(first.itemId)).toBe(false);
    attemptItemDrag(first);
    expect(getDragSessionController(root)).toBeNull();
    expect(source.moveItem(second.itemId, destination, 1)).toBe(true);
    expect(movedIds).toEqual([]);
    expect(source.itemList).toEqual([first, second]);

    await drainFrames(harness.global);

    expect(movedIds).toEqual(["first", "second"]);
    expect(source.itemList).toEqual([]);
    expect(destination.itemList).toEqual([first, second]);

    expect(destination.moveItem(first.itemId, source, 0)).toBe(true);
    await drainFrames(harness.global);
    expect(movedIds).toEqual(["first", "second", "first"]);
    expect(source.itemList).toEqual([first]);
    expect(destination.itemList).toEqual([second]);
  } finally {
    harness.cleanup();
  }
});

test("programmatic transactions and drag sessions exclude each other within one root", async () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(
      harness,
      root,
      "destination",
      undefined,
      { animation: { move: { duration: 100 } } },
    );
    const queued = mountItem(harness, source, "queued");
    const dragged = mountItem(harness, source, "dragged");
    const blocked = mountItem(harness, source, "blocked");

    expect(source.moveItem(queued.itemId, destination, 0)).toBe(true);
    attemptItemDrag(dragged);
    expect(getDragSessionController(root)).toBeNull();

    const independentRoot = mountRoot(harness, "independent-root");
    const independentItem = mountItem(
      harness,
      independentRoot,
      "independent-item",
    );
    attemptItemDrag(independentItem);
    const independentSession = getDragSessionController(independentRoot);
    expect(independentSession).not.toBeNull();
    independentSession?.cancel();

    await drainFrames(harness.global);
    expect(source.itemList).toEqual([dragged, blocked]);
    expect(destination.itemList).toEqual([queued]);

    attemptItemDrag(dragged);
    const session = getDragSessionController(root);
    expect(session).not.toBeNull();
    expect(source.moveItem(blocked.itemId, destination, 1)).toBe(false);
    expect(source.removeItem(blocked.itemId)).toBe(false);
    expect(source.itemList).toEqual([dragged, blocked]);
    expect(destination.itemList).toEqual([queued]);

    session?.cancel();
    await drainFrames(harness.global);
    expect(source.moveItem(blocked.itemId, destination, 1)).toBe(true);
    await drainFrames(harness.global);

    expect(getDragSessionController(root)).toBeNull();
    expect(source.itemList).toEqual([dragged]);
    expect(destination.itemList).toEqual([queued, blocked]);
  } finally {
    harness.cleanup();
  }
});

test("programmatic placement and removal share their animation owner transaction", async () => {
  const harness = createStateHarness();
  try {
    const operations: string[] = [];
    const root = mountRoot(harness, "root", {
      callbacks: {
        onItemMove(event) {
          operations.push(`move:${event.itemId}`);
          event.to.container.element?.insertBefore(
            event.item.element!,
            event.beforeElement,
          );
        },
        onItemRemove(event) {
          operations.push(`remove:${event.itemId}`);
          event.item.element?.remove();
        },
      },
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(
      harness,
      root,
      "destination",
      undefined,
      { animation: { move: { duration: 100 } } },
    );
    const moving = mountItem(harness, source, "moving");
    const removing = mountItem(harness, destination, "removing");
    const retained = mountItem(harness, destination, "retained");

    expect(source.moveItem(moving.itemId, destination, 2)).toBe(true);
    expect(destination.removeItem(removing.itemId)).toBe(true);
    expect(destination.removeItem(removing.itemId)).toBe(false);
    expect(destination.moveItem(removing.itemId, source, 0)).toBe(false);
    attemptItemDrag(removing);
    expect(getDragSessionController(root)).toBeNull();
    expect(operations).toEqual([]);
    await drainFrames(harness.global);

    expect(operations).toEqual(["move:moving", "remove:removing"]);
    expect(source.itemList).toEqual([]);
    expect(destination.itemList).toEqual([retained, moving]);
  } finally {
    harness.cleanup();
  }
});

test("programmatic removal stays synchronous when move animation is disabled", () => {
  const harness = createStateHarness();
  try {
    const removedIds: string[] = [];
    const root = mountRoot(harness, "root", {
      animation: { move: null },
      callbacks: {
        onItemRemove(event) {
          removedIds.push(...event.itemIds);
          event.item.element?.remove();
        },
      },
    });
    const item = mountItem(harness, root, "item");

    expect(root.removeItem(item.itemId)).toBe(true);
    expect(removedIds).toEqual(["item"]);
    expect(root.itemList).toEqual([]);
  } finally {
    harness.cleanup();
  }
});

test("different animation owners preserve all queued removals", async () => {
  const harness = createStateHarness();
  try {
    const removedIds: string[] = [];
    const root = mountRoot(harness, "root", {
      callbacks: {
        onItemRemove(event) {
          removedIds.push(...event.itemIds);
          event.item.element?.remove();
        },
      },
    });
    const firstSource = mountContainer(
      harness,
      root,
      "first-source",
      undefined,
      {
        animation: { move: { duration: 100 } },
      },
    );
    const secondSource = mountContainer(
      harness,
      root,
      "second-source",
      undefined,
      { animation: { move: { duration: 100 } } },
    );
    const first = mountItem(harness, firstSource, "first");
    const second = mountItem(harness, secondSource, "second");

    expect(firstSource.removeItem(first.itemId)).toBe(true);
    expect(secondSource.removeItem(second.itemId)).toBe(true);
    await drainFrames(harness.global);

    expect(removedIds).toEqual(["first", "second"]);
    expect(firstSource.itemList).toEqual([]);
    expect(secondSource.itemList).toEqual([]);
  } finally {
    harness.cleanup();
  }
});

test("animated removal validates its framework callback before scheduling", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness, "root", {
      animation: { move: { duration: 100 } },
      adapter: { callbacks: {}, commit: (mutation) => mutation() },
    });
    const item = mountItem(harness, root, "item");

    expect(() => root.removeItem(item.itemId)).toThrow(
      /callbacks\.onItemRemove/,
    );
    expect(root.itemList).toEqual([item]);
  } finally {
    harness.cleanup();
  }
});

test("a failing animated removal does not skip later queued mutations", async () => {
  const harness = createStateHarness();
  try {
    const removedIds: string[] = [];
    const root = mountRoot(harness, "root", {
      animation: { move: { duration: 100 } },
      adapter: { callbacks: {}, commit: (mutation) => mutation() },
      callbacks: {
        onItemRemove(event) {
          removedIds.push(...event.itemIds);
          event.item.element?.remove();
          if (event.itemId === "first") {
            throw new Error("intentional removal failure");
          }
        },
      },
    });
    const first = mountItem(harness, root, "first");
    const second = mountItem(harness, root, "second");

    expect(root.removeItem(first.itemId)).toBe(true);
    expect(root.removeItem(second.itemId)).toBe(true);
    const reportedErrors: unknown[] = [];
    await drainFrames(harness.global, 6, reportedErrors);
    expect(reportedErrors).toEqual([new Error("intentional removal failure")]);
    expect(removedIds).toEqual(["first", "second"]);
    expect(root.itemList).toEqual([]);

    for (const queue of Object.values(harness.global.queue) as Map<
      string,
      unknown
    >[]) {
      queue.clear();
    }
    root.callbacks = {
      onItemRemove(event) {
        event.item.element?.remove();
      },
    };
    root.attachItem(first);
    expect(root.removeItem(first.itemId)).toBe(true);
    await drainFrames(harness.global);
    expect(root.itemList).toEqual([]);
  } finally {
    harness.cleanup();
  }
});

test("move, reorder, removal, and cancellation keep state live", async () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const source = mountContainer(harness, root, "source");
    const destinationParent = mountContainer(
      harness,
      root,
      "destination-parent",
    );
    const destination = mountContainer(
      harness,
      destinationParent,
      "destination",
    );
    const first = mountItem(harness, source, "first");
    const movable = mountContainer(harness, source, "movable");
    const descendant = mountItem(harness, movable, "descendant");
    const last = mountItem(harness, source, "last");

    source.moveItemToContainer(destination, movable, 0, null);
    expect(source.itemList).toEqual([first, last]);
    expect(destination.itemList).toEqual([movable]);
    expect(movable.parent).toBe(destination);
    expect(movable.rootContainer).toBe(root);
    expect(movable.depth).toBe(3);
    expect(descendant.depth).toBe(4);

    source.moveItemToContainer(source, last, 0, null);
    expect(source.itemList).toEqual([last, first]);
    expectOrderedChildren(source);

    expect(source.removeItem("first")).toBe(true);
    expect(source.itemList).toEqual([last]);
    expect(source.numberOfItems).toBe(1);
    expect(first.parent).toBeNull();
    expect(first.depth).toBe(0);

    harness.global.currentStage = "READ_1";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();
    harness.global.currentStage = "IDLE";
    for (const queue of Object.values(harness.global.queue) as Map<
      string,
      unknown
    >[]) {
      queue.clear();
    }

    const session = makeSession(root, last);
    installDragSession(root, session);
    session.phase = "active";
    session.strategy.lifecycle.validateStart(session);
    await session.strategy.lifecycle.dragStart(session);

    expect(source.itemOrderedList).toHaveLength(1);
    expect(source.itemOrderedList[0].isGhost).toBe(true);
    expect(source.itemList).toEqual([]);
    expect(source.numberOfItems).toBe(0);

    session.cancel();
    await drainFrames(harness.global);

    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();
    expect(source.itemOrderedList.some((item) => item.isGhost)).toBe(false);
    expect(source.itemList).toEqual([last]);
    expect(source.numberOfItems).toBe(1);
    expect(last.depth).toBe(2);
    expectOrderedChildren(source);
  } finally {
    harness.cleanup();
  }
});
