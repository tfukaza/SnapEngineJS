import {
  distinctHandlersAllow,
  notifyDistinctHandlers,
} from "../internal/binding-callbacks";
import {
  forwardRef,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  GroupNodeMirror,
  type GroupCallbacks,
  type GroupContainEvent,
  type GroupMembershipEvent,
  type NodeCallbacks,
  type GeometryChangeEvent,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { useSnapLineEngine } from "./Engine";
import { NodeMirrorContext } from "./Node";

export interface GroupProps {
  /** Stable domain identity; minted when omitted (supply for persistence). */
  id?: string;
  children?: ReactNode;
  className?: string;
  groupObject?: GroupNodeMirror | null;
  style?: CSSProperties;
  title?: string;
  /** Consumer-rendered header contents. `title` remains the fallback. */
  headerContent?: ReactNode;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  groupCallbacks?: GroupCallbacks;
  canContain?: (event: GroupContainEvent) => boolean;
  edgePan?: boolean;
  onMembershipChange?: (event: GroupMembershipEvent) => void;
  onGeometryCommit?: (event: GeometryChangeEvent) => void;
}

/** Binds a group mirror, its header gesture surface, and framework-owned descendants. */
export const Group = forwardRef<GroupNodeMirror, GroupProps>(function Group(
  {
    id,
    children,
    className = "",
    groupObject = null,
    style,
    title = "Group",
    headerContent,
    x = 0,
    y = 0,
    width = 400,
    height = 300,
    minWidth,
    minHeight,
    metadata = {},
    callbacks = {},
    groupCallbacks = {},
    canContain,
    edgePan = true,
    onMembershipChange,
    onGeometryCommit,
  },
  ref,
) {
  const engine = useSnapLineEngine();
  const boxDomRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const ownsGroupRef = useRef(groupObject == null);
  const groupRef = useRef<GroupNodeMirror | null>(groupObject);
  if (!groupRef.current) {
    groupRef.current = new GroupNodeMirror(engine, null, {
      id,
      width,
      height,
      minWidth,
      minHeight,
      metadata,
      callbacks: {},
      groupCallbacks: {},
      canContain,
      edgePan,
    });
  }
  const group = groupRef.current;
  // Seed SSR and the first paint once; the engine owns size after mount.
  // A live renderer size binding would separate size and transform commits.
  const initialSize = useRef({ width, height }).current;

  const latestRef = useRef({
    callbacks,
    groupCallbacks,
    onMembershipChange,
    onGeometryCommit,
  });
  latestRef.current = {
    callbacks,
    groupCallbacks,
    onMembershipChange,
    onGeometryCommit,
  };

  useImperativeHandle(ref, () => group, [group]);

  useLayoutEffect(() => {
    if (boxDomRef.current) {
      group.element = boxDomRef.current;
      group.remeasureDomGeometry();
    }
    const originalCallbacks = { ...group.callbacks };
    const originalGroupCallbacks = { ...group.groupCallbacks };
    group.callbacks.canStartDrag = (event) =>
      distinctHandlersAllow(
        event,
        originalCallbacks.canStartDrag,
        latestRef.current.callbacks.canStartDrag,
      );
    group.callbacks.resolveSelectionMode = (event) =>
      latestRef.current.callbacks.resolveSelectionMode?.(event) ??
      originalCallbacks.resolveSelectionMode?.(event) ??
      "replace";
    group.callbacks.resolveNewLine = (event) => {
      const resolver =
        latestRef.current.callbacks.resolveNewLine ??
        originalCallbacks.resolveNewLine;
      return resolver?.(event);
    };
    group.callbacks.onDragStart = (event) =>
      notifyDistinctHandlers(
        event,
        originalCallbacks.onDragStart,
        latestRef.current.callbacks.onDragStart,
      );
    group.callbacks.onDrag = (event) =>
      notifyDistinctHandlers(
        event,
        originalCallbacks.onDrag,
        latestRef.current.callbacks.onDrag,
      );
    group.callbacks.onSelectionChange = (event) =>
      notifyDistinctHandlers(
        event,
        originalCallbacks.onSelectionChange,
        latestRef.current.callbacks.onSelectionChange,
      );
    group.groupCallbacks.onMembershipChange = (event) =>
      notifyDistinctHandlers(
        event,
        originalGroupCallbacks.onMembershipChange,
        latestRef.current.groupCallbacks.onMembershipChange,
        latestRef.current.onMembershipChange,
      );
    group.callbacks.onGeometryCommit = (event) =>
      notifyDistinctHandlers(
        event,
        originalCallbacks.onGeometryCommit,
        latestRef.current.callbacks.onGeometryCommit,
        latestRef.current.onGeometryCommit,
      );
    group.callbacks.onSizeChange = (event) => {
      notifyDistinctHandlers(
        event,
        originalCallbacks.onSizeChange,
        latestRef.current.callbacks.onSizeChange,
      );
    };
    // Header is the only move surface. setSizeState seeds the collision
    // footprint; core writes live resize geometry directly to this element.
    const unregisterHandle = headerRef.current
      ? group.registerDragHandle(headerRef.current)
      : undefined;
    // Seed membership once siblings have mounted and had hit boxes measured.
    group.schedule(() => group.refreshMembership(true), {
      stage: "WRITE_3",
      queueId: `${group.id}-seed`,
    });
    const boundElement = boxDomRef.current;

    return () => {
      unregisterHandle?.();
      group.callbacks.canStartDrag = originalCallbacks.canStartDrag;
      group.callbacks.resolveSelectionMode =
        originalCallbacks.resolveSelectionMode;
      group.callbacks.resolveNewLine = originalCallbacks.resolveNewLine;
      group.callbacks.onDragStart = originalCallbacks.onDragStart;
      group.callbacks.onDrag = originalCallbacks.onDrag;
      group.callbacks.onGeometryCommit = originalCallbacks.onGeometryCommit;
      group.callbacks.onSelectionChange = originalCallbacks.onSelectionChange;
      group.callbacks.onSizeChange = originalCallbacks.onSizeChange;
      group.groupCallbacks.onMembershipChange =
        originalGroupCallbacks.onMembershipChange;
      if (ownsGroupRef.current) {
        group.destroy(false);
      } else if (boundElement) {
        group.detachElement(boundElement);
      }
    };
  }, [group]);

  // One engine commit keeps position and size in the same painted frame.
  useLayoutEffect(() => {
    group.worldTransform = { x, y };
    group.setSizeState(width, height);
    group.scheduleGeometryWrite();
  }, [group, x, y, width, height]);

  return (
    <NodeMirrorContext.Provider value={group}>
      <div
        ref={boxDomRef}
        data-snapline-type="group"
        className={`snapline-group ${className}`}
        style={{
          position: "absolute",
          transformOrigin: "top left",
          willChange: "transform",
          boxSizing: "border-box",
          pointerEvents: "none",
          width: `${initialSize.width}px`,
          height: `${initialSize.height}px`,
          ...style,
        }}
      >
        <header
          ref={headerRef}
          data-snapline-part="group-header"
          style={{ pointerEvents: "auto", cursor: "grab" }}
        >
          {headerContent ?? <span>{title}</span>}
        </header>
        <div style={{ pointerEvents: "none" }}>{children}</div>
      </div>
    </NodeMirrorContext.Provider>
  );
});
