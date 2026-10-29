import { expect, test } from "bun:test";
import { CollisionEngine } from "@snap-engine/core/collision";
import {
  NodeMirror,
  ConnectorMirror,
  LineMirror,
  query,
  attachControlledGraph,
} from "@snap-engine/snapline";
import { createEngineEnvironment } from "../../_support/engine";

test("connected lines retain identity and settled query membership across rehydration", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const first = new NodeMirror(engine, null, { id: "first" });
  const second = new NodeMirror(engine, null, { id: "second" });
  first.hydrate();
  second.hydrate();
  const source = new ConnectorMirror(engine, first, { id: "out", name: "out" });
  const target = new ConnectorMirror(engine, second, { id: "in", name: "in" });
  source.hydrate();
  target.hydrate();
  const graph = attachControlledGraph(engine, {
    onLineChangeRequest: () => [],
  });
  try {
    graph.setCanonicalGraph({
      lines: [{ id: "saved", fromConnectorId: "out", toConnectorId: "in" }],
    });
    graph.flush();
    const line = query(engine).line("saved")!;
    expect(line).not.toBeNull();
    line.dehydrate();
    expect(query(engine).line("saved")).toBeNull();
    line.hydrate();
    expect(query(engine).line("saved")).toBe(line);
    source.dehydrate();
    source.hydrate();
    expect(query(engine).line("saved")).toBe(line);
    expect(line.target).toBe(target);
    const staged = new LineMirror(engine, source, { id: "pending" });
    staged.hydrate();
    staged.stageTarget(target, null, null);
    staged.dehydrate();
    staged.hydrate();
    expect(query(engine).line("pending")).toBeNull();
    expect(staged.phase).toBe("staged");
    staged.destroy(false);
  } finally {
    graph.dispose();
    environment.cleanup();
  }
});

test("failed asset activation rolls back acquired resources before a replacement uses its domain ID", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  engine.setCollisionEngine(new CollisionEngine());
  class FailingNode extends NodeMirror {
    /** Fails after the real node has acquired its collider, gestures, and registry entry. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      throw new Error("activation failed");
    }
  }
  const failed = new FailingNode(engine, null, { id: "same" });
  failed.setSizeState(100, 80);
  try {
    expect(() => failed.hydrate()).toThrow("activation failed");
    expect(failed.hydrated).toBe(false);
    expect(query(engine).node("same")).toBeNull();
    expect(engine.query.get(NodeMirror, failed.id)).toBeNull();
    expect(engine.collisionEngine!.queryPoint({ x: 20, y: 20 })).toEqual([]);
    const replacement = new NodeMirror(engine, null, { id: "same" });
    replacement.setSizeState(100, 80);
    replacement.hydrate();
    expect(engine.collisionEngine!.queryPoint({ x: 20, y: 20 })).toEqual([
      replacement.hitBox,
    ]);
    expect(query(engine).node("same")).toBe(replacement);
    expect(query(engine).diagnostics()).toEqual([]);
  } finally {
    failed.destroy(false);
    environment.cleanup();
  }
});
