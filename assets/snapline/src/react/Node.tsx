"use client";
import { useNodeGraph } from "./NodeGraph";
import { mountObject } from "@snap-engine/core/internal";
import {
  RuntimeParentContext,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import { replaceCallbacks } from "../internal/binding-callbacks";
import {
  createContext,
  useContext,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type RefCallback,
  type ReactNode,
} from "react";
import {
  NodeState,
  type NodeCallbacks,
  type SnapLineMetadata,
  type InitialNodeGeometry,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";

export const NodeStateContext = createContext<NodeState | null>(null);

const emptyCallbacks: NodeCallbacks = Object.freeze({});

export interface NodeProps {
  /** Stable, application-supplied domain identity within this graph. */
  id: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  initialGeometry: InitialNodeGeometry;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  edgePan?: boolean;
  /** Framework-native attributes and events for the outer node element. */
  elementProps?: HTMLAttributes<HTMLDivElement> & {
    [attribute: `data-${string}`]: string | number | boolean | undefined;
  };
}

/** Binds framework-owned node structure and callback props to one stable state. */
export function Node({
  id,
  children,
  className = "",
  style,
  initialGeometry: seed,
  minWidth,
  minHeight,
  metadata = {},
  callbacks = emptyCallbacks,
  edgePan = true,
  elementProps,
}: NodeProps) {
  const engine = useSnapEngine();
  const nodeDomRef = useRef<HTMLDivElement>(null);
  const parent = useNodeGraph();
  const identity = useRef(id).current;
  if (id !== identity)
    throw new Error(
      "SnapLine identity cannot change after mount; remount with a new key.",
    );
  const initialGeometry = useRef({ ...seed }).current;
  const activated = useRef(false);
  if (!activated.current) {
    delete initialGeometry.width;
    delete initialGeometry.height;
    Object.assign(initialGeometry, seed);
  }

  const node = useObject(
    () =>
      new NodeState(engine, parent, {
        id,
        initialGeometry,
        minWidth,
        minHeight,
        metadata,
        callbacks: { ...callbacks },
        edgePan,
      }),
  );
  useClientLayoutEffect(
    () => replaceCallbacks(node.callbacks, callbacks),
    [node, callbacks],
  );
  useClientLayoutEffect(
    () =>
      mountObject(
        node,
        parent,
        () => {
          if (!activated.current) {
            node.applyInitialGeometry(initialGeometry);
            activated.current = true;
          }
          node.element = nodeDomRef.current!;
          node.hydrate();
          node.scheduleGeometryUpdate();
          return () => {
            node.detachElement();
          };
        },
        true,
        nodeDomRef.current,
      ),
    [node, parent],
  );

  return (
    <RuntimeParentContext.Provider value={node}>
      <NodeStateContext.Provider value={node}>
        <div
          {...elementProps}
          ref={nodeDomRef}
          data-snapline-type="node"
          className={className}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transformOrigin: "top left",
            transform: `translate(${initialGeometry.x}px, ${initialGeometry.y}px)`,
            willChange: "transform",
            ...(initialGeometry.width != null
              ? { width: `${initialGeometry.width}px` }
              : null),
            ...(initialGeometry.height != null
              ? { height: `${initialGeometry.height}px` }
              : null),
            ...style,
          }}
        >
          {children}
        </div>
      </NodeStateContext.Provider>
    </RuntimeParentContext.Provider>
  );
}

/** Callback ref for declaring any descendant as a node drag surface. */
export function useNodeHandle(): RefCallback<HTMLElement> {
  const node = useContext(NodeStateContext);
  const cleanup = useRef<(() => void) | null>(null);
  return (element) => {
    cleanup.current?.();
    cleanup.current = element && node ? node.registerDragHandle(element) : null;
  };
}
