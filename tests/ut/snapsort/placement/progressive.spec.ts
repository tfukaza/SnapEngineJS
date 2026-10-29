import { expect, test } from "bun:test";
import type { LayoutDirection } from "@snap-engine/core/layout";
import { determineProgressiveDropTarget } from "../../../../assets/snapsort/src/algorithm";
import { selectProgressiveSlot } from "../../../../assets/snapsort/src/internal/progressive-placement";
import { flowAxesForDirection } from "@snap-engine/core/layout";
import {
  mockDragLocation,
  mockInsertionSession,
  mockItem,
  type MockItem,
} from "../_support/placement";

/** Captures the mixed-width layout where two final ghost positions used to coincide. */
function wrappedFixture(direction: LayoutDirection) {
  const boxes = [
    { x: 0, y: 0, width: 140, height: 40 },
    { x: 150, y: 0, width: 100, height: 40 },
    { x: 0, y: 48, width: 100, height: 40 },
    { x: 110, y: 48, width: 20, height: 40 },
  ];
  if (direction === "column") {
    for (const box of boxes) {
      [box.x, box.y] = [box.y, box.x];
      [box.width, box.height] = [box.height, box.width];
    }
  }
  const children = boxes.map((box, index) => mockItem(`item-${index}`, box));
  const root = mockItem(
    "root",
    direction === "row"
      ? { x: 0, y: 0, width: 300, height: 96 }
      : { x: 0, y: 0, width: 96, height: 300 },
    { container: true, children, direction },
  );
  return { root, dragged: children[0] };
}

/** Resolves a pure frozen-layout fixture through the real progressive resolver. */
function resolve(dragged: MockItem, root: MockItem) {
  return determineProgressiveDropTarget(dragged as never, root as never);
}

for (const direction of ["row", "column"] as const) {
  test(`sequential ${direction} reaches both before-last and append`, () => {
    const { dragged, root } = wrappedFixture(direction);
    dragged.dragPositionX = direction === "row" ? 211 : 0;
    dragged.dragPositionY = direction === "row" ? 0 : 211;
    expect(resolve(dragged, root)).toMatchObject({ container: root, index: 2 });

    dragged.dragPositionX = direction === "row" ? 0 : 48;
    dragged.dragPositionY = direction === "row" ? 48 : 0;
    expect(resolve(dragged, root)).toMatchObject({ container: root, index: 3 });
  });
}

test("first collision wins even when the dragged center is closer to a later item", () => {
  const { dragged, root } = wrappedFixture("row");
  dragged.dragPositionX = 70;
  expect(resolve(dragged, root)).toMatchObject({ container: root, index: 0 });
});

test("collision wins when the tile center lies beyond the completed flow", () => {
  const { dragged, root } = wrappedFixture("row");
  dragged.dragPositionX = 230;
  dragged.dragPositionY = 30;
  expect(resolve(dragged, root)).toMatchObject({ container: root, index: 2 });
});

test("positive overlap collides while touching edges advance to the next item", () => {
  const { dragged, root } = wrappedFixture("row");
  dragged.dragPositionX = 99.999;
  expect(resolve(dragged, root)?.index).toBe(0);
  dragged.dragPositionX = 100;
  expect(resolve(dragged, root)?.index).toBe(1);
});

test.each([
  { x: 10, y: -10, expected: 0 },
  { x: 10, y: 100, expected: 3 },
  { x: 103, y: 10, expected: 1 },
  { x: 70, y: 44, expected: 1 },
  { x: 50, y: 44, expected: 0 },
])("whitespace follows flow order at ($x, $y)", ({ x, y, expected }) => {
  const rects = [
    { x: 0, y: 0, width: 100, height: 40 },
    { x: 110, y: 0, width: 100, height: 40 },
    { x: 0, y: 48, width: 100, height: 40 },
  ];
  expect(
    selectProgressiveSlot({
      rects,
      draggedRects: [{ x: x - 1, y: y - 1, width: 2, height: 2 }],
      center: { x, y },
      axes: flowAxesForDirection("row"),
      wrap: "auto",
      eligibleSlots: new Set([0, 1, 2, 3]),
    }),
  ).toBe(expected);
});

test("empty destinations select slot zero", () => {
  const dragged = mockItem("dragged", { x: 20, y: 20, width: 40, height: 40 });
  const root = mockItem(
    "empty",
    { x: 0, y: 0, width: 300, height: 100 },
    { container: true },
  );
  expect(resolve(dragged, root)).toMatchObject({ container: root, index: 0 });
});

test("centered selection ignores current ghosts and remains stable at a stationary input", () => {
  const a = mockItem("a", { x: 85, y: 0, width: 100, height: 40 });
  const b = mockItem("b", { x: 195, y: 0, width: 20, height: 40 });
  const root = mockItem(
    "centered",
    { x: 0, y: 0, width: 300, height: 100 },
    {
      container: true,
      direction: "row",
      children: [a, b],
    },
  );
  root.dragSnapshot.mainAxisAlign = "center";
  const dragged = mockItem("dragged", { x: 90, y: 0, width: 20, height: 40 });
  const ghost = mockItem("ghost", { x: 75, y: 0, width: 20, height: 40 });
  ghost.isGhost = true;
  root.itemOrderedList.unshift(ghost);
  for (let pass = 0; pass < 10; pass++) {
    expect(resolve(dragged, root)).toMatchObject({ container: root, index: 0 });
  }
  expect(
    root.dragSnapshot.children.map((child: { itemId: string }) => child.itemId),
  ).toEqual(["a", "b"]);
});

test("measured grid slots use their projected item order", () => {
  const children = [0, 1, 2, 3].map((index) =>
    mockItem(`item-${index}`, {
      x: (index % 2) * 110,
      y: Math.floor(index / 2) * 48,
      width: 100,
      height: 40,
    }),
  );
  const root = mockItem(
    "grid",
    { x: 0, y: 0, width: 210, height: 100 },
    {
      container: true,
      direction: "row",
      children,
    },
  );
  root.dragSnapshot.layoutModel = "slots";
  const dragged = mockItem("dragged", { x: 115, y: 52, width: 20, height: 20 });
  expect(resolve(dragged, root)).toMatchObject({ container: root, index: 3 });
});

test("locked boundaries stay ineligible, including an entirely locked destination", () => {
  const a = mockItem(
    "a",
    { x: 0, y: 0, width: 100, height: 40 },
    { locked: true },
  );
  const b = mockItem("b", { x: 110, y: 0, width: 100, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 300, height: 100 },
    {
      container: true,
      direction: "row",
      children: [a, b],
    },
  );
  const dragged = mockItem("dragged", { x: 50, y: 0, width: 150, height: 40 });
  expect(resolve(dragged, root)).toMatchObject({ container: root, index: 1 });
  b.locked = true;
  b.dragSnapshot.locked = true;
  expect(resolve(dragged, root)).toBeNull();
});

test("group member gaps remain empty and the pressed member aims whitespace", () => {
  const left = mockItem("left", { x: 0, y: 0, width: 20, height: 40 });
  const target = mockItem("target", { x: 140, y: 0, width: 20, height: 40 });
  const right = mockItem("right", { x: 280, y: 0, width: 20, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 300, height: 100 },
    {
      container: true,
      direction: "row",
      children: [left, target, right],
    },
  );
  root.dragSnapshot.mainAxisAlign = "center";
  const session = {
    ...mockInsertionSession(
      [left, right],
      [mockDragLocation(root, 0), mockDragLocation(root, 2)],
      { x: 290, y: 20 },
    ),
    pressedItem: right,
  };
  expect(
    determineProgressiveDropTarget(
      left as never,
      root as never,
      session as never,
    ),
  ).toMatchObject({ container: root, index: 1 });
});

test("nested targets share one baseline even when a live pending spacer grows a sibling", () => {
  const leaf = mockItem("leaf", { x: 0, y: 0, width: 80, height: 40 });
  const first = mockItem(
    "first",
    { x: 0, y: 0, width: 100, height: 40 },
    { container: true, children: [leaf] },
  );
  const second = mockItem(
    "second",
    { x: 0, y: 48, width: 100, height: 40 },
    { container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 100, height: 100 },
    { container: true, children: [first, second] },
  );
  root.dropPriority = -1;
  first.dropPriority = -1;
  const dragged = mockItem("dragged", { x: 10, y: 52, width: 20, height: 20 });
  const session = {
    ...mockInsertionSession([dragged], [], { x: 20, y: 62 }),
    pressedItem: dragged,
    pendingPlacement: { container: first, index: 0 },
  };
  expect(
    determineProgressiveDropTarget(
      dragged as never,
      root as never,
      session as never,
    ),
  ).toMatchObject({ container: second, index: 0 });
  session.pendingPlacement.container = second;
  expect(
    determineProgressiveDropTarget(
      dragged as never,
      root as never,
      session as never,
    ),
  ).toMatchObject({ container: second, index: 0 });
});
