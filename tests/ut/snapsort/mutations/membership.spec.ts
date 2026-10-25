import { expect, test } from "bun:test";
import type { DropPriorityEvent } from "@snap-engine/snapsort";
import { Container, Item } from "@snap-engine/snapsort";
import { determineSwapDropTarget } from "../../../../assets/snapsort/src/algorithm";
import { buildGhostSlotLocation } from "../../../../assets/snapsort/src/event-builders";
import { placeItemAt } from "../../../../assets/snapsort/src/internal/tree-mutation";
import {
  bindElement,
  createStateHarness,
  expectOrderedChildren,
  makeSession,
  mountContainer,
  mountItem,
  mountRoot,
  setRect,
} from "../_support/session";

test("Container exposes live non-ghost children and logical tree depth", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const section = mountContainer(harness, root, "section");
    const nested = mountContainer(harness, section, "nested");
    const leaf = mountItem(harness, nested, "leaf");
    const session = makeSession(root, leaf);
    const ghost = leaf.createGhostItem(session, {
      type: "target-spacer",
      location: buildGhostSlotLocation(nested, 0),
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });
    const nestedElement = nested.element;
    if (!nestedElement)
      throw new Error("Expected the nested Container to be mounted.");
    bindElement(harness, ghost, nestedElement, "ghost:leaf");
    placeItemAt(nested, ghost, 0);

    expect(root.depth).toBe(0);
    expect(section.depth).toBe(1);
    expect(nested.depth).toBe(2);
    expect(leaf.depth).toBe(3);
    expect(root.itemList).toEqual([section]);
    expect(section.itemList).toEqual([nested]);
    expect(nested.itemOrderedList).toEqual([ghost, leaf]);
    expect(nested.itemList).toEqual([leaf]);
    expect(nested.numberOfItems).toBe(1);
  } finally {
    harness.cleanup();
  }
});

test("same-container insertion keeps one logical child and never points before itself", () => {
  const harness = createStateHarness();
  try {
    let beforeElement: HTMLElement | null = null;
    const root = mountRoot(harness, "root", {
      callbacks: {
        onItemInsert(event) {
          beforeElement = event.beforeElement;
          event.container.element?.insertBefore(
            event.item.element!,
            event.beforeElement,
          );
        },
      },
    });
    const first = mountItem(harness, root, "first");
    const nested = mountContainer(harness, root, "nested");
    const last = mountItem(harness, root, "last");

    root.insertItemAt(root, nested, 1);

    expect(root.itemOrderedList).toEqual([first, nested, last]);
    expect(root.itemOrderedList.filter((item) => item === nested)).toHaveLength(
      1,
    );
    expect(beforeElement).toBe<unknown>(last.element);
    expect(beforeElement).not.toBe(nested.element);
    expectOrderedChildren(root);
  } finally {
    harness.cleanup();
  }
});

test("reconciliation preserves an elementless framework ghost's logical slot", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness, "root", {
      adapter: { callbacks: {}, commit: (mutation) => mutation() },
      callbacks: {
        onGhostInsert() {},
        onGhostMove() {},
        onGhostRemove() {},
      },
    });
    const first = mountItem(harness, root, "first");
    const second = mountItem(harness, root, "second");
    const session = makeSession(root, first);
    const ghost = first.createGhostItem(session, {
      type: "target-spacer",
      location: buildGhostSlotLocation(root, 1),
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });

    expect(ghost.element).toBeNull();
    root.insertGhost(ghost);

    expect(root.itemOrderedList).toEqual([first, ghost, second]);
    expect(root.itemList).toEqual([first, second]);
    expect(root.numberOfItems).toBe(2);

    root.element!.insertBefore(second.element!, first.element!);
    root.takeRootSnapshot();

    expect(root.itemOrderedList).toEqual([second, ghost, first]);
    expectOrderedChildren(root);
  } finally {
    harness.cleanup();
  }
});

test("attachItem rejects cross-root reparenting without changing either tree", () => {
  const harness = createStateHarness();
  try {
    const firstRoot = mountRoot(harness, "first-root");
    const secondRoot = mountRoot(harness, "second-root");
    const subtree = mountContainer(harness, firstRoot, "subtree");
    const leaf = mountItem(harness, subtree, "leaf");

    expect(() => secondRoot.attachItem(subtree)).toThrow(
      "Items cannot move between independent roots",
    );

    expect(firstRoot.itemList).toEqual([subtree]);
    expect(firstRoot.itemOrderedList).toEqual([subtree]);
    expect(firstRoot.children).toEqual([subtree]);
    expect(secondRoot.itemList).toEqual([]);
    expect(secondRoot.children).toEqual([]);
    expect(subtree.parent).toBe(firstRoot);
    expect(subtree.rootContainer).toBe(firstRoot);
    expect(subtree.depth).toBe(1);
    expect(leaf.rootContainer).toBe(firstRoot);
    expect(leaf.depth).toBe(2);
    expectOrderedChildren(firstRoot);
    expectOrderedChildren(secondRoot);
  } finally {
    harness.cleanup();
  }
});

test("itemId is required, non-empty, and immutable", () => {
  const harness = createStateHarness();
  try {
    expect(() => new Item(harness.engine, null, { itemId: "" })).toThrow(
      "itemId must be a non-empty string",
    );
    expect(() => new Container(harness.engine, null, { itemId: "" })).toThrow(
      "itemId must be a non-empty string",
    );

    const item = new Item(harness.engine, null, { itemId: "stable-item" });
    item.hydrate();
    expect(item.itemId).toBe("stable-item");
    expect(Reflect.set(item, "itemId", "changed-item")).toBe(false);
    expect(item.itemId).toBe("stable-item");
  } finally {
    harness.cleanup();
  }
});

test("itemId uniqueness is scoped to one independent root", () => {
  const harness = createStateHarness();
  try {
    const firstRoot = mountRoot(harness, "shared-id");
    const conflictingItem = new Item(harness.engine, null, {
      itemId: "shared-id",
    });
    conflictingItem.hydrate();
    expect(() => placeItemAt(firstRoot, conflictingItem, 0)).toThrow(
      'itemId "shared-id" must be unique within one root tree',
    );

    const secondRoot = mountRoot(harness, "shared-id");
    const firstItem = mountItem(harness, firstRoot, "reusable-item-id");
    const secondItem = mountItem(harness, secondRoot, "reusable-item-id");
    expect(firstItem.itemId).toBe(secondItem.itemId);
    expect(firstItem.rootContainer).toBe(firstRoot);
    expect(secondItem.rootContainer).toBe(secondRoot);
  } finally {
    harness.cleanup();
  }
});

test("ghost identity is fresh, stable, and read-only", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const item = mountItem(harness, root, "source");
    const session = makeSession(root, item);
    const ghost = item.createGhostItem(session, {
      type: "target-spacer",
      location: buildGhostSlotLocation(root, 0),
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });
    const ghostId = ghost.itemId;

    expect(ghostId).not.toBe(item.itemId);
    expect(ghost.ghostState?.ghostItemId).toBe(ghostId);
    expect(Reflect.set(ghost, "itemId", "replacement")).toBe(false);
    expect(ghost.itemId).toBe(ghostId);
  } finally {
    harness.cleanup();
  }
});

test("rejected cyclic attachment leaves both logical trees unchanged", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const ancestor = mountContainer(harness, root, "ancestor");
    const descendant = mountContainer(harness, ancestor, "descendant");

    expect(() => descendant.attachItem(ancestor)).toThrow(
      "An object cannot be parented to one of its children.",
    );

    expect(root.itemOrderedList).toEqual([ancestor]);
    expect(root.children).toEqual([ancestor]);
    expect(ancestor.itemOrderedList).toEqual([descendant]);
    expect(ancestor.children).toEqual([descendant]);
    expect(ancestor.parent).toBe(root);
    expect(descendant.parent).toBe(ancestor);
    expect(ancestor.depth).toBe(1);
    expect(descendant.depth).toBe(2);
    expectOrderedChildren(root);
    expectOrderedChildren(ancestor);
  } finally {
    harness.cleanup();
  }
});

test("framework replacement reconciles the committed Item object and order", () => {
  const harness = createStateHarness();
  try {
    let replacement: Item | null = null;
    const root = mountRoot(harness, "root", {
      adapter: { callbacks: {}, commit: (mutation) => mutation() },
      callbacks: {
        onItemMove(event) {
          event.item.element?.remove();
          event.item.destroy(false);

          replacement = new Item(harness.engine, event.to.container, {
            itemId: event.itemId,
          });
          const element = harness.document.createElement("div");
          element.dataset.testItem = "replacement";
          setRect(element, { x: 0, y: 0, width: 40, height: 40 });
          event.to.container.element?.insertBefore(
            element,
            event.beforeElement,
          );
          replacement.element = element;
          replacement.hydrate();
        },
      },
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination");
    const moved = mountItem(harness, source, "moved");

    source.moveItemToContainer(destination, moved, 0, null);

    expect(replacement).not.toBeNull();
    expect(destination.itemList).toEqual<unknown>([replacement]);
    expect(destination.itemOrderedList).toEqual<unknown>([replacement]);
    expect(destination.children).toEqual<unknown>([replacement]);
    expect(replacement!.parent).toBe(destination);
    expect(replacement!.rootContainer).toBe(root);
    expect(replacement!.depth).toBe(2);
    expect(source.numberOfItems).toBe(0);
    expect(root.findItemById("moved")).toBe(replacement);
  } finally {
    harness.cleanup();
  }
});

test("DropPriorityEvent reports the real nested container depth", () => {
  const harness = createStateHarness();
  try {
    // Asserted (not annotated) so TS does not narrow to `null`: the callback
    // assigns it inside a closure that control-flow analysis cannot see.
    let priorityEvent = null as DropPriorityEvent | null;
    const root = mountRoot(harness, "root", { mode: "swap" });
    const dragged = mountItem(harness, root, "dragged", {
      x: 10,
      y: 10,
      width: 40,
      height: 40,
    });
    const wrapper = mountContainer(harness, root, "wrapper", {
      x: 80,
      y: 80,
      width: 300,
      height: 300,
    });
    const nested = mountContainer(
      harness,
      wrapper,
      "nested",
      { x: 100, y: 100, width: 180, height: 180 },
      {
        dropPriority: 10,
        callbacks: {
          getDropPriority(event) {
            priorityEvent = event;
            return 10;
          },
        },
      },
    );
    const target = mountItem(harness, nested, "target", {
      x: 120,
      y: 120,
      width: 50,
      height: 50,
    });
    harness.global.currentStage = "READ_1";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();
    harness.global.currentStage = "IDLE";

    const session = makeSession(root, dragged, 2);
    if (session.input.inputType !== "pointer") {
      throw new Error("Expected pointer input");
    }
    session.input.updatePointer({
      pointerId: 2,
      position: { x: 145, y: 145 },
    } as never);
    session.visualPointer = session.input.pointer;
    session.phase = "active";
    const candidate = determineSwapDropTarget(dragged, root, session);

    expect(candidate?.container).toBe(nested);
    expect(candidate?.index).toBe(nested.itemOrderedList.indexOf(target));
    expect(priorityEvent?.container).toBe(nested);
    expect(priorityEvent?.depth).toBe(2);
    expect(priorityEvent?.depth).toBe(nested.depth);
  } finally {
    harness.cleanup();
  }
});
