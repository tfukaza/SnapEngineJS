import { expect, test } from "bun:test";
import { applyLineConnect, applyLineRemove } from "@snap-engine/snapline";

test("line helpers preserve unaffected records and application fields", () => {
  const first = Object.freeze({
    id: "a",
    fromConnectorId: "out",
    toConnectorId: null,
    title: "keep",
  });
  const second = Object.freeze({
    id: "b",
    fromConnectorId: "out",
    toConnectorId: "old",
    title: "other",
  });
  const third = Object.freeze({
    id: "c",
    fromConnectorId: "out",
    toConnectorId: "spare",
    title: "untouched",
  });
  const original = Object.freeze([first, second, third]);
  const connected = applyLineConnect(original, {
    lineId: "a",
    nextEndpoints: { fromConnectorId: "new-source", toConnectorId: "in" },
    displacedLines: [second],
  });
  expect(connected).toEqual([
    {
      id: "a",
      fromConnectorId: "new-source",
      toConnectorId: "in",
      title: "keep",
    },
    {
      id: "c",
      fromConnectorId: "out",
      toConnectorId: "spare",
      title: "untouched",
    },
  ]);
  expect(connected[0]).not.toBe(first);
  expect(connected[1]).toBe(third);
  expect(original).toEqual([first, second, third]);
  expect(first.toConnectorId).toBeNull();
  expect(first.fromConnectorId).toBe("out");
  const removalInput = Object.freeze(connected);
  const removed = applyLineRemove(removalInput, { lines: [connected[0]] });
  expect(removed).toEqual([third]);
  expect(removed[0]).toBe(third);
  expect(removalInput).toHaveLength(2);
});

test("no-op line changes preserve the collection itself", () => {
  const line = Object.freeze({
    id: "a",
    fromConnectorId: "out",
    toConnectorId: "in",
  });
  const lines = Object.freeze([line]);
  expect(
    applyLineConnect(lines, {
      lineId: "a",
      nextEndpoints: { fromConnectorId: "out", toConnectorId: "in" },
      displacedLines: [],
    }),
  ).toBe(lines);
  expect(applyLineRemove(lines, { lines: [] })).toBe(lines);
});

test("reconnecting a line updates its endpoints without changing its identity or payload", () => {
  const payload = { color: "red" };
  const line = Object.freeze({
    id: "a",
    fromConnectorId: "out",
    toConnectorId: "old",
    payload,
  });
  const lines = Object.freeze([line]);
  const next = applyLineConnect(lines, {
    lineId: "a",
    nextEndpoints: { fromConnectorId: "out", toConnectorId: "new" },
    displacedLines: [],
  });
  expect(next).toEqual([{ ...line, toConnectorId: "new" }]);
  expect(next[0].payload).toBe(payload);
  expect(lines[0].toConnectorId).toBe("old");
});
