import { expect, test } from "bun:test";
import { NodeState } from "@snap-engine/snapline";
import { useEngineEnvironment } from "../../_support/engine";
import { graphFor, createGraphHarness } from "../_support/graph";

useEngineEnvironment();

test("selection observers report settled membership and ignore repeated assignments", async () => {
  const { engine, graph } = createGraphHarness();
  const first = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  const second = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  first.hydrate();
  second.hydrate();
  const received: NodeState[][] = [];
  graph.subscribeSelection((selection) => received.push([...selection]));
  first.setSelected(true);
  second.setSelected(true);
  first.setSelected(false);
  await Promise.resolve();
  expect(received).toEqual([[], [second]]);
  second.setSelected(true);
  first.setSelected(false);
  await Promise.resolve();
  expect(received).toEqual([[], [second]]);
});

test("selected node activation, deactivation and destruction notify current live selection", async () => {
  const { engine, graph } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  const received: NodeState[][] = [];
  node.setSelected(true);
  await Promise.resolve();
  graph.subscribeSelection((current) => {
    const selection = [...current];
    expect(selection.every((value) => value.hydrated)).toBe(true);
    received.push(selection);
  });
  node.hydrate();
  await Promise.resolve();
  node.dehydrate();
  await Promise.resolve();
  node.hydrate();
  await Promise.resolve();
  node.destroy(false);
  await Promise.resolve();
  expect(received).toEqual([[], [node], [], [node], []]);
});

test("selection subscriptions dispose independently and remain isolated to their engine", async () => {
  const { engine, graph } = createGraphHarness();
  const { engine: sibling, graph: siblingGraph } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  const other = new NodeState(sibling, graphFor(sibling), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${sibling.createId()}`,
  });
  other.hydrate();
  let first = 0;
  let second = 0;
  let foreign = 0;
  const stop = graph.subscribeSelection(() => first++);
  graph.subscribeSelection(() => second++);
  siblingGraph.subscribeSelection(() => foreign++);
  node.setSelected(true);
  await Promise.resolve();
  expect([first, second, foreign]).toEqual([2, 2, 1]);
  stop();
  stop();
  node.setSelected(false);
  other.setSelected(true);
  await Promise.resolve();
  expect([first, second, foreign]).toEqual([2, 3, 2]);
});
