import { expect, test } from "bun:test";
import { savedLineSnapshot } from "../../../../assets/snapline/src/line-presentation";

const saved = {
  lineId: "edge",
  fromConnectorId: "source",
  toConnectorId: "target",
  start: { x: 10, y: 20 },
  end: { x: 70, y: 90 },
};

test("saved line geometry projects finite anchors into an independent immutable snapshot", () => {
  const input = {
    ...saved,
    start: { x: 10, y: 20, normal: { x: 1, y: 0 } },
    end: { x: 70, y: 90 },
  };
  const snapshot = savedLineSnapshot(input);
  expect(snapshot).toEqual({
    start: { x: 10, y: 20, normal: { x: 1, y: 0 } },
    end: { x: 70, y: 90 },
    delta: { x: 60, y: 70 },
  });
  input.start.x = 999;
  input.start.normal.x = -1;
  input.end.y = 999;
  expect(snapshot?.start.x).toBe(10);
  expect(snapshot?.start.normal?.x).toBe(1);
  expect(snapshot?.end.y).toBe(90);
  expect(Reflect.set(snapshot!.start, "x", 5)).toBe(false);
  expect(Reflect.set(snapshot!.start.normal!, "x", 5)).toBe(false);
});

for (const invalid of [NaN, Infinity, -Infinity]) {
  test(`saved geometry rejects nonfinite coordinates and normals (${invalid})`, () => {
    expect(
      savedLineSnapshot({ ...saved, end: { x: invalid, y: 90 } }),
    ).toBeNull();
    expect(
      savedLineSnapshot({
        ...saved,
        start: { x: 10, y: 20, normal: { x: 1, y: invalid } },
      }),
    ).toBeNull();
  });
}

test("saved geometry rejects overflow when finite anchors produce a nonfinite delta", () => {
  expect(
    savedLineSnapshot({
      ...saved,
      start: { x: -Number.MAX_VALUE, y: 0 },
      end: { x: Number.MAX_VALUE, y: 0 },
    }),
  ).toBeNull();
});
