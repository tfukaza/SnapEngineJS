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
    camera.containerElement = engine.containerElement;
    expect(camera.transformStyle).toBe("translate(50%, 50%) scale(0.5)");
    camera.config = { initialOrigin: "top-left" };
    camera.updateViewportBounds({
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
    expect(camera.worldCenter).toEqual({ x: 0, y: 0 });
    camera.worldCenter = { x: 100, y: 50 };
    expect(camera.getCameraFromWorld(100, 50)).toEqual([400, 300]);
    expect(camera.worldCenter).toEqual({ x: 100, y: 50 });
    camera.updateViewportBounds({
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
    camera.containerElement = engine.containerElement;
    camera.updateViewportBounds({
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

test("camera config assignment merges options and immediately clamps position and zoom", () => {
  const environment = createEngineEnvironment();
  try {
    const camera = new Camera(environment.createEngine(), {
      enablePan: false,
      zoomBounds: { min: 0.2, max: 2 },
    });
    camera.worldPosition = { x: 500, y: -500 };
    camera.config = {
      zoomBounds: { min: 0.2, max: 0.5 },
      panBounds: { left: -100, right: 100, top: -50, bottom: 50 },
    };
    expect(camera.config.enablePan).toBe(false);
    expect(camera.zoom).toBe(0.5);
    expect(camera.worldPosition).toEqual({ x: 100, y: -50 });
    expect(camera.getCameraFromWorld(100, -50)).toEqual([0, 0]);
  } finally {
    environment.cleanup();
  }
});
