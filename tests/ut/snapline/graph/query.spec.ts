import { testEnvironment, useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
import { pointerEvent, trackPointerCapture } from "../../core/_support/input";
import {
  ConnectorState,
  GroupState,
  NodeState,
  GraphController,
  ResizeRegionState,
} from "@snap-engine/snapline";
import {
  graphFor,
  findConnectedLine,
  createGraphHarness,
} from "../_support/graph";

useEngineEnvironment();

test("the graph mirror indexes registrations and drops them on destroy", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "n1",
  });
  node.hydrate();
  const connector = new ConnectorState(engine, node, {
    id: "c1",
    name: "out",
  });
  connector.hydrate();

  expect(
    engine.query.all(NodeState).find((value) => value.nodeId === "n1") ?? null,
  ).toBe(node);
  expect(
    engine.query
      .all(ConnectorState)
      .find((value) => value.connectorId === "c1") ?? null,
  ).toBe(connector);
  expect(engine.query.all(NodeState)).toContain(node);
  expect(engine.query.all(ConnectorState)).toContain(connector);

  connector.destroy(false);
  node.destroy(false);
  expect(
    engine.query.all(NodeState).find((value) => value.nodeId === "n1") ?? null,
  ).toBeNull();
  expect(
    engine.query
      .all(ConnectorState)
      .find((value) => value.connectorId === "c1") ?? null,
  ).toBeNull();
  expect(engine.query.all(NodeState)).not.toContain(node);
  expect(engine.query.all(ConnectorState)).not.toContain(connector);
});

test("connector names are ordinary keys even when they match object prototype properties", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  for (const name of ["constructor", "toString", "__proto__"]) {
    const connector = new ConnectorState(engine, node, {
      id: `port-${engine.createId()}`,
      name,
    });
    expect(() => connector.hydrate()).not.toThrow();
    expect(node.getConnector(name)).toBe(connector);
  }
  node.destroy(false);
});

test("a middle node updates all attached ports independently of named lookup replacement", async () => {
  const { engine, graph, declare } = createGraphHarness();
  const source = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "source",
  });
  const middle = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "middle",
  });
  const target = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "target",
  });
  for (const [index, node] of [source, middle, target].entries()) {
    const element = document.createElement("div");
    element.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    node.element = element;
    node.worldTransform = { x: index * 200, y: 0 };
    node.setSizeState(100, 100);
    node.hydrate();
  }
  const ports = [
    new ConnectorState(engine, source, {
      id: "source:out",
      name: "out",
      rules: { maxIncoming: 0 },
    }),
    new ConnectorState(engine, middle, {
      id: "middle:in",
      name: "value",
      rules: { maxOutgoing: 0 },
    }),
    new ConnectorState(engine, middle, {
      id: "middle:out",
      name: "value",
      rules: { maxIncoming: 0 },
    }),
    new ConnectorState(engine, target, {
      id: "target:in",
      name: "in",
      rules: { maxOutgoing: 0 },
    }),
  ];
  for (const port of ports) port.hydrate();
  graph.commit(() => {
    for (const record of {
      lines: [
        {
          id: "incoming",
          fromConnectorId: "source:out",
          toConnectorId: "middle:in",
        },
        {
          id: "outgoing",
          fromConnectorId: "middle:out",
          toConnectorId: "target:in",
        },
      ],
    }.lines)
      declare(record);
  });

  const incoming = findConnectedLine(engine, "incoming")!;
  const outgoing = findConnectedLine(engine, "outgoing")!;
  expect(middle.getConnector("value")).toBe(ports[2]);
  expect(middle.getAllIncomingLines()).toEqual([incoming]);
  expect(middle.getAllOutgoingLines()).toEqual([outgoing]);

  middle.worldTransform = { x: 300, y: 200 };
  middle.scheduleTransformAndLines();
  await testEnvironment().runFrame();
  expect(incoming.geometrySnapshot.end).toEqual({ x: 350, y: 250 });
  expect(outgoing.geometrySnapshot.start).toEqual({ x: 350, y: 250 });
  expect(incoming.geometrySnapshot.start).toEqual({ x: 50, y: 50 });
  expect(outgoing.geometrySnapshot.end).toEqual({ x: 450, y: 50 });

  middle.addConnectorObject(ports[1]);
  expect(middle.getConnector("value")).toBe(ports[1]);
  middle.worldTransform = { x: 400, y: 300 };
  middle.scheduleTransformAndLines();
  await testEnvironment().runFrame();
  expect(incoming.geometrySnapshot.end).toEqual({ x: 450, y: 350 });
  expect(outgoing.geometrySnapshot.start).toEqual({ x: 450, y: 350 });

  middle.destroy(false);
  expect(findConnectedLine(engine, "incoming")).toBeNull();
  expect(findConnectedLine(engine, "outgoing")).toBeNull();
  graph.destroy(false);
});

test("resize regions are ordinary child objects with node-owned teardown", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  const east = new ResizeRegionState(engine, node, "e");
  east.hydrate();
  const secondEast = new ResizeRegionState(engine, node, "e");
  secondEast.hydrate();

  expect(east.parent).toBe(node);
  expect(node.children).toEqual(expect.arrayContaining([east, secondEast]));
  expect(east.handle).toBe("e");

  node.destroy(false);
  expect(east.destroyed).toBe(true);
  expect(secondEast.destroyed).toBe(true);
});

test("duplicate domain ids never steal the index: first wins, diagnostic until resolved", () => {
  const { engine } = createGraphHarness();
  const first = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "dup",
  });
  first.hydrate();
  const second = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "dup",
  });
  second.hydrate();

  expect(
    engine.query.all(NodeState).find((value) => value.nodeId === "dup") ?? null,
  ).toBe(first);
  const errors = engine.query.get(GraphController)!.diagnostics;
  expect(errors).toHaveLength(1);
  expect(errors[0].code).toBe("duplicate-id");
  expect(errors[0].nodeId).toBe("dup");

  // The conflict resolves when the indexed mirror leaves: the survivor takes
  // over the entry and its diagnostic clears.
  first.destroy(false);
  expect(
    engine.query.all(NodeState).find((value) => value.nodeId === "dup") ?? null,
  ).toBe(second);
  expect(engine.query.get(GraphController)!.diagnostics).toHaveLength(0);

  second.destroy(false);
  expect(
    engine.query.all(NodeState).find((value) => value.nodeId === "dup") ?? null,
  ).toBeNull();
});

for (const teardown of ["dehydrate", "destroy"] as const) {
  test(`group ${teardown} returns temporarily carried nodes to independent interaction`, () => {
    const { engine } = createGraphHarness();
    const group = new GroupState(engine, graphFor(engine), {
      initialGeometry: { x: 0, y: 0, width: 200, height: 200 },
      id: `node-${engine.createId()}`,
    });
    const node = new NodeState(engine, graphFor(engine), {
      initialGeometry: { x: 0, y: 0 },
      id: "independent",
    });
    group.setSizeState(200, 200);
    group.hydrate();
    node.setSizeState(20, 20);
    node.worldTransform = { x: 40, y: 40 };
    node.hydrate();
    group.refreshMembership(true);
    const position = {
      x: 10,
      y: 10,
      camera: { x: 10, y: 10 },
      screen: { x: 10, y: 10 },
    };
    const event = {
      button: 0,
      pointerId: 1,
      target: null,
    } as unknown as PointerEvent;
    group.handlePointerDown({ objectId: group.id, position, event } as never);
    group.onDragStart({
      pointerId: 1,
      start: position,
      position,
      event,
    } as never);
    expect(node.transformParent).toBe(group);
    if (teardown === "destroy") group.destroy(false);
    else group.dehydrate();
    expect(node.destroyed).toBe(false);
    expect(node.hydrated).toBe(true);
    expect(node.transformParent).toBeNull();
    expect(
      engine.query
        .all(NodeState)
        .find((value) => value.nodeId === "independent") ?? null,
    ).toBe(node);
    node.worldTransform = { x: 90, y: 70 };
    expect(node.worldTransform.x).toBe(90);
  });
}

test("deactivating a selection drag owner releases carried groups for independent interaction", () => {
  const environment = testEnvironment();
  const { engine } = createGraphHarness();
  const group = new GroupState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "group",
  });
  const member = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "member",
  });
  const initiator = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: "initiator",
  });
  for (const node of [group, member, initiator]) {
    const element = environment.document.createElement("div");
    engine.containerElement!.appendChild(element);
    node.assignDom(element);
    node.hydrate();
  }
  const capture = trackPointerCapture([initiator.element!, member.element!]);
  group.setSizeState(200, 200);
  member.worldTransform = { x: 40, y: 40 };
  member.setSizeState(20, 20);
  initiator.worldTransform = { x: 300, y: 300 };
  initiator.setSizeState(20, 20);
  group.refreshMembership(true);
  group.setSelected(true);
  initiator.setSelected(true);

  const send = (
    node: NodeState,
    type: "pointerdown" | "pointermove" | "pointerup",
    pointerId: number,
    x: number,
    y: number,
  ) => {
    node.element!.dispatchEvent(
      pointerEvent(environment.dom.window, type, {
        pointerId,
        x,
        y,
        buttons: type === "pointerup" ? 0 : 1,
      }),
    );
  };

  send(initiator, "pointerdown", 1, 300, 300);
  send(initiator, "pointermove", 1, 330, 300);
  expect(member.transformParent).toBe(group);
  initiator.dehydrate();
  expect(member.transformParent).toBeNull();
  expect(member.hydrated).toBe(true);
  expect(group.hydrated).toBe(true);
  expect(capture.captures.size).toBe(0);

  group.setSelected(false);
  const memberX = member.worldTransform.x;
  const memberY = member.worldTransform.y;
  const groupX = group.worldTransform.x;
  send(member, "pointerdown", 2, memberX, memberY);
  send(member, "pointermove", 2, memberX + 35, memberY + 20);
  send(member, "pointerup", 2, memberX + 35, memberY + 20);
  expect(member.worldTransform.x).toBe(memberX + 35);
  expect(member.worldTransform.y).toBe(memberY + 20);
  expect(group.worldTransform.x).toBe(groupX);
  expect(capture.captures.size).toBe(0);
});

test("required domain IDs and explicit graph ownership fail before activation", () => {
  const { engine, graph } = createGraphHarness();
  expect(
    () =>
      new NodeState(engine, graph, {
        initialGeometry: { x: 0, y: 0 },
      } as never),
  ).toThrow(/id/i);
  expect(
    () =>
      new NodeState(engine, graph, { initialGeometry: { x: 0, y: 0 }, id: "" }),
  ).toThrow(/id/i);
  expect(() =>
    new NodeState(engine, null, {
      initialGeometry: { x: 0, y: 0 },
      id: "unowned",
    }).hydrate(),
  ).toThrow(/graph/i);
  const node = new NodeState(engine, graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "node",
  });
  node.hydrate();
  expect(
    () => new ConnectorState(engine, node, { name: "port" } as never),
  ).toThrow(/id/i);
  expect(graph.query.all(ConnectorState)).toEqual([]);
});

test("two graphs in one Engine isolate reused domain IDs, typed queries, selection, and teardown", async () => {
  const first = createGraphHarness();
  const second = createGraphHarness(first.engine);
  class ApplicationNode extends NodeState {}
  const a = new ApplicationNode(first.engine, first.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "same",
  });
  const b = new ApplicationNode(first.engine, second.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "same",
  });
  a.hydrate();
  b.hydrate();
  expect(first.engine.query.all(ApplicationNode)).toEqual([a, b]);
  expect(first.graph.query.all(NodeState)).toEqual([a]);
  expect(second.graph.query.all(NodeState)).toEqual([b]);
  expect(first.graph.query.get(NodeState, b.id)).toBeNull();
  expect(first.graph.query.get(ApplicationNode)).toBe(a);
  expect(second.graph.query.get(ApplicationNode)).toBe(b);
  expect(first.graph.diagnostics).toEqual([]);
  expect(second.graph.diagnostics).toEqual([]);
  const received: NodeState[][] = [];
  const stop = first.graph.query.subscribe(NodeState, (nodes) =>
    received.push([...nodes]),
  );
  a.setSelected(true);
  b.setSelected(true);
  expect(first.graph.selection).toEqual([a]);
  expect(second.graph.selection).toEqual([b]);
  second.graph.destroy(false);
  await Promise.resolve();
  expect(first.graph.query.all(NodeState)).toEqual([a]);
  expect(first.graph.selection).toEqual([a]);
  expect(second.removals).toEqual([]);
  expect(received).toEqual([[a]]);
  stop();
});

test("scoped query subscriptions report only completed changes in their own graph", async () => {
  const first = createGraphHarness();
  const second = createGraphHarness(first.engine);
  const received: NodeState[][] = [];
  const stop = first.graph.query.subscribe(NodeState, (nodes) =>
    received.push([...nodes]),
  );
  const a = new NodeState(first.engine, first.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "a",
  });
  const b = new NodeState(first.engine, second.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "b",
  });
  b.hydrate();
  await Promise.resolve();
  expect(received).toEqual([[]]);
  a.hydrate();
  await Promise.resolve();
  expect(received).toEqual([[], [a]]);
  a.destroy(false);
  await Promise.resolve();
  expect(received).toEqual([[], [a], []]);
  stop();
  const replacement = new NodeState(first.engine, first.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "a",
  });
  replacement.hydrate();
  await Promise.resolve();
  expect(received).toHaveLength(3);
});

test("scoped ambiguity diagnostics refresh runtime IDs while the query remains ambiguous", () => {
  const harness = createGraphHarness();
  const first = new NodeState(harness.engine, harness.graph, {
    id: "first",
    initialGeometry: { x: 0, y: 0 },
  });
  const second = new NodeState(harness.engine, harness.graph, {
    id: "second",
    initialGeometry: { x: 0, y: 0 },
  });
  first.hydrate();
  second.hydrate();
  expect(() => harness.graph.query.get(NodeState)).toThrow(/ambiguous/i);
  expect(harness.graph.query.diagnostics).toEqual([
    { code: "ambiguous-type", type: "NodeState", ids: [first.id, second.id] },
  ]);
  const third = new NodeState(harness.engine, harness.graph, {
    id: "third",
    initialGeometry: { x: 0, y: 0 },
  });
  harness.graph.commit(() => {
    first.destroy(false);
    third.hydrate();
  });
  expect(harness.graph.query.diagnostics).toEqual([
    { code: "ambiguous-type", type: "NodeState", ids: [second.id, third.id] },
  ]);
  second.destroy(false);
  expect(harness.graph.query.diagnostics).toEqual([]);
  expect(harness.graph.query.get(NodeState)).toBe(third);
});

test("graph roots, nodes, and connectors cannot borrow ownership from another Engine", () => {
  const first = createGraphHarness();
  const second = createGraphHarness();
  const foreignNode = new NodeState(second.engine, second.graph, {
    id: "foreign",
    initialGeometry: { x: 0, y: 0 },
  });
  foreignNode.hydrate();
  expect(
    () =>
      new GraphController(first.engine, second.graph, {
        adapter: { commit: (change) => change() },
      }),
  ).toThrow(/Engine/i);
  expect(
    () =>
      new NodeState(first.engine, second.graph, {
        id: "wrong-engine",
        initialGeometry: { x: 0, y: 0 },
      }),
  ).toThrow(/Engine/i);
  expect(
    () =>
      new ConnectorState(first.engine, foreignNode, {
        id: "wrong-port",
        name: "port",
      }),
  ).toThrow(/Engine/i);
  expect(first.graph.query.all(NodeState)).toEqual([]);
  expect(second.graph.query.all(NodeState)).toEqual([foreignNode]);
  expect(first.engine.query.all(GraphController)).toEqual([first.graph]);
  expect(second.engine.query.all(GraphController)).toEqual([second.graph]);
  expect(first.engine.query.all(ConnectorState)).toEqual([]);
  expect(second.engine.query.all(ConnectorState)).toEqual([]);
});
