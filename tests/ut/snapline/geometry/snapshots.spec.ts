import { expect, test } from "bun:test";
import {
  ConnectorState,
  LineState,
  NodeState,
  PlacementController,
  type PlacementSnapshot,
} from "@snap-engine/snapline";
import { useEngineEnvironment } from "../../_support/engine";
import { graphFor, createGraphHarness } from "../_support/graph";

useEngineEnvironment();

test("placement captures geometry inputs independently while retaining application payload identity", () => {
  const { engine } = createGraphHarness();
  const controller = new PlacementController<{ label: string }>(
    graphFor(engine),
    {
      screenToWorld: ({ x, y }) => ({ x: x + 10, y: y + 20 }),
    },
  );
  controller.hydrate();
  const payload = { label: "new node" };
  const size = { width: 80, height: 40 };
  const anchor = { x: 0.25, y: 0.5 };
  const screen = { x: 100, y: 90 };
  controller.begin(payload, size, { anchor, screen });
  const captured = controller.snapshot;
  expect(captured.position).toEqual({ x: 90, y: 90 });
  expect(captured.payload).toBe(payload);
  expect(Object.isFrozen(payload)).toBe(false);

  size.width = 800;
  anchor.x = 1;
  screen.x = 999;
  payload.label = "edited by application";
  expect(captured.size).toEqual({ width: 80, height: 40 });
  expect(captured.anchor).toEqual({ x: 0.25, y: 0.5 });
  expect(captured.screen).toEqual({ x: 100, y: 90 });
  expect(captured.payload?.label).toBe("edited by application");

  controller.update({ x: 200, y: 190 });
  expect(controller.snapshot.position).toEqual({ x: 190, y: 190 });
  expect(captured.position).toEqual({ x: 90, y: 90 });
  expect(controller.snapshot).not.toBe(captured);
  const unchanged = controller.snapshot;
  controller.update({ x: 200, y: 190 });
  expect(controller.snapshot).toBe(unchanged);
});

test("placement snapshots isolate subscribers from engine-owned mutations", () => {
  const { engine } = createGraphHarness();
  const controller = new PlacementController<string>(graphFor(engine), {
    screenToWorld: (screen) => screen,
  });
  controller.hydrate();
  const observations: PlacementSnapshot<string>[] = [];
  const attemptedWrites: boolean[] = [];
  controller.subscribeSnapshot((snapshot) => {
    if (!snapshot.position) return;
    attemptedWrites.push(Reflect.set(snapshot, "active", false));
    attemptedWrites.push(Reflect.set(snapshot.position, "x", 500));
    attemptedWrites.push(Reflect.set(snapshot.size!, "width", 900));
  });
  controller.subscribeSnapshot((snapshot) => observations.push(snapshot));
  controller.begin(
    "node",
    { width: 20, height: 10 },
    {
      anchor: { x: 0, y: 0 },
      screen: { x: 40, y: 30 },
    },
  );
  expect(attemptedWrites).toEqual([false, false, false]);
  expect(observations.at(-1)).toMatchObject({
    active: true,
    position: { x: 40, y: 30 },
    size: { width: 20, height: 10 },
  });
  expect(controller.snapshot.active).toBe(true);
  expect(controller.snapshot.position).toEqual({ x: 40, y: 30 });
});

test("line geometry snapshots own nested anchor values and semantic snapshots preserve live references", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  const source = new ConnectorState(engine, node, {
    id: `port-${engine.createId()}`,
    name: "source",
  });
  source.hydrate();
  const line = new LineState(engine, source, {
    id: `line-${engine.createId()}`,
  });
  line.hydrate();
  const start = { x: 10, y: 20, normal: { x: 1, y: 0 } };
  line.setLineStartAnchor(start);
  line.setLineEndAnchor({ x: 70, y: 90 });
  const geometry = line.geometrySnapshot;
  start.x = -100;
  start.normal.x = -1;
  expect(geometry.start).toEqual({ x: 10, y: 20, normal: { x: 1, y: 0 } });
  expect(Reflect.set(geometry.start.normal!, "x", 99)).toBe(false);
  expect(Reflect.set(geometry.delta, "x", 99)).toBe(false);
  line.setLineEndAnchor({ x: 100, y: 200 });
  expect(geometry.end).toEqual({ x: 70, y: 90 });
  expect(geometry.delta).toEqual({ x: 60, y: 70 });

  const payload = { label: "edge" };
  line.setPayload(payload);
  const snapshot = line.snapshot;
  expect(line.snapshot).toBe(snapshot);
  line.setCandidate({
    connector: source,
    hit: { anchor: { x: 0, y: 0 }, distance: 0 },
  });
  expect(line.snapshot.candidate).toBe(source);
  expect(line.snapshot.payload).toBe(payload);
  expect(snapshot.candidate).toBeNull();
  expect(Object.isFrozen(payload)).toBe(false);
});

test("node authored geometry distinguishes unscaled size from cached measured world bounds", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.setSizeState(80, 40);
  node.worldTransform = { x: 30, y: 50, scaleX: 2, scaleY: 3 };
  node.hydrate();
  const authored = node.authoredGeometrySnapshot;
  const measured = node.worldBoundsSnapshot;
  expect(authored).toEqual({
    position: { x: 30, y: 50 },
    size: { width: 80, height: 40 },
  });
  expect(measured).toMatchObject({ x: 30, y: 50, width: 160, height: 120 });
  expect(Reflect.set(authored.position, "x", 100)).toBe(false);
  expect(Reflect.set(authored.size, "width", 100)).toBe(false);
  node.worldTransform = { x: 100, y: 200 };
  expect(authored.position).toEqual({ x: 30, y: 50 });
  expect(measured).toMatchObject({ x: 30, y: 50, width: 160, height: 120 });
});
