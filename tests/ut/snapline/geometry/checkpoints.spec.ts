import { expect, test } from "bun:test";
import { ConnectorState, NodeState } from "@snap-engine/snapline";
import type { PointerDownEventPayload } from "@snap-engine/core";
import {
  drainFrames,
  testEnvironment,
  useEngineEnvironment,
} from "../../_support/engine";
import {
  createGraphHarness,
  mountConnectedPair,
  armGesture,
  startGestureDrag,
  endGestureDrag,
  eventPositionAt,
} from "../_support/graph";

useEngineEnvironment();

/** Mounts a node with explicit authored, unscaled geometry. */
function node(
  harness: ReturnType<typeof createGraphHarness>,
  id: string,
  x: number,
) {
  const value = new NodeState(harness.engine, harness.graph, {
    id,
    initialGeometry: { x, y: 20, width: 80, height: 40 },
  });
  value.element = document.createElement("div");
  harness.engine.containerElement!.appendChild(value.element);
  value.hydrate();
  return value;
}

/** Supplies controlled DOM measurements for a real connector and its graph-owned node. */
function measurePort(
  harness: ReturnType<typeof createGraphHarness>,
  value: NodeState,
  id: string,
  source: boolean,
) {
  const element = value.element!;
  element.style.transform = `translate3d(${value.worldTransform.x}px, 20px, 0px)`;
  element.getBoundingClientRect = () =>
    new DOMRect(value.worldTransform.x, value.worldTransform.y, 80, 40);
  const port = document.createElement("span");
  port.getBoundingClientRect = () =>
    new DOMRect(value.worldTransform.x + 5, value.worldTransform.y + 5, 8, 8);
  element.appendChild(port);
  const connector = new ConnectorState(harness.engine, value, {
    id,
    name: id,
    rules: source ? { maxIncoming: 0 } : { maxOutgoing: 0 },
  });
  connector.bindElement(port);
  connector.hydrate();
  value.scheduleGeometryUpdate();
  return connector;
}

test("geometry checkpoints own their values and exclude application payloads and runtime states", () => {
  const harness = createGraphHarness();
  const first = node(harness, "first", 10);
  const captured = harness.graph.captureGeometry();
  expect(captured.nodes).toEqual([
    { nodeId: "first", geometry: { x: 10, y: 20, width: 80, height: 40 } },
  ]);
  expect(captured.lines).toEqual([]);
  first.worldTransform = { x: 200, y: 300 };
  first.setSizeState(100, 60);
  expect(captured.nodes[0].geometry).toEqual({
    x: 10,
    y: 20,
    width: 80,
    height: 40,
  });
  expect(Reflect.set(captured.nodes[0].geometry, "x", 999)).toBe(false);
  expect(Reflect.set(captured.nodes[0], "nodeId", "other")).toBe(false);
  expect(Reflect.set(captured.nodes, "length", 0)).toBe(false);
  expect(JSON.parse(JSON.stringify(captured))).toEqual(captured);
});

test("capturing a live move returns the geometry before the gesture, then commits once", () => {
  const harness = createGraphHarness();
  const moved = node(harness, "moving", 10);
  const events: unknown[] = [];
  harness.callbacks.onGeometryCommit = (event) => events.push(event);
  const start = eventPositionAt(10, 20);
  moved.handlePointerDown({
    objectId: moved.id,
    position: start,
    event: { button: 0, pointerId: 1, target: null },
  } as PointerDownEventPayload);
  moved.onDragStart({ pointerId: 1, start } as never);
  moved.onDrag({ pointerId: 1, position: eventPositionAt(60, 80) } as never);
  expect(moved.worldTransform).toMatchObject({ x: 60, y: 80 });
  expect(harness.graph.captureGeometry().nodes[0].geometry).toEqual({
    x: 10,
    y: 20,
    width: 80,
    height: 40,
  });
  moved.onDragEnd({ pointerId: 1, end: eventPositionAt(60, 80) } as never);
  expect(harness.graph.captureGeometry().nodes[0].geometry).toEqual({
    x: 60,
    y: 80,
    width: 80,
    height: 40,
  });
  expect(events).toHaveLength(1);
});

test("incomplete connections are excluded and reconnect capture retains committed endpoints", async () => {
  const harness = createGraphHarness();
  const { source, target } = mountConnectedPair(harness.engine);
  for (const [index, connector] of [source, target].entries()) {
    const element = document.createElement("div");
    element.style.transform = `translate3d(${index * 100}px, 0px, 0px)`;
    element.getBoundingClientRect = () => new DOMRect(index * 100, 0, 80, 40);
    const port = document.createElement("span");
    port.getBoundingClientRect = () => new DOMRect(index * 100, 0, 10, 10);
    element.appendChild(port);
    harness.engine.containerElement!.appendChild(element);
    connector.parent.element = element;
    connector.parent.hydrate();
    connector.parent.worldTransform = { x: index * 100, y: 0 };
    connector.bindElement(port);
    connector.hydrate();
    connector.parent.scheduleGeometryUpdate();
  }
  target.updateConfig({
    surfaceStrategies: [
      {
        targetHitTest: ({ position, geometry }) =>
          position.x < 500 ? { anchor: geometry.center, distance: 0 } : null,
        resolveAnchor: ({ geometry }) => geometry.center,
      },
    ],
  });
  await drainFrames(harness.global);
  armGesture(source);
  startGestureDrag(source);
  expect(harness.graph.captureGeometry().lines).toEqual([]);
  endGestureDrag(source, 100);
  const completed = harness.graph.captureGeometry();
  expect(completed.lines).toHaveLength(1);
  const saved = completed.lines[0];
  expect(saved.fromConnectorId).toBe("out-1");
  expect(saved.toConnectorId).toBe("in-1");
  target.armSurfaceGesture(
    {
      position: eventPositionAt(0, 0),
      event: { button: 0, pointerId: 9 },
    } as never,
    null,
  );
  startGestureDrag(source, 9);
  const during = harness.graph.captureGeometry();
  expect(during.lines).toEqual([saved]);
  endGestureDrag(source, 900, 9, true);
  expect(harness.graph.captureGeometry().lines).toEqual([saved]);
});

for (const invalid of [NaN, Infinity, -Infinity, -1]) {
  test(`invalid restore dimensions are rejected before any node changes (${invalid})`, () => {
    const harness = createGraphHarness();
    const first = node(harness, "first", 10);
    const second = node(harness, "second", 100);
    const before = harness.graph.captureGeometry();
    expect(() =>
      harness.graph.restoreGeometry({
        nodes: [
          {
            nodeId: "first",
            geometry: { x: 900, y: 900, width: 70, height: 50 },
          },
          {
            nodeId: "second",
            geometry: { x: 20, y: 30, width: invalid, height: 40 },
          },
        ],
        lines: [],
      }),
    ).toThrow(/finite|nonnegative/i);
    expect(first.worldTransform.x).toBe(10);
    expect(second.worldTransform.x).toBe(100);
    expect(harness.graph.captureGeometry()).toEqual(before);
  });
}

test("unresolved restore identities are rejected without partially applying matching entries", () => {
  const harness = createGraphHarness();
  const existing = node(harness, "existing", 10);
  expect(() =>
    harness.graph.restoreGeometry({
      nodes: [
        { nodeId: "existing", geometry: { x: 999, y: 20 } },
        { nodeId: "missing", geometry: { x: 200, y: 30 } },
      ],
      lines: [],
    }),
  ).toThrow(/unresolved|missing/i);
  expect(existing.worldTransform.x).toBe(10);
});

test("restore applies after the target commit mounts new nodes while retaining unchanged runtime identities", () => {
  const harness = createGraphHarness();
  const existing = node(harness, "existing", 10);
  const originalRuntimeId = existing.id;
  let created: NodeState | undefined;
  const commits: unknown[] = [];
  harness.callbacks.onGeometryCommit = (event) => commits.push(event);
  harness.graph.commit(() => {
    harness.graph.restoreGeometry({
      nodes: [
        {
          nodeId: "existing",
          geometry: { x: 50, y: 60, width: 120, height: 90 },
        },
        { nodeId: "new", geometry: { x: 150, y: 160, width: 80, height: 40 } },
      ],
      lines: [],
    });
    created = node(harness, "new", 0);
  });
  expect(harness.graph.query.get(NodeState, originalRuntimeId)).toBe(existing);
  expect(existing.worldTransform).toMatchObject({ x: 50, y: 60 });
  expect(existing.authoredGeometrySnapshot.size).toEqual({
    width: 120,
    height: 90,
  });
  expect(created?.worldTransform).toMatchObject({ x: 150, y: 160 });
  expect(commits).toEqual([]);
  expect(harness.connections).toEqual([]);
  expect(harness.removals).toEqual([]);
});

test("resize checkpoints stay committed until the grouped geometry notification", () => {
  const harness = createGraphHarness();
  const resized = node(harness, "resized", 10);
  const events: unknown[] = [];
  harness.callbacks.onGeometryCommit = (event) => events.push(event);
  const start = eventPositionAt(90, 60);
  resized.armResize(
    {
      objectId: resized.id,
      position: start,
      event: { button: 0, pointerId: 1, target: null },
    } as never,
    "se",
  );
  resized.onDragStart({ pointerId: 1, start } as never);
  resized.onDrag({ pointerId: 1, position: eventPositionAt(120, 80) } as never);
  expect(resized.authoredGeometrySnapshot.size).toEqual({
    width: 110,
    height: 60,
  });
  expect(harness.graph.captureGeometry().nodes[0].geometry).toEqual({
    x: 10,
    y: 20,
    width: 80,
    height: 40,
  });
  resized.onDragEnd({ pointerId: 1, end: eventPositionAt(120, 80) } as never);
  expect(harness.graph.captureGeometry().nodes[0].geometry).toEqual({
    x: 10,
    y: 20,
    width: 110,
    height: 60,
  });
  expect(events).toHaveLength(1);
});

test("multi-node movement captures and commits the complete selected group once", () => {
  const harness = createGraphHarness();
  const first = node(harness, "first", 10);
  const second = node(harness, "second", 110);
  const outside = node(harness, "outside", 300);
  first.setSelected(true);
  second.setSelected(true);
  const events: Array<readonly NodeState[]> = [];
  harness.callbacks.onGeometryCommit = ({ nodes }) =>
    events.push(nodes.map((entry) => entry.node));
  const start = eventPositionAt(10, 20);
  first.handlePointerDown({
    objectId: first.id,
    position: start,
    event: { button: 0, pointerId: 1, target: null },
  } as never);
  first.onDragStart({ pointerId: 1, start } as never);
  first.onDrag({ pointerId: 1, position: eventPositionAt(60, 80) } as never);
  expect(first.worldTransform).toMatchObject({ x: 60, y: 80 });
  expect(second.worldTransform).toMatchObject({ x: 160, y: 80 });
  expect(
    harness.graph.captureGeometry().nodes.map((entry) => entry.geometry.x),
  ).toEqual([10, 110, 300]);
  first.onDragEnd({ pointerId: 1, end: eventPositionAt(60, 80) } as never);
  expect(events).toEqual([[first, second]]);
  expect(
    harness.graph.captureGeometry().nodes.map((entry) => entry.geometry.x),
  ).toEqual([60, 160, 300]);
  expect(outside.worldTransform).toMatchObject({ x: 300, y: 20 });
});

test("dehydrating a dragged node releases its committed checkpoint before the instance reactivates", () => {
  const harness = createGraphHarness();
  const moved = node(harness, "moving", 10);
  const start = eventPositionAt(10, 20);
  moved.handlePointerDown({
    objectId: moved.id,
    position: start,
    event: { button: 0, pointerId: 1, target: null },
  } as never);
  moved.onDragStart({ pointerId: 1, start } as never);
  moved.onDrag({ pointerId: 1, position: eventPositionAt(60, 80) } as never);
  expect(harness.graph.captureGeometry().nodes[0].geometry.x).toBe(10);
  moved.dehydrate();
  expect(harness.graph.captureGeometry().nodes).toEqual([]);
  moved.hydrate();
  moved.worldTransform = { x: 300, y: 400 };
  expect(harness.graph.captureGeometry().nodes[0].geometry).toEqual({
    x: 300,
    y: 400,
    width: 80,
    height: 40,
  });
});

test("ending one node gesture preserves another gesture's committed line anchors", async () => {
  const harness = createGraphHarness();
  const first = node(harness, "first", 10);
  const second = node(harness, "second", 110);
  const firstTarget = node(harness, "first-target", 310);
  const secondTarget = node(harness, "second-target", 410);
  for (const [value, id, source] of [
    [first, "first-out", true],
    [second, "second-out", true],
    [firstTarget, "first-in", false],
    [secondTarget, "second-in", false],
  ] as const) {
    measurePort(harness, value, id, source);
  }
  await drainFrames(harness.global);
  harness.declare({
    id: "first-line",
    fromConnectorId: "first-out",
    toConnectorId: "first-in",
  });
  harness.declare({
    id: "second-line",
    fromConnectorId: "second-out",
    toConnectorId: "second-in",
  });
  const committed = harness.graph
    .captureGeometry()
    .lines.find((line) => line.lineId === "second-line");
  expect(committed).toBeDefined();
  for (const [value, pointerId] of [
    [first, 1],
    [second, 2],
  ] as const) {
    const start = eventPositionAt(
      value.worldTransform.x,
      value.worldTransform.y,
    );
    value.handlePointerDown({
      objectId: value.id,
      position: start,
      event: { button: 0, pointerId, target: null },
    } as never);
    value.onDragStart({ pointerId, start } as never);
    value.onDrag({
      pointerId,
      position: eventPositionAt(start.x + 50, start.y + 60),
    } as never);
  }
  expect(second.worldTransform).toMatchObject({ x: 160, y: 80 });
  expect(
    harness.graph
      .captureGeometry()
      .lines.find((line) => line.lineId === "second-line"),
  ).toEqual(committed);
  first.onDragEnd({ pointerId: 1, end: eventPositionAt(60, 80) } as never);
  expect(second.geometryInteraction).toBe("move");
  expect(
    harness.graph
      .captureGeometry()
      .nodes.find((entry) => entry.nodeId === "second")?.geometry.x,
  ).toBe(110);
  expect(
    harness.graph
      .captureGeometry()
      .lines.find((line) => line.lineId === "second-line"),
  ).toEqual(committed);
  second.onDragEnd({ pointerId: 2, end: eventPositionAt(160, 80) } as never);
});

test("checkpoint omits saved anchors when one endpoint commits while its peer remains in motion", async () => {
  const harness = createGraphHarness();
  const first = node(harness, "first", 10);
  const second = node(harness, "second", 110);
  measurePort(harness, first, "out", true);
  measurePort(harness, second, "in", false);
  await drainFrames(harness.global);
  harness.declare({ id: "line", fromConnectorId: "out", toConnectorId: "in" });
  const before = harness.graph.captureGeometry();
  expect(before.lines[0].start.x).toBe(19);
  expect(before.lines[0].end.x).toBe(119);
  for (const [value, pointerId] of [
    [first, 1],
    [second, 2],
  ] as const) {
    const start = eventPositionAt(
      value.worldTransform.x,
      value.worldTransform.y,
    );
    value.handlePointerDown({
      objectId: value.id,
      position: start,
      event: { button: 0, pointerId, target: null },
    } as never);
    value.onDragStart({ pointerId, start } as never);
    value.onDrag({
      pointerId,
      position: eventPositionAt(start.x + 50, start.y + 60),
    } as never);
  }
  expect(harness.graph.captureGeometry().lines).toEqual(before.lines);
  first.onDragEnd({ pointerId: 1, end: eventPositionAt(60, 80) } as never);
  const between = harness.graph.captureGeometry();
  expect(between.nodes.map((entry) => entry.geometry)).toEqual([
    { x: 60, y: 80, width: 80, height: 40 },
    { x: 110, y: 20, width: 80, height: 40 },
  ]);
  expect(between.lines).toEqual([]);
  second.onDragEnd({ pointerId: 2, end: eventPositionAt(160, 80) } as never);
  const completed = harness.graph.captureGeometry();
  expect(completed.lines).toHaveLength(1);
  expect(completed.lines[0].start).toEqual({ x: 69, y: 89 });
  expect(completed.lines[0].end).toEqual({ x: 169, y: 89 });
});

for (const operation of ["resize", "restore"] as const) {
  test(`geometry capture omits dirty saved anchors until resized port positions are measured (${operation})`, async () => {
    const harness = createGraphHarness();
    const sourceNode = node(harness, "source", 10);
    const targetNode = node(harness, "target", 110);
    const source = measurePort(harness, sourceNode, "out", true);
    measurePort(harness, targetNode, "in", false);
    const element = sourceNode.element!;
    element.style.width = "80px";
    element.getBoundingClientRect = () =>
      new DOMRect(
        sourceNode.worldTransform.x,
        sourceNode.worldTransform.y,
        Number.parseFloat(element.style.width),
        40,
      );
    source.element!.getBoundingClientRect = () =>
      new DOMRect(
        sourceNode.worldTransform.x +
          Number.parseFloat(element.style.width) / 2 -
          35,
        sourceNode.worldTransform.y + 5,
        8,
        8,
      );
    await drainFrames(harness.global);
    harness.declare({
      id: "line",
      fromConnectorId: "out",
      toConnectorId: "in",
    });
    expect(harness.graph.captureGeometry().lines[0].start.x).toBe(19);
    if (operation === "resize") sourceNode.setSize(160, 40);
    else
      harness.graph.restoreGeometry({
        nodes: [
          {
            nodeId: "source",
            geometry: { x: 10, y: 20, width: 160, height: 40 },
          },
        ],
        lines: [],
      });
    expect(
      harness.graph
        .captureGeometry()
        .nodes.find((entry) => entry.nodeId === "source")?.geometry.width,
    ).toBe(160);
    expect(harness.graph.captureGeometry().lines).toEqual([]);
    await drainFrames(harness.global);
    const measured = harness.graph.captureGeometry();
    expect(measured.lines).toHaveLength(1);
    expect(measured.lines[0].start).toEqual({ x: 59, y: 29 });
    expect(measured.lines[0].end).toEqual({ x: 119, y: 29 });
  });
}

test("a port-only change requested during READ_1 repaints after its deferred measurement", async () => {
  const harness = createGraphHarness();
  const sourceNode = node(harness, "source", 10);
  const targetNode = node(harness, "target", 110);
  const source = measurePort(harness, sourceNode, "out", true);
  measurePort(harness, targetNode, "in", false);
  let offset = 5;
  source.element!.getBoundingClientRect = () =>
    new DOMRect(
      sourceNode.worldTransform.x + offset,
      sourceNode.worldTransform.y + 5,
      8,
      8,
    );
  await drainFrames(harness.global);
  const binding = harness.declare({
    id: "line",
    fromConnectorId: "out",
    toConnectorId: "in",
  });
  const painted: Array<{ startX: number; endX: number }> = [];
  const stop = binding.state!.bindGeometryWriter((geometry) =>
    painted.push({ startX: geometry.start.x, endX: geometry.end.x }),
  );
  expect(painted).toEqual([{ startX: 19, endX: 119 }]);
  painted.length = 0;
  try {
    sourceNode.schedule(
      () => {
        offset = 45;
        sourceNode.scheduleGeometryUpdate();
      },
      { stage: "READ_1" },
    );
    await testEnvironment().runFrame();
    expect(sourceNode.hitBox.width).toBe(80);
    expect(source.geometryReady).toBe(false);
    expect(harness.graph.captureGeometry().lines).toEqual([]);
    await testEnvironment().runFrame();
    expect(sourceNode.hitBox.width).toBe(80);
    expect(painted.at(-1)).toEqual({ startX: 59, endX: 119 });
    expect(source.geometryReady).toBe(true);
    expect(harness.connections).toEqual([]);
    expect(harness.removals).toEqual([]);
  } finally {
    stop();
  }
});
