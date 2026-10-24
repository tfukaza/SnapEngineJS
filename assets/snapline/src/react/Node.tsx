import {
  distinctHandlersAllow,
  notifyDistinctHandlers,
} from "../internal/binding-callbacks";
import {
  createContext,
  forwardRef,
  useLayoutEffect,
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type HTMLAttributes,
  type RefCallback,
  type ReactNode,
} from "react";
import {
  LineMirror,
  NodeMirror,
  type NodeCallbacks,
  type GeometryChangeEvent,
  type NodeResizeEvent,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { useSnapLineEngine } from "./Engine";
import { Line } from "./Line";

export const NodeMirrorContext = createContext<NodeMirror | null>(null);

export interface NodeProps {
  /** Stable domain identity; minted when omitted (supply for persistence). */
  id?: string;
  children: ReactNode;
  className?: string;
  /** One renderer for every line leaving this node. */
  lineComponent?: ComponentType<{ line: LineMirror }>;
  /**
   * Picks a renderer per line, so a data edge and a control edge leaving the
   * same node can look different. Falls back to `lineComponent` when it
   * returns nothing.
   *
   * Resolved at render time, not at line creation: hydration never runs the
   * creation callback (a reloaded graph builds its lines through the
   * reconciler), so resolving from the line is what makes a line you just drew
   * and the same line after a refresh render identically. Branch on
   * serializable data you put in the payload — never store a component
   * reference in a record.
   */
  resolveLineComponent?: (
    line: LineMirror,
  ) => ComponentType<{ line: LineMirror }> | null | undefined;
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
    lineComponent: LineRenderer = Line,
    resolveLineComponent,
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
  const engine = useSnapLineEngine();
  const nodeDomRef = useRef<HTMLDivElement>(null);
  const ownsNodeRef = useRef(nodeObject == null);
  const nodeRef = useRef<NodeMirror | null>(nodeObject);
  if (!nodeRef.current) {
    nodeRef.current = new NodeMirror(engine, null, {
      id,
      minWidth,
      minHeight,
      metadata,
      callbacks: {},
      edgePan,
    });
  }
  const node = nodeRef.current;
  const [lineList, setLineList] = useState<LineMirror[]>(
    node.getAllOutgoingLines(),
  );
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

  useImperativeHandle(ref, () => node, [node]);

  useLayoutEffect(() => {
    if (nodeDomRef.current) {
      node.element = nodeDomRef.current;
      node.remeasureDomGeometry();
    }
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
        latestRef.current.callbacks.resolveNewLine ?? original.resolveNewLine;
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
      setLineList([...event.lines]);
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
    setLineList([...node.getAllOutgoingLines()]);
    const boundElement = nodeDomRef.current;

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
      if (ownsNodeRef.current) {
        node.destroy(false);
      } else if (boundElement) {
        node.detachElement(boundElement);
      }
    };
  }, [node]);

  useLayoutEffect(() => {
    node.worldTransform = { x, y };
    node.writeTransformAndLines();
  }, [node, x, y]);

  useLayoutEffect(() => {
    if (!node.element || (width == null && height == null)) return;
    const nextWidth = width ?? node.hitBox.width;
    const nextHeight = height ?? node.hitBox.height;
    if (width != null) node.element.style.width = `${width}px`;
    if (height != null) node.element.style.height = `${height}px`;
    node.setSizeState(nextWidth, nextHeight);
    node.remeasureDomGeometry();
  }, [node, width, height]);

  return (
    <NodeMirrorContext.Provider value={node}>
      {lineList.map((line) => (
        <LineForLine
          key={line.lineId}
          line={line}
          resolve={resolveLineComponent}
          fallback={LineRenderer}
        />
      ))}
      <div
        {...elementProps}
        ref={nodeDomRef}
        data-snapline-type="node"
        className={className}
        style={{
          position: "absolute",
          transformOrigin: "top left",
          willChange: "transform",
          ...(width != null ? { width: `${width}px` } : null),
          ...(height != null ? { height: `${height}px` } : null),
          ...style,
        }}
      >
        {children}
      </div>
    </NodeMirrorContext.Provider>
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

/** Per-line renderer resolution, evaluated at render time. */
function LineForLine({
  line,
  resolve,
  fallback: Fallback,
}: {
  line: LineMirror;
  resolve?: (
    line: LineMirror,
  ) => ComponentType<{ line: LineMirror }> | null | undefined;
  fallback: ComponentType<{ line: LineMirror }>;
}) {
  const Resolved = resolve?.(line) ?? Fallback;
  return <Resolved line={line} />;
}
