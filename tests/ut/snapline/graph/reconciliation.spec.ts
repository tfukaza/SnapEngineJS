import { expect, test } from "bun:test";
import {
  ConnectorState,
  GraphController,
  LineState,
  NodeState,
} from "@snap-engine/snapline";
import { useEngineEnvironment } from "../../_support/engine";
import {
  armGesture,
  createGraphHarness,
  driveGestureDrop,
  endGestureDrag,
  eventPositionAt,
  mountConnectedPair,
  startGestureDrag,
} from "../_support/graph";

useEngineEnvironment();

const savedLine = {
  id: "saved",
  fromConnectorId: "out-1",
  toConnectorId: "in-1",
};

test("component declarations mount and remove connections without mutation callbacks", () => {
  const harness = createGraphHarness();
  const { source, target } = mountConnectedPair(harness.engine);
  const binding = harness.declare(savedLine);
  const line = binding.state;
  expect(line).not.toBeNull();
  expect(source.outgoingLines).toEqual([line!]);
  expect(target.incomingLines).toEqual([line!]);
  expect(harness.graph.connectedLines).toEqual([line!]);
  harness.graph.commit(() => harness.remove(savedLine.id));
  expect(harness.graph.connectedLines).toEqual([]);
  expect(source.outgoingLines).toEqual([]);
  expect(target.incomingLines).toEqual([]);
  expect(harness.inserts).toEqual([]);
  expect(harness.connections).toEqual([]);
  expect(harness.removals).toEqual([]);
});

test("a declaration before its endpoints survives their shared commit", () => {
  const harness = createGraphHarness();
  let binding: ReturnType<typeof harness.declare> | undefined;
  harness.graph.commit(() => {
    binding = harness.declare(savedLine);
    mountConnectedPair(harness.engine);
  });
  expect(binding?.state).not.toBeNull();
  expect(harness.graph.connectedLines).toHaveLength(1);
  expect(harness.removals).toEqual([]);
});

test("missing endpoints request one application removal after the complete commit", () => {
  const harness = createGraphHarness();
  const { sourceNode, targetNode } = mountConnectedPair(harness.engine);
  harness.declare(savedLine);
  harness.graph.commit(() => {
    sourceNode.destroy(false);
    targetNode.destroy(false);
  });
  expect(harness.removals).toHaveLength(1);
  expect(harness.removals[0].reason).toBe("endpoint-removed");
  expect(harness.removals[0].lines.map((line) => line.id)).toEqual(["saved"]);
  expect(harness.records.size).toBe(0);
  expect(harness.graph.connectedLines).toEqual([]);
});

test("same-commit endpoint remount retains the line without requesting removal", () => {
  const harness = createGraphHarness();
  const { target, targetNode } = mountConnectedPair(harness.engine);
  const original = harness.declare(savedLine).state;
  let replacement: ConnectorState | undefined;
  harness.graph.commit(() => {
    target.destroy(false);
    replacement = new ConnectorState(harness.engine, targetNode, {
      id: "in-1",
      name: "replacement",
      rules: { maxOutgoing: 0 },
    });
    replacement.hydrate();
  });
  expect(harness.declarations.get("saved")?.state).toBe(original);
  expect(original?.target).toBe(replacement!);
  expect(harness.removals).toEqual([]);
});

test("explicit line removal and whole-graph teardown do not echo removals", () => {
  const harness = createGraphHarness();
  const { targetNode } = mountConnectedPair(harness.engine);
  harness.declare(savedLine);
  harness.graph.commit(() => {
    harness.remove("saved");
    targetNode.destroy(false);
  });
  expect(harness.removals).toEqual([]);
  const sibling = createGraphHarness(harness.engine);
  mountConnectedPair(sibling.engine, sibling.graph);
  sibling.declare(savedLine);
  sibling.graph.destroy(false);
  expect(sibling.removals).toEqual([]);
  expect(harness.engine.query.all(LineState)).toEqual([]);
});

test("updating declaration endpoints and payload retains line identity", () => {
  const harness = createGraphHarness();
  const { source, sourceNode, targetNode } = mountConnectedPair(harness.engine);
  const replacement = new ConnectorState(harness.engine, targetNode, {
    id: "other",
    name: "other",
    rules: { maxOutgoing: 0 },
  });
  replacement.hydrate();
  const binding = harness.declare(savedLine);
  const line = binding.state;
  const payload = { label: "application value" };
  harness.declare({ ...savedLine, toConnectorId: "other", payload });
  expect(binding.state).toBe(line);
  expect(line?.target).toBe(replacement);
  expect(line?.payload).toBe(payload);
  const nextSource = new ConnectorState(harness.engine, sourceNode, { id: "other-source", name: "other-source", rules: { maxIncoming: 0 } });
  nextSource.hydrate();
  harness.declare({ ...savedLine, fromConnectorId: "other-source", toConnectorId: "other", payload });
  expect(binding.state).toBe(line);
  expect(line?.start).toBe(nextSource);
  expect(source.outgoingLines).toEqual([]);
  expect(nextSource.outgoingLines).toEqual([line!]);
  expect(replacement.incomingLines).toEqual([line!]);
  expect(harness.connections).toEqual([]);
});

test("a gesture inserts an incomplete application record and connects the same runtime object", () => {
  const harness = createGraphHarness();
  const { source, target } = mountConnectedPair(harness.engine);
  armGesture(source);
  startGestureDrag(source);
  expect(harness.inserts).toHaveLength(1);
  const event = harness.inserts[0];
  expect(harness.records.get(event.lineId)).toEqual({
    id: event.lineId,
    fromConnectorId: "out-1",
    toConnectorId: null,
  });
  const binding = harness.declarations.get(event.lineId)!;
  expect(binding.state).toBe(event.line);
  endGestureDrag(source, 100);
  expect(harness.connections).toHaveLength(1);
  expect(harness.connections[0].previousEndpoints).toBeNull();
  expect(harness.connections[0].nextEndpoints).toEqual({
    fromConnectorId: "out-1",
    toConnectorId: "in-1",
  });
  expect(binding.state).toBe(event.line);
  expect(binding.state?.target).toBe(target);
  expect(harness.removals).toEqual([]);
});

test("application data supplied by insertion is visible during connection admission", () => {
  const harness = createGraphHarness();
  const payload = { kind: "application" };
  harness.callbacks.onLineInsert = (event) => {
    harness.declare({
      id: event.lineId,
      fromConnectorId: event.fromConnectorId,
      toConnectorId: null,
      payload,
    });
  };
  const seen: unknown[] = [];
  harness.callbacks.canConnect = ({ line }) => {
    seen.push(line.payload);
    return true;
  };
  const { source } = mountConnectedPair(harness.engine);
  armGesture(source);
  driveGestureDrop(source, 100);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((value) => value === payload)).toBe(true);
  expect(harness.graph.connectedLines[0]?.payload).toBe(payload);
});

test("replacement reports all displaced records in one accepted connection", () => {
  const harness = createGraphHarness();
  const { target } = mountConnectedPair(harness.engine);
  target.updateConfig({ rules: { onFull: "replace-oldest" } });
  const original = harness.declare(savedLine).state;
  const node = new NodeState(harness.engine, harness.graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "other-node",
  });
  node.hydrate();
  const source = new ConnectorState(harness.engine, node, {
    id: "other-out",
    name: "out",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const proposals: string[][] = [];
  harness.callbacks.canConnect = (event) => {
    proposals.push(event.displacedLines.map((line) => line.id));
    return true;
  };
  armGesture(source);
  driveGestureDrop(source, 100);
  expect(harness.connections).toHaveLength(1);
  expect(harness.connections[0].displacedLines).toEqual([savedLine]);
  expect(proposals.some((ids) => ids.length === 1 && ids[0] === "saved")).toBe(
    true,
  );
  expect(harness.removals).toEqual([]);
  expect(harness.graph.connectedLines).toHaveLength(1);
  expect(harness.graph.connectedLines[0]).not.toBe(original);
  expect(target.incomingLines).toEqual(harness.graph.connectedLines);
});

for (const refused of [false, true]) {
  test(`failed reconnect ${refused ? "policy refusal" : "empty drop"} removes the existing line`, () => {
    const harness = createGraphHarness();
    const { source, target } = mountConnectedPair(harness.engine);
    harness.declare(savedLine);
    if (refused) harness.callbacks.canConnect = () => false;
    target.armSurfaceGesture(
      {
        position: eventPositionAt(0, 0),
        event: { button: 0, pointerId: 9 },
      } as never,
      null,
    );
    driveGestureDrop(source, refused ? 100 : 900, 9);
    expect(harness.removals).toHaveLength(1);
    expect(harness.removals[0].lines.map((line) => line.id)).toEqual(["saved"]);
    expect(harness.records.size).toBe(0);
    expect(harness.graph.connectedLines).toEqual([]);
    expect(harness.connections).toEqual([]);
  });
}

test("canceling reconnect restores the existing connection without a topology callback", () => {
  const harness = createGraphHarness();
  const { source, target } = mountConnectedPair(harness.engine);
  const line = harness.declare(savedLine).state;
  target.armSurfaceGesture(
    {
      position: eventPositionAt(0, 0),
      event: { button: 0, pointerId: 9 },
    } as never,
    null,
  );
  startGestureDrag(source, 9);
  endGestureDrag(source, 900, 9, true);
  expect(harness.graph.connectedLines).toEqual([line!]);
  expect(line?.target).toBe(target);
  expect(harness.records.get("saved")).toEqual(savedLine);
  expect(harness.connections).toEqual([]);
  expect(harness.removals).toEqual([]);
});

test("nested commits coalesce endpoint changes and still settle after a thrown application change", () => {
  const harness = createGraphHarness();
  const { targetNode } = mountConnectedPair(harness.engine);
  harness.declare(savedLine);
  expect(() =>
    harness.graph.commit(() => {
      harness.graph.commit(() => targetNode.destroy(false));
      expect(harness.removals).toEqual([]);
      throw new Error("application failed");
    }),
  ).toThrow("application failed");
  expect(harness.removals).toHaveLength(1);
  harness.graph.commit(() => harness.remove("saved"));
  expect(harness.graph.connectedLines).toEqual([]);
});

test("missing render handlers are detected before a gesture creates runtime lines", () => {
  const harness = createGraphHarness();
  const { source } = mountConnectedPair(harness.engine);
  harness.callbacks.onLineInsert = undefined;
  armGesture(source);
  expect(() => startGestureDrag(source)).toThrow(/onLineInsert/);
  expect(harness.graph.query.all(LineState)).toEqual([]);
  expect(harness.records.size).toBe(0);
});

test("a handler that does not mount the requested declaration cannot silently reject insertion", () => {
  const harness = createGraphHarness();
  const { source } = mountConnectedPair(harness.engine);
  harness.callbacks.onLineInsert = () => {};
  armGesture(source);
  expect(() => startGestureDrag(source)).toThrow();
  expect(harness.graph.connectedLines).toEqual([]);
});

test("a thenable render handler is rejected even when it updates declarations immediately", () => {
  const harness = createGraphHarness();
  const { source } = mountConnectedPair(harness.engine);
  harness.callbacks.onLineInsert = async (event) => {
    harness.declare({
      id: event.lineId,
      fromConnectorId: event.fromConnectorId,
      toConnectorId: null,
    });
  };
  armGesture(source);
  expect(() => startGestureDrag(source)).toThrow(/synchronous|promise|async/i);
});

test("pointer candidates and connection callbacks cannot cross graph scopes in one Engine", () => {
  const first = createGraphHarness();
  const second = createGraphHarness(first.engine);
  const a = mountConnectedPair(first.engine, first.graph);
  const b = mountConnectedPair(first.engine, second.graph);
  a.target.destroy(false);
  expect(a.source.findCandidateAtPoint({ x: 100, y: 10 })).toBeNull();
  armGesture(a.source);
  driveGestureDrop(a.source, 100);
  expect(first.connections).toEqual([]);
  expect(first.graph.connectedLines).toEqual([]);
  expect(first.removals).toHaveLength(1);
  expect(second.inserts).toEqual([]);
  expect(second.connections).toEqual([]);
  armGesture(b.source);
  driveGestureDrop(b.source, 100);
  expect(second.connections).toHaveLength(1);
  expect(second.graph.connectedLines[0]?.target).toBe(b.target);
  expect(first.graph.connectedLines).toEqual([]);
});

test("invalid declared connections report diagnostics without changing application records or evicting admitted lines", () => {
  const harness = createGraphHarness();
  const { target } = mountConnectedPair(harness.engine);
  const admitted = harness.declare(savedLine).state;
  const other = new NodeState(harness.engine, harness.graph, {
    id: "other",
    initialGeometry: { x: 0, y: 0 },
  });
  other.hydrate();
  const source = new ConnectorState(harness.engine, other, {
    id: "other-out",
    name: "out",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const overflow = {
    id: "overflow",
    fromConnectorId: "other-out",
    toConnectorId: "in-1",
  };
  harness.declare(overflow);
  expect(harness.records.get("saved")).toEqual(savedLine);
  expect(harness.records.get("overflow")).toEqual(overflow);
  expect(target.incomingLines).toEqual([admitted!]);
  expect(harness.graph.connectedLines).toEqual([admitted!]);
  expect(harness.graph.diagnostics).toEqual([
    expect.objectContaining({ code: "capacity-exceeded", lineId: "overflow" }),
  ]);
  expect(harness.connections).toEqual([]);
  expect(harness.removals).toEqual([]);
  target.updateConfig({ rules: { maxIncoming: 2 } });
  harness.graph.commit(() => {});
  expect(harness.graph.connectedLines.map((line) => line.lineId)).toEqual([
    "saved",
    "overflow",
  ]);
  expect(target.incomingLines.map((line) => line.lineId)).toEqual([
    "saved",
    "overflow",
  ]);
  expect(harness.graph.diagnostics).toEqual([]);
});

for (const id of ["", "saved"]) {
  test(`the application ID factory cannot create an invalid or occupied line ID (${JSON.stringify(id)})`, () => {
    const harness = createGraphHarness();
    const { source } = mountConnectedPair(harness.engine);
    harness.declare(savedLine);
    harness.callbacks.createLineId = () => id;
    armGesture(source);
    expect(() => startGestureDrag(source)).toThrow(/id/i);
    expect(harness.inserts).toEqual([]);
    expect(harness.engine.failure?.error).toBeInstanceOf(Error);
    expect(harness.removals).toEqual([]);
    expect(harness.records.get("saved")).toEqual(savedLine);
    expect(harness.records.size).toBe(1);
  });
}

test("final-drop policy is rechecked and refusal is distinguishable from empty space", () => {
  const harness = createGraphHarness();
  const { source } = mountConnectedPair(harness.engine);
  const phases: string[] = [];
  const outcomes: string[] = [];
  source.callbacks.onDragEnd = ({ outcome }) => outcomes.push(outcome);
  harness.callbacks.canConnect = ({ phase }) => {
    phases.push(phase);
    return phase !== "drop";
  };
  armGesture(source);
  driveGestureDrop(source, 100);
  expect(phases).toContain("candidate");
  expect(phases).toContain("drop");
  expect(outcomes).toEqual(["refused"]);
  expect(harness.connections).toEqual([]);
  expect(harness.removals).toHaveLength(1);
  expect(harness.records.size).toBe(0);
  armGesture(source, 8);
  driveGestureDrop(source, 900, 8);
  expect(outcomes).toEqual(["refused", "empty-space"]);
});

test("two active graphs can declare the same line ID without sharing runtime identity", () => {
  const first = createGraphHarness();
  const second = createGraphHarness(first.engine);
  const a = mountConnectedPair(first.engine, first.graph);
  const b = mountConnectedPair(first.engine, second.graph);
  const firstLine = first.declare(savedLine).state;
  const secondLine = second.declare(savedLine).state;
  expect(firstLine).not.toBeNull();
  expect(secondLine).not.toBeNull();
  expect(firstLine).not.toBe(secondLine);
  expect(firstLine?.id).not.toBe(secondLine?.id);
  expect(firstLine?.target).toBe(a.target);
  expect(secondLine?.target).toBe(b.target);
  expect(first.graph.query.get(LineState)).toBe(firstLine);
  expect(second.graph.query.get(LineState)).toBe(secondLine);
  expect(first.graph.diagnostics).toEqual([]);
  expect(second.graph.diagnostics).toEqual([]);
});

for (const shape of ["omitted", "repeated", "asynchronous"] as const) {
  test(`custom adapters must acknowledge commits synchronously and exactly once (${shape})`, () => {
    const harness = createGraphHarness();
    let applied = 0;
    const graph = new GraphController(harness.engine, null, {
      adapter: {
        commit(change) {
          if (shape === "omitted") return;
          change();
          if (shape === "repeated") change();
          if (shape === "asynchronous") return Promise.resolve();
          return undefined;
        },
      },
    });
    graph.hydrate();
    expect(() =>
      graph.commit(() => {
        applied++;
      }),
    ).toThrow(/once|before returning|synchronous/);
    expect(applied).toBe(shape === "omitted" ? 0 : 1);
  });
}

for (const operation of ["connect", "remove"] as const) {
  test(`render handlers cannot acknowledge ${operation} without updating declarations`, () => {
    const harness = createGraphHarness();
    const { source } = mountConnectedPair(harness.engine);
    if (operation === "connect") harness.callbacks.onLineConnect = () => {};
    else harness.callbacks.onLineRemove = () => {};
    armGesture(source);
    expect(() =>
      driveGestureDrop(source, operation === "connect" ? 100 : 900),
    ).toThrow(/synchronously/);
    expect(harness.engine.failure?.error).toBeInstanceOf(Error);
  });
}
