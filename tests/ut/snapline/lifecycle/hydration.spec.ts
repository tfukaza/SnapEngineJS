import { expect, test } from "bun:test";
import { CollisionEngine } from "@snap-engine/core/collision";
import { LineState, NodeState } from "@snap-engine/snapline";
import { createGraphHarness, mountConnectedPair } from "../_support/graph";
import { useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

test("declared connections retain identity across line and same-commit endpoint reactivation", () => {
  const harness = createGraphHarness();
  const { source, target } = mountConnectedPair(harness.engine);
  const binding = harness.declare({
    id: "saved",
    fromConnectorId: "out-1",
    toConnectorId: "in-1",
  });
  const line = binding.state!;
  line.dehydrate();
  expect(
    harness.engine.query.get(line.constructor as typeof LineState, line.id),
  ).toBeNull();
  line.hydrate();
  expect(binding.state).toBe(line);
  harness.graph.commit(() => {
    source.dehydrate();
    source.hydrate();
  });
  expect(binding.state).toBe(line);
  expect(line.target).toBe(target);
  expect(harness.graph.connectedLines).toEqual([line]);
  expect(harness.removals).toEqual([]);
});

test("failed node activation rolls back resources before a replacement uses its domain ID", () => {
  const { engine, graph } = createGraphHarness();
  engine.setCollisionEngine(new CollisionEngine());
  class FailingNode extends NodeState {
    /** Exercises rollback after the real implementation acquired its resources. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      throw new Error("activation failed");
    }
  }
  const failed = new FailingNode(engine, graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "same",
  });
  failed.setSizeState(100, 80);
  expect(() => failed.hydrate()).toThrow("activation failed");
  expect(failed.hydrated).toBe(false);
  expect(graph.query.all(NodeState)).toEqual([]);
  expect(engine.query.get(NodeState, failed.id)).toBeNull();
  expect(engine.collisionEngine!.queryPoint({ x: 20, y: 20 })).toEqual([]);
  const replacement = new NodeState(engine, graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "same",
  });
  replacement.setSizeState(100, 80);
  replacement.hydrate();
  expect(engine.collisionEngine!.queryPoint({ x: 20, y: 20 })).toEqual([
    replacement.hitBox,
  ]);
  expect(graph.query.get(NodeState)).toBe(replacement);
  expect(graph.diagnostics).toEqual([]);
  failed.destroy(false);
});
