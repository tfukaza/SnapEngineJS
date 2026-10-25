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
  forwardRef,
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
import { useSnapEngine } from "@snap-engine/core/react";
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
  const engine = useSnapEngine();
  const boxDomRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const ownsGroupRef = useRef(groupObject == null);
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

  const parent = useRuntimeParent();
  const initialGeometry = useRef({ x, y, width, height }).current;
  const geometryActivated = useRef(false);

  const group = useObject(
    () =>
      groupObject ??
      new GroupNodeMirror(engine, null, {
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
      }),
  );
  if (!geometryActivated.current)
    Object.assign(initialGeometry, { x, y, width, height });
  useClientLayoutEffect(() => {
    if (!group) return;
    group.worldTransform = { x, y };
    group.setSizeState(width, height);
    group.scheduleGeometryWrite();
  }, [group, x, y, width, height]);
  useClientLayoutEffect(
    () =>
      mountObject(
        group,
        parent,
        () => {
          if (group.engine !== engine)
            throw new Error("The injected Group belongs to another Engine.");
          group.element = boxDomRef.current!;
          geometryActivated.current = true;
          group.hydrate();
          group.remeasureDomGeometry();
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
          const unregisterHandle = headerRef.current
            ? group.registerDragHandle(headerRef.current)
            : undefined;
          group.schedule(() => group.refreshMembership(true), {
            stage: "WRITE_3",
            queueId: `${group.id}-seed`,
          });
          return () => {
            unregisterHandle?.();
            group.callbacks.canStartDrag = originalCallbacks.canStartDrag;
            group.callbacks.resolveSelectionMode =
              originalCallbacks.resolveSelectionMode;
            group.callbacks.resolveNewLine = originalCallbacks.resolveNewLine;
            group.callbacks.onDragStart = originalCallbacks.onDragStart;
            group.callbacks.onDrag = originalCallbacks.onDrag;
            group.callbacks.onGeometryCommit =
              originalCallbacks.onGeometryCommit;
            group.callbacks.onSelectionChange =
              originalCallbacks.onSelectionChange;
            group.callbacks.onSizeChange = originalCallbacks.onSizeChange;
            group.groupCallbacks.onMembershipChange =
              originalGroupCallbacks.onMembershipChange;
            group.detachElement();
          };
        },
        ownsGroupRef.current,
        boxDomRef.current,
      ),
    [group, parent],
  );
  useImperativeHandle(ref, () => group!, [group]);

  // One engine commit keeps position and size in the same painted frame.

  return (
    <RuntimeParentContext.Provider value={group}>
      <NodeMirrorContext.Provider value={group}>
        <div
          ref={boxDomRef}
          data-snapline-type="group"
          className={`snapline-group ${className}`}
          style={{
            position: "absolute",
            transformOrigin: "top left",
            transform: `translate(${initialGeometry.x}px, ${initialGeometry.y}px)`,
            willChange: "transform",
            boxSizing: "border-box",
            pointerEvents: "none",
            width: `${initialGeometry.width}px`,
            height: `${initialGeometry.height}px`,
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
    </RuntimeParentContext.Provider>
  );
});
