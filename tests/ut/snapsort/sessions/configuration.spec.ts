import { useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
import {
  Container as SnapSortContainer,
  Item as SnapSortItem,
  defaultAnimations,
  type DragVisual,
} from "@snap-engine/snapsort";
import {
  builtinStrategies,
  type SortMode,
} from "../../../../assets/snapsort/src/drag/drop-strategy";
import { DragSessionController as DragSession } from "../../../../assets/snapsort/src/drag/session";
import { animationConfigFor } from "../../../../assets/snapsort/src/internal/flip-animation";
import {
  clearDragSession,
  installDragSession,
} from "../../../../assets/snapsort/src/drag/session-store";
import {
  assertCanFireItemMove,
  assertCanFireItemSwap,
} from "../../../../assets/snapsort/src/mutation";
import { testEnvironment } from "../../_support/engine";

useEngineEnvironment();

test("built-in modes choose composable drag visual defaults that can be overridden before activation", () => {
  const engine = testEnvironment().createEngine();
  const expected = {
    euclidean: "item",
    progressive: "item",
    insertion: "none",
    swap: "preview",
  } as const satisfies Record<SortMode, DragVisual>;

  for (const mode of Object.keys(expected) as SortMode[]) {
    const root = new SnapSortContainer(engine, null, {
      itemId: `drag-visual-${mode}-root`,
      mode,
    });
    root.hydrate();
    const item = new SnapSortItem(engine, root, {
      itemId: `drag-visual-${mode}-item`,
    });
    item.hydrate();
    const source = {
      container: root,
      containerMetadata: root.metadata,
      index: 0,
    };
    const session = new DragSession(
      root,
      [item],
      [source],
      builtinStrategies[mode],
      {
        inputType: "pointer",
        prop: {
          handoffTo: () => {},
          pointerId: 1,
          start: { x: 10, y: 20 },
        } as never,
      },
    );
    installDragSession(root, session);
    const handle = root.dragSession!;
    const nested = new SnapSortContainer(engine, root, {
      itemId: `drag-visual-${mode}-nested`,
      mode,
    });
    nested.hydrate();

    expect(handle).toBe(session);
    expect(nested.dragSession).toBeNull();
    expect(Object.isFrozen(handle)).toBe(false);
    expect(Object.isFrozen(handle.input)).toBe(true);
    expect(Object.isFrozen(handle.items)).toBe(true);
    expect(Object.isFrozen(handle.sources)).toBe(true);
    expect(Object.isFrozen(handle.sources[0])).toBe(true);
    const input = handle.input;
    if (input.inputType !== "pointer") {
      throw new Error("Expected pointer input");
    }
    expect(Object.isFrozen(input.start)).toBe(true);
    expect(Object.isFrozen(input.pointer)).toBe(true);
    expect("strategy" in handle).toBe(true);
    expect("ghosts" in handle).toBe(false);
    expect("cancel" in handle).toBe(true);
    expect(() => (handle.items as any[]).push(item)).toThrow();
    expect(() => ((handle.sources[0] as any).index = 2)).toThrow();
    expect(() => ((input.pointer as any).x = 30)).toThrow();

    expect(handle.dragVisual).toBe(expected[mode]);
    expect(() => {
      (handle as any).dragVisual = "clone";
    }).toThrow(/DragSession\.dragVisual/);
    const override = expected[mode] === "preview" ? "none" : "preview";
    handle.dragVisual = override;
    expect(handle.dragVisual).toBe(override);
    handle.dropEffect = "none";
    expect(handle.dropEffect).toBe("none");
    session.phase = "active";
    expect(() => {
      handle.dragVisual = expected[mode];
    }).toThrow(/DragSession\.dragVisual/);
    handle.dropEffect = "move";
    expect(() => {
      (handle as any).dropEffect = "copy";
    }).toThrow(/DragSession\.dropEffect/);
    session.phase = "dropping";
    expect(() => {
      handle.dropEffect = "none";
    }).toThrow(/DragSession\.dropEffect/);
    session.phase = "ended";
    expect(() => {
      handle.dropEffect = "none";
    }).toThrow(/DragSession\.dropEffect/);
    expect(handle.dragVisual).toBe(override);

    clearDragSession(root, session);
    expect(root.dragSession).toBeNull();
    nested.destroy(false);
    item.destroy(false);
    root.destroy(false);
  }
});

test("container animations are opt-in and expose the standard preset", () => {
  const engine = testEnvironment().createEngine();

  const immediate = new SnapSortContainer(engine, null, {
    itemId: "animation-immediate-root",
  });
  immediate.hydrate();
  const animated = new SnapSortContainer(engine, null, {
    itemId: "animation-enabled-root",
    animation: defaultAnimations,
  });
  animated.hydrate();
  const partiallyDisabled = new SnapSortContainer(engine, null, {
    itemId: "animation-partially-disabled-root",
    animation: { reorder: null, drop: defaultAnimations.drop },
  });
  partiallyDisabled.hydrate();
  const disabled = new SnapSortContainer(engine, null, {
    itemId: "animation-disabled-root",
    animation: null,
  });
  disabled.hydrate();

  expect(immediate.config.animation).toBeUndefined();
  expect(animationConfigFor(immediate, "reorder")).toBeNull();
  expect(animationConfigFor(immediate, "drop")).toBeNull();
  expect(defaultAnimations).toEqual({
    reorder: { duration: 100, timing_function: "ease-out" },
    drop: { duration: 100, timing_function: "ease-out" },
    move: { duration: 100, timing_function: "ease-out" },
  });
  expect(animationConfigFor(animated, "reorder")).toBe<unknown>(
    defaultAnimations.reorder,
  );
  expect(animationConfigFor(animated, "drop")).toBe<unknown>(
    defaultAnimations.drop,
  );
  expect(animationConfigFor(partiallyDisabled, "reorder")).toBeNull();
  expect(animationConfigFor(partiallyDisabled, "drop")).toBe<unknown>(
    defaultAnimations.drop,
  );
  expect(animationConfigFor(disabled, "reorder")).toBeNull();
  expect(animationConfigFor(disabled, "drop")).toBeNull();
});

test("item drag snapshots freeze a shallow copy of current metadata", () => {
  const engine = testEnvironment().createEngine();
  const item = new SnapSortItem(engine, null, {
    itemId: "metadata-item",
  });
  item.hydrate();
  const original = { version: 1 };
  item.metadata = original;

  const snapshot = item.captureDragSnapshotTree();
  item.metadata = { version: 2 };

  expect(snapshot.metadata).not.toBe(original);
  expect(snapshot.metadata.version).toBe(1);
  expect(Object.isFrozen(snapshot.metadata)).toBe(true);
  expect(item.metadata.version).toBe(2);
});

test("custom adapters never inherit Vanilla DOM callbacks", () => {
  const engine = testEnvironment().createEngine();
  const onItemMove = () => {};

  const vanilla = new SnapSortContainer(engine, null, {
    itemId: "ownership-vanilla-root",
  });
  vanilla.hydrate();
  const framework = new SnapSortContainer(engine, null, {
    itemId: "ownership-framework-root",
    adapter: { callbacks: {}, commit: (mutation) => mutation() },
    callbacks: { onItemMove },
  });
  framework.hydrate();
  const frameworkWithoutMutation = new SnapSortContainer(engine, null, {
    itemId: "ownership-framework-without-mutation-root",
    adapter: { callbacks: {}, commit: (mutation) => mutation() },
  });
  frameworkWithoutMutation.hydrate();

  expect(vanilla.adapter.callbacks.onItemInsert).toBeDefined();
  expect(vanilla.adapter.callbacks.onGhostChange).toBeDefined();
  expect(framework.callbacks.onItemMove).toBe(onItemMove);
  expect(framework.callbacks.onItemInsert).toBeUndefined();
  expect(framework.callbacks.onItemRemove).toBeUndefined();
  expect(framework.callbacks.onGhostChange).toBeUndefined();
  expect(() => assertCanFireItemMove(frameworkWithoutMutation)).toThrow(
    /requires callbacks\.onItemMove or callbacks\.onItemInsert/,
  );
  expect(() => assertCanFireItemSwap(framework)).toThrow(
    /requires callbacks\.onItemSwap/,
  );
  expect(() => assertCanFireItemSwap(vanilla)).not.toThrow();
});

test("ghost change callbacks belong only to the independent root", () => {
  const engine = testEnvironment().createEngine();
  const onGhostChange = () => {};
  const root = new SnapSortContainer(engine, null, {
    itemId: "ghost-owner-root",
    callbacks: { onGhostChange },
  });
  root.hydrate();
  const child = new SnapSortContainer(engine, root, {
    itemId: "ghost-owner-child",
  });
  child.hydrate();
  root.attachItem(child);

  expect(
    () =>
      new SnapSortContainer(engine, root, {
        itemId: "invalid-ghost-owner",
        callbacks: { onGhostChange },
      }),
  ).toThrow(/callbacks\.onGhostChange is root-dispatched/);
  expect(() => {
    child.callbacks = { onGhostChange };
  }).toThrow(/callbacks\.onGhostChange is root-dispatched/);
  expect(root.callbacks.onGhostChange).toBe(onGhostChange);
  expect(child.callbacks.onGhostChange).toBeUndefined();
  expect(root.itemList).toEqual([child]);
});

test("visual geometry invalidations coalesce at the root container", async () => {
  const events: Array<{
    items: readonly unknown[];
    reasons: readonly string[];
  }> = [];
  const engine = testEnvironment().createEngine();
  const root = new SnapSortContainer(engine, null, {
    itemId: "visual-geometry-root",
    adapter: { callbacks: {}, commit: (mutation) => mutation() },
    callbacks: {
      onVisualGeometryInvalidated: (event) => {
        events.push(event);
        if (events.length === 1) {
          root.invalidateVisualGeometry([second], "settle");
        }
      },
    },
  });
  root.hydrate();
  const child = new SnapSortContainer(engine, root, {
    itemId: "visual-geometry-child",
  });
  child.hydrate();
  const first = { isGhost: false } as never;
  const second = { isGhost: false } as never;
  const ghost = { isGhost: true } as never;

  child.invalidateVisualGeometry([first, ghost], "drag");
  root.invalidateVisualGeometry([first, second], "animation");

  await testEnvironment().runFrame();

  expect(events).toHaveLength(1);
  expect(events[0]!.items).toEqual([first, second]);
  expect(events[0]!.reasons).toEqual(["drag", "animation"]);
  await testEnvironment().runFrame();

  expect(events).toHaveLength(2);
  expect(events[1]!.items).toEqual([second]);
  expect(events[1]!.reasons).toEqual(["settle"]);
});
