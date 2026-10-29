import { expect, test } from "bun:test";
import type {
  DragEventPayload,
  DragStartEventPayload,
} from "@snap-engine/core";
import type { PointerPosition } from "@snap-engine/core/geometry";
import type { ContainerCallbacks } from "@snap-engine/snapsort";
import { Container, Item } from "@snap-engine/snapsort";
import {
  builtinStrategies,
  type SortStrategy,
} from "../../../../assets/snapsort/src/drag/drop-strategy";
import type { DragLifecycleStrategy } from "../../../../assets/snapsort/src/drag/lifecycle";
import { DragSessionController as DragSession } from "../../../../assets/snapsort/src/drag/session";
import {
  clearDragSession,
  installDragSession,
} from "../../../../assets/snapsort/src/drag/session-store";
import { buildGhostSlotLocation } from "../../../../assets/snapsort/src/event-builders";
import {
  fireDragItemEnter,
  fireDragItemLeave,
  fireDragItemMove,
} from "../../../../assets/snapsort/src/mutation";
import { createEngineEnvironment, drainFrames } from "../../_support/engine";

function createHarness() {
  const environment = createEngineEnvironment();
  return { ...environment, engine: environment.createEngine() };
}

function bindElement(
  harness: ReturnType<typeof createHarness>,
  item: Item,
  parent: HTMLElement,
  id: string,
  x = 0,
): HTMLElement {
  const element = harness.document.createElement("div");
  element.dataset.ledgerItem = id;
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(x, 0, 40, 40),
  });
  parent.append(element);
  item.element = element;
  item.hydrate();
  return element;
}

function mountRoot(
  harness: ReturnType<typeof createHarness>,
  callbacks: ContainerCallbacks = {},
  mode: "euclidean" | "swap" = "euclidean",
): Container {
  const root = new Container(harness.engine, null, {
    itemId: "root",
    adapter: { callbacks: {}, commit: (mutation) => mutation() },
    mode,
    callbacks,
  });
  root.hydrate();
  const element = harness.document.createElement("div");
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(0, 0, 400, 400),
  });
  harness.document.body.append(element);
  root.element = element;
  root.hydrate();
  return root;
}

function mountContainer(
  harness: ReturnType<typeof createHarness>,
  root: Container,
  id: string,
  callbacks: ContainerCallbacks = {},
): Container {
  const container = new Container(harness.engine, root, {
    callbacks,
    itemId: id,
  });
  container.hydrate();
  bindElement(harness, container, root.element!, id);
  root.attachItem(container);
  return container;
}

function mountItem(
  harness: ReturnType<typeof createHarness>,
  container: Container,
  id: string,
  x = 0,
): Item {
  const item = new Item(harness.engine, null, { itemId: id });
  item.hydrate();
  bindElement(harness, item, container.element!, id, x);
  container.attachItem(item);
  return item;
}

function location(item: Item) {
  const { container, index } = item.getIndexAndContainer();
  if (!container) throw new Error("Test item is not attached.");
  return { container, containerMetadata: container.metadata, index };
}

/** A pointer position with identical world, camera, and screen coordinates. */
function pointerAt(x: number, y: number): PointerPosition {
  return { x, y, camera: { x, y }, screen: { x, y } };
}

function dragStartFor(item: Item, pointerId = 1): DragStartEventPayload {
  return {
    objectId: item.id,
    pointerId,
    start: pointerAt(20, 20),
    button: 0,
    isWithinEngine: true,
    handoffTo() {},
  };
}

function dragMoveFor(item: Item, x: number, y: number): DragEventPayload {
  return {
    objectId: item.id,
    pointerId: 1,
    start: pointerAt(20, 20),
    position: pointerAt(x, y),
    delta: pointerAt(x - 20, y - 20),
    button: 0,
    handoffTo() {},
  };
}

function makeSession(
  root: Container,
  item: Item,
  mode: keyof typeof builtinStrategies = "euclidean",
): DragSession {
  return new DragSession(
    root,
    [item],
    [location(item)],
    builtinStrategies[mode],
    {
      inputType: "pointer",
      prop: dragStartFor(item),
    },
    item,
  );
}

function callbackLedger(owner: string, ledger: string[]): ContainerCallbacks {
  return {
    onItemMove(event) {
      ledger.push(
        `move:${owner}:${event.from.container.itemId}:${event.from.index}->${event.to.container.itemId}:${event.to.index}`,
      );
      for (const item of event.items) {
        event.to.container.element?.insertBefore(
          item.element!,
          event.beforeElement,
        );
      }
    },
    onItemRemove(event) {
      ledger.push(`remove:${owner}:${event.itemId}`);
      event.item.element?.remove();
    },
    onGhostChange(event) {
      if (event.operation !== "remove") return;
      ledger.push(`ghost-remove:${owner}:${event.ghost.type}`);
      event.ghost.ghostItem.element?.remove();
    },
  };
}

test("activation and veto callbacks remain direct and preserve order", async () => {
  const harness = createHarness();
  try {
    const activationLedger: string[] = [];
    let observedHandle: unknown = null;
    const lifecycle: DragLifecycleStrategy = {
      placementOccupiesFlowSlots: true,
      validateStart: () => {
        activationLedger.push("validate");
      },
      dragStart: () => {
        activationLedger.push("activate");
      },
      dragMove() {},
      currentPlacement: () => null,
      placementIndexFor: (_session, target) => target.index,
      syncPlacement() {},
      clearPlacement() {},
      afterPlacementSync() {},
      drop() {},
    };
    const strategy: SortStrategy = {
      mode: "euclidean",
      dropTarget: { resolve: () => null },
      lifecycle,
    };
    const root = mountRoot(harness, {
      onDragStart: (event) => {
        activationLedger.push("start");
        observedHandle = event.session;
      },
    });
    const item = mountItem(harness, root, "item");
    const session = new DragSession(
      root,
      [item],
      [location(item)],
      strategy,
      {
        inputType: "pointer",
        prop: {
          handoffTo() {},
          pointerId: 1,
          start: { x: 20, y: 20 },
        } as never,
      },
      item,
    );
    installDragSession(root, session);
    session.begin();
    await drainFrames(harness.global);
    expect(activationLedger).toEqual(["start", "validate", "activate"]);
    expect(observedHandle).toBe(session);
    expect(root.dragSession).toBe(session);

    session.phase = "ended";
    clearDragSession(root, session);
    activationLedger.length = 0;
    root.callbacks = {
      ...root.callbacks,
      onDragStart: () => {
        activationLedger.push("veto");
        return false;
      },
    };
    const vetoed = new DragSession(
      root,
      [item],
      [location(item)],
      strategy,
      {
        inputType: "pointer",
        prop: {
          handoffTo() {},
          pointerId: 2,
          start: { x: 20, y: 20 },
        } as never,
      },
      item,
    );
    installDragSession(root, vetoed);
    vetoed.begin();
    await drainFrames(harness.global);
    expect(activationLedger).toEqual(["veto"]);
    expect(vetoed.status).toBe("ended");
  } finally {
    harness.cleanup();
  }
});

for (const outcome of ["activate", "cancel", "veto"] as const) {
  test(`pending pointer movement preserves its latest endpoint on ${outcome}`, async () => {
    const harness = createHarness();
    try {
      const resolved: number[] = [];
      const placed: number[] = [];
      const root = mountRoot(harness, {
        onDragStart: () => (outcome === "veto" ? false : undefined),
      });
      const item = mountItem(harness, root, "item");
      const strategy: SortStrategy = {
        mode: "progressive",
        dropTarget: {
          resolve: (dragged) => {
            resolved.push(dragged.dragPositionX);
            return { container: root, index: 0 };
          },
        },
        lifecycle: {
          placementOccupiesFlowSlots: true,
          validateStart() {},
          dragStart() {},
          dragMove() {},
          currentPlacement: () => null,
          placementIndexFor: (_session, target) => target.index,
          syncPlacement: (session) => {
            placed.push(session.pointer.x);
          },
          clearPlacement() {},
          afterPlacementSync() {},
          drop() {},
        },
      };
      const session = new DragSession(
        root,
        [item],
        [location(item)],
        strategy,
        { inputType: "pointer", prop: dragStartFor(item) },
        item,
      );
      installDragSession(root, session);
      session.begin();
      item.drag(dragMoveFor(item, 100, 20));
      item.drag(dragMoveFor(item, 200, 20));
      item.drag({
        ...dragMoveFor(item, 400, 20),
        pointerId: 2,
      });
      if (outcome === "cancel") session.cancel();
      await drainFrames(harness.global);
      if (outcome === "activate") {
        expect(resolved).toEqual([180]);
        expect(placed).toEqual([200]);
        expect(session.pointer).toEqual({ x: 200, y: 20 });
        expect(session.status).toBe("active");
      } else {
        expect(resolved).toEqual([]);
        expect(placed).toEqual([]);
        expect(session.status).toBe("ended");
      }
    } finally {
      harness.cleanup();
    }
  });
}

for (const outcome of ["newer", "release", "cancel", "retire"] as const) {
  test(`buffered movement survives asynchronous activation on ${outcome}`, async () => {
    const harness = createHarness();
    try {
      let releaseStart!: () => void;
      let enteredStart!: () => void;
      const startGate = new Promise<void>((resolve) => {
        releaseStart = resolve;
      });
      const started = new Promise<void>((resolve) => {
        enteredStart = resolve;
      });
      const resolved: number[] = [];
      const placed: number[] = [];
      const dropped: number[] = [];
      const root = mountRoot(harness);
      const item = mountItem(harness, root, "item");
      const strategy: SortStrategy = {
        mode: "progressive",
        dropTarget: {
          resolve: (dragged) => {
            resolved.push(dragged.dragPositionX);
            return { container: root, index: 0 };
          },
        },
        lifecycle: {
          placementOccupiesFlowSlots: true,
          validateStart() {},
          dragStart: () => {
            enteredStart();
            return startGate;
          },
          dragMove() {},
          currentPlacement: () => null,
          placementIndexFor: (_session, target) => target.index,
          syncPlacement: (session) => {
            placed.push(session.pointer.x);
          },
          clearPlacement() {},
          afterPlacementSync() {},
          drop: (session) => {
            session.primaryItem.schedule(
              () => {
                dropped.push(session.pointer.x);
                session.complete(null);
              },
              { stage: "WRITE_1", taskId: "test-observe-drop" },
            );
          },
        },
      };
      const session = new DragSession(
        root,
        [item],
        [location(item)],
        strategy,
        { inputType: "pointer", prop: dragStartFor(item) },
        item,
      );
      installDragSession(root, session);
      session.begin();
      item.drag(dragMoveFor(item, 100, 20));
      const frame = harness.runFrame();
      await started;
      expect(session.status).toBe("active");
      if (outcome === "newer")
        session.pointerInput!.move(dragMoveFor(item, 200, 20));
      if (outcome === "release" || outcome === "cancel") {
        session.pointerInput!.end({
          pointerId: 1,
          canceled: outcome === "cancel",
        } as never);
      }
      if (outcome === "retire") harness.engine.destroy();
      releaseStart();
      await frame;
      await drainFrames(harness.global);
      if (outcome === "newer") {
        expect(resolved).toEqual([180]);
        expect(placed).toEqual([200]);
        expect(dropped).toEqual([]);
      } else if (outcome === "release") {
        expect(resolved).toEqual([80]);
        expect(placed).toEqual([100]);
        expect(dropped).toEqual([100]);
        expect(session.status).toBe("ended");
      } else {
        expect(resolved).toEqual([]);
        expect(placed).toEqual([]);
        expect(session.status).toBe("ended");
      }
    } finally {
      harness.cleanup();
    }
  });
}

test("a queued final move stays publicly active while internal drop ownership remains closed", async () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    const publicStatuses: string[] = [];
    const internalStatuses: string[] = [];
    let dragEndCount = 0;
    const callbacks = callbackLedger("root", ledger);
    const root = mountRoot(harness, callbacks);
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination");
    const item = mountItem(harness, source, "item");
    const strategy: SortStrategy = {
      mode: "insertion",
      dropTarget: {
        resolve: () => ({
          container: destination,
          index: 0,
          insertion: {
            gap: {
              orientation: "horizontal",
              x: 0,
              y: 0,
              length: 40,
            },
            previous: null,
            next: null,
            isCurrentPlacement: false,
          },
        }),
      },
      lifecycle: builtinStrategies.insertion.lifecycle,
    };
    const session = new DragSession(
      root,
      [item],
      [location(item)],
      strategy,
      { inputType: "pointer", prop: dragStartFor(item) },
      item,
    );
    root.callbacks = {
      ...callbacks,
      onDropTargetChange: (event) => {
        publicStatuses.push(event.session.status);
        internalStatuses.push(session.phase);
        session.cancel();
        event.session.dropEffect = "move";
      },
      onDragEnd: () => {
        dragEndCount += 1;
      },
    };
    session.dropEffect = "none";
    session.phase = "active";
    installDragSession(root, session);
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();

    session.pointerInput?.move(dragMoveFor(item, 200, 20));
    session.phase = "dropping";
    session.strategy.lifecycle.drop(session);
    expect(session.status).toBe("dropping");

    await drainFrames(harness.global);

    expect(publicStatuses).toEqual(["active"]);
    expect(internalStatuses).toEqual(["dropping"]);
    expect(session.cancelled).toBe(false);
    expect(session.dropEffect).toBe<unknown>("move");
    expect(dragEndCount).toBe(1);
    expect(item.parent).toBe(destination);
    expect(destination.itemOrderedList).toContain(item);
    expect(ledger).toContain("move:root:source:0->destination:0");
    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();
  } finally {
    harness.cleanup();
  }
});

test("movement and removal use the root receiver's single commit", () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    const root = mountRoot(harness, callbackLedger("root", ledger));
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination");
    const first = mountItem(harness, source, "first");
    const second = mountItem(harness, source, "second", 50);

    first.moveItemsAt([location(first)], source, [first], 1, null);
    expect(ledger).toEqual(["move:root:source:0->source:1"]);

    ledger.length = 0;
    first.moveItemsAt([location(first)], destination, [first], 0, null);
    expect(ledger).toEqual(["move:root:source:1->destination:0"]);

    ledger.length = 0;
    expect(source.removeItem(second.itemId)).toBe(true);
    expect(ledger).toEqual(["remove:root:second"]);
  } finally {
    harness.cleanup();
  }
});

test("normal drop and outside cancellation preserve callback ledgers", async () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    let endedHandle: unknown = null;
    let expectedEndHandle: unknown = null;
    const rootCallbacks = callbackLedger("root", ledger);
    rootCallbacks.onDragEnd = (event) => {
      endedHandle = event.session;
      expect(event.session.status).toBe("ended");
      expect(event.session).toBe<unknown>(expectedEndHandle);
      expect(root.dragSession).toBeNull();
      ledger.push(
        `end:root:${event.destination?.container.itemId ?? "outside"}:${event.destination?.index ?? -1}`,
      );
    };
    const root = mountRoot(harness, rootCallbacks);
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination");
    const item = mountItem(harness, source, "item");
    const session = makeSession(root, item);
    expectedEndHandle = session;
    session.dragVisual = "none";
    const ghost = item.createGhostItem(session, {
      type: "target-spacer",
      location: buildGhostSlotLocation(destination, 0),
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });
    bindElement(harness, ghost, destination.element!, "target-ghost");
    destination.attachItem(ghost);
    session.flowGhostRun.push(ghost);
    session.pendingPlacement = {
      container: destination,
      index: 0,
      insertion: null,
    };
    session.phase = "dropping";
    installDragSession(root, session);
    session.strategy.lifecycle.drop(session);
    await drainFrames(harness.global);

    expect(ledger).toEqual([
      "ghost-remove:root:target-spacer",
      "move:root:source:0->destination:0",
      "end:root:destination:0",
    ]);
    expect(session.status).toBe("ended");
    expect(endedHandle).toBe(session);
    expect(root.dragSession).toBeNull();
    expect(item.getIndexAndContainer()).toEqual({
      container: destination,
      index: 0,
    });
    expect(destination.itemOrderedList).toEqual([item]);

    ledger.length = 0;
    const cancelItem = mountItem(harness, source, "cancel-item");
    const cancelled = makeSession(root, cancelItem);
    expectedEndHandle = cancelled;
    cancelled.dragVisual = "none";
    cancelled.phase = "active";
    installDragSession(root, cancelled);
    cancelled.cancel();
    await drainFrames(harness.global);
    expect(ledger).toEqual(["end:root:outside:-1"]);
  } finally {
    harness.cleanup();
  }
});

test("throwing swap callbacks retire their engine and clear the active session", async () => {
  const harness = createHarness();
  try {
    const sentinel = new Error("swap sentinel");
    const reportedErrors: unknown[] = [];
    let dragEndCount = 0;
    const rootCallbacks = callbackLedger("root", []);
    rootCallbacks.onItemSwap = () => {
      throw sentinel;
    };
    rootCallbacks.onDragEnd = () => {
      dragEndCount += 1;
    };
    const root = mountRoot(harness, rootCallbacks, "swap");
    const first = mountItem(harness, root, "first");
    mountItem(harness, root, "second", 50);
    const session = makeSession(root, first, "swap");
    session.dragVisual = "none";
    session.phase = "dropping";
    installDragSession(root, session);
    session.strategy.lifecycle.syncPlacement(session, {
      container: root,
      index: 1,
      insertion: null,
    });
    session.strategy.lifecycle.drop(session);

    await drainFrames(harness.global, 6, reportedErrors);

    expect(reportedErrors).toEqual([sentinel]);
    expect(dragEndCount).toBe(0);
    expect(root.engine.failure?.error).toBe(sentinel);
    expect(root.dragSession).toBeNull();
    expect(session.status).toBe("ended");
    expect(session.pendingPlacement).toBeNull();
    expect(session.hoveredItem).toBeNull();
    expect(session.ghostsByChannel.size).toBe(0);
  } finally {
    harness.cleanup();
  }
});

test("engine retirement skips DOM writes for disconnected participants", async () => {
  const harness = createHarness();
  try {
    const sentinel = new Error("drop sentinel");
    const reportedErrors: unknown[] = [];
    const root = mountRoot(harness);
    const item = mountItem(harness, root, "item");
    const lifecycle: DragLifecycleStrategy = {
      placementOccupiesFlowSlots: true,
      validateStart() {},
      dragStart() {},
      dragMove() {},
      currentPlacement: () => null,
      placementIndexFor: (_session, target) => target.index,
      syncPlacement() {},
      clearPlacement() {},
      afterPlacementSync() {},
      drop(session) {
        session.scheduleDropFinalizer();
        item.schedule(
          () => {
            throw sentinel;
          },
          { stage: "WRITE_1" },
        );
      },
    };
    const session = new DragSession(
      root,
      [item],
      [location(item)],
      {
        mode: "euclidean",
        dropTarget: { resolve: () => null },
        lifecycle,
      },
      {
        inputType: "pointer",
        prop: {
          handoffTo() {},
          pointerId: 1,
          start: { x: 20, y: 20 },
        } as never,
      },
      item,
    );
    session.phase = "active";
    installDragSession(root, session);
    const detachedElement = item.element!;
    detachedElement.remove();
    const detachedStyle = detachedElement.getAttribute("style");

    session.cancel();
    await drainFrames(harness.global, 6, reportedErrors);

    expect(reportedErrors).toEqual([sentinel]);
    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();
    expect(root.engine.failure?.error).toBe(sentinel);
    expect(item.element).toBeNull();
    expect(detachedElement.getAttribute("style")).toBe(detachedStyle);
  } finally {
    harness.cleanup();
  }
});

test("failed ghost teardown reports once and clears ownership when the engine retires", async () => {
  const harness = createHarness();
  try {
    const sentinel = new Error("ghost remove sentinel");
    const reportedErrors: unknown[] = [];
    const renderedGhosts = new Set<string>();
    let removeAttempts = 0;
    const callbacks = callbackLedger("root", []);
    const root = mountRoot(harness, callbacks);
    root.callbacks = {
      ...callbacks,
      onGhostChange: (event) => {
        if (event.operation === "remove") {
          removeAttempts += 1;
          renderedGhosts.delete(event.ghost.ghostItemId);
          if (removeAttempts === 1) throw sentinel;
        } else if (event.operation === "insert") {
          const rootElement = root.element;
          if (!rootElement) throw new Error("Test root is not mounted.");
          renderedGhosts.add(event.ghost.ghostItemId);
          bindElement(harness, event.ghost.ghostItem, rootElement, event.ghost.ghostItemId);
        }
      },
    };
    const item = mountItem(harness, root, "first");
    const session = makeSession(root, item);
    session.dragVisual = "none";
    session.phase = "active";
    installDragSession(root, session);
    const ghost = item.createGhostItem(session, {
      type: "target-spacer",
      location: buildGhostSlotLocation(root, 0),
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });
    session.flowGhostRun.push(ghost);
    root.insertGhost(ghost);

    session.cancel();
    await drainFrames(harness.global, 6, reportedErrors);

    expect(reportedErrors).toEqual([sentinel]);
    expect(removeAttempts).toBe(1);
    expect(renderedGhosts).toEqual(new Set());
    expect(session.status).toBe("ended");
    expect(root.dragSession).toBeNull();

    expect(root.engine.failure?.error).toBe(sentinel);
  } finally {
    harness.cleanup();
  }
});

test("swap, hover, and absent optional callbacks keep their boundaries", async () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    const rootCallbacks = callbackLedger("root", ledger);
    rootCallbacks.onDragEnd = () => ledger.push("end:root");
    rootCallbacks.onDragItemLeave = () => ledger.push("hover:leave");
    rootCallbacks.onItemSwap = (event) => {
      ledger.push(
        `swap:root:${event.a.itemId}:${event.a.index}<->${event.b.itemId}:${event.b.index}`,
      );
      event.a.container.element?.insertBefore(
        event.b.item.element!,
        event.a.item.element!,
      );
    };
    const root = mountRoot(harness, rootCallbacks, "swap");
    const first = mountItem(harness, root, "first");
    const second = mountItem(harness, root, "second", 50);
    const session = makeSession(root, first, "swap");
    session.dragVisual = "none";
    session.phase = "dropping";
    installDragSession(root, session);
    session.hoveredItem = second;
    session.strategy.lifecycle.syncPlacement(session, {
      container: root,
      index: 1,
      insertion: null,
    });
    session.strategy.lifecycle.drop(session);
    await drainFrames(harness.global);
    expect(ledger).toEqual([
      "hover:leave",
      "swap:root:first:0<->second:1",
      "end:root",
    ]);

    ledger.length = 0;
    root.callbacks = { ...root.callbacks, onDragEnd: undefined };
    const noEndCallback = makeSession(root, first, "swap");
    noEndCallback.dragVisual = "none";
    noEndCallback.phase = "active";
    installDragSession(root, noEndCallback);
    noEndCallback.cancel();
    await drainFrames(harness.global);
    expect(ledger).toEqual([]);

    root.callbacks = {
      ...root.callbacks,
      onDragItemEnter: () => ledger.push("hover:enter"),
      onDragItemMove: () => ledger.push("hover:move"),
      onDragItemLeave: () => ledger.push("hover:leave"),
    };
    fireDragItemEnter(root, first, second, session);
    fireDragItemMove(root, first, second, session);
    fireDragItemLeave(root, first, second, session);
    expect(ledger).toEqual(["hover:enter", "hover:move", "hover:leave"]);
  } finally {
    harness.cleanup();
  }
});

test("placement hover routes a nested destination through its actual owner", async () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    const root = mountRoot(harness, {
      getItemHitbox: (event) => {
        ledger.push(`hitbox:${event.container.itemId}:${event.overItemId}`);
        return { shape: "rect", rect: event.defaultRect };
      },
      onDragItemEnter: (event) => {
        ledger.push(`enter:${event.container.itemId}:${event.overItemId}`);
      },
      onDragItemMove: (event) => {
        ledger.push(`move:${event.container.itemId}:${event.overItemId}`);
      },
      onDragItemLeave: (event) => {
        ledger.push(`leave:${event.container.itemId}:${event.overItemId}`);
      },
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination", {
      getItemHitbox: () => {
        ledger.push("wrong-owner:hitbox");
        return {
          shape: "rect",
          rect: { x: 0, y: 0, width: 40, height: 40 },
        };
      },
      onDragItemEnter: () => ledger.push("wrong-owner:enter"),
      onDragItemMove: () => ledger.push("wrong-owner:move"),
      onDragItemLeave: () => ledger.push("wrong-owner:leave"),
    });
    const item = mountItem(harness, source, "item");
    const lifecycle: DragLifecycleStrategy = {
      placementOccupiesFlowSlots: false,
      validateStart() {},
      dragStart() {},
      dragMove() {},
      currentPlacement: (activeSession) => activeSession.pendingPlacement,
      placementIndexFor: (_activeSession, target) => target.index,
      syncPlacement: (activeSession, placement) => {
        activeSession.pendingPlacement = placement;
      },
      clearPlacement: (activeSession) => {
        activeSession.pendingPlacement = null;
      },
      afterPlacementSync() {},
      drop() {},
    };
    const strategy: SortStrategy = {
      mode: "insertion",
      dropTarget: {
        resolve: () => ({ container: destination, index: 0 }),
      },
      lifecycle,
    };
    const session = new DragSession(
      root,
      [item],
      [location(item)],
      strategy,
      { inputType: "pointer", prop: dragStartFor(item) },
      item,
    );
    session.phase = "active";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();

    await session.applyTarget(session.resolvePointerTarget(), true);
    await session.applyTarget(session.resolvePointerTarget(), true);
    session.clearHoveredItem();

    expect(ledger).toEqual([
      "hitbox:root:destination",
      "enter:root:destination",
      "hitbox:root:destination",
      "move:root:destination",
      "leave:root:destination",
    ]);
  } finally {
    harness.cleanup();
  }
});

test("swap hover remains scoped to the resolved container's direct children", async () => {
  const harness = createHarness();
  try {
    const ledger: string[] = [];
    const root = mountRoot(harness, {
      getItemHitbox: () => {
        ledger.push("wrong-self-hitbox");
        return {
          shape: "rect",
          rect: { x: 15, y: 15, width: 10, height: 10 },
        };
      },
      onDragItemEnter: () => ledger.push("wrong-self-enter"),
    });
    const source = mountContainer(harness, root, "source");
    const destination = mountContainer(harness, root, "destination", {
      getItemHitbox: (event) => {
        ledger.push(`hitbox:destination:${event.overItemId}`);
        return { shape: "rect", rect: event.defaultRect };
      },
      onDragItemEnter: (event) => {
        ledger.push(`enter:destination:${event.overItemId}`);
      },
    });
    const item = mountItem(harness, source, "item");
    mountItem(harness, destination, "swap-child");
    const lifecycle: DragLifecycleStrategy = {
      placementOccupiesFlowSlots: false,
      validateStart() {},
      dragStart() {},
      dragMove() {},
      currentPlacement: (activeSession) => activeSession.pendingPlacement,
      placementIndexFor: (_activeSession, target) => target.index,
      syncPlacement: (activeSession, placement) => {
        activeSession.pendingPlacement = placement;
      },
      clearPlacement: (activeSession) => {
        activeSession.pendingPlacement = null;
      },
      afterPlacementSync() {},
      drop() {},
    };
    const strategy: SortStrategy = {
      mode: "swap",
      dropTarget: {
        resolve: () => ({ container: destination, index: 0 }),
      },
      lifecycle,
    };
    const session = new DragSession(
      root,
      [item],
      [location(item)],
      strategy,
      { inputType: "pointer", prop: dragStartFor(item) },
      item,
    );
    session.phase = "active";
    root.readDragSnapshotTree();
    root.captureDragSnapshotTree();

    await session.applyTarget(session.resolvePointerTarget(), true);

    expect(ledger).toEqual([
      "hitbox:destination:swap-child",
      "enter:destination:swap-child",
    ]);
  } finally {
    harness.cleanup();
  }
});
