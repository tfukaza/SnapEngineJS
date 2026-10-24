import { expect, test } from "bun:test";
import {
  findHoveredItem,
  findPlacementHoveredItem,
} from "../../../../assets/snapsort/src/internal/item-hit-testing";
import { MockItem, mockItem } from "../_support/placement";

test("hover rectangle and circle boundaries remain edge-inclusive", () => {
  const dragged = mockItem("dragged", { x: 30, y: 30, width: 10, height: 10 });
  const target = mockItem("target", { x: 0, y: 0, width: 10, height: 10 });
  const container = mockItem(
    "container",
    { x: 0, y: 0, width: 40, height: 40 },
    { children: [target], container: true },
  );
  const session: MockItem = {
    handle: {},
    itemSet: new Set([dragged]),
    pointer: { x: 10, y: 10 },
  };
  expect(
    findHoveredItem(dragged as never, container as never, session as never),
  ).toBe<unknown>(target);
  session.pointer = { x: 10.001, y: 10 };
  expect(
    findHoveredItem(dragged as never, container as never, session as never),
  ).toBeNull();

  container.callbacks = {
    getItemHitbox: () => ({
      shape: "circle",
      circle: { x: 5, y: 5, radius: 5 },
    }),
  };
  session.pointer = { x: 10, y: 5 };
  expect(
    findHoveredItem(dragged as never, container as never, session as never),
  ).toBe<unknown>(target);
  session.pointer = { x: 10.001, y: 5 };
  expect(
    findHoveredItem(dragged as never, container as never, session as never),
  ).toBeNull();
});

test("hover overlap prefers the smallest area and keeps first-match ties", () => {
  const dragged = mockItem("dragged", { x: 50, y: 50, width: 10, height: 10 });
  const first = mockItem("first", { x: 0, y: 0, width: 20, height: 20 });
  const smaller = mockItem("smaller", { x: 5, y: 5, width: 5, height: 5 });
  const tied = mockItem("tied", { x: 5, y: 5, width: 5, height: 5 });
  const container = mockItem(
    "container",
    { x: 0, y: 0, width: 60, height: 60 },
    { children: [first, smaller, tied], container: true },
  );
  const session = {
    handle: {},
    itemSet: new Set([dragged]),
    pointer: { x: 7, y: 7 },
  };
  expect(
    findHoveredItem(dragged as never, container as never, session as never),
  ).toBe<unknown>(smaller);
});

test("placement hover includes a nested destination through its actual owner", () => {
  const dragged = mockItem("dragged", { x: 50, y: 50, width: 10, height: 10 });
  const destination = mockItem(
    "destination",
    { x: 0, y: 0, width: 30, height: 30 },
    { children: [], container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 60, height: 60 },
    { children: [destination], container: true },
  );
  const hitboxOwners: string[] = [];
  root.callbacks = {
    getItemHitbox: (event: MockItem) => {
      hitboxOwners.push(`${event.container.itemId}:${event.overItemId}`);
      return { shape: "rect", rect: event.defaultRect };
    },
  };
  const session = {
    handle: {},
    itemSet: new Set([dragged]),
    pointer: { x: 15, y: 15 },
  };

  expect(
    findHoveredItem(dragged as never, destination as never, session as never),
  ).toBeNull();
  expect(
    findPlacementHoveredItem(
      dragged as never,
      destination as never,
      session as never,
    ),
  ).toBe<unknown>(destination);
  expect(hitboxOwners).toEqual(["root:destination"]);

  session.itemSet.add(destination);
  expect(
    findPlacementHoveredItem(
      dragged as never,
      destination as never,
      session as never,
    ),
  ).toBeNull();
  session.itemSet.delete(destination);
  destination.isGhost = true;
  expect(
    findPlacementHoveredItem(
      dragged as never,
      destination as never,
      session as never,
    ),
  ).toBeNull();

  destination.isGhost = false;
  session.pointer = { x: 50, y: 50 };
  expect(
    findPlacementHoveredItem(dragged as never, root as never, session as never),
  ).toBeNull();
});

test("placement hover prefers direct children on equal area and smaller self hitboxes", () => {
  const dragged = mockItem("dragged", { x: 50, y: 50, width: 10, height: 10 });
  const child = mockItem("child", { x: 0, y: 0, width: 20, height: 20 });
  const destination = mockItem(
    "destination",
    { x: 0, y: 0, width: 20, height: 20 },
    { children: [child], container: true },
  );
  const root = mockItem(
    "root",
    { x: 0, y: 0, width: 60, height: 60 },
    { children: [destination], container: true },
  );
  const ownerCalls: string[] = [];
  let selfSize = 20;
  destination.callbacks = {
    getItemHitbox: (event: MockItem) => {
      ownerCalls.push(`destination:${event.overItemId}`);
      return { shape: "rect", rect: event.defaultRect };
    },
  };
  root.callbacks = {
    getItemHitbox: (event: MockItem) => {
      ownerCalls.push(`root:${event.overItemId}`);
      return {
        shape: "rect",
        rect: { x: 0, y: 0, width: selfSize, height: selfSize },
      };
    },
  };
  const session = {
    handle: {},
    itemSet: new Set([dragged]),
    pointer: { x: 2, y: 2 },
  };

  expect(
    findPlacementHoveredItem(
      dragged as never,
      destination as never,
      session as never,
    ),
  ).toBe<unknown>(child);
  expect(ownerCalls).toEqual(["destination:child", "root:destination"]);

  ownerCalls.length = 0;
  selfSize = 5;
  expect(
    findPlacementHoveredItem(
      dragged as never,
      destination as never,
      session as never,
    ),
  ).toBe<unknown>(destination);
  expect(ownerCalls).toEqual(["destination:child", "root:destination"]);
});
