import { expect, test } from "bun:test";
import {
  MinimapController,
  NodeState,
  type MinimapGeometrySnapshot,
} from "@snap-engine/snapline";
import {
  type Engine,
  type PointerDownEventPayload,
  type DragStartEventPayload,
  type DragEventPayload,
  type DragEndEventPayload,
} from "@snap-engine/core";
import {
  drainFrames,
  useEngineEnvironment,
  testEnvironment,
} from "../../_support/engine";
import {
  graphFor,
  createGraphHarness,
  eventPositionAt,
} from "../_support/graph";

useEngineEnvironment();

/** Creates real hydrated mirrors with cached measured-size equivalents. */
function mountedNode(engine: Engine) {
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  const element = document.createElement("div");
  element.getBoundingClientRect = () =>
    new DOMRect(
      node.worldTransform.x,
      node.worldTransform.y,
      node.hitBox.width * node.worldTransform.scaleX,
      node.hitBox.height * node.worldTransform.scaleY,
    );
  engine.containerElement!.appendChild(element);
  node.element = element;
  return node;
}

function setup() {
  const { engine, global } = createGraphHarness();
  const first = mountedNode(engine);
  const second = mountedNode(engine);
  first.setSizeState(100, 100);
  second.setSizeState(100, 100);
  second.worldTransform = { x: 300, y: 100 };
  first.hydrate();
  second.hydrate();
  const map = new MinimapController(graphFor(engine), { padding: 10 });
  map.size = { width: 220, height: 120 };
  const frames: MinimapGeometrySnapshot[] = [];
  map.bindGeometryWriter((geometry) => frames.push(geometry));
  map.hydrate();
  return { engine, global, first, second, map, frames };
}

/** Starts a move through the node's normal gesture callbacks. */
function start(node: NodeState, pointerId: number) {
  const position = eventPositionAt(
    node.worldTransform.x,
    node.worldTransform.y,
  );
  node.handlePointerDown({
    objectId: node.id,
    event: { button: 0, pointerId, target: null },
    position,
  } as PointerDownEventPayload);
  node.onDragStart({ pointerId, start: position } as DragStartEventPayload);
}

/** Finishes a move through the real terminal callback. */
function end(node: NodeState, pointerId: number) {
  node.onDragEnd({
    pointerId,
    end: eventPositionAt(node.worldTransform.x, node.worldTransform.y),
  } as DragEndEventPayload);
}

test("projects measured world bounds and stays idle when nothing changes", async () => {
  const { global, frames, engine } = setup();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes.map((node) => node.rect)).toEqual([
    { x: 10, y: 10, width: 50, height: 50 },
    { x: 160, y: 60, width: 50, height: 50 },
  ]);
  const count = frames.length;
  await testEnvironment().runFrame();
  expect(frames).toHaveLength(count);
  engine.camera!.worldPosition = { x: 20, y: 30 };
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toEqual(frames[count - 1].nodes);
});

test("holds the fit until the last overlapping gesture ends or is removed", async () => {
  const { global, first, second, frames } = setup();
  await drainFrames(global);
  start(first, 1);
  start(second, 2);
  first.onDrag({
    pointerId: 1,
    position: eventPositionAt(-100, 0),
  } as DragEventPayload);
  await drainFrames(global);
  expect(frames.at(-1)?.nodes[0].rect.width).toBe(50);
  expect(frames.at(-1)?.nodes[0].rect.x).toBe(-40);
  end(first, 1);
  await drainFrames(global);
  expect(frames.at(-1)?.nodes[0].rect.width).toBe(50);
  second.dehydrate();
  await Promise.resolve();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toHaveLength(1);
  expect(frames.at(-1)?.nodes[0].rect.width).toBe(100);
});

test("membership observers see completed membership and support independent disposal", async () => {
  const { engine } = createGraphHarness();
  const counts: number[] = [];
  const surviving: number[] = [];
  const stop = engine.query.subscribe(NodeState, (nodes) => {
    expect(nodes.every((node) => node.hydrated)).toBe(true);
    counts.push(nodes.length);
  });
  engine.query.subscribe(NodeState, (nodes) => surviving.push(nodes.length));
  const node = mountedNode(engine);
  node.hydrate();
  node.dehydrate();
  node.hydrate();
  await Promise.resolve();
  expect(counts).toEqual([0, 1]);
  stop();
  stop();
  node.dehydrate();
  await Promise.resolve();
  expect(counts).toEqual([0, 1]);
  expect(surviving).toEqual([0, 1, 0]);
});

test("dehydration stops painting and rehydration rebuilds current geometry", async () => {
  const { global, first, second, map, frames } = setup();
  await drainFrames(global);
  map.dehydrate();
  const count = frames.length;
  second.destroy(false);
  first.worldTransform = { x: 900 };
  first.scheduleTransformAndLines();
  await Promise.resolve();
  await drainFrames(global);
  expect(frames).toHaveLength(count);
  map.hydrate();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toHaveLength(1);
  expect(frames.at(-1)?.nodes[0].rect).toEqual({
    x: 60,
    y: 10,
    width: 100,
    height: 100,
  });
});

test("empty and nondrawable maps produce no viewport and reject invalid dimensions", async () => {
  const { engine, global } = createGraphHarness();
  const map = new MinimapController(graphFor(engine), { padding: 10 });
  const frames: MinimapGeometrySnapshot[] = [];
  map.bindGeometryWriter((geometry) => frames.push(geometry));
  map.hydrate();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toEqual([]);
  expect(frames.at(-1)?.viewport).toBeNull();
  const node = mountedNode(engine);
  node.hydrate();
  map.size = { width: 200, height: 100 };
  await Promise.resolve();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toEqual([]);
  node.setSizeState(100, 100);
  map.size = { width: 20, height: 100 };
  node.scheduleTransformAndLines();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes).toEqual([]);
  expect(() => {
    map.size = { width: Infinity, height: 20 };
  }).toThrow();
  expect(
    () => new MinimapController(graphFor(engine), { padding: -1 }),
  ).toThrow();
});

test("non-square fit uses measured scaled bounds and copies snapshots", async () => {
  const { global, first, second, map, frames } = setup();
  first.setSizeState(50, 100);
  first.worldTransform = { x: -100, y: 0, scaleX: 2 };
  second.worldTransform = { x: 200, y: 0 };
  map.size = { width: 200, height: 100 };
  await drainFrames(global);
  const previous = frames.at(-1)!;
  expect(previous.nodes.map((node) => node.rect)).toEqual([
    { x: 10, y: 27.5, width: 45, height: 45 },
    { x: 145, y: 27.5, width: 45, height: 45 },
  ]);
  first.worldTransform = { x: -200 };
  first.scheduleTransformAndLines();
  await drainFrames(global);
  expect(previous.nodes[0].rect.x).toBe(10);
});

test("viewport projection follows pan and zoom without entering the graph fit", async () => {
  const { Camera } = await import("@snap-engine/core");
  const { boundsOf } = await import("@snap-engine/core/geometry");
  const { engine, global, frames } = setup();
  const camera = new Camera(engine, { zoomBounds: { min: 0.1, max: 4 } });
  engine.camera = camera;
  camera.containerElement = engine.containerElement;
  camera.updateViewportBounds(
    boundsOf({ x: 20, y: 30, width: 200, height: 100 }),
  );
  camera.worldPosition = { x: 0, y: 0 };
  await drainFrames(global);
  expect(frames.at(-1)?.viewport).toEqual({
    x: 10,
    y: 10,
    width: 100,
    height: 50,
  });
  const nodes = frames.at(-1)!.nodes;
  camera.worldPosition = { x: 1000, y: -100 };
  camera.zoom = 2;
  await drainFrames(global);
  expect(frames.at(-1)?.viewport).toEqual({
    x: 510,
    y: -40,
    width: 50,
    height: 25,
  });
  expect(frames.at(-1)?.nodes).toEqual(nodes);
});

test("mounting mid-gesture fits current geometry and resizing reprojects held world bounds", async () => {
  const { engine, global, first, map, frames } = setup();
  await drainFrames(global);
  start(first, 7);
  first.onDrag({
    pointerId: 7,
    position: eventPositionAt(-100, 0),
  } as DragEventPayload);
  const late = new MinimapController(graphFor(engine), { padding: 10 });
  late.size = { width: 220, height: 120 };
  const later: MinimapGeometrySnapshot[] = [];
  late.bindGeometryWriter((geometry) => later.push(geometry));
  late.hydrate();
  await drainFrames(global);
  expect(later.at(-1)?.nodes[0].rect.width).toBe(40);
  map.size = { width: 420, height: 220 };
  first.onDrag({
    pointerId: 7,
    position: eventPositionAt(-200, 0),
  } as DragEventPayload);
  await drainFrames(global);
  expect(frames.at(-1)?.nodes[0].rect).toEqual({
    x: -190,
    y: 10,
    width: 100,
    height: 100,
  });
  expect(later.at(-1)?.nodes[0].rect.width).toBe(40);
  late.destroy(false);
  end(first, 7);
  await drainFrames(global);
  expect(frames.at(-1)?.nodes[0].rect.width).toBeCloseTo(200 / 3);
});

test("interaction observers precede application callbacks and end on cancellation", async () => {
  const { first, global } = setup();
  const firstStates: Array<string | null> = [];
  const otherStates: Array<string | null> = [];
  const stop = first.subscribeGeometryInteraction((node) =>
    firstStates.push(node.geometryInteraction),
  );
  first.subscribeGeometryInteraction((node) =>
    otherStates.push(node.geometryInteraction),
  );
  first.callbacks.onDragStart = () => expect(firstStates).toEqual(["move"]);
  start(first, 10);
  stop();
  stop();
  first.onDragEnd({
    pointerId: 10,
    end: eventPositionAt(0, 0),
    canceled: true,
  } as DragEndEventPayload);
  await drainFrames(global);
  expect(firstStates).toEqual(["move"]);
  expect(otherStates).toEqual(["move", null]);
  first.armResize(
    {
      objectId: first.id,
      event: { button: 0, pointerId: 11 },
      position: eventPositionAt(100, 100),
    } as PointerDownEventPayload,
    "se",
  );
  first.onDragStart({
    pointerId: 11,
    start: eventPositionAt(100, 100),
  } as DragStartEventPayload);
  expect(first.geometryInteraction).toBe("resize");
  first.dehydrate();
  expect(otherStates).toEqual(["move", null, "resize", null]);
});

test("a second touch cancels node movement without leaving the minimap fit frozen", async () => {
  const { pointerEvent, trackPointerCapture } =
    await import("../../core/_support/input");
  const { first, second, global, frames } = setup();
  await drainFrames(global);
  trackPointerCapture([first.element!]);
  const send = (type: string, id: number, x: number) =>
    first.element!.dispatchEvent(
      pointerEvent(testEnvironment().dom.window, `pointer${type}`, {
        pointerId: id,
        pointerType: "touch",
        x,
        y: 0,
        buttons: type === "up" ? 0 : 1,
      }),
    );
  send("down", 1, 0);
  send("move", 1, 30);
  expect(first.geometryInteraction).toBe("move");
  send("down", 2, 30);
  expect(first.geometryInteraction).toBeNull();
  send("up", 1, 30);
  send("up", 2, 30);
  second.dehydrate();
  await Promise.resolve();
  await drainFrames(global);
  expect(frames.at(-1)?.nodes[0].rect.width).toBe(100);
  send("down", 3, 30);
  send("move", 3, 60);
  expect(first.geometryInteraction).toBe("move");
  send("up", 3, 60);
  expect(first.geometryInteraction).toBeNull();
});

test("foreign graph membership and geometry do not redraw or expand this minimap", async () => {
  const { engine, global, map, frames } = setup();
  await drainFrames(global);
  const before = map.geometrySnapshot;
  const paints = frames.length;
  const other = createGraphHarness(engine);
  const foreign = new NodeState(engine, other.graph, {
    id: "foreign",
    initialGeometry: { x: 10000, y: 10000, width: 1000, height: 1000 },
  });
  foreign.element = document.createElement("div");
  engine.containerElement!.appendChild(foreign.element);
  foreign.hydrate();
  foreign.worldTransform = { x: 20000, y: 20000 };
  foreign.scheduleTransformAndLines();
  await drainFrames(global);
  expect(map.geometrySnapshot).toEqual(before);
  expect(frames).toHaveLength(paints);
});
