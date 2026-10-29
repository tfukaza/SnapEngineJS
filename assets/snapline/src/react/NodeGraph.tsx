"use client";
import {
  createContext,
  useContext,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useSnapEngine } from "@snap-engine/core/react";
import { mountObject } from "@snap-engine/core/internal";
import {
  RuntimeParentContext,
  useRuntimeParent,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  GraphController,
  type NodeGraphCallbacks,
} from "@snap-engine/snapline";

const GraphContext = createContext<GraphController | null>(null);

/** Returns this component's explicit graph root; use its query for runtime children. */
export function useNodeGraph(): GraphController {
  const graph = useContext(GraphContext);
  if (!graph)
    throw new Error("SnapLine components must be rendered inside <NodeGraph>.");
  return graph;
}

export interface NodeGraphProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  callbacks?: NodeGraphCallbacks;
}

/** Owns one graph scope while React owns all structural descendants. */
export function NodeGraph({
  children,
  callbacks = {},
  style,
  ...props
}: NodeGraphProps) {
  const engine = useSnapEngine();
  const parent = useRuntimeParent();
  const host = useRef<HTMLDivElement>(null);
  const graph = useObject(
    () =>
      new GraphController(engine, null, {
        adapter: { commit: (change) => flushSync(change) },
        callbacks,
      }),
  );
  useClientLayoutEffect(() => {
    graph.callbacks = callbacks;
  }, [graph, callbacks]);
  useClientLayoutEffect(
    () =>
      mountObject(
        graph,
        parent,
        () => {
          graph.element = host.current;
          graph.hydrate();
          return () => graph.detachElement();
        },
        true,
        host.current,
      ),
    [graph, parent],
  );
  return (
    <GraphContext.Provider value={graph}>
      <RuntimeParentContext.Provider value={graph}>
        <div
          {...props}
          ref={host}
          data-snapline-type="graph"
          style={{ position: "absolute", inset: 0, ...style }}
        >
          {children}
        </div>
      </RuntimeParentContext.Provider>
    </GraphContext.Provider>
  );
}
