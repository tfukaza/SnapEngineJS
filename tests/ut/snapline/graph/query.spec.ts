import { testEnvironment, useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
import { pointerEvent, trackPointerCapture } from "../../core/_support/input";
import {
  ConnectorMirror,
  GroupNodeMirror,
  LineMirror,
  NodeMirror,
  query,
  ResizeRegionMirror,
} from "@snap-engine/snapline";
import {
  armGesture,
  createControlledHarness,
  createEngineHarness,
  createSiblingEngine,
  driveGestureDrop,
  installObserverStubs,
  mountConnectedPair,
} from "../_support/graph";

useEngineEnvironment();

test("mirrors mint domain ids when none is supplied and honor supplied ids", () => {
  const { engine } = createEngineHarness();
  const minted = new NodeMirror(engine, null);
  minted.hydrate();
  const named = new NodeMirror(engine, null, { id: "app-node" });
  named.hydrate();
  const connector = new ConnectorMirror(engine, named, { name: "out" });
  connector.hydrate();
  const namedConnector = new ConnectorMirror(engine, named, {
    id: "app-port",
    name: "in",
  });
  namedConnector.hydrate();

  expect(minted.nodeId).toBeTruthy();
  const anotherMintedNode = new NodeMirror(engine, null);
  anotherMintedNode.hydrate();
  expect(anotherMintedNode.nodeId).not.toBe(minted.nodeId);
  expect(named.nodeId).toBe("app-node");
  expect(connector.connectorId).toBeTruthy();
  expect(namedConnector.connectorId).toBe("app-port");

  const line = new LineMirror(engine, connector);
  line.hydrate();
  expect(line.lineId).toBeTruthy();
});

test("the graph mirror indexes registrations and drops them on destroy", () => {
  const { engine } = createEngineHarness();
  const mirror = query(engine);
  const node = new NodeMirror(engine, null, { id: "n1" });
  node.hydrate();
  const connector = new ConnectorMirror(engine, node, {
    id: "c1",
    name: "out",
  });
  connector.hydrate();

  expect(mirror.node("n1")).toBe(node);
  expect(mirror.connector("c1")).toBe(connector);
  expect(mirror.nodes()).toContain(node);
  expect(mirror.connectors()).toContain(connector);

  connector.destroy(false);
  node.destroy(false);
  expect(mirror.node("n1")).toBeNull();
  expect(mirror.connector("c1")).toBeNull();
  expect(mirror.nodes()).not.toContain(node);
  expect(mirror.connectors()).not.toContain(connector);
});

test("resize regions are ordinary child objects with node-owned teardown", () => {
  const { engine } = createEngineHarness();
  const node = new NodeMirror(engine, null);
  node.hydrate();
  const east = new ResizeRegionMirror(engine, node, "e");
  east.hydrate();
  const secondEast = new ResizeRegionMirror(engine, node, "e");
  secondEast.hydrate();

  expect(east.parent).toBe(node);
  expect(node.children).toEqual(expect.arrayContaining([east, secondEast]));
  expect(east.handle).toBe("e");

  node.destroy(false);
  expect(east.isDeleteRequested).toBe(true);
  expect(secondEast.isDeleteRequested).toBe(true);
});

test("duplicate ids never steal the index: first wins, diagnostic until resolved", () => {
  const { engine } = createEngineHarness();
  const mirror = query(engine);
  const first = new NodeMirror(engine, null, { id: "dup" });
  first.hydrate();
  const second = new NodeMirror(engine, null, { id: "dup" });
  second.hydrate();

  expect(mirror.node("dup")).toBe(first);
  const errors = mirror.diagnostics();
  expect(errors).toHaveLength(1);
  expect(errors[0].code).toBe("duplicate-id");
  expect(errors[0].nodeId).toBe("dup");

  // The conflict resolves when the indexed mirror leaves: the survivor takes
  // over the entry and its diagnostic clears.
  first.destroy(false);
  expect(mirror.node("dup")).toBe(second);
  expect(mirror.diagnostics()).toHaveLength(0);

  second.destroy(false);
  expect(mirror.node("dup")).toBeNull();
});

test("lines move preview -> settled -> preview and unregister on destroy", () => {
  const restore = installObserverStubs();
  try {
    const { engine, handle } = createControlledHarness();
    const mirror = query(engine);
    const { source } = mountConnectedPair(engine);

    // A freshly minted line is a preview, not part of the settled graph.
    const preview = new LineMirror(engine, source);
    preview.hydrate();
    expect(mirror.lines()).not.toContain(preview);
    expect(mirror.line(preview.lineId)).toBeNull();
    preview.destroy(false);

    // A canonical record settles into the id index...
    handle.setCanonicalGraph({
      lines: [{ id: "l1", fromConnectorId: "out-1", toConnectorId: "in-1" }],
    });
    handle.flush();
    const line = mirror.line("l1")!;

    // ...a reconnect pickup unsettles it back to a preview...
    line.clearTarget();
    expect(mirror.line("l1")).toBeNull();

    // ...and destroy unregisters it entirely.
    line.destroy(false);
  } finally {
    restore();
  }
});

test("each engine on a shared GlobalManager gets its own isolated registry", () => {
  const { engine, global } = createEngineHarness();
  const sibling = createSiblingEngine(global);

  const nodeA = new NodeMirror(engine, null, { id: "shared-id" });
  nodeA.hydrate();
  const nodeB = new NodeMirror(sibling, null, { id: "shared-id" });
  nodeB.hydrate();

  const mirrorA = query(engine);
  const mirrorB = query(sibling);
  // Same domain id on different engines is not a conflict.
  expect(mirrorA.node("shared-id")).toBe(nodeA);
  expect(mirrorB.node("shared-id")).toBe(nodeB);
  expect(mirrorA.diagnostics()).toHaveLength(0);
  expect(mirrorB.diagnostics()).toHaveLength(0);
  expect(mirrorA.nodes()).not.toContain(nodeB);
  expect(mirrorB.nodes()).not.toContain(nodeA);
});

test("selection is engine-scoped and removal is identity-based", () => {
  const { engine, global } = createEngineHarness();
  const sibling = createSiblingEngine(global);
  const nodeA = new NodeMirror(engine, null, { id: "same" });
  nodeA.hydrate();
  const nodeB = new NodeMirror(sibling, null, { id: "same" });
  nodeB.hydrate();

  nodeA.setSelected(true);
  nodeB.setSelected(true);
  expect(query(engine).selection()).toEqual([nodeA]);
  expect(query(sibling).selection()).toEqual([nodeB]);

  // Identity-based removal: deselecting A must not evict the same-id node on
  // the sibling engine (the old shared list filtered by id).
  nodeA.setSelected(false);
  expect(query(engine).selection()).toEqual([]);
  expect(query(sibling).selection()).toEqual([nodeB]);
});

test("group registries are engine-scoped", () => {
  const restore = installObserverStubs();
  try {
    const { engine, global } = createEngineHarness();
    const sibling = createSiblingEngine(global);
    const groupA = new GroupNodeMirror(engine, null);
    groupA.hydrate();
    const groupB = new GroupNodeMirror(sibling, null);
    groupB.hydrate();

    expect(query(engine).groups()).toEqual([groupA]);
    expect(query(sibling).groups()).toEqual([groupB]);

    groupA.destroy(false);
    expect(query(engine).groups()).toEqual([]);
    expect(query(sibling).groups()).toEqual([groupB]);
    groupB.destroy(false);
  } finally {
    restore();
  }
});

test("a gesture without a graph owner warns and discards the preview", () => {
  const { engine } = createEngineHarness();
  const { source, target } = mountConnectedPair(engine);
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message: unknown) => {
    warnings.push(String(message));
  };
  try {
    armGesture(source, 5);
    driveGestureDrop(source, 100, 5);
  } finally {
    console.warn = originalWarn;
  }
  // Topology is always controlled: with no document to propose to, the
  // gesture cannot produce a line.
  expect(source.outgoingLines).toEqual([]);
  expect(target.incomingLines).toEqual([]);
  expect(
    warnings.some((message) => message.includes("no ControlledGraph attached")),
  ).toBe(true);
});

for (const teardown of ["dehydrate", "destroy"] as const) {
  test(`group ${teardown} returns temporarily carried nodes to independent interaction`, () => {
    const { engine } = createEngineHarness();
    const group = new GroupNodeMirror(engine, null, {
      width: 200,
      height: 200,
    });
    const node = new NodeMirror(engine, null, { id: "independent" });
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
    group.onCursorDown({ objectId: group.id, position, event } as never);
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
    expect(query(engine).node("independent")).toBe(node);
    node.worldTransform = { x: 90, y: 70 };
    expect(node.worldTransform.x).toBe(90);
  });
}

test("deactivating a selection drag owner releases carried groups for independent interaction", () => {
  const environment = testEnvironment();
  const { engine } = createEngineHarness();
  const group = new GroupNodeMirror(engine, null, { id: "group" });
  const member = new NodeMirror(engine, null, { id: "member" });
  const initiator = new NodeMirror(engine, null, { id: "initiator" });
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
    node: NodeMirror,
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
