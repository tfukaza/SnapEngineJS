import { expect, test } from "bun:test";
import {
  Item,
  applySortChange,
  createSortEntries,
  createSortTree,
  type GhostChangeEvent,
} from "@snap-engine/snapsort";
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

for (const receiver of ["root", "adapter"] as const) {
  test(`ghost changes use the ${receiver} handler with one identity and one commit each`, async () => {
    const harness = createStateHarness();
    try {
      const operations: string[] = [];
      const ghostIds: string[] = [];
      const receivers: string[] = [];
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
          onGhostChange(
            event: Parameters<
              NonNullable<typeof vanilla.callbacks.onGhostChange>
            >[0],
          ) {
            receivers.push("adapter");
            record(event.operation, event);
            vanilla.callbacks.onGhostChange?.(event);
          },
        },
        commit(mutation: () => void) {
          commits += 1;
          mutation();
        },
      };
      const root = mountRoot(harness, "root", {
        adapter,
        callbacks:
          receiver === "root"
            ? {
                onGhostChange(event) {
                  receivers.push("root");
                  record(event.operation, event);
                  vanilla.callbacks.onGhostChange?.(event);
                },
              }
            : {},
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
      expect(receivers).toEqual([receiver, receiver, receiver]);
      expect(ghost.parent).toBeNull();
    } finally {
      harness.cleanup();
    }
  });
}

test("same-location insertion geometry changes reach the root ghost handler", async () => {
  const harness = createStateHarness();
  try {
    const changes: GhostChangeEvent[] = [];
    const vanilla = createVanillaAdapter();
    const root = mountRoot(harness, "root", {
      mode: "insertion",
      callbacks: {
        onGhostChange(event) {
          changes.push(event);
          vanilla.callbacks.onGhostChange?.(event);
        },
      },
    });
    const item = mountItem(harness, root, "source");
    const session = makeSession(root, item, 1, "insertion");
    session.dropEffect = "none";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();

    for (const y of [40, 80]) {
      await session.strategy.lifecycle.syncPlacement(session, {
        container: root,
        index: 0,
        insertion: {
          gap: { orientation: "horizontal", x: 0, y, length: 80 },
          previous: null,
          next: null,
          isCurrentPlacement: false,
        },
      });
    }
    await session.strategy.lifecycle.clearPlacement(session);

    expect(changes.map((event) => event.operation)).toEqual([
      "insert",
      "move",
      "remove",
    ]);
    const moved = changes[1];
    if (moved.operation !== "move" || moved.ghost.type !== "insertion-marker") {
      throw new Error("Expected a moved insertion marker.");
    }
    expect(moved.from).toEqual(moved.to);
    expect(moved.ghost.gap).toEqual({
      orientation: "horizontal",
      x: 0,
      y: 80,
      length: 80,
    });
    expect(moved.ghost.ghostItemId).toBe(changes[0].ghost.ghostItemId);
    expect(moved.ghost.ghostItem.element).toBeNull();
  } finally {
    harness.cleanup();
  }
});

test("item move handlers compose state changes and application logic inside one commit", () => {
  const harness = createStateHarness();
  try {
    let tree = createSortTree(createSortEntries(["a", "b", "c"], (id) => id));
    let panelOrder: string[] = [];
    const ledger: string[] = [];
    const root = mountRoot(harness, "root", {
      adapter: {
        callbacks: {},
        commit(mutation) {
          ledger.push("commit:start");
          mutation();
          ledger.push("commit:end");
        },
      },
      callbacks: {
        onItemMove(event) {
          tree = applySortChange(tree, event);
          ledger.push("callback");
          panelOrder = tree.entries.map((entry) => entry.itemId);
          ledger.push("custom logic");
        },
      },
    });
    for (const id of ["a", "b", "c"]) mountItem(harness, root, id);

    expect(root.moveItem("a", root, 3)).toBe(true);
    expect(tree.entries.map((entry) => entry.itemId)).toEqual(["b", "c", "a"]);
    expect(panelOrder).toEqual(["b", "c", "a"]);
    expect(ledger).toEqual([
      "commit:start",
      "callback",
      "custom logic",
      "commit:end",
    ]);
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
      onGhostChange(event) {
        if (event.operation === "remove") {
          removals += 1;
          event.ghost.ghostItem.element?.remove();
        } else if (event.operation === "insert") {
          const rootElement = root.element;
          if (!rootElement) throw new Error("Test root is not mounted.");
          inserts += 1;
          bindElement(
            harness,
            event.ghost.ghostItem,
            rootElement,
            event.ghost.ghostItemId,
          );
        }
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

for (const terminalAction of ["throw", "retire-engine"] as const) {
  test(`participant teardown finishes every ghost when the first removal handler ${terminalAction === "throw" ? "throws" : "retires the engine"}`, async () => {
    const harness = createStateHarness();
    const reported: unknown[] = [];
    const originalReporter = Object.getOwnPropertyDescriptor(
      globalThis,
      "reportError",
    );
    Object.defineProperty(globalThis, "reportError", {
      configurable: true,
      value: (error: unknown) => reported.push(error),
    });
    try {
      const ghosts: Item[] = [];
      const removed: Item[] = [];
      const failure = new Error("consumer ghost removal failed");
      const vanilla = createVanillaAdapter();
      const root = mountRoot(harness, "root", {
        callbacks: {
          onGhostChange(event) {
            if (event.operation === "insert")
              ghosts.push(event.ghost.ghostItem);
            if (event.operation === "remove") {
              removed.push(event.ghost.ghostItem);
              if (removed.length === 1) {
                if (terminalAction === "throw") throw failure;
                harness.engine.destroy();
                return;
              }
            }
            vanilla.callbacks.onGhostChange?.(event);
          },
        },
      });
      const first = mountItem(harness, root, "first", {
        x: 0,
        y: 0,
        width: 80,
        height: 40,
      });
      const second = mountItem(harness, root, "second", {
        x: 0,
        y: 50,
        width: 80,
        height: 40,
      });
      first.selected = true;
      second.selected = true;
      const session = first.beginDirectDrag();
      expect(session).not.toBeNull();
      await drainFrames(harness.global, 10);
      expect(session?.status).toBe("active");
      expect(ghosts.length).toBeGreaterThan(1);
      expect(
        ghosts.every((ghost) => harness.engine.query.all(Item).includes(ghost)),
      ).toBe(true);

      root.dehydrate();

      expect(root.dragSession).toBeNull();
      expect(session?.status).toBe("ended");
      expect(ghosts.every((ghost) => ghost.destroyed)).toBe(true);
      expect(
        harness.engine.query.all(Item).some((item) => ghosts.includes(item)),
      ).toBe(false);
      if (terminalAction === "throw")
        expect(new Set(removed)).toEqual(new Set(ghosts));
      else expect(ghosts).toContain(removed[0]);
      expect(removed).toHaveLength(
        terminalAction === "throw" ? ghosts.length : 1,
      );
      if (terminalAction === "throw") {
        expect(reported).toHaveLength(1);
        expect(reported[0]).toBeInstanceOf(AggregateError);
        expect((reported[0] as AggregateError).errors).toContain(failure);
        root.callbacks = {};
        root.hydrate();
        first.hydrate();
        second.hydrate();
        expect(first.beginDirectDrag()).not.toBeNull();
        await drainFrames(harness.global, 10);
        expect(root.dragSession?.status).toBe("active");
      } else {
        expect(reported).toEqual([]);
      }
    } finally {
      harness.cleanup();
      if (originalReporter)
        Object.defineProperty(globalThis, "reportError", originalReporter);
      else Reflect.deleteProperty(globalThis, "reportError");
    }
  });
}

test("removing one participant restores the surviving selected item for another drag", async () => {
  const harness = createStateHarness();
  try {
    const ghosts: Item[] = [];
    const removed: Item[] = [];
    const vanilla = createVanillaAdapter();
    const root = mountRoot(harness, "root", {
      callbacks: {
        onGhostChange(event) {
          if (event.operation === "insert") ghosts.push(event.ghost.ghostItem);
          if (event.operation === "remove") removed.push(event.ghost.ghostItem);
          vanilla.callbacks.onGhostChange?.(event);
        },
      },
    });
    const first = mountItem(harness, root, "first", {
      x: 0,
      y: 0,
      width: 80,
      height: 40,
    });
    const second = mountItem(harness, root, "second", {
      x: 0,
      y: 50,
      width: 80,
      height: 40,
    });
    const third = mountItem(harness, root, "third", {
      x: 0,
      y: 100,
      width: 80,
      height: 40,
    });
    first.selected = true;
    second.selected = true;
    const session = first.beginDirectDrag();
    expect(session).not.toBeNull();
    await drainFrames(harness.global, 10);
    expect(session?.status).toBe("active");
    expect(ghosts.length).toBeGreaterThan(1);

    first.dehydrate();

    expect(root.dragSession).toBeNull();
    expect(session?.status).toBe("ended");
    expect(new Set(removed)).toEqual(new Set(ghosts));
    expect(removed).toHaveLength(ghosts.length);
    expect(ghosts.every((ghost) => ghost.destroyed)).toBe(true);
    expect(root.hydrated).toBe(true);
    expect(second.hydrated).toBe(true);
    expect(second.parent).toBe(root);
    expect(root.itemOrderedList).toEqual([second, third]);
    expect(second.beginDirectDrag()).not.toBeNull();
    await drainFrames(harness.global, 10);
    expect(root.dragSession?.status).toBe("active");
  } finally {
    harness.cleanup();
  }
});
