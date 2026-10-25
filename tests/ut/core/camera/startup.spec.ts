import { expect, test } from "bun:test";
import { Camera } from "@snap-engine/core";
import { createEngineEnvironment } from "../../_support/engine";

test("center initialization waits for size, respects zoom, and is consumed once", () => {
  const environment = createEngineEnvironment();
  try {
    const engine = environment.createEngine();
    const camera = new Camera(engine, {
      initialOrigin: "center",
      zoomBounds: { min: 0.2, max: 0.5 },
    });
    camera.containerDom = engine.containerElement;
    expect(camera.canvasStyle).toBe("translate(50%, 50%) scale(0.5)");
    camera.setConfig({ initialOrigin: "top-left" });
    camera.updateCameraProperty({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
    });
    expect(camera.getCameraFromWorld(0, 0)).toEqual([400, 300]);
    expect(camera.getCameraCenterPosition()).toEqual({ x: 0, y: 0 });
    camera.setCameraCenterPosition(100, 50);
    expect(camera.getCameraFromWorld(100, 50)).toEqual([400, 300]);
    expect(camera.getCameraCenterPosition()).toEqual({ x: 100, y: 50 });
    camera.updateCameraProperty({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 700,
      width: 1000,
      height: 700,
    });
    expect(camera.getCameraFromWorld(100, 50)).toEqual([400, 300]);
  } finally {
    environment.cleanup();
  }
});

test("startup origin yields to explicit camera bounds", () => {
  const environment = createEngineEnvironment();
  try {
    const engine = environment.createEngine();
    const camera = new Camera(engine, {
      initialOrigin: "center",
      panBounds: { left: -100, top: -50, right: null, bottom: null },
    });
    camera.containerDom = engine.containerElement;
    camera.updateCameraProperty({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
    });
    expect(camera.getCameraFromWorld(0, 0)).toEqual([100, 50]);
  } finally {
    environment.cleanup();
  }
});
