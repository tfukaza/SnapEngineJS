import { expect, test } from "bun:test";
import { BaseObject, Camera } from "@snap-engine/core";
import { boundsOf } from "@snap-engine/core/geometry";
import { testEnvironment, useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

/** Supplies measured viewport bounds without relying on JSDOM layout. */
function mountCamera() {
  const engine = testEnvironment().createEngine();
  const camera = new Camera(engine, { zoomBounds: { min: 0.1, max: 4 } });
  engine.camera = camera;
  camera.containerElement = engine.containerElement;
  camera.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
  );
  camera.refreshTransform();
  return { engine, camera };
}

test("view snapshots use world units and do not retain mutable camera state", () => {
  const { camera } = mountCamera();
  camera.worldPosition = { x: 100, y: -40 };
  camera.zoom = 2;
  const snapshot = camera.viewSnapshot;
  expect(snapshot).toEqual({
    viewport: { width: 800, height: 400 },
    zoom: 2,
    worldRect: { x: 100, y: -40, width: 400, height: 200 },
  });
  camera.worldPosition = { x: 300, y: 20 };
  expect(snapshot?.worldRect.x).toBe(100);
});

test("absolute zoom retains the top-left, clamps bounds, and publishes one complete view", () => {
  const { engine, camera } = mountCamera();
  camera.worldPosition = { x: 100, y: -40 };
  const observed: Camera["viewSnapshot"][] = [];
  engine.event.camera.viewChanged = () => observed.push(camera.viewSnapshot);
  camera.zoom = 2;
  expect(camera.worldPosition).toEqual({ x: 100, y: -40 });
  expect(observed).toEqual([
    {
      viewport: { width: 800, height: 400 },
      zoom: 2,
      worldRect: { x: 100, y: -40, width: 400, height: 200 },
    },
  ]);
  expect(camera.transformStyle).toContain("2,0,0,0,0,2");
  camera.zoom = 100;
  expect(camera.zoom).toBe(4);
  camera.zoom = 0.01;
  expect(camera.zoom).toBe(0.1);
  camera.config = { enableZoom: false };
  observed.length = 0;
  const before = camera.viewSnapshot;
  camera.zoom = 2;
  expect(camera.viewSnapshot).toEqual(before);
  expect(observed).toEqual([]);
});

test("absolute zoom rejects invalid values atomically and enforces content bounds", () => {
  const { camera } = mountCamera();
  const before = camera.viewSnapshot;
  for (const zoom of [0, -1, NaN, Infinity]) {
    expect(() => {
      camera.zoom = zoom;
    }).toThrow();
    expect(camera.viewSnapshot).toEqual(before);
  }
  camera.config = {
    contentBounds: { left: 0, top: 0, right: 1000, bottom: 600 },
  };
  camera.view = { center: { x: 800, y: 500 }, zoom: 2 };
  camera.zoom = 1;
  expect(camera.worldPosition).toEqual({ x: 200, y: 200 });
});

test("camera callbacks respect owner lifecycle, replacement, null and dispatch removal", () => {
  const { engine, camera } = mountCamera();
  const a = new BaseObject(engine);
  const b = new BaseObject(engine);
  const calls: string[] = [];
  a.event.camera.viewChanged = function (this: BaseObject) {
    expect(this).toBe(a);
    calls.push("a");
    b.event.camera.viewChanged = null;
  };
  b.event.camera.viewChanged = () => calls.push("b");
  engine.event.camera.viewChanged = () => calls.push("engine");
  camera.worldPosition = { x: 1, y: 0 };
  expect(calls).toEqual(["engine"]);
  calls.length = 0;
  a.hydrate();
  b.hydrate();
  camera.worldPosition = { x: 2, y: 0 };
  expect(calls).toEqual(["engine", "a"]);
  calls.length = 0;
  camera.refreshTransform();
  expect(calls).toEqual([]);
  a.dehydrate();
  camera.worldPosition = { x: 3, y: 0 };
  expect(calls).toEqual(["engine"]);
  a.event.camera.viewChanged = () => calls.push("replacement");
  a.hydrate();
  calls.length = 0;
  camera.worldPosition = { x: 4, y: 0 };
  expect(calls).toEqual(["engine", "replacement"]);
});

test("active camera replacement detaches old sources and signals removal", () => {
  const { engine, camera } = mountCamera();
  let calls = 0;
  engine.event.camera.viewChanged = () => calls++;
  const next = new Camera(engine);
  engine.camera = next;
  expect(calls).toBe(1);
  camera.worldPosition = { x: 9, y: 9 };
  expect(calls).toBe(1);
  engine.camera = next;
  expect(calls).toBe(1);
  engine.camera = null;
  expect(calls).toBe(2);
  expect(next.viewSnapshot).toBeNull();
});

test("resize changes visible area, container offset alone does not, and sibling engines are isolated", () => {
  const { engine, camera } = mountCamera();
  const sibling = testEnvironment().createEngine();
  let current = 0;
  let other = 0;
  engine.event.camera.viewChanged = () => current++;
  sibling.event.camera.viewChanged = () => other++;
  camera.updateViewportBounds(
    boundsOf({ x: 60, y: 70, width: 800, height: 400 }),
  );
  camera.refreshTransform();
  expect(current).toBe(0);
  camera.updateViewportBounds(
    boundsOf({ x: 60, y: 70, width: 1000, height: 500 }),
  );
  camera.refreshTransform();
  expect(current).toBe(1);
  expect(camera.viewSnapshot?.worldRect).toEqual({
    x: 0,
    y: 0,
    width: 1000,
    height: 500,
  });
  expect(other).toBe(0);
});

test("dispatch skips deactivated objects and defers new subscribers to the next notification", () => {
  const { engine, camera } = mountCamera();
  const removed = new BaseObject(engine);
  const added = new BaseObject(engine);
  const calls: string[] = [];
  removed.event.camera.viewChanged = () => calls.push("removed");
  added.event.camera.viewChanged = () => calls.push("added");
  removed.hydrate();
  engine.event.camera.viewChanged = () => {
    removed.dehydrate();
    added.hydrate();
  };
  camera.worldPosition = { x: 10, y: 0 };
  expect(calls).toEqual([]);
  camera.worldPosition = { x: 20, y: 0 };
  expect(calls).toEqual(["added"]);
});

test("camera callback failures stop dispatch and leave sibling engines usable", () => {
  const { engine, camera } = mountCamera();
  const sibling = mountCamera();
  const object = new BaseObject(engine);
  object.hydrate();
  let reached = false;
  object.event.camera.viewChanged = () => {
    reached = true;
  };
  const error = new Error("camera observer failed");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "reportError");
  const reported: unknown[] = [];
  Object.defineProperty(globalThis, "reportError", {
    configurable: true,
    value: (value: unknown) => reported.push(value),
  });
  try {
    engine.event.camera.viewChanged = () => {
      throw error;
    };
    camera.worldPosition = { x: 10, y: 10 };
    expect(engine.failure).toEqual({ error, source: "camera.view" });
    expect(reached).toBe(false);
    expect(reported).toEqual([error]);
    let siblingCalls = 0;
    sibling.engine.event.camera.viewChanged = () => siblingCalls++;
    sibling.camera.worldPosition = { x: 20, y: 20 };
    expect(siblingCalls).toBe(1);
    expect(sibling.engine.hydrated).toBe(true);
  } finally {
    if (previous) Object.defineProperty(globalThis, "reportError", previous);
    else Reflect.deleteProperty(globalThis, "reportError");
  }
});

test("assigning a view commits center and zoom together and returns independent values", () => {
  const { engine, camera } = mountCamera();
  const observed: Camera["viewSnapshot"][] = [];
  engine.event.camera.viewChanged = () => observed.push(camera.viewSnapshot);
  const requested = { center: { x: 100, y: 50 }, zoom: 2 };
  camera.view = requested;
  expect(camera.view).toEqual(requested);
  expect(observed).toEqual([
    {
      viewport: { width: 800, height: 400 },
      zoom: 2,
      worldRect: { x: -100, y: -50, width: 400, height: 200 },
    },
  ]);
  requested.center.x = 900;
  const copied = camera.view;
  expect(camera.view.center.x).toBe(100);
  camera.view = { center: { x: 0, y: 0 }, zoom: 1 };
  expect(copied).toEqual({ center: { x: 100, y: 50 }, zoom: 2 });
});

test("view assignment validates the whole request before changing camera state", () => {
  const { camera } = mountCamera();
  const before = camera.viewSnapshot;
  for (const view of [
    { center: { x: NaN, y: 0 }, zoom: 2 },
    { center: { x: 0, y: Infinity }, zoom: 2 },
    { center: { x: 10, y: 20 }, zoom: 0 },
    { center: { x: 10, y: 20 }, zoom: -1 },
    { center: { x: 10, y: 20 }, zoom: Infinity },
  ]) {
    expect(() => {
      camera.view = view;
    }).toThrow();
    expect(camera.viewSnapshot).toEqual(before);
  }
});

test("view assignment respects pan and zoom capabilities independently", () => {
  const { camera } = mountCamera();
  camera.view = { center: { x: 100, y: 50 }, zoom: 2 };
  camera.config = { enableZoom: false };
  camera.view = { center: { x: 300, y: 100 }, zoom: 4 };
  expect(camera.view).toEqual({ center: { x: 300, y: 100 }, zoom: 2 });
  camera.config = { enableZoom: true, enablePan: false };
  camera.view = { center: { x: 900, y: 900 }, zoom: 1 };
  expect(camera.view).toEqual({ center: { x: 300, y: 100 }, zoom: 1 });
  camera.config = { enableZoom: false };
  camera.view = { center: { x: -900, y: -900 }, zoom: 3 };
  expect(camera.view).toEqual({ center: { x: 300, y: 100 }, zoom: 1 });
});

test("view assignment clamps zoom before applying content and pan bounds", () => {
  const { camera } = mountCamera();
  camera.config = {
    zoomBounds: { min: 0.5, max: 2 },
    contentBounds: { left: 0, top: 0, right: 1000, bottom: 600 },
  };
  camera.view = { center: { x: -100, y: -100 }, zoom: 20 };
  expect(camera.view).toEqual({ center: { x: 200, y: 100 }, zoom: 2 });
  camera.view = { center: { x: 2000, y: 2000 }, zoom: 0.01 };
  expect(camera.view).toEqual({ center: { x: 500, y: 300 }, zoom: 0.5 });
  camera.config = {
    contentBounds: null,
    panBounds: { left: -100, right: 300, top: -50, bottom: 200 },
  };
  camera.view = { center: { x: 2000, y: -2000 }, zoom: 2 };
  expect(camera.worldPosition).toEqual({ x: 300, y: -50 });
  expect(camera.view).toEqual({ center: { x: 500, y: 50 }, zoom: 2 });
});
