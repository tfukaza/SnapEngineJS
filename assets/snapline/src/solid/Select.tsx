import { createRenderEffect, type JSX } from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import {
  RectSelectController,
  type SelectCallbacks,
} from "@snap-engine/snapline";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { useNodeGraph } from "./NodeGraph";
export interface SelectProps {
  class?: string;
  id?: string;
  style?: JSX.CSSProperties;
  callbacks?: SelectCallbacks;
}

/** Retains a selection rectangle whose geometry is painted by the controller. */
export function Select(props: SelectProps): JSX.Element {
  const parent = useRuntimeParent();
  const select = new RectSelectController(useSnapEngine(), useNodeGraph(), {
    callbacks: { ...props.callbacks },
  });
  createRenderEffect(() =>
    replaceCallbacks(select.callbacks, props.callbacks ?? {}),
  );
  let host!: HTMLDivElement;
  const element = (
    <div
      ref={host}
      id={props.id ?? "select-container"}
      class={props.class}
      data-snapline-type="selection"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        "transform-origin": "top left",
        "pointer-events": "none",
        display: "none",
        width: 0,
        height: 0,
        transform: "translate3d(0px, 0px, 0)",
        ...props.style,
      }}
    />
  );
  createAttachment(
    select,
    parent,
    () => host,
    () => {
      select.hydrate();
      const release = select.bindGeometryWriter((rect) => {
        host.style.display = rect.visible ? "block" : "none";
        host.style.width = `${rect.width}px`;
        host.style.height = `${rect.height}px`;
        host.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
      });
      return () => {
        release();
        select.detachElement();
      };
    },
  );
  return element;
}
