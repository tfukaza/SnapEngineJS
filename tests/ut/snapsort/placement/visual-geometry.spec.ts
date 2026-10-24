import { expect, test } from "bun:test";
import { Camera } from "@snap-engine/core";
import { readVisualRect } from "../../../../assets/snapsort/src/internal/visual-rect";
import {
  createStateHarness,
  mountItem,
  mountRoot,
  setRect,
} from "../_support/session";

test("visual rectangles are immutable world-space snapshots and cache reads", () => {
  const harness = createStateHarness();
  try {
    const camera = new Camera(harness.engine, {
      enablePan: false,
      zoomBounds: { min: 0.2, max: 4 },
    });
    harness.engine.camera = camera;
    camera.handleScroll(1, 0, 0);
    const root = mountRoot(harness);
    const item = mountItem(harness, root, "item", {
      x: 30,
      y: 45,
      width: 80,
      height: 50,
    });
    let reads = 0;
    const element = item.element!;
    Object.defineProperty(element, "getBoundingClientRect", {
      configurable: true,
      value: () => {
        reads += 1;
        return new DOMRect(30, 45, 80, 50);
      },
    });
    const cache = new Map();

    harness.global.currentStage = "READ_1";
    const first = readVisualRect(item, cache);
    const repeated = readVisualRect(item, cache);
    harness.global.currentStage = "IDLE";

    expect(first).toBe(repeated);
    expect(reads).toBe(1);
    // The zoom-2 camera halves the viewport rect into world units, so a
    // FLIP delta between two such rects is already in CSS pixels.
    expect(first?.coordinateSpace).toBe("world");
    expect([first?.x, first?.y, first?.width, first?.height]).toEqual([
      15, 22.5, 40, 25,
    ]);
    expect(Object.isFrozen(first)).toBe(true);

    setRect(element, { x: 90, y: 100, width: 20, height: 10 });
    expect([first?.x, first?.y, first?.width, first?.height]).toEqual([
      15, 22.5, 40, 25,
    ]);
  } finally {
    harness.cleanup();
  }
});

test("visual rectangle reads reject write stages", () => {
  const harness = createStateHarness();
  try {
    const root = mountRoot(harness);
    const item = mountItem(harness, root, "item");
    harness.global.currentStage = "WRITE_1";
    expect(() => readVisualRect(item)).toThrow("Reading DOM during WRITE_1");
  } finally {
    harness.cleanup();
  }
});
