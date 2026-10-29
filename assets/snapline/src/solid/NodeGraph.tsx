import {
  batch,
  createContext,
  createRenderEffect,
  splitProps,
  useContext,
  type JSX,
} from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  RuntimeParentContext,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import {
  GraphController,
  type NodeGraphCallbacks,
} from "@snap-engine/snapline";
const GraphContext = createContext<GraphController>();

/** Returns the enclosing explicit graph scope. */
export function useNodeGraph(): GraphController {
  const graph = useContext(GraphContext);
  if (!graph)
    throw new Error("SnapLine components must be rendered inside <NodeGraph>.");
  return graph;
}
export interface NodeGraphProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "ref" | "style"
> {
  callbacks?: NodeGraphCallbacks;
  style?: JSX.CSSProperties;
}

/** Owns a graph scope while Solid owns its declared topology. */
export function NodeGraph(props: NodeGraphProps): JSX.Element {
  const [local, attributes] = splitProps(props, [
    "children",
    "callbacks",
    "style",
  ]);
  const parent = useRuntimeParent();
  const graph = new GraphController(useSnapEngine(), null, {
    adapter: { commit: (change) => batch(change) },
    callbacks: local.callbacks ?? {},
  });
  createRenderEffect(() => {
    graph.callbacks = local.callbacks ?? {};
  });
  let host!: HTMLDivElement;
  const element = (
    <GraphContext.Provider value={graph}>
      <RuntimeParentContext.Provider value={graph}>
        <div
          {...attributes}
          ref={host}
          data-snapline-type="graph"
          style={{ position: "absolute", inset: 0, ...local.style }}
        >
          {local.children}
        </div>
      </RuntimeParentContext.Provider>
    </GraphContext.Provider>
  );
  createAttachment(
    graph,
    parent,
    () => host,
    () => {
      graph.element = host;
      graph.hydrate();
      return () => graph.detachElement();
    },
  );
  return element;
}
