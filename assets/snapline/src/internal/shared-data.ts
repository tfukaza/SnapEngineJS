import { GraphRegistry } from "./graph-registry";

/** The per-engine registry, lazy-created on first access. */
export function getGraphRegistry(engine: {
  data: Record<string, any>;
}): GraphRegistry {
  engine.data.snapLineRegistry ??= new GraphRegistry(engine);
  return engine.data.snapLineRegistry as GraphRegistry;
}
