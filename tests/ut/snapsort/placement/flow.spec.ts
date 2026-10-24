import { expect, test } from "bun:test";
import { determineDropTarget } from "../../../../assets/snapsort/src/algorithm";
import { flowTargets, mockItem } from "../_support/placement";

test("flow candidates include every eligible flat gap once", () => {
  const dragged = mockItem("dragged", { x: 20, y: 20, width: 20, height: 20 });
  const children = Array.from({ length: 4 }, (_, index) =>
    mockItem(`item-${index}`, {
      x: 0,
      y: index * 30,
      width: 100,
      height: 20,
    }),
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 160 },
    { children, container: true },
  );

  const targets = flowTargets(root, dragged).filter(
    (target) => target.container === root,
  );
  expect(targets.map((target) => target.index)).toEqual([0, 1, 2, 3, 4]);
  expect(new Set(targets.map((target) => target.index)).size).toBe(5);
});

test("flow gap eligibility preserves locked-neighbor and container rules", () => {
  const dragged = mockItem("dragged", { x: 10, y: 10, width: 10, height: 10 });
  const locked = mockItem(
    "locked",
    { x: 0, y: 0, width: 100, height: 20 },
    { locked: true },
  );
  const unlocked = mockItem("unlocked", {
    x: 0,
    y: 30,
    width: 100,
    height: 20,
  });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 80 },
    { children: [locked, unlocked], container: true },
  );
  expect(
    flowTargets(root, dragged)
      .filter((target) => target.container === root)
      .map((target) => target.index),
  ).toEqual([1, 2]);

  const lockedContainer = mockItem(
    "locked-container",
    { x: 0, y: 0, width: 100, height: 40 },
    { children: [], container: true, locked: true },
  );
  const containerRoot = mockItem(
    "container-root",
    { x: 0, y: 0, width: 120, height: 60 },
    { children: [lockedContainer], container: true },
  );
  expect(
    flowTargets(containerRoot, dragged)
      .filter((target) => target.container === containerRoot)
      .map((target) => target.index),
  ).toEqual([0, 1]);
});

test("drop resolution performs no debug work until a renderer is enabled", () => {
  const disabledEngine = { debugRenderer: null };
  const disabledChild = mockItem(
    "disabled-child",
    { x: 0, y: 0, width: 100, height: 20 },
    { engine: disabledEngine },
  );
  const disabledRoot = mockItem(
    "disabled-root",
    { x: 0, y: 0, width: 120, height: 60 },
    { children: [disabledChild], container: true, engine: disabledEngine },
  );
  const dragged = mockItem(
    "dragged",
    { x: 0, y: 30, width: 20, height: 20 },
    { engine: disabledEngine },
  );
  determineDropTarget(dragged as never, disabledRoot as never);
  expect(disabledRoot.debugCounters).toEqual({
    addDebugCircle: 0,
    addDebugLine: 0,
    addDebugRect: 0,
    addDebugText: 0,
    clearDebugMarker: 0,
  });
  expect(disabledChild.debugCounters.addDebugRect).toBe(0);

  const enabledEngine = { debugRenderer: {} };
  disabledRoot.engine = enabledEngine;
  disabledChild.engine = enabledEngine;
  dragged.engine = enabledEngine;
  determineDropTarget(dragged as never, disabledRoot as never);
  expect(disabledRoot.debugCounters.addDebugCircle).toBeGreaterThan(0);
  expect(disabledRoot.debugCounters.clearDebugMarker).toBeGreaterThan(0);
  expect(disabledChild.debugCounters.addDebugRect).toBeGreaterThan(0);
});
