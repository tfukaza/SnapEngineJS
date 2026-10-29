import { getContext, setContext } from "svelte";
import type { GraphController } from "@snap-engine/snapline";

const graphContext = Symbol("snapline-graph");

/** Publishes an explicitly owned graph to its ordinary descendants. */
export function provideNodeGraph(graph: GraphController): void {
  setContext(graphContext, graph);
}

/** Returns the nearest explicit graph root. */
export function useNodeGraph(): GraphController {
  const graph = getContext<GraphController | undefined>(graphContext);
  if (!graph)
    throw new Error("SnapLine components must be rendered inside <NodeGraph>.");
  return graph;
}
