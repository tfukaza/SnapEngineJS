import type { BaseObject } from "@snap-engine/core";
import type { GraphController } from "../controlled-graph";
import type { GraphRegistry } from "./graph-registry";

const roots = new WeakMap<
  object,
  { graph: GraphController; registry: GraphRegistry }
>();

/** Registers an inert graph scope without acquiring browser resources. */
export function registerGraphRoot(
  graph: GraphController,
  registry: GraphRegistry,
): void {
  roots.set(graph, { graph, registry });
}

/** Finds the nearest explicit graph ownership boundary. */
export function getGraphOwner(object: BaseObject): GraphController {
  let current: BaseObject | null = object;
  while (current) {
    if (current.engine !== object.engine) {
      throw new Error("SnapLine ownership must stay within one Engine.");
    }
    const root = roots.get(current);
    if (root) {
      if (object.engine !== root.graph.engine) {
        throw new Error(
          "SnapLine objects cannot belong to a graph in another Engine.",
        );
      }
      return root.graph;
    }
    current = current.parent;
  }
  throw new Error("SnapLine objects require an explicit NodeGraph parent.");
}

/** Accesses topology bookkeeping belonging to the nearest graph root. */
export function getGraphRegistry(object: BaseObject): GraphRegistry {
  return roots.get(getGraphOwner(object))!.registry;
}

/** Validates opaque, application-owned identities without normalizing them. */
export function requireDomainId(id: string | undefined, kind: string): string {
  if (typeof id !== "string" || id.length === 0)
    throw new Error(
      `SnapLine ${kind} requires a nonempty application-supplied id.`,
    );
  return id;
}
