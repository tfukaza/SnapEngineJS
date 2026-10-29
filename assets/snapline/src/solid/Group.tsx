import { createRenderEffect, type JSX } from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  RuntimeParentContext,
} from "@snap-engine/core/internal/solid";
import {
  GroupState,
  type GroupCallbacks,
  type GroupContainEvent,
} from "@snap-engine/snapline";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { NodeStateContext, type NodeProps } from "./Node";
import { useNodeGraph } from "./NodeGraph";
export interface GroupProps extends Omit<NodeProps, "elementProps"> {
  title?: string;
  headerContent?: JSX.Element;
  groupCallbacks?: GroupCallbacks;
  canContain?: (event: GroupContainEvent) => boolean;
}

/** Owns a graph group and its header drag surface. */
export function Group(props: GroupProps): JSX.Element {
  const graph = useNodeGraph();
  const identity = props.id;
  const seed = { ...props.initialGeometry };
  const group = new GroupState(useSnapEngine(), graph, {
    id: identity,
    initialGeometry: seed,
    minWidth: props.minWidth,
    minHeight: props.minHeight,
    metadata: props.metadata,
    callbacks: { ...props.callbacks },
    groupCallbacks: { ...props.groupCallbacks },
    canContain: props.canContain,
    edgePan: props.edgePan,
  });
  let activated = false;
  createRenderEffect(() => {
    if (identity !== props.id)
      throw new Error("Changing Group identity requires remounting.");
    replaceCallbacks(group.callbacks, props.callbacks ?? {});
    replaceCallbacks(group.groupCallbacks, props.groupCallbacks ?? {});
  });
  let host!: HTMLDivElement;
  let header!: HTMLElement;
  const element = (
    <RuntimeParentContext.Provider value={group}>
      <NodeStateContext.Provider value={group}>
        <div
          ref={host}
          data-snapline-type="group"
          class={`snapline-group ${props.class ?? ""}`}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            "transform-origin": "top left",
            transform: `translate(${seed.x}px, ${seed.y}px)`,
            "will-change": "transform",
            "box-sizing": "border-box",
            "pointer-events": "none",
            width: seed.width == null ? undefined : `${seed.width}px`,
            height: seed.height == null ? undefined : `${seed.height}px`,
            ...props.style,
          }}
        >
          <header
            ref={header}
            data-snapline-part="group-header"
            style={{ "pointer-events": "auto" }}
          >
            {props.headerContent ?? <span>{props.title ?? "Group"}</span>}
          </header>
          <div style={{ "pointer-events": "none" }}>{props.children}</div>
        </div>
      </NodeStateContext.Provider>
    </RuntimeParentContext.Provider>
  );
  createAttachment(
    group,
    graph,
    () => host,
    () => {
      if (!activated) {
        group.applyInitialGeometry(props.initialGeometry);
        activated = true;
      }
      group.element = host;
      group.hydrate();
      group.scheduleGeometryUpdate();
      const release = group.registerDragHandle(header);
      group.schedule(() => group.refreshMembership(true), {
        stage: "WRITE_3",
        taskId: `${group.id}-seed`,
      });
      return () => {
        release();
        group.detachElement();
      };
    },
  );
  return element;
}
