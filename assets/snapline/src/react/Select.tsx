"use client";
import { useNodeGraph } from "./NodeGraph";
import { mountObject } from "@snap-engine/core/internal";
import {
  useRuntimeParent,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import { useRef, type CSSProperties } from "react";
import {
  RectSelectController,
  type SelectCallbacks,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";

export interface SelectProps {
  className?: string;
  id?: string;
  style?: CSSProperties;
  callbacks?: SelectCallbacks;
}

/** Renders a retained rectangle whose geometry is owned by the engine’s selection controller. */
export function Select({
  className,
  id = "select-container",
  style,
  callbacks = {},
}: SelectProps) {
  const engine = useSnapEngine();
  const graph = useNodeGraph();
  const selectDomRef = useRef<HTMLDivElement>(null);
  const parent = useRuntimeParent();

  const select = useObject(
    () => new RectSelectController(engine, graph, { callbacks }),
  );
  useClientLayoutEffect(
    () =>
      mountObject(
        select,
        parent,
        () => {
          select.hydrate();
          const unbind = select.bindGeometryWriter((rect) => {
            const element = selectDomRef.current;
            if (!element) return;
            element.style.display = rect.visible ? "block" : "none";
            element.style.width = `${rect.width}px`;
            element.style.height = `${rect.height}px`;
            element.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
          });
          return () => {
            unbind();
            select.detachElement();
          };
        },
        true,
        selectDomRef.current,
      ),
    [select, parent],
  );

  return (
    <div
      id={id}
      ref={selectDomRef}
      className={className}
      data-snapline-type="selection"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        transformOrigin: "top left",
        pointerEvents: "none",
        display: "none",
        width: 0,
        height: 0,
        transform: "translate3d(0px, 0px, 0)",
        ...style,
      }}
    />
  );
}
