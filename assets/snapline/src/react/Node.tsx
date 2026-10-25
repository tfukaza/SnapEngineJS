"use client";
import { mountObject } from "@snap-engine/core/internal";
import {
  RuntimeParentContext,
  useRuntimeParent,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  distinctHandlersAllow,
  notifyDistinctHandlers,
} from "../internal/binding-callbacks";
import {
  createContext,
  forwardRef,
  useContext,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type RefCallback,
  type ReactNode,
} from "react";
import {
  NodeMirror,
  type NodeCallbacks,
  type GeometryChangeEvent,
  type NodeResizeEvent,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";

export const NodeMirrorContext = createContext<NodeMirror | null>(null);

export interface NodeProps {
  /** Stable domain identity; minted when omitted (supply for persistence). */
  id?: string;
  children: ReactNode;
  className?: string;
  nodeObject?: NodeMirror | null;
  style?: CSSProperties;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  edgePan?: boolean;
  onGeometryCommit?: (event: GeometryChangeEvent) => void;
  onSizeChange?: (event: NodeResizeEvent) => void;
  /** Framework-native attributes and events for the outer node element. */
  elementProps?: HTMLAttributes<HTMLDivElement>;
}

/** Binds framework-owned node structure and callback props to one stable mirror. */
export const Node = forwardRef<NodeMirror, NodeProps>(function Node(
  {
    id,
    children,
    className = "",
    nodeObject = null,
    style,
    x = 0,
    y = 0,
    width,
    height,
    minWidth,
    minHeight,
    metadata = {},
    callbacks = {},
    edgePan = true,
    onGeometryCommit,
    onSizeChange,
    elementProps,
  },
  ref,
) {
  const engine = useSnapEngine();
  const nodeDomRef = useRef<HTMLDivElement>(null);
  const ownsNodeRef = useRef(nodeObject == null);
  const latestRef = useRef({
    callbacks,
    onGeometryCommit,
    onSizeChange,
  });
  latestRef.current = {
    callbacks,
    onGeometryCommit,
    onSizeChange,
  };

  const parent = useRuntimeParent();
  const initialGeometry = useRef({ x, y, width, height }).current;
  const geometryActivated = useRef(false);

  const node = useObject(
    () =>
      nodeObject ??
      new NodeMirror(engine, null, {
        id,
        minWidth,
        minHeight,
        metadata,
        callbacks: {},
        edgePan,
      }),
  );
  if (!geometryActivated.current)
    Object.assign(initialGeometry, { x, y, width, height });
  useClientLayoutEffect(() => {
    if (!node) return;
    node.worldTransform = { x, y };
    if (width != null || height != null)
      node.setSizeState(
        width ?? node.hitBox.width,
        height ?? node.hitBox.height,
      );
    node.scheduleGeometryWrite();
  }, [node, x, y, width, height]);
  useClientLayoutEffect(
    () =>
      mountObject(
        node,
        parent,
        () => {
          if (node.engine !== engine)
            throw new Error("The injected Node belongs to another Engine.");
          node.element = nodeDomRef.current!;
          geometryActivated.current = true;
          node.hydrate();
          node.remeasureDomGeometry();
          const original = { ...node.callbacks };
          node.callbacks.canStartDrag = (event) =>
            distinctHandlersAllow(
              event,
              original.canStartDrag,
              latestRef.current.callbacks.canStartDrag,
            );
          node.callbacks.resolveDragPosition = (event) =>
            latestRef.current.callbacks.resolveDragPosition?.(event) ??
            original.resolveDragPosition?.(event) ?? { x: event.x, y: event.y };
          node.callbacks.resolveSelectionMode = (event) =>
            latestRef.current.callbacks.resolveSelectionMode?.(event) ??
            original.resolveSelectionMode?.(event) ??
            "replace";
          node.callbacks.resolveNewLine = (event) => {
            const resolver =
              latestRef.current.callbacks.resolveNewLine ??
              original.resolveNewLine;
            return resolver?.(event);
          };
          node.callbacks.onDragStart = (event) =>
            notifyDistinctHandlers(
              event,
              original.onDragStart,
              latestRef.current.callbacks.onDragStart,
            );
          node.callbacks.onDrag = (event) =>
            notifyDistinctHandlers(
              event,
              original.onDrag,
              latestRef.current.callbacks.onDrag,
            );
          node.callbacks.onSelectionChange = (event) =>
            notifyDistinctHandlers(
              event,
              original.onSelectionChange,
              latestRef.current.callbacks.onSelectionChange,
            );
          node.callbacks.onLinesChanged = (event) => {
            notifyDistinctHandlers(
              event,
              original.onLinesChanged,
              latestRef.current.callbacks.onLinesChanged,
            );
          };
          node.callbacks.onSizeChange = (event) => {
            notifyDistinctHandlers(
              event,
              original.onSizeChange,
              latestRef.current.callbacks.onSizeChange,
              latestRef.current.onSizeChange,
            );
          };
          node.callbacks.onGeometryCommit = (event) =>
            notifyDistinctHandlers(
              event,
              original.onGeometryCommit,
              latestRef.current.callbacks.onGeometryCommit,
              latestRef.current.onGeometryCommit,
            );
          return () => {
            node.callbacks.canStartDrag = original.canStartDrag;
            node.callbacks.resolveDragPosition = original.resolveDragPosition;
            node.callbacks.resolveSelectionMode = original.resolveSelectionMode;
            node.callbacks.resolveNewLine = original.resolveNewLine;
            node.callbacks.onDragStart = original.onDragStart;
            node.callbacks.onDrag = original.onDrag;
            node.callbacks.onGeometryCommit = original.onGeometryCommit;
            node.callbacks.onSelectionChange = original.onSelectionChange;
            node.callbacks.onLinesChanged = original.onLinesChanged;
            node.callbacks.onSizeChange = original.onSizeChange;
            node.detachElement();
          };
        },
        ownsNodeRef.current,
        nodeDomRef.current,
      ),
    [node, parent],
  );
  useImperativeHandle(ref, () => node!, [node]);

  return (
    <RuntimeParentContext.Provider value={node}>
      <NodeMirrorContext.Provider value={node}>
        <div
          {...elementProps}
          ref={nodeDomRef}
          data-snapline-type="node"
          className={className}
          style={{
            position: "absolute",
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
      </NodeMirrorContext.Provider>
    </RuntimeParentContext.Provider>
  );
});

/** Callback ref for declaring any descendant as a node drag surface. */
export function useNodeHandle(): RefCallback<HTMLElement> {
  const node = useContext(NodeMirrorContext);
  const cleanup = useRef<(() => void) | null>(null);
  return (element) => {
    cleanup.current?.();
    cleanup.current = element && node ? node.registerDragHandle(element) : null;
  };
}
