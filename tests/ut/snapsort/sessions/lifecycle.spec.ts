import { expect, test } from "bun:test";
import { Item } from "@snap-engine/snapsort";
import { createVanillaAdapter } from "../../../../assets/snapsort/src/adapter";
import {
  removePointerPreview,
  startPointerPreview,
  updatePointerPreview,
} from "../../../../assets/snapsort/src/drag/pointer-preview";
import { installDragSession } from "../../../../assets/snapsort/src/drag/session-store";
import { drainFrames } from "../../_support/engine";
import {
  bindElement,
  createStateHarness,
  expectOrderedChildren,
  makeSession,
  mountContainer,
  mountItem,
  mountRoot,
} from "../_support/session";

test("ghost insert, relocation, and removal preserve one identity and one commit each", async () => {
  const harness = createStateHarness();
  try {
    const operations: string[] = [];
    const ghostIds: string[] = [];
    let commits = 0;
    const record = (
      operation: string,
      event: { ghost: { ghostItemId: string } },
    ) => {
      operations.push(operation);
      ghostIds.push(event.ghost.ghostItemId);
    };
    const vanilla = createVanillaAdapter();
    const adapter = {
      callbacks: {
        onGhostInsert(
          event: Parameters<
            NonNullable<typeof vanilla.callbacks.onGhostInsert>
          >[0],
        ) {
          record("insert", event);
          vanilla.callbacks.onGhostInsert?.(event);
        },
        onGhostMove(
          event: Parameters<
            NonNullable<typeof vanilla.callbacks.onGhostMove>
          >[0],
        ) {
          record("move", event);
          vanilla.callbacks.onGhostMove?.(event);
        },
        onGhostRemove(
          event: Parameters<
            NonNullable<typeof vanilla.callbacks.onGhostRemove>
          >[0],
        ) {
          record("remove", event);
          vanilla.callbacks.onGhostRemove?.(event);
        },
      },
      commit(mutation: () => void) {
        commits += 1;
        mutation();
      },
    };
    const root = mountRoot(harness, "root", {
      adapter,
    });
    const destination = mountContainer(harness, root, "destination");
    const item = mountItem(harness, root, "source");
    const session = makeSession(root, item);
    session.dropEffect = "none";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();

    await session.strategy.lifecycle.syncPlacement(session, {
      container: root,
      index: 0,
      insertion: null,
    });
    const ghost = session.flowGhostRun[0];
    await session.strategy.lifecycle.syncPlacement(session, {
      container: destination,
      index: 0,
      insertion: null,
    });
    await drainFrames(harness.global);
    await session.strategy.lifecycle.clearPlacement(session);

    expect(operations).toEqual(["insert", "move", "remove"]);
    expect(new Set(ghostIds)).toEqual(new Set([ghost.itemId]));
    expect(commits).toBe(3);
    expect(ghost.parent).toBeNull();
  } finally {
    harness.cleanup();
  }
});

test("pointer preview motion reuses one mount without structural commits", async () => {
  const harness = createStateHarness();
  try {
    let commits = 0;
    let inserts = 0;
    let removals = 0;
    const root = mountRoot(harness, "root", {
      adapter: {
        callbacks: {},
        commit(mutation) {
          commits += 1;
          mutation();
        },
      },
    });
    root.callbacks = {
      onGhostInsert(event) {
        const rootElement = root.element;
        if (!rootElement) throw new Error("Test root is not mounted.");
        inserts += 1;
        bindElement(
          harness,
          event.ghost.ghostItem,
          rootElement,
          event.ghost.ghostItemId,
        );
      },
      onGhostRemove(event) {
        removals += 1;
        event.ghost.ghostItem.element?.remove();
      },
    };
    const item = mountItem(harness, root, "source");
    const session = makeSession(root, item);
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();
    session.dragVisualStart.set(item, { x: 0, y: 0 });

    await startPointerPreview(session);
    updatePointerPreview(session);
    updatePointerPreview(session);
    updatePointerPreview(session);
    await removePointerPreview(session);

    expect(inserts).toBe(1);
    expect(removals).toBe(1);
    expect(commits).toBe(2);
  } finally {
    harness.cleanup();
  }
});

test("swap lifecycle reconciles same-container Vanilla adapter order", async () => {
  const harness = createStateHarness();
  try {
    const insertedIds: string[] = [];
    const root = mountRoot(harness, "root", {
      mode: "swap",
      callbacks: {
        onItemInsert(event) {
          insertedIds.push(event.itemId);
          event.container.element?.insertBefore(
            event.item.element!,
            event.beforeElement,
          );
        },
      },
    });
    const first = mountItem(harness, root, "first");
    const second = mountItem(harness, root, "second");
    const third = mountItem(harness, root, "third");
    const session = makeSession(root, first, 3, "swap");

    installDragSession(root, session);
    session.phase = "dropping";
    session.strategy.lifecycle.syncPlacement(session, {
      container: root,
      index: 1,
      insertion: null,
    });
    session.strategy.lifecycle.drop(session);
    await drainFrames(harness.global);

    expect(insertedIds).toEqual([]);
    expect(root.itemOrderedList).toEqual([second, first, third]);
    expect(root.itemList).toEqual([second, first, third]);
    expect(
      [...root.element!.children].map(
        (element) => (element as HTMLElement).dataset.testItem,
      ),
    ).toEqual(["second", "first", "third"]);
    expectOrderedChildren(root);
    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();
  } finally {
    harness.cleanup();
  }
});

test("swap lifecycle reconciles framework-owned replacement Items", async () => {
  const harness = createStateHarness();
  try {
    let firstReplacement: Item | null = null;
    let secondReplacement: Item | null = null;
    let swapCount = 0;
    const adapter = {
      callbacks: {},
      commit: (mutation: () => void) => mutation(),
    };
    const root = mountRoot(harness, "root", {
      adapter,
      mode: "swap",
      callbacks: {
        onItemSwap(event) {
          swapCount += 1;
          event.a.item.element?.remove();
          event.b.item.element?.remove();
          event.a.item.destroy(false);
          event.b.item.destroy(false);

          firstReplacement = new Item(harness.engine, event.b.container, {
            itemId: event.a.itemId,
          });
          bindElement(
            harness,
            firstReplacement,
            event.b.container.element!,
            "first-replacement",
          );

          secondReplacement = new Item(harness.engine, event.a.container, {
            itemId: event.b.itemId,
          });
          bindElement(
            harness,
            secondReplacement,
            event.a.container.element!,
            "second-replacement",
          );
        },
      },
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination");
    const first = mountItem(harness, source, "first");
    const second = mountItem(harness, destination, "second");
    const session = makeSession(root, first, 4, "swap");

    installDragSession(root, session);
    session.phase = "dropping";
    session.strategy.lifecycle.syncPlacement(session, {
      container: destination,
      index: 0,
      insertion: null,
    });
    session.strategy.lifecycle.drop(session);
    await drainFrames(harness.global);

    expect(swapCount).toBe(1);
    expect(session.cancelled).toBe(false);
    expect(source.itemList).toEqual<unknown>([secondReplacement]);
    expect(destination.itemList).toEqual<unknown>([firstReplacement]);
    expect(source.children).toEqual<unknown>([secondReplacement]);
    expect(destination.children).toEqual<unknown>([firstReplacement]);
    expect(secondReplacement!.parent).toBe(source);
    expect(firstReplacement!.parent).toBe(destination);
    expect(secondReplacement!.rootContainer).toBe(root);
    expect(firstReplacement!.rootContainer).toBe(root);
    expect(secondReplacement!.depth).toBe(2);
    expect(firstReplacement!.depth).toBe(2);
    expect(root.findItemById("first")).toBe(firstReplacement);
    expect(root.findItemById("second")).toBe(secondReplacement);
    expect(first.parent).toBeNull();
    expect(second.parent).toBeNull();
    expectOrderedChildren(source);
    expectOrderedChildren(destination);
    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();
  } finally {
    harness.cleanup();
  }
});
