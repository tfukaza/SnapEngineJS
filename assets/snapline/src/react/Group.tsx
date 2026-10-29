"use client";
import { useNodeGraph } from "./NodeGraph";
import { mountObject } from "@snap-engine/core/internal";

import {
  RuntimeParentContext,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { useRef, type CSSProperties, type ReactNode } from "react";
import {
  GroupState,
  type GroupCallbacks,
  type GroupContainEvent,
  type NodeCallbacks,
  type SnapLineMetadata,
  type InitialNodeGeometry,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";
import { NodeStateContext } from "./Node";

const emptyCallbacks: NodeCallbacks = Object.freeze({});
const emptyGroupCallbacks: GroupCallbacks = Object.freeze({});

export interface GroupProps {
  /** Stable, application-supplied domain identity within this graph. */
  id: string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  title?: string;
  /** Consumer-rendered header contents. `title` remains the fallback. */
  headerContent?: ReactNode;
  initialGeometry: InitialNodeGeometry;
  minWidth?: number;
  minHeight?: number;
  metadata?: SnapLineMetadata;
  callbacks?: NodeCallbacks;
  groupCallbacks?: GroupCallbacks;
  canContain?: (event: GroupContainEvent) => boolean;
  edgePan?: boolean;
}

/** Binds a group state, its header gesture surface, and framework-owned descendants. */
export function Group({
  id,
  children,
  className = "",
  style,
  title = "Group",
  headerContent,
  initialGeometry: seed,
  minWidth,
  minHeight,
  metadata = {},
  callbacks = emptyCallbacks,
  groupCallbacks = emptyGroupCallbacks,
  canContain,
  edgePan = true,
}: GroupProps) {
  const engine = useSnapEngine();
  const boxDomRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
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

  const group = useObject(
    () =>
      new GroupState(engine, parent, {
        id,
        initialGeometry,
        minWidth,
        minHeight,
        metadata,
        callbacks: { ...callbacks },
        groupCallbacks: { ...groupCallbacks },
        canContain,
        edgePan,
      }),
  );
  useClientLayoutEffect(
    () => replaceCallbacks(group.callbacks, callbacks),
    [group, callbacks],
  );
  useClientLayoutEffect(
    () => replaceCallbacks(group.groupCallbacks, groupCallbacks),
    [group, groupCallbacks],
  );
  useClientLayoutEffect(
    () =>
      mountObject(
        group,
        parent,
        () => {
          if (!activated.current) {
            group.applyInitialGeometry(initialGeometry);
            activated.current = true;
          }
          group.element = boxDomRef.current!;
          group.hydrate();
          group.scheduleGeometryUpdate();
          const unregisterHandle = headerRef.current
            ? group.registerDragHandle(headerRef.current)
            : undefined;
          group.schedule(() => group.refreshMembership(true), {
            stage: "WRITE_3",
            taskId: `${group.id}-seed`,
          });
          return () => {
            unregisterHandle?.();
            group.detachElement();
          };
        },
        true,
        boxDomRef.current,
      ),
    [group, parent],
  );

  // One engine commit keeps position and size in the same painted frame.

  return (
    <RuntimeParentContext.Provider value={group}>
      <NodeStateContext.Provider value={group}>
        <div
          ref={boxDomRef}
          data-snapline-type="group"
          className={`snapline-group ${className}`}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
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
            style={{ pointerEvents: "auto" }}
          >
            {headerContent ?? <span>{title}</span>}
          </header>
          <div style={{ pointerEvents: "none" }}>{children}</div>
        </div>
      </NodeStateContext.Provider>
    </RuntimeParentContext.Provider>
  );
}
