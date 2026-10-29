import { expect, test } from "bun:test";
import {
  DROP_REJECT_PRIORITY,
  type InsertionAnchor,
} from "@snap-engine/snapsort";
import {
  mockDragLocation,
  mockInsertionSession,
  mockItem,
  requireInsertionTarget,
  resolveMockInsertionTarget,
} from "../_support/placement";

test("insertion keeps both outer edges of the current item on one logical target", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 120, height: 40 });
  const dragged = mockItem("dragged", {
    x: 0,
    y: 48,
    width: 120,
    height: 40,
  });
  const b = mockItem("b", { x: 0, y: 96, width: 120, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 136 },
    { children: [a, dragged, b], container: true },
  );
  const session = mockInsertionSession([dragged], [mockDragLocation(root, 1)], {
    x: 60,
    y: 60,
  });

  const leading = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(leading).toMatchObject({
    container: root,
    index: 2,
    insertion: {
      gap: { orientation: "horizontal", x: 0, y: 44, length: 120 },
      previous: { item: a, itemId: "a" },
      next: { item: dragged, itemId: "dragged" },
      isCurrentPlacement: true,
    },
  });
  expect(Object.isFrozen(leading.insertion)).toBe(true);
  expect(Object.isFrozen(leading.insertion.gap)).toBe(true);
  expect(Object.isFrozen(leading.insertion.previous)).toBe(true);
  expect(Object.isFrozen(leading.insertion.previous?.rect)).toBe(true);

  session.pointer = { x: 60, y: 76 };
  const trailing = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(trailing).toMatchObject({
    container: root,
    index: 2,
    insertion: {
      gap: { orientation: "horizontal", x: 0, y: 92, length: 120 },
      previous: { item: dragged, itemId: "dragged" },
      next: { item: b, itemId: "b" },
      isCurrentPlacement: true,
    },
  });

  session.pointer = { x: 60, y: 68 };
  const exactMidpoint = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(exactMidpoint.index).toBe(2);
  expect(exactMidpoint.insertion.gap.y).toBe(44);
});

test("row insertion keeps both outer edges of the current item on one logical target", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 40, height: 40 });
  const dragged = mockItem("dragged", {
    x: 48,
    y: 0,
    width: 40,
    height: 40,
  });
  const b = mockItem("b", { x: 96, y: 0, width: 40, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 136, height: 40 },
    {
      children: [a, dragged, b],
      container: true,
      direction: "row",
      wrap: "nowrap",
    },
  );
  const session = mockInsertionSession([dragged], [mockDragLocation(root, 1)], {
    x: 60,
    y: 20,
  });

  const leading = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(leading).toMatchObject({
    container: root,
    index: 2,
    insertion: {
      gap: { orientation: "vertical", x: 44, y: 0, length: 40 },
      previous: { item: a },
      next: { item: dragged },
      isCurrentPlacement: true,
    },
  });

  session.pointer = { x: 76, y: 20 };
  const trailing = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(trailing).toMatchObject({
    container: root,
    index: 2,
    insertion: {
      gap: { orientation: "vertical", x: 92, y: 0, length: 40 },
      previous: { item: dragged },
      next: { item: b },
      isCurrentPlacement: true,
    },
  });
});

test("a one-item handoff retains both origin outer edges on one current target", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 120, height: 40 });
  const original = mockItem("dragged", {
    x: 0,
    y: 48,
    width: 120,
    height: 40,
  });
  const b = mockItem("b", { x: 0, y: 96, width: 120, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 136 },
    { children: [a, original, b], container: true },
  );
  const replacement = mockItem("dragged", {
    x: 0,
    y: 48,
    width: 120,
    height: 40,
  });
  replacement.parent = root;
  replacement.depth = 1;
  root.children = [a, replacement, b];
  root.itemOrderedList = root.children;
  const session = mockInsertionSession(
    [replacement],
    [mockDragLocation(root, 1)],
    { x: 60, y: 60 },
    [original],
  );

  const leading = requireInsertionTarget(
    resolveMockInsertionTarget(replacement, root, session),
  );
  expect(leading).toMatchObject({
    index: 2,
    insertion: {
      gap: { orientation: "horizontal", x: 0, y: 44, length: 120 },
      isCurrentPlacement: true,
    },
  });

  session.pointer = { x: 60, y: 76 };
  const trailing = requireInsertionTarget(
    resolveMockInsertionTarget(replacement, root, session),
  );
  expect(trailing).toMatchObject({
    index: 2,
    insertion: {
      gap: { orientation: "horizontal", x: 0, y: 92, length: 120 },
      isCurrentPlacement: true,
    },
  });
});

test("a contiguous handoff suppresses the internal origin-to-origin gap", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 120, height: 40 });
  const originalB = mockItem("b", { x: 0, y: 48, width: 120, height: 40 });
  const originalC = mockItem("c", { x: 0, y: 96, width: 120, height: 40 });
  const d = mockItem("d", { x: 0, y: 144, width: 120, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 184 },
    { children: [a, originalB, originalC, d], container: true },
  );
  const replacementB = mockItem("b", {
    x: 0,
    y: 48,
    width: 120,
    height: 40,
  });
  const replacementC = mockItem("c", {
    x: 0,
    y: 96,
    width: 120,
    height: 40,
  });
  replacementB.parent = root;
  replacementC.parent = root;
  replacementB.depth = 1;
  replacementC.depth = 1;
  root.children = [a, replacementB, replacementC, d];
  root.itemOrderedList = root.children;
  const session = mockInsertionSession(
    [replacementB, replacementC],
    [mockDragLocation(root, 1), mockDragLocation(root, 2)],
    { x: 60, y: 92 },
    [originalB, originalC],
  );

  const tiedOuterEdges = requireInsertionTarget(
    resolveMockInsertionTarget(replacementB, root, session),
  );
  expect(tiedOuterEdges.index).toBe(3);
  expect(tiedOuterEdges.insertion.gap).toEqual({
    orientation: "horizontal",
    x: 0,
    y: 44,
    length: 120,
  });
  expect(tiedOuterEdges.insertion.gap.y).not.toBe(92);
  expect(tiedOuterEdges.insertion.isCurrentPlacement).toBe(true);
});

test("insertion exposes only the two outer edges of a contiguous selected run", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 120, height: 40 });
  const b = mockItem("b", { x: 0, y: 48, width: 120, height: 40 });
  const c = mockItem("c", { x: 0, y: 96, width: 120, height: 40 });
  const d = mockItem("d", { x: 0, y: 144, width: 120, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 184 },
    { children: [a, b, c, d], container: true },
  );
  const session = mockInsertionSession(
    [b, c],
    [mockDragLocation(root, 1), mockDragLocation(root, 2)],
    { x: 60, y: 60 },
  );

  const leading = requireInsertionTarget(
    resolveMockInsertionTarget(b, root, session),
  );
  expect(leading.index).toBe(3);
  expect(leading.insertion.gap.y).toBe(44);
  expect(leading.insertion.isCurrentPlacement).toBe(true);

  session.pointer = { x: 60, y: 124 };
  const trailing = requireInsertionTarget(
    resolveMockInsertionTarget(b, root, session),
  );
  expect(trailing.index).toBe(3);
  expect(trailing.insertion.gap.y).toBe(140);
  expect(trailing.insertion.isCurrentPlacement).toBe(true);

  session.pointer = { x: 60, y: 92 };
  const tiedOuterEdges = requireInsertionTarget(
    resolveMockInsertionTarget(b, root, session),
  );
  expect(tiedOuterEdges.index).toBe(3);
  expect(tiedOuterEdges.insertion.gap.y).toBe(44);
  expect(tiedOuterEdges.insertion.gap.y).not.toBe(92);
});

test("insertion reports disjoint selected items as a real placement change", () => {
  const a = mockItem("a", { x: 0, y: 0, width: 120, height: 40 });
  const b = mockItem("b", { x: 0, y: 48, width: 120, height: 40 });
  const c = mockItem("c", { x: 0, y: 96, width: 120, height: 40 });
  const d = mockItem("d", { x: 0, y: 144, width: 120, height: 40 });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 120, height: 184 },
    { children: [a, b, c, d], container: true },
  );
  const session = mockInsertionSession(
    [b, d],
    [mockDragLocation(root, 1), mockDragLocation(root, 3)],
    { x: 60, y: 60 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(b, root, session),
  );
  expect(target.index).toBe(2);
  expect(target.insertion.gap.y).toBe(44);
  expect(target.insertion.isCurrentPlacement).toBe(false);
});

test("column insertion ranks main-axis distance before horizontal offset", () => {
  const dragged = mockItem("dragged", {
    x: -40,
    y: 90,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -50, y: 80, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const previous = mockItem("previous", {
    x: 0,
    y: 0,
    width: 300,
    height: 40,
  });
  const nested = mockItem(
    "nested",
    { x: 200, y: 80, width: 80, height: 40 },
    { children: [], container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 300, height: 160 },
    { children: [previous, nested], container: true },
  );
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 0, y: 95 },
  );

  const nestedTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(nestedTarget.container).toBe<unknown>(nested);
  expect(nestedTarget.insertion.gap).toEqual({
    orientation: "horizontal",
    x: 200,
    y: 100,
    length: 80,
  });

  session.pointer = { x: 240, y: 65 };
  const parentTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(parentTarget.container).toBe<unknown>(root);
  expect(parentTarget.index).toBe(1);
  expect(parentTarget.insertion.gap).toEqual({
    orientation: "horizontal",
    x: 0,
    y: 60,
    length: 300,
  });
});

test("empty nested rows preserve parent edge zones around their center", () => {
  const dragged = mockItem("dragged", {
    x: -40,
    y: 80,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -50, y: 70, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const first = mockItem(
    "first",
    { x: 0, y: 0, width: 200, height: 36 },
    { children: [], container: true },
  );
  const second = mockItem(
    "second",
    { x: 0, y: 36, width: 200, height: 36 },
    { children: [], container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 200, height: 72 },
    { children: [first, second], container: true },
  );
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 100, y: 4 },
  );

  const before = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(before.container).toBe<unknown>(root);
  expect(before.index).toBe(0);
  expect(before.insertion.gap.y).toBe(0);

  session.pointer = { x: 100, y: 18 };
  const inside = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(inside.container).toBe<unknown>(first);
  expect(inside.index).toBe(0);
  expect(inside.insertion.gap.y).toBe(18);

  session.pointer = { x: 100, y: 32 };
  const after = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(after.container).toBe<unknown>(root);
  expect(after.index).toBe(1);
  expect(after.insertion.gap.y).toBe(36);
});

test("row insertion ranks main-axis distance before vertical offset", () => {
  const dragged = mockItem("dragged", {
    x: 90,
    y: -40,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: 80, y: -50, width: 40, height: 30 },
    { children: [dragged], container: true },
  );
  const previous = mockItem("previous", {
    x: 0,
    y: 0,
    width: 40,
    height: 300,
  });
  const nested = mockItem(
    "nested",
    { x: 80, y: 200, width: 40, height: 80 },
    { children: [], container: true, direction: "row" },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 160, height: 300 },
    {
      children: [previous, nested],
      container: true,
      direction: "row",
    },
  );
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 95, y: 0 },
  );

  const nestedTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(nestedTarget.container).toBe<unknown>(nested);
  expect(nestedTarget.insertion.gap).toEqual({
    orientation: "vertical",
    x: 100,
    y: 200,
    length: 80,
  });

  session.pointer = { x: 65, y: 240 };
  const parentTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(parentTarget.container).toBe<unknown>(root);
  expect(parentTarget.index).toBe(1);
  expect(parentTarget.insertion.gap).toEqual({
    orientation: "vertical",
    x: 60,
    y: 0,
    length: 300,
  });
});

test("equal column-axis distances align the virtual dragged leading edge", () => {
  const dragged = mockItem("dragged", {
    x: 90,
    y: 90,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -50, y: 80, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const nearPrevious = mockItem("near-previous", {
    x: 100,
    y: 90,
    width: 80,
    height: 6,
  });
  const nearNext = mockItem("near-next", {
    x: 100,
    y: 104,
    width: 80,
    height: 6,
  });
  const nested = mockItem(
    "nested",
    { x: 100, y: 80, width: 80, height: 40 },
    { children: [nearPrevious, nearNext], container: true },
  );
  const farPrevious = mockItem("far-previous", {
    x: 0,
    y: 0,
    width: 300,
    height: 40,
  });
  const farNext = mockItem("far-next", {
    x: 0,
    y: 160,
    width: 300,
    height: 40,
  });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 300, height: 200 },
    { children: [farPrevious, farNext, nested], container: true },
  );
  root.config.insertionTargeting = { reference: "item" };
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 150, y: 100 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(target.container).toBe<unknown>(nested);
  expect(target.index).toBe(1);
  expect(target.insertion.gap).toEqual({
    orientation: "horizontal",
    x: 100,
    y: 100,
    length: 80,
  });
  expect(target.insertion.previous?.item).toBe<unknown>(nearPrevious);
  expect(target.insertion.next?.item).toBe<unknown>(nearNext);

  // Keep the pointer fixed while modeling a different pointer-to-item grab
  // offset, which moves the virtual Item's leading edge.
  dragged.dragPositionX = -10;
  const differentGrabOffsetTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(differentGrabOffsetTarget.container).toBe<unknown>(root);
  expect(differentGrabOffsetTarget.index).toBe(1);
});

test("equal row-axis distances align the virtual dragged leading edge", () => {
  const dragged = mockItem("dragged", {
    x: 90,
    y: 90,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: 80, y: -50, width: 40, height: 30 },
    { children: [dragged], container: true },
  );
  const nearPrevious = mockItem("near-previous", {
    x: 90,
    y: 100,
    width: 6,
    height: 80,
  });
  const nearNext = mockItem("near-next", {
    x: 104,
    y: 100,
    width: 6,
    height: 80,
  });
  const nested = mockItem(
    "nested",
    { x: 80, y: 100, width: 40, height: 80 },
    {
      children: [nearPrevious, nearNext],
      container: true,
      direction: "row",
    },
  );
  const farPrevious = mockItem("far-previous", {
    x: 0,
    y: 0,
    width: 40,
    height: 300,
  });
  const farNext = mockItem("far-next", {
    x: 160,
    y: 0,
    width: 40,
    height: 300,
  });
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 200, height: 300 },
    {
      children: [farPrevious, farNext, nested],
      container: true,
      direction: "row",
    },
  );
  root.config.insertionTargeting = { reference: "item" };
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 100, y: 150 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(target.container).toBe<unknown>(nested);
  expect(target.index).toBe(1);
  expect(target.insertion.gap).toEqual({
    orientation: "vertical",
    x: 100,
    y: 100,
    length: 80,
  });

  // Keep the pointer fixed while modeling a different pointer-to-item grab
  // offset, which moves the virtual Item's leading edge.
  dragged.dragPositionY = -10;
  const differentGrabOffsetTarget = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(differentGrabOffsetTarget.container).toBe<unknown>(root);
  expect(differentGrabOffsetTarget.index).toBe(1);
});

test("neighborless equal-axis candidates preserve traversal order", () => {
  const dragged = mockItem("dragged", {
    x: -40,
    y: 40,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -50, y: 30, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const first = mockItem(
    "first",
    { x: 0, y: 0, width: 100, height: 100 },
    { children: [], container: true },
  );
  const second = mockItem(
    "second",
    { x: 0, y: 0, width: 100, height: 100 },
    { children: [], container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 200, height: 200 },
    { children: [first, second], container: true },
  );
  // Isolate the two empty child destinations from the root's own
  // neighbor-backed gaps so this fixture exercises the stable fallback.
  root.dropPriority = DROP_REJECT_PRIORITY;
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 50, y: 50 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, root, session),
  );
  expect(target.container).toBe<unknown>(first);
  expect(target.insertion.previous).toBeNull();
  expect(target.insertion.next).toBeNull();
});

test("empty rows expose one centered vertical insertion gap", () => {
  const dragged = mockItem("dragged", {
    x: -30,
    y: 50,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -40, y: 40, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const row = mockItem(
    "row",
    { x: 10, y: 20, width: 200, height: 80 },
    { children: [], container: true, direction: "row" },
  );
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 110, y: 60 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, row, session),
  );
  expect(target.index).toBe(0);
  expect(target.insertion).toMatchObject({
    gap: { orientation: "vertical", x: 110, y: 20, length: 80 },
    previous: null,
    next: null,
    isCurrentPlacement: false,
  });
});

test("single-line auto rows use the measured band while nowrap uses full content", () => {
  const resolve = (wrap: "auto" | "nowrap") => {
    const dragged = mockItem("dragged", {
      x: -30,
      y: 40,
      width: 20,
      height: 20,
    });
    const source = mockItem(
      `source-${wrap}`,
      { x: -40, y: 30, width: 30, height: 40 },
      { children: [dragged], container: true },
    );
    const a = mockItem(`a-${wrap}`, {
      x: 0,
      y: 30,
      width: 40,
      height: 40,
    });
    const b = mockItem(`b-${wrap}`, {
      x: 48,
      y: 30,
      width: 40,
      height: 40,
    });
    const c = mockItem(`c-${wrap}`, {
      x: 96,
      y: 30,
      width: 40,
      height: 40,
    });
    const row = mockItem(
      `row-${wrap}`,
      { x: 0, y: 0, width: 136, height: 100 },
      {
        children: [a, b, c],
        container: true,
        direction: "row",
        wrap,
      },
    );
    const session = mockInsertionSession(
      [dragged],
      [mockDragLocation(source, 0)],
      { x: 44, y: 50 },
    );
    return requireInsertionTarget(
      resolveMockInsertionTarget(dragged, row, session),
    );
  };

  const auto = resolve("auto");
  expect(auto.index).toBe(1);
  expect(auto.insertion.gap).toEqual({
    orientation: "vertical",
    x: 44,
    y: 30,
    length: 40,
  });

  const nowrap = resolve("nowrap");
  expect(nowrap.index).toBe(1);
  expect(nowrap.insertion.gap).toEqual({
    orientation: "vertical",
    x: 44,
    y: 0,
    length: 100,
  });
});

test("wrapped-row insertion gaps use the selected visual line's measured band", () => {
  const dragged = mockItem("dragged", {
    x: -30,
    y: 58,
    width: 20,
    height: 20,
  });
  const source = mockItem(
    "source",
    { x: -40, y: 48, width: 30, height: 40 },
    { children: [dragged], container: true },
  );
  const a = mockItem("a", { x: 0, y: 0, width: 60, height: 40 });
  const b = mockItem("b", { x: 80, y: 0, width: 60, height: 40 });
  const c = mockItem("c", { x: 0, y: 48, width: 60, height: 40 });
  const d = mockItem("d", { x: 80, y: 48, width: 60, height: 40 });
  const row = mockItem(
    "row",
    { x: 0, y: 0, width: 160, height: 96 },
    {
      children: [a, b, c, d],
      container: true,
      direction: "row",
      wrap: "auto",
    },
  );
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    { x: 70, y: 68 },
  );

  const target = requireInsertionTarget(
    resolveMockInsertionTarget(dragged, row, session),
  );
  expect(target.index).toBe(3);
  expect(target.insertion.gap).toEqual({
    orientation: "vertical",
    x: 70,
    y: 48,
    length: 40,
  });
  expect(target.insertion.previous?.item).toBe<unknown>(c);
  expect(target.insertion.next?.item).toBe<unknown>(d);
});

/** Two destinations share a main-axis gap at 100 but have different cross-axis sizes. */
function alignmentFixture(
  direction: "column" | "row",
  pointerCross = 90,
  itemCross = 20,
  itemCrossSize = 200,
) {
  const rect = (
    cross: number,
    main: number,
    crossSize: number,
    mainSize: number,
  ) =>
    direction === "column"
      ? { x: cross, y: main, width: crossSize, height: mainSize }
      : { x: main, y: cross, width: mainSize, height: crossSize };
  const dragged = mockItem("dragged", rect(itemCross, 300, itemCrossSize, 20));
  const source = mockItem("source", rect(0, 300, 300, 40), {
    container: true,
    children: [dragged],
    direction,
  });
  const firstItem = mockItem("first-item", rect(0, 100, 200, 20));
  const secondItem = mockItem("second-item", rect(100, 100, 60, 20));
  const first = mockItem("first", rect(0, 100, 200, 20), {
    container: true,
    children: [firstItem],
    direction,
  });
  const second = mockItem("second", rect(100, 100, 60, 20), {
    container: true,
    children: [secondItem],
    direction,
  });
  const root = mockItem("root", rect(0, 0, 300, 400), {
    container: true,
    children: [first, second],
    direction,
  });
  root.callbacks = { getDropPriority: () => DROP_REJECT_PRIORITY };
  const pointer =
    direction === "column"
      ? { x: pointerCross, y: 100 }
      : { x: 100, y: pointerCross };
  const session = mockInsertionSession(
    [dragged],
    [mockDragLocation(source, 0)],
    pointer,
  );
  return { dragged, root, first, second, session };
}

// Literal categories describe CSS positions independently of the implementation.
const anchorCases: Array<{
  anchor: InsertionAnchor;
  column: number;
  row: number;
}> = [
  { anchor: "top-left", column: 0, row: 0 },
  { anchor: "top", column: 1, row: 0 },
  { anchor: "top-right", column: 2, row: 0 },
  { anchor: "left", column: 0, row: 1 },
  { anchor: "center", column: 1, row: 1 },
  { anchor: "right", column: 2, row: 1 },
  { anchor: "bottom-left", column: 0, row: 2 },
  { anchor: "bottom", column: 1, row: 2 },
  { anchor: "bottom-right", column: 2, row: 2 },
];

for (const direction of ["column", "row"] as const) {
  for (const anchorCase of anchorCases) {
    test(`${direction} pointer alignment uses ${anchorCase.anchor} on unequal neighbors`, () => {
      // Neighbor start/center/end coordinates are [0,100,200] and [100,130,160].
      const probes = [
        { pointer: 90, expected: ["second", "first", "second"] },
        { pointer: 40, expected: ["first", "first", "second"] },
      ];
      for (const probe of probes) {
        const { dragged, root, session } = alignmentFixture(
          direction,
          probe.pointer,
        );
        root.config.insertionTargeting = { anchor: anchorCase.anchor };
        const target = requireInsertionTarget(
          resolveMockInsertionTarget(dragged, root, session),
        );
        expect(target.container.itemId).toBe(
          probe.expected[anchorCase[direction]],
        );
        expect(target.index).toBe(0);
        expect(target.insertion.next?.itemId).toBe(
          `${target.container.itemId}-item`,
        );
        expect(
          direction === "column"
            ? target.insertion.gap.y
            : target.insertion.gap.x,
        ).toBe(100);
      }
    });

    test(`${direction} item alignment uses ${anchorCase.anchor} on both boxes`, () => {
      // Item anchors are [20,120,220] and [40,90,140], with the pointer fixed at 90.
      const probes = [
        { start: 20, size: 200, expected: ["first", "second", "first"] },
        { start: 40, size: 100, expected: ["first", "first", "second"] },
      ];
      for (const probe of probes) {
        const { dragged, root, session } = alignmentFixture(
          direction,
          90,
          probe.start,
          probe.size,
        );
        root.config.insertionTargeting = {
          reference: "item",
          anchor: anchorCase.anchor,
        };
        const target = requireInsertionTarget(
          resolveMockInsertionTarget(dragged, root, session),
        );
        expect(target.container.itemId).toBe(
          probe.expected[anchorCase[direction]],
        );
        expect(target.index).toBe(0);
        expect(
          direction === "column"
            ? target.insertion.gap.y
            : target.insertion.gap.x,
        ).toBe(100);
      }
    });
  }

  test(`${direction} defaults to pointer alignment independent of the grab offset`, () => {
    const { dragged, root, session } = alignmentFixture(direction);
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("second");
    dragged.dragPositionX = -500;
    dragged.dragPositionY = -500;
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("second");
  });

  test(`${direction} root targeting controls nested destinations and is read on each resolution`, () => {
    const { dragged, root, first, second, session } =
      alignmentFixture(direction);
    first.config.insertionTargeting = second.config.insertionTargeting = {
      reference: "item",
      anchor: "center",
    };
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("second");
    root.config.insertionTargeting = { reference: "pointer", anchor: "center" };
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("first");
    root.config.insertionTargeting = { reference: "item", anchor: "center" };
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("second");
  });

  test(`${direction} an unresolved alignment tie preserves traversal order`, () => {
    const { dragged, root, session } = alignmentFixture(direction, 50);
    expect(
      resolveMockInsertionTarget(dragged, root, session)?.container.itemId,
    ).toBe("first");
  });
}

for (const direction of ["column", "row"] as const) {
  for (const scenario of [
    {
      name: "previous neighbor can supply the closest anchor",
      cross: 0,
      rivalGap: 100,
      expected: "staggered",
    },
    {
      name: "next neighbor can supply the closest anchor",
      cross: 100,
      rivalGap: 100,
      expected: "staggered",
    },
    {
      name: "closer main-axis gap wins despite worse alignment",
      cross: 0,
      rivalGap: 98,
      expected: "rival",
    },
  ]) {
    test(`${direction} ${scenario.name}`, () => {
      const rect = (
        cross: number,
        main: number,
        crossSize = 20,
        mainSize = 10,
      ) =>
        direction === "column"
          ? { x: cross, y: main, width: crossSize, height: mainSize }
          : { x: main, y: cross, width: mainSize, height: crossSize };
      const dragged = mockItem("dragged", rect(0, 300));
      const source = mockItem("source", rect(0, 300, 120, 40), {
        container: true,
        children: [dragged],
        direction,
      });
      const staggered = mockItem("staggered", rect(0, 80, 120, 40), {
        container: true,
        direction,
        wrap: "nowrap",
        children: [
          mockItem("previous", rect(0, 80)),
          mockItem("next", rect(100, 110)),
        ],
      });
      const rival = mockItem(
        "rival",
        rect(60, scenario.rivalGap - 20, 20, 40),
        {
          container: true,
          direction,
          wrap: "nowrap",
          children: [
            mockItem("rival-previous", rect(60, scenario.rivalGap - 20)),
            mockItem("rival-next", rect(60, scenario.rivalGap + 10)),
          ],
        },
      );
      const root = mockItem("root", rect(0, 0, 200, 400), {
        container: true,
        children: [staggered, rival],
        direction,
      });
      root.callbacks = { getDropPriority: () => DROP_REJECT_PRIORITY };
      const pointer =
        direction === "column"
          ? { x: scenario.cross, y: scenario.rivalGap }
          : { x: scenario.rivalGap, y: scenario.cross };
      const session = mockInsertionSession(
        [dragged],
        [mockDragLocation(source, 0)],
        pointer,
      );
      const target = requireInsertionTarget(
        resolveMockInsertionTarget(dragged, root, session),
      );
      expect(target.container.itemId).toBe(scenario.expected);
      expect(target.index).toBe(1);
      expect(
        direction === "column"
          ? target.insertion.gap.y
          : target.insertion.gap.x,
      ).toBe(scenario.rivalGap);
    });
  }
}
