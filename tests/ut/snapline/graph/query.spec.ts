import { useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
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
  const named = new NodeMirror(engine, null, { id: "app-node" });
  const connector = new ConnectorMirror(engine, named, { name: "out" });
  const namedConnector = new ConnectorMirror(engine, named, {
    id: "app-port",
    name: "in",
  });

  expect(minted.nodeId).toBeTruthy();
  expect(new NodeMirror(engine, null).nodeId).not.toBe(minted.nodeId);
  expect(named.nodeId).toBe("app-node");
  expect(connector.connectorId).toBeTruthy();
  expect(namedConnector.connectorId).toBe("app-port");

  const line = new LineMirror(engine, connector);
  expect(line.lineId).toBeTruthy();
});

test("the graph mirror indexes registrations and drops them on destroy", () => {
  const { engine } = createEngineHarness();
  const mirror = query(engine);
  const node = new NodeMirror(engine, null, { id: "n1" });
  const connector = new ConnectorMirror(engine, node, {
    id: "c1",
    name: "out",
  });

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
  const east = new ResizeRegionMirror(engine, node, "e");
  const secondEast = new ResizeRegionMirror(engine, node, "e");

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
  const second = new NodeMirror(engine, null, { id: "dup" });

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
  const nodeB = new NodeMirror(sibling, null, { id: "shared-id" });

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
  const nodeB = new NodeMirror(sibling, null, { id: "same" });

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
    const groupB = new GroupNodeMirror(sibling, null);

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
