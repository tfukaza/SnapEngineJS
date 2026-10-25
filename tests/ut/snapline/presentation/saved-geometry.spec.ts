import { expect, test } from "bun:test";
import { LinePresentation } from "../../../../assets/snapline/src/internal/line-presentation";

const record = {
  id: "edge",
  fromConnectorId: "source",
  toConnectorId: "target",
};
const saved = {
  lineId: "edge",
  fromConnectorId: "source",
  toConnectorId: "target",
  start: { x: 10, y: 20 },
  end: { x: 70, y: 90 },
};

test("saved paths require finite anchors and matching canonical endpoints", () => {
  const valid = new LinePresentation({ lines: [record] }, [saved]);
  expect(valid.entries[0].initialGeometry).toEqual({
    start: { x: 10, y: 20 },
    end: { x: 70, y: 90 },
    delta: { x: 60, y: 70 },
  });
  expect(valid.entries[0].mirror).toBeNull();
  valid.setCanonicalGraph({
    lines: [{ ...record, toConnectorId: "replacement" }],
  });
  expect(valid.entries).toEqual([]);
  const invalid = new LinePresentation({ lines: [record] }, [
    { ...saved, end: { x: NaN, y: 90 } },
  ]);
  expect(invalid.entries).toEqual([]);
  valid.setCanonicalGraph({ lines: [] });
  expect(valid.entries).toEqual([]);
});
