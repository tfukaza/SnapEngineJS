import { expect, test } from "bun:test";
import {
  pointerPositionFromScreen,
  type PinchEventPayload,
} from "@snap-engine/core";
import { boundsOf } from "@snap-engine/core/geometry";
import { CameraControl } from "@snap-engine/snapzap";
import { testEnvironment, useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

/** Activates a controller with explicit viewport geometry, without JSDOM layout. */
function setup() {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  const control = new CameraControl(engine, {
    camera: { zoomBounds: { min: 0.5, max: 2 } },
  });
  control.assignDom(document.createElement("div"));
  control.hydrate();
  const camera = control.camera!;
  camera.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
  );
  control.view = { center: { x: 500, y: 160 }, zoom: 1 };
  return { environment, control, camera };
}

/** Creates a native-shaped pointer payload in the controller's current view. */
function pointer(control: CameraControl, x: number, y: number, pointerId = 1) {
  const event = new window.MouseEvent("pointermove", {
    button: 0,
    cancelable: true,
  });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: "mouse" },
  });
  return {
    event: event as PointerEvent,
    position: pointerPositionFromScreen(control.camera, x, y),
    objectId: null,
    button: 0,
    isWithinEngine: true,
    canceled: false,
  };
}

/** Places two contacts around an explicit camera-space midpoint. */
function pinch(
  control: CameraControl,
  x: number,
  y: number,
  distance: number,
): PinchEventPayload {
  const snapshot = {
    distance,
    pointerPositions: [
      pointer(control, 30 + x - distance / 2, 50 + y).position,
      pointer(control, 30 + x + distance / 2, 50 + y).position,
    ],
  };
  return {
    objectId: null,
    gestureId: "pinch",
    start: snapshot,
    current: snapshot,
    handoffTo() {},
  };
}

test.each([1, 20])(
  "zoomBy(%s) preserves its world anchor after clamping zoom",
  (delta) => {
    const { control, camera } = setup();
    control.zoomBy(delta, 200, 100);
    expect(camera.zoom).toBe(2);
    expect(camera.worldPosition).toEqual({ x: 200, y: 10 });
    expect(camera.getWorldFromCamera(200, 100)).toEqual([300, 60]);
  },
);

test("tracked pan uses cumulative screen deltas and restarts after reactivation", () => {
  const { control, camera } = setup();
  control.view = { center: { x: 300, y: 150 }, zoom: 2 };
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, 280, 140));
  expect(camera.worldPosition).toEqual({ x: 60, y: 30 });
  control.onCursorMove(pointer(control, 300, 160));
  expect(camera.worldPosition).toEqual({ x: 50, y: 20 });
  control.dehydrate();
  control.hydrate();
  control.onCursorMove(pointer(control, 400, 300));
  expect(camera.worldPosition).toEqual({ x: 50, y: 20 });
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, 220, 120));
  expect(camera.worldPosition).toEqual({ x: 40, y: 10 });
  control.onCursorUp(pointer(control, 220, 120));
});

test("pinch uses its original world anchor and clamps before computing the view", () => {
  const { control, camera } = setup();
  control.view = { center: { x: 500, y: 250 }, zoom: 1 };
  control.onPinchStart();
  control.onPinch(pinch(control, 200, 100, 100));
  control.onPinch(pinch(control, 240, 120, 1000));
  expect(camera.zoom).toBe(2);
  expect(camera.worldPosition).toEqual({ x: 180, y: 90 });
  expect(camera.getWorldFromCamera(240, 120)).toEqual([300, 150]);
  control.onPinchEnd();
});

test("zoom locks allow pinch translation and pan locks allow anchored pinch zoom", () => {
  const { control, camera } = setup();
  control.config = { ...control.config, zoomLock: true };
  control.onPinchStart();
  control.onPinch(pinch(control, 200, 100, 100));
  control.onPinch(pinch(control, 240, 120, 200));
  expect(camera.zoom).toBe(1);
  expect(camera.worldPosition).toEqual({ x: 60, y: -60 });
  control.onPinchEnd();
  control.config = { ...control.config, zoomLock: false, panLock: true };
  control.onPinchStart();
  control.onPinch(pinch(control, 200, 100, 100));
  control.onPinch(pinch(control, 240, 120, 200));
  expect(camera.zoom).toBe(2);
  expect(camera.getWorldFromCamera(200, 100)).toEqual([260, 40]);
});

test("Core camera capabilities constrain controller gestures independently", () => {
  const { control, camera } = setup();
  camera.config = { enablePan: false };
  const position = camera.worldPosition;
  control.zoomBy(1, 200, 100);
  expect(camera.zoom).toBe(2);
  expect(camera.worldPosition).toEqual(position);
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, 280, 140));
  expect(camera.worldPosition).toEqual(position);
  control.onCursorUp(pointer(control, 280, 140));
  camera.config = { enablePan: true, enableZoom: false };
  control.zoomBy(-1, 200, 100);
  expect(camera.zoom).toBe(2);
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, 280, 140));
  expect(camera.worldCenter).toEqual({ x: 260, y: 40 });
});

test("pinch reactivation captures a fresh world anchor", () => {
  const { control, camera } = setup();
  control.onPinchStart();
  control.onPinch(pinch(control, 200, 100, 100));
  control.dehydrate();
  control.hydrate();
  camera.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
  );
  control.view = { center: { x: 800, y: 400 }, zoom: 1 };
  control.onPinchStart();
  control.onPinch(pinch(control, 100, 50, 100));
  control.onPinch(pinch(control, 100, 50, 200));
  expect(camera.getWorldFromCamera(100, 50)).toEqual([500, 250]);
  expect(camera.zoom).toBe(2);
});

test("disabled capabilities leave fractional view state and notifications untouched", () => {
  const { control, camera } = setup();
  control.setCameraConfig({ zoomBounds: { min: 0.1, max: 2 } });
  control.view = {
    center: { x: 400 / 0.3 + 19.1, y: 200 / 0.3 + 7.1 },
    zoom: 0.3,
  };
  camera.worldPosition = { x: 19.1, y: 7.1 };
  control.paintCamera();
  camera.config = { enableZoom: false };
  const before = camera.viewSnapshot;
  let changes = 0;
  control.engine.event.camera.viewChanged = () => changes++;
  control.zoomBy(1, 123.4, 57.2);
  expect(camera.viewSnapshot).toEqual(before);
  expect(changes).toBe(0);
  camera.config = { enablePan: false };
  control.config = { ...control.config, wheel: { action: "pan" } };
  control.onZoom({
    event: new window.WheelEvent("wheel", { deltaX: 10, deltaY: 20 }),
    objectId: null,
    position: pointer(control, 100, 100).position,
    delta: 20,
  });
  control.onCursorDown(pointer(control, 100, 100));
  control.onCursorMove(pointer(control, 140, 120));
  control.onCursorUp(pointer(control, 140, 120));
  control.onPinchStart();
  control.onPinch(pinch(control, 100, 50, 100));
  control.onPinch(pinch(control, 120, 60, 200));
  expect(camera.viewSnapshot).toEqual(before);
  expect(changes).toBe(0);
});

test("pan and content bounds constrain views reached through pointer dragging", () => {
  const { control, camera } = setup();
  camera.config = { panBounds: { left: 0, top: 0, right: 150, bottom: 100 } };
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, -800, 1100));
  expect(camera.worldPosition).toEqual({ x: 150, y: 0 });
  control.onCursorUp(pointer(control, -800, 1100));
  camera.config = {
    panBounds: { left: null, top: null, right: null, bottom: null },
    contentBounds: { left: 0, top: 0, right: 1000, bottom: 600 },
  };
  control.onCursorDown(pointer(control, 200, 100));
  control.onCursorMove(pointer(control, -800, -900));
  expect(camera.worldPosition).toEqual({ x: 200, y: 200 });
});

test("zoom requested during a read waits to commit camera state and its painted transform", async () => {
  const { environment, control, camera } = setup();
  const before = control.element!.style.transform;
  let readObserved = false;
  control.schedule(
    () => {
      control.zoomBy(1, 200, 100);
      expect(camera.zoom).toBe(1);
      expect(control.element!.style.transform).toBe(before);
      readObserved = true;
    },
    { stage: "READ_1" },
  );
  await environment.runFrame();
  expect(readObserved).toBe(true);
  expect(camera.zoom).toBe(2);
  expect(control.element!.style.transform).toBe(camera.transformStyle);
  expect(control.element!.style.transform).not.toBe(before);
});

test.each([true, false])(
  "zoom before measurement retains centered startup with enablePan=%s",
  (enablePan) => {
    const environment = testEnvironment();
    const engine = environment.createEngine();
    const control = new CameraControl(engine, {
      camera: {
        initialOrigin: "center",
        enablePan,
        zoomBounds: { min: 0.1, max: 2 },
      },
    });
    control.assignDom(document.createElement("div"));
    control.hydrate();
    control.zoomBy(-0.5);
    const camera = control.camera!;
    expect(camera.transformStyle).toBe("translate(50%, 50%) scale(0.5)");
    camera.updateViewportBounds(
      boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
    );
    expect(camera.zoom).toBe(0.5);
    expect(camera.getCameraFromWorld(0, 0)).toEqual([400, 200]);
  },
);
