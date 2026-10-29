import { expect, test } from "bun:test";
import { CameraControl } from "@snap-engine/snapzap";
import { boundsOf } from "@snap-engine/core/geometry";
import type {
  CameraConfig,
  CameraViewSnapshot,
  Engine,
} from "@snap-engine/core";
import {
  GraphCameraController,
  GroupState,
  NodeState,
  type GraphCameraConfig,
} from "@snap-engine/snapline";
import {
  drainFrames,
  testEnvironment,
  useEngineEnvironment,
} from "../../_support/engine";
import { graphFor, createGraphHarness } from "../_support/graph";

useEngineEnvironment();

const config: GraphCameraConfig = {
  zoomStep: 0.25,
  fitPadding: 32,
  maxFitZoom: 4,
};

/** Supplies an actual live camera with known measured viewport geometry. */
function setup(
  overrides: Partial<GraphCameraConfig> = {},
  cameraConfig: CameraConfig = {},
) {
  const { engine, global } = createGraphHarness();
  const camera = new CameraControl(engine, {
    camera: { zoomBounds: { min: 0.1, max: 4 }, ...cameraConfig },
  });
  camera.assignDom(document.createElement("div"));
  camera.hydrate();
  camera.camera!.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
  );
  camera.view = { center: { x: 400, y: 200 }, zoom: 1 };
  const controller = new GraphCameraController(
    graphFor(camera.engine),
    camera,
    {
      ...config,
      ...overrides,
    },
  );
  controller.hydrate();
  return { engine, global, camera, controller };
}

/** Creates a hydrated node whose world box is explicit rather than JSDOM-measured. */
function node(
  engine: Engine,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const value = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  value.assignDom(document.createElement("div"));
  value.setSizeState(width, height);
  value.worldTransform = { x, y };
  value.hydrate();
  return value;
}

/** Settles immediate commands through the real engine frame queues. */
async function immediate<T>(action: Promise<T>) {
  await Promise.resolve();
  await drainFrames(testEnvironment().global);
  return await action;
}

test("fits current graph bounds with screen-space padding and centered geometry", async () => {
  const { engine, camera, controller } = setup();
  node(engine, -100, -50, 100, 100);
  node(engine, 200, 50, 100, 100);
  const result = await immediate(controller.fit());
  expect(result).toMatchObject({ action: "fit", status: "completed" });
  expect(camera.view!.zoom).toBeCloseTo(1.68, 8);
  expect(camera.view!.center).toEqual({ x: 100, y: 50 });
  expect(camera.camera!.viewSnapshot!.worldRect.width).toBeCloseTo(
    800 / 1.68,
    8,
  );
  expect(camera.camera!.viewSnapshot!.worldRect.x).toBeCloseTo(
    100 - 400 / 1.68,
    8,
  );
});

test("queued fitting uses moved, resized, scaled live geometry and ignores other engines", async () => {
  const { engine, camera, controller } = setup();
  const first = node(engine, 0, 0, 100, 100);
  const second = node(engine, 200, 0, 100, 100);
  node(createGraphHarness().engine, 100000, 0, 1000, 1000);
  const action = controller.fit();
  first.worldTransform = { x: -200, y: -50, scaleX: 2 };
  first.setSizeState(50, 100);
  second.worldTransform = { x: 200, y: 50 };
  second.setSizeState(200, 100);
  first.scheduleTransformAndLines();
  second.scheduleTransformAndLines();
  expect((await immediate(action)).status).toBe("completed");
  expect(camera.view!.center).toEqual({ x: 100, y: 50 });
  expect(camera.view!.zoom).toBeCloseTo(736 / 600, 8);
});

test("fit selection has its own target and empty selection leaves the view unchanged", async () => {
  const { engine, camera, controller } = setup();
  const chosen = node(engine, 100, 50, 100, 100);
  node(engine, 10000, 10000, 100, 100);
  const before = camera.view;
  expect((await immediate(controller.fitSelection())).status).toBe("skipped");
  expect(camera.view).toEqual(before);
  chosen.setSelected(true);
  expect((await immediate(controller.fitSelection())).status).toBe("completed");
  expect(camera.view!.center).toEqual({ x: 150, y: 100 });
  expect(camera.view!.zoom).toBeCloseTo(3.36, 8);
});

test("selected groups include descendants extending beyond their box without duplicate targets", async () => {
  const { engine, camera, controller } = setup();
  const group = new GroupState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  group.assignDom(document.createElement("div"));
  group.setSizeState(200, 200);
  group.hydrate();
  const child = node(engine, 150, 25, 100, 100);
  group.refreshMembership(true);
  expect(group.descendants.has(child)).toBe(true);
  group.setSelected(true);
  child.setSelected(true);
  expect((await immediate(controller.fitSelection())).status).toBe("completed");
  expect(camera.view!.center).toEqual({ x: 125, y: 100 });
  expect(camera.view!.zoom).toBeCloseTo(1.68, 8);
});

test("fit policy can choose live nodes but detached and foreign outputs are ignored", async () => {
  const { engine, camera, controller } = setup();
  const first = node(engine, -1000, 0, 100, 100);
  const second = node(engine, 200, 50, 100, 100);
  const detached = node(engine, 10000, 0, 100, 100);
  detached.dehydrate();
  const foreign = node(createGraphHarness().engine, 20000, 0, 100, 100);
  const targets: NodeState[][] = [];
  controller.callbacks.resolveFitNodes = ({ nodes }) => {
    targets.push([...nodes]);
    return [second, second, detached, foreign];
  };
  expect((await immediate(controller.fit())).status).toBe("completed");
  expect(targets).toEqual([[first, second]]);
  expect(camera.view!.center).toEqual({ x: 250, y: 100 });
  expect(camera.view!.zoom).toBeCloseTo(3.36, 8);
  controller.callbacks.resolveFitNodes = () => [];
  const before = camera.view;
  expect((await immediate(controller.fit())).status).toBe("skipped");
  expect(camera.view).toEqual(before);
});

test("fit ignores nondrawable geometry and skips an unusable padded viewport", async () => {
  const { engine, camera, controller } = setup();
  node(engine, 0, 0, 0, 100);
  node(engine, 100, 0, 100, 0);
  const before = camera.view;
  expect((await immediate(controller.fit())).status).toBe("skipped");
  node(engine, 100, 50, 100, 100);
  controller.config = { ...config, fitPadding: 200 };
  expect((await immediate(controller.fit())).status).toBe("skipped");
  expect(camera.view).toEqual(before);
});

test("zoom actions retain the world center and obey camera limits and fit zoom cap", async () => {
  const { engine, camera, controller } = setup({ maxFitZoom: 1.5 });
  node(engine, 0, 0, 100, 100);
  expect((await immediate(controller.zoomIn())).status).toBe("completed");
  expect(camera.view).toEqual({ center: { x: 400, y: 200 }, zoom: 1.25 });
  await immediate(controller.zoomOut());
  expect(camera.view!.zoom).toBe(1);
  await immediate(controller.zoomTo(100));
  expect(camera.view!.zoom).toBe(4);
  expect(controller.snapshot.canZoomIn).toBe(false);
  await immediate(controller.zoomTo(0.01));
  expect(camera.view!.zoom).toBeCloseTo(0.1, 12);
  expect(controller.snapshot.canZoomOut).toBe(false);
  await immediate(controller.fit());
  expect(camera.view!.zoom).toBe(1.5);
});

test("fit uses constrained camera position when perfect centering exceeds pan bounds", async () => {
  const { engine, camera, controller } = setup(
    {},
    {
      panBounds: { left: 0, right: 100, top: 0, bottom: 100 },
    },
  );
  node(engine, 2000, -1000, 100, 100);
  expect((await immediate(controller.fit())).status).toBe("completed");
  expect(camera.camera!.worldPosition).toEqual({ x: 100, y: 0 });
});

test("camera capability locks disable fitting while a pan-only lock still allows zoom", async () => {
  const { engine, camera, controller, global } = setup();
  node(engine, 0, 0, 100, 100);
  camera.config = { ...camera.config, panLock: true };
  await drainFrames(global);
  const before = camera.view;
  expect((await immediate(controller.fit())).status).toBe("skipped");
  expect((await immediate(controller.fitSelection())).status).toBe("skipped");
  expect((await immediate(controller.zoomIn())).status).toBe("completed");
  expect(camera.view!.center).toEqual(before!.center);
  camera.config = { ...camera.config, panLock: false, zoomLock: true };
  const locked = camera.view;
  expect((await immediate(controller.zoomIn())).status).toBe("skipped");
  expect((await immediate(controller.fit())).status).toBe("skipped");
  expect(camera.view).toEqual(locked);
  camera.config = { ...camera.config, zoomLock: false };
  camera.setCameraConfig({ enableZoom: false });
  expect((await immediate(controller.zoomTo(2))).status).toBe("skipped");
});

test("configuration assignments refresh action availability even when the visible view is unchanged", async () => {
  const { engine, camera, controller, global } = setup();
  const selected = node(engine, 0, 0, 100, 100);
  selected.setSelected(true);
  await drainFrames(global);
  const before = camera.view;
  expect(controller.snapshot).toMatchObject({
    ready: true,
    canZoomIn: true,
    canZoomOut: true,
    canFit: true,
    canFitSelection: true,
  });
  camera.config = { ...camera.config, zoomLock: true };
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    ready: true,
    canZoomIn: false,
    canZoomOut: false,
    canFit: false,
    canFitSelection: false,
  });
  expect(camera.view).toEqual(before);
  camera.config = { ...camera.config, zoomLock: false, panLock: true };
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    canZoomIn: true,
    canZoomOut: true,
    canFit: false,
    canFitSelection: false,
  });
  camera.config = { ...camera.config, panLock: false };
  camera.camera!.config = { enableZoom: false };
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    canZoomIn: false,
    canZoomOut: false,
    canFit: false,
    canFitSelection: false,
  });
  camera.camera!.config = { enableZoom: true, enablePan: false };
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    canZoomIn: true,
    canZoomOut: true,
    canFit: false,
    canFitSelection: false,
  });
  camera.camera!.config = { enablePan: true, zoomBounds: { min: 1, max: 1 } };
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    canZoomIn: false,
    canZoomOut: false,
    canFit: true,
    canFitSelection: true,
  });
  expect(camera.view).toEqual(before);
  camera.camera!.config = { zoomBounds: { min: 0.1, max: 4 } };
  await drainFrames(global);
  expect(controller.snapshot.canZoomIn).toBe(true);
  expect(controller.snapshot.canZoomOut).toBe(true);
});

test("camera configuration subscriptions dispose independently and settle interrupted motion", async () => {
  const { camera, controller, global } = setup();
  let coreCalls = 0;
  let controlCalls = 0;
  let survivingCalls = 0;
  const stopCore = camera.camera!.subscribeConfig(() => coreCalls++);
  const stopControl = camera.subscribeConfig(() => controlCalls++);
  camera.subscribeConfig(() => survivingCalls++);
  camera.camera!.config = { enablePan: false };
  camera.config = { ...camera.config, panLock: true };
  expect([coreCalls, controlCalls, survivingCalls]).toEqual([1, 1, 1]);
  stopCore();
  stopControl();
  stopControl();
  camera.camera!.config = { enablePan: true };
  camera.config = { ...camera.config, panLock: false };
  expect([coreCalls, controlCalls, survivingCalls]).toEqual([1, 1, 2]);
  await drainFrames(global);
  const action = controller.zoomTo(2, { animation: { duration: 500 } });
  await testEnvironment().runFrame(100);
  camera.config = { ...camera.config, zoomLock: true };
  expect((await action).status).toBe("cancelled");
  await drainFrames(global);
  controller.dehydrate();
  camera.config = { ...camera.config, zoomLock: false };
  await drainFrames(global);
  expect(controller.snapshot.ready).toBe(false);
  controller.hydrate();
  await drainFrames(global);
  expect(controller.snapshot.canZoomIn).toBe(true);
  expect((await immediate(controller.zoomTo(2))).status).toBe("completed");
});

test("equivalent configuration objects preserve an accepted animation", async () => {
  const { camera, controller } = setup();
  let coreChanges = 0;
  let controlChanges = 0;
  camera.camera!.subscribeConfig(() => coreChanges++);
  camera.subscribeConfig(() => controlChanges++);
  const action = controller.zoomTo(3, { animation: { duration: 500 } });
  await testEnvironment().runFrame(0);
  await testEnvironment().runFrame(100);
  camera.config = {
    ...camera.config,
    pointer: { panButton: "left" },
    wheel: {
      action: "zoom",
      zoomModifier: "none",
      zoomSensitivity: 1,
      panSensitivity: 1,
      pinchZoomGain: 10,
    },
    edgePan: { enabled: false, edgeDistance: 64, maxSpeed: 720 },
  };
  camera.setCameraConfig({
    ...camera.camera!.config,
    zoomBounds: { max: 4, min: 0.1 },
  });
  expect([coreChanges, controlChanges]).toEqual([0, 0]);
  expect(controller.snapshot.animating).toBe(true);
  await testEnvironment().runFrame(700);
  expect((await action).status).toBe("completed");
  expect(camera.view!.zoom).toBe(3);
});

test("explicitly omitted zoom bounds use the camera's supported default limits", async () => {
  const { engine, camera, controller, global } = setup(
    {},
    { zoomBounds: undefined },
  );
  node(engine, 100, 100, 100, 100);
  await drainFrames(global);
  expect(engine.failure).toBeNull();
  expect(controller.snapshot.canZoomIn).toBe(false);
  expect(controller.snapshot.canZoomOut).toBe(true);
  expect((await immediate(controller.zoomIn())).status).toBe("skipped");
  expect((await immediate(controller.zoomOut())).status).toBe("completed");
  expect(camera.view!.zoom).toBe(0.75);
  expect((await immediate(controller.zoomTo(0.01))).status).toBe("completed");
  expect(camera.view!.zoom).toBe(0.2);
  expect(controller.snapshot.canZoomOut).toBe(false);
  expect(engine.failure).toBeNull();
});

test("explicit undefined capabilities agree with Core actions and recover when enabled", async () => {
  const { engine, camera, controller, global } = setup(
    {},
    { enableZoom: undefined },
  );
  const selected = node(engine, 100, 50, 100, 100);
  selected.setSelected(true);
  await drainFrames(global);
  const before = camera.view;
  expect(controller.snapshot).toMatchObject({
    canZoomIn: false,
    canZoomOut: false,
    canFit: false,
    canFitSelection: false,
  });
  expect((await immediate(controller.zoomIn())).status).toBe("skipped");
  expect((await immediate(controller.fit())).status).toBe("skipped");
  expect(camera.view).toEqual(before);
  camera.setCameraConfig({ enableZoom: true, enablePan: undefined });
  await drainFrames(global);
  expect(controller.snapshot).toMatchObject({
    canZoomIn: true,
    canZoomOut: true,
    canFit: false,
    canFitSelection: false,
  });
  expect((await immediate(controller.zoomIn())).status).toBe("completed");
  expect(camera.view!.zoom).toBe(1.25);
  expect(camera.view!.center).toEqual(before!.center);
  expect((await immediate(controller.fitSelection())).status).toBe("skipped");
  camera.setCameraConfig({ enablePan: true });
  await drainFrames(global);
  expect(controller.snapshot.canFitSelection).toBe(true);
  expect((await immediate(controller.fitSelection())).status).toBe("completed");
  expect(engine.failure).toBeNull();
});

test("invalid numeric configuration and zoom requests cannot mutate the view", async () => {
  const { camera, controller } = setup();
  const before = camera.view;
  for (const invalid of [
    { zoomStep: 0 },
    { zoomStep: Infinity },
    { fitPadding: -1 },
    { maxFitZoom: 0 },
    { animation: { duration: -1 } },
  ]) {
    expect(
      () =>
        new GraphCameraController(graphFor(camera.engine), camera, {
          ...config,
          ...invalid,
        }),
    ).toThrow();
  }
  for (const zoom of [NaN, Infinity, 0, -1]) {
    let rejected = false;
    try {
      const result = await immediate(controller.zoomTo(zoom));
      rejected = result.status === "skipped";
    } catch {
      rejected = true;
    }
    expect(rejected).toBe(true);
    expect(camera.view).toEqual(before);
  }
});

test("smooth zoom produces intermediate geometry and one terminal action event", async () => {
  const ended: string[] = [];
  const started: string[] = [];
  const { camera, controller } = setup({
    callbacks: {
      onActionStart: ({ action }) => started.push(action),
      onActionEnd: ({ status }) => ended.push(status),
    },
  });
  const action = controller.zoomTo(2, {
    animation: { duration: 250, easing: (progress) => progress },
  });
  await testEnvironment().runFrame(0);
  await testEnvironment().runFrame(10);
  await testEnvironment().runFrame(135);
  expect(camera.view!.zoom).toBeGreaterThan(1);
  expect(camera.view!.zoom).toBeLessThan(2);
  expect(controller.snapshot.animating).toBe(true);
  expect(ended).toEqual([]);
  await testEnvironment().runFrame(400);
  expect((await action).status).toBe("completed");
  expect(camera.view!.zoom).toBe(2);
  expect(started).toEqual(["zoomTo"]);
  expect(ended).toEqual(["completed"]);
  expect(controller.snapshot.animating).toBe(false);
});

test("skipped fits and policy vetoes leave an accepted transition running", async () => {
  const { camera, controller } = setup();
  const action = controller.zoomTo(2, { animation: { duration: 250 } });
  await testEnvironment().runFrame(0);
  await testEnvironment().runFrame(50);
  expect((await immediate(controller.fitSelection())).status).toBe("skipped");
  controller.callbacks.canStart = () => false;
  expect((await immediate(controller.zoomOut())).status).toBe("skipped");
  expect(controller.snapshot.animating).toBe(true);
  controller.callbacks.canStart = undefined;
  await testEnvironment().runFrame(500);
  expect((await action).status).toBe("completed");
  expect(camera.view!.zoom).toBe(2);
});

test("replacement and cancellation preserve the current view and complete each promise once", async () => {
  const ended: string[] = [];
  const { camera, controller } = setup({
    callbacks: {
      onActionEnd: ({ action, status }) => ended.push(`${action}:${status}`),
    },
  });
  const first = controller.zoomTo(3, { animation: { duration: 500 } });
  await testEnvironment().runFrame(0);
  await testEnvironment().runFrame(100);
  const second = controller.zoomTo(0.5, { animation: { duration: 250 } });
  await testEnvironment().runFrame(110);
  expect((await first).status).toBe("cancelled");
  const current = camera.view;
  expect(controller.cancel()).toBe(true);
  expect(controller.cancel()).toBe(false);
  expect((await second).status).toBe("cancelled");
  await testEnvironment().runFrame(1000);
  expect(camera.view).toEqual(current);
  expect(ended).toEqual(["zoomTo:cancelled", "zoomTo:cancelled"]);
  expect((await immediate(controller.zoomTo(2))).status).toBe("completed");
});

test("external view changes and viewport resizing interrupt smooth actions without later writes", async () => {
  const { camera, controller } = setup();
  const action = controller.zoomTo(3, { animation: { duration: 500 } });
  await testEnvironment().runFrame(0);
  await testEnvironment().runFrame(100);
  camera.view = { center: { x: 50, y: 75 }, zoom: 1.5 };
  const external = camera.view;
  expect((await action).status).toBe("cancelled");
  await testEnvironment().runFrame(1000);
  expect(camera.view).toEqual(external);
  const resized = controller.zoomTo(2, { animation: { duration: 500 } });
  await testEnvironment().runFrame(1100);
  camera.camera!.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 1000, height: 500 }),
  );
  camera.camera!.refreshTransform();
  expect((await resized).status).toBe("cancelled");
});

test("view subscriptions copy snapshots while boolean state stays stable during interior animation frames", async () => {
  const { camera, controller } = setup();
  const states: (typeof controller.snapshot)[] = [];
  const views: (CameraViewSnapshot | null)[] = [];
  const stopState = controller.subscribeSnapshot((state) => states.push(state));
  const stopView = controller.subscribeView((view) => views.push(view));
  await drainFrames(testEnvironment().global);
  const initial = views.at(-1)!;
  expect(initial.zoom).toBe(1);
  const action = controller.zoomTo(2, { animation: { duration: 500 } });
  await testEnvironment().runFrame(100);
  await testEnvironment().runFrame(110);
  const count = states.length;
  await testEnvironment().runFrame(150);
  await testEnvironment().runFrame(200);
  expect(states).toHaveLength(count);
  expect(views.at(-1)!.zoom).toBeGreaterThan(1);
  expect(views.at(-1)!.zoom).toBeLessThan(2);
  expect(initial.zoom).toBe(1);
  expect(initial.worldRect.width).toBe(800);
  expect(controller.viewSnapshot).toEqual(camera.camera!.viewSnapshot);
  stopState();
  stopView();
  const stoppedCount = views.length;
  await testEnvironment().runFrame(800);
  expect((await action).status).toBe("completed");
  expect(views).toHaveLength(stoppedCount);
});

test("a command started inside onActionStart supersedes its caller safely", async () => {
  const { camera, controller } = setup();
  let replacement: ReturnType<GraphCameraController["zoomTo"]> | undefined;
  controller.callbacks.onActionStart = ({ action }) => {
    if (action === "zoomIn") replacement = controller.zoomTo(3);
  };
  const original = controller.zoomIn({ animation: { duration: 500 } });
  await drainFrames(testEnvironment().global);
  expect((await original).status).toBe("cancelled");
  expect((await replacement!).status).toBe("completed");
  expect(camera.view!.zoom).toBe(3);
  expect(controller.snapshot.animating).toBe(false);
});

test("onActionEnd may queue another command without the finished action clearing it", async () => {
  const { camera, controller } = setup();
  let replacement: ReturnType<GraphCameraController["zoomTo"]> | undefined;
  const outcomes: string[] = [];
  controller.callbacks.onActionEnd = ({ action, status }) => {
    outcomes.push(`${action}:${status}`);
    if (action === "zoomIn") replacement = controller.zoomTo(3);
  };
  const original = controller.zoomIn();
  await drainFrames(testEnvironment().global);
  expect((await original).status).toBe("completed");
  expect((await replacement!).status).toBe("completed");
  expect(camera.view!.zoom).toBe(3);
  expect(outcomes).toEqual(["zoomIn:completed", "zoomTo:completed"]);
});

for (const response of ["cancel", "dehydrate"] as const) {
  test(`state observers may ${response} a new animation without retaining frame work`, async () => {
    const { camera, controller } = setup();
    const callbacksBefore = Object.values(
      camera.engine.frameController.callbacks,
    ).filter(Boolean).length;
    const before = camera.view;
    const stop = controller.subscribeSnapshot((state) => {
      if (!state.animating) return;
      if (response === "cancel") controller.cancel();
      else controller.dehydrate();
    });
    const action = controller.zoomTo(3, { animation: { duration: 500 } });
    await testEnvironment().runFrame(0);
    expect((await action).status).toBe("cancelled");
    expect(
      Object.values(camera.engine.frameController.callbacks).filter(Boolean),
    ).toHaveLength(callbacksBefore);
    await testEnvironment().runFrame(1000);
    expect(camera.view).toEqual(before);
    stop();
    if (!controller.hydrated) controller.hydrate();
    expect((await immediate(controller.zoomTo(2))).status).toBe("completed");
    expect(camera.view!.zoom).toBe(2);
  });
}

test("deactivation inside a policy hook settles the pending request and permits later recovery", async () => {
  const { camera, controller } = setup();
  const before = camera.view;
  controller.callbacks.canStart = () => {
    controller.dehydrate();
    return true;
  };
  const pending = controller.zoomTo(2);
  await drainFrames(testEnvironment().global);
  expect((await pending).status).toBe("cancelled");
  expect(camera.view).toEqual(before);
  expect(controller.snapshot.ready).toBe(false);
  controller.callbacks.canStart = undefined;
  controller.hydrate();
  expect((await immediate(controller.zoomTo(2))).status).toBe("completed");
  expect(camera.view!.zoom).toBe(2);
});

test("fit policies may deactivate the camera without leaving unresolved work", async () => {
  const { engine, camera, controller } = setup();
  node(engine, 100, 50, 100, 100);
  controller.callbacks.resolveFitNodes = ({ nodes }) => {
    camera.dehydrate();
    return nodes;
  };
  const pending = controller.fit();
  await drainFrames(testEnvironment().global);
  expect((await pending).status).toBe("cancelled");
  expect(controller.snapshot.ready).toBe(false);
});

test("zero-duration and reduced-motion actions immediately use the final view", async () => {
  const currentWindow = window;
  const original = Object.getOwnPropertyDescriptor(currentWindow, "matchMedia");
  Object.defineProperty(currentWindow, "matchMedia", {
    configurable: true,
    value: () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  try {
    const { camera, controller } = setup();
    expect(
      (await immediate(controller.zoomTo(2, { animation: { duration: 0 } })))
        .status,
    ).toBe("completed");
    expect(camera.view!.zoom).toBe(2);
    expect(
      (await immediate(controller.zoomTo(3, { animation: true }))).status,
    ).toBe("completed");
    expect(camera.view!.zoom).toBe(3);
    expect(controller.snapshot.animating).toBe(false);
  } finally {
    if (original) Object.defineProperty(currentWindow, "matchMedia", original);
    else Reflect.deleteProperty(currentWindow, "matchMedia");
  }
});

test("enabling reduced motion during a transition completes it and releases preference listeners", async () => {
  const currentWindow = window;
  const original = Object.getOwnPropertyDescriptor(currentWindow, "matchMedia");
  const listeners = new Set<() => void>();
  let reduced = false;
  Object.defineProperty(currentWindow, "matchMedia", {
    configurable: true,
    value: () => ({
      get matches() {
        return reduced;
      },
      addEventListener(_type: string, listener: () => void) {
        listeners.add(listener);
      },
      removeEventListener(_type: string, listener: () => void) {
        listeners.delete(listener);
      },
    }),
  });
  try {
    const { camera, controller } = setup();
    const action = controller.zoomTo(3, { animation: { duration: 500 } });
    await testEnvironment().runFrame(0);
    await testEnvironment().runFrame(100);
    expect(controller.snapshot.animating).toBe(true);
    reduced = true;
    for (const listener of listeners) listener();
    await drainFrames(testEnvironment().global);
    expect((await action).status).toBe("completed");
    expect(camera.view!.zoom).toBe(3);
    expect(controller.snapshot.animating).toBe(false);
    controller.dehydrate();
    expect(listeners.size).toBe(0);
    controller.hydrate();
    expect(listeners.size).toBe(1);
    controller.destroy(false);
    expect(listeners.size).toBe(0);
  } finally {
    if (original) Object.defineProperty(currentWindow, "matchMedia", original);
    else Reflect.deleteProperty(currentWindow, "matchMedia");
  }
});

test("camera deactivation settles outstanding work and reactivation supports another action", async () => {
  const { camera, controller } = setup();
  const action = controller.zoomTo(3, { animation: { duration: 500 } });
  await testEnvironment().runFrame(0);
  camera.dehydrate();
  expect((await action).status).toBe("cancelled");
  expect(controller.hydrated).toBe(false);
  expect((await immediate(controller.zoomIn())).status).toBe("skipped");
  camera.hydrate();
  camera.camera!.updateViewportBounds(
    boundsOf({ x: 30, y: 50, width: 800, height: 400 }),
  );
  camera.camera!.refreshTransform();
  controller.hydrate();
  expect((await immediate(controller.zoomTo(2))).status).toBe("completed");
  controller.destroy(false);
  expect(camera.hydrated).toBe(true);
  expect((await immediate(controller.zoomOut())).status).toBe("skipped");
});

test("SnapZap view forwarding honors locks and commits state only in a write phase", async () => {
  const { camera, global } = setup();
  camera.config = { ...camera.config, panLock: true };
  camera.view = { center: { x: 0, y: 0 }, zoom: 2 };
  expect(camera.view).toEqual({ center: { x: 400, y: 200 }, zoom: 2 });
  camera.config = { ...camera.config, panLock: false, zoomLock: true };
  camera.view = { center: { x: 100, y: 50 }, zoom: 3 };
  expect(camera.view).toEqual({ center: { x: 100, y: 50 }, zoom: 2 });
  const before = camera.view;
  camera.schedule(
    () => {
      camera.view = { center: { x: 300, y: 150 }, zoom: 4 };
      expect(camera.view).toEqual(before);
    },
    { stage: "READ_1" },
  );
  await drainFrames(global);
  expect(camera.view).toEqual({ center: { x: 300, y: 150 }, zoom: 2 });
});

test("fit and consumer-selected targets stay within the controller's graph scope", async () => {
  const { engine, camera, controller } = setup();
  const own = node(engine, 0, 0, 100, 100);
  const other = createGraphHarness(engine);
  const foreign = new NodeState(engine, other.graph, {
    id: "foreign",
    initialGeometry: { x: 10000, y: 10000, width: 1000, height: 1000 },
  });
  foreign.element = document.createElement("div");
  foreign.hydrate();
  foreign.setSelected(true);
  expect((await immediate(controller.fitSelection())).status).toBe("skipped");
  expect((await immediate(controller.fit())).status).toBe("completed");
  expect(camera.view!.center).toEqual({ x: 50, y: 50 });
  camera.view = { center: { x: 400, y: 200 }, zoom: 1 };
  controller.callbacks.resolveFitNodes = () => [own, foreign];
  expect((await immediate(controller.fit())).status).toBe("completed");
  expect(camera.view!.center).toEqual({ x: 50, y: 50 });
  expect(camera.view!.zoom).toBeCloseTo(3.36, 8);
});
