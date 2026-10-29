import {
  createContext,
  createRenderEffect,
  onCleanup,
  useContext,
  type JSX,
} from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  RuntimeParentContext,
} from "@snap-engine/core/internal/solid";
import {
  NodeState,
  type NodeCallbacks,
  type SnapLineMetadata,
  type InitialNodeGeometry,
} from "@snap-engine/snapline";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { useNodeGraph } from "./NodeGraph";
export const NodeStateContext = createContext<NodeState>();
export interface NodeProps {
  id: string;
  children?: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties;
  initialGeometry: InitialNodeGeometry;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  edgePan?: boolean;
  elementProps?: JSX.HTMLAttributes<HTMLDivElement>;
}

/** Owns stable node state and preserves engine-authored geometry across reactive updates. */
export function Node(props: NodeProps): JSX.Element {
  const parent = useNodeGraph();
  const identity = props.id;
  const seed = { ...props.initialGeometry };
  const node = new NodeState(useSnapEngine(), parent, {
    id: identity,
    initialGeometry: seed,
    minWidth: props.minWidth,
    minHeight: props.minHeight,
    metadata: props.metadata,
    callbacks: { ...props.callbacks },
    edgePan: props.edgePan,
  });
  let activated = false;
  createRenderEffect(() => {
    if (props.id !== identity)
      throw new Error("Changing Node identity requires remounting.");
    replaceCallbacks(node.callbacks, props.callbacks ?? {});
  });
  let host!: HTMLDivElement;
  const element = (
    <RuntimeParentContext.Provider value={node}>
      <NodeStateContext.Provider value={node}>
        <div
          {...props.elementProps}
          ref={host}
          data-snapline-type="node"
          class={props.class}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            "transform-origin": "top left",
            transform: `translate(${seed.x}px, ${seed.y}px)`,
            "will-change": "transform",
            width: seed.width == null ? undefined : `${seed.width}px`,
            height: seed.height == null ? undefined : `${seed.height}px`,
            ...props.style,
          }}
        >
          {props.children}
        </div>
      </NodeStateContext.Provider>
    </RuntimeParentContext.Provider>
  );
  createAttachment(
    node,
    parent,
    () => host,
    () => {
      if (!activated) {
        node.applyInitialGeometry(props.initialGeometry);
        activated = true;
      }
      node.element = host;
      node.hydrate();
      node.scheduleGeometryUpdate();
      return () => node.detachElement();
    },
  );
  return element;
}

/** Registers a descendant drag surface through Solid's native callback ref. */
export function useNodeHandle(): (element: HTMLElement) => void {
  const node = useContext(NodeStateContext);
  let release: (() => void) | undefined;
  onCleanup(() => release?.());
  return (element) => {
    release?.();
    release = node?.registerDragHandle(element);
  };
}
