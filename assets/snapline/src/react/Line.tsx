"use client";
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useClientLayoutEffect } from "@snap-engine/core/internal/react";
import { linePath, savedLineSnapshot } from "../line-presentation";
import type {
  GeometryWriter,
  LineGeometrySnapshot,
  LineRecord,
  LineState,
  SavedLineGeometry,
} from "@snap-engine/snapline";
import { useNodeGraph } from "./NodeGraph";

export interface LineProps extends LineRecord {
  initialGeometry?: SavedLineGeometry | null;
  className?: string;
  pathClassName?: string;
  pathStyle?: CSSProperties;
  showArrow?: boolean;
  data?: Record<string, string>;
  children?: ReactNode;
  geometryWriter?: GeometryWriter<LineGeometrySnapshot>;
}

/** Declares one connection and paints retained stock or application-owned elements. */
export function Line({
  id,
  fromConnectorId,
  toConnectorId,
  payload,
  initialGeometry,
  className,
  pathClassName = "sl-connector-line",
  pathStyle,
  showArrow = true,
  data = {},
  children,
  geometryWriter,
}: LineProps) {
  const graph = useNodeGraph();
  const markerId = `snapline-arrow-${useId().replace(/:/g, "")}`;
  const svg = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const latest = useRef({
    id,
    fromConnectorId,
    toConnectorId,
    payload,
    geometryWriter,
  });
  latest.current = {
    id,
    fromConnectorId,
    toConnectorId,
    payload,
    geometryWriter,
  };
  const bindingRef = useRef<ReturnType<typeof graph.declareLine> | null>(null);
  const [state, setState] = useState<LineState | null>(null);
  const seed = useRef(
    initialGeometry &&
      initialGeometry.lineId === id &&
      initialGeometry.fromConnectorId === fromConnectorId &&
      initialGeometry.toConnectorId === toConnectorId
      ? savedLineSnapshot(initialGeometry)
      : null,
  ).current;
  const identity = useRef(id).current;
  if (id !== identity)
    throw new Error(
      "Line id cannot change after mount; remount with a new key.",
    );
  if (children !== undefined && !geometryWriter)
    throw new Error("Custom Line children require geometryWriter.");
  useClientLayoutEffect(() => {
    const declaration = graph.declareLine(latest.current);
    bindingRef.current = declaration;
    const stop = declaration.subscribe(setState);
    return () => {
      stop();
      declaration.destroy();
      bindingRef.current = null;
    };
  }, [graph]);
  useClientLayoutEffect(() => {
    bindingRef.current?.update({ id, fromConnectorId, toConnectorId, payload });
  }, [id, fromConnectorId, toConnectorId, payload]);
  const paintedTargets = useRef<{
    state: LineState | null;
    children: ReactNode;
    writer: typeof geometryWriter;
    payload: unknown;
  } | null>(null);

  /** Paints retained targets using the latest application writer. */
  function paint(geometry: LineGeometrySnapshot): void {
    if (!state?.geometryReady) return;
    if (latest.current.geometryWriter) {
      latest.current.geometryWriter(geometry);
      return;
    }
    if (!svg.current || !path.current) return;
    svg.current.style.visibility = "visible";
    svg.current.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
    path.current.setAttribute("d", linePath(geometry));
  }

  useClientLayoutEffect(() => {
    paintedTargets.current = {
      state,
      children,
      writer: geometryWriter,
      payload,
    };
    return state?.bindGeometryWriter(paint);
  }, [state]);
  useClientLayoutEffect(() => {
    const previous = paintedTargets.current;
    if (
      previous?.state === state &&
      previous.children === children &&
      previous.writer === geometryWriter &&
      previous.payload === payload
    )
      return;
    paintedTargets.current = {
      state,
      children,
      writer: geometryWriter,
      payload,
    };
    if (state?.geometryReady) paint(state.geometrySnapshot);
  }, [state, children, geometryWriter, payload]);
  if (!seed && !state) return null;
  if (children !== undefined) return <>{children}</>;
  return (
    <svg
      data-snapline-type="connector-line"
      data-snapline-part="line"
      data-line-id={id}
      className={className}
      {...Object.fromEntries(
        Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
      )}
      height="4"
      width="4"
      ref={svg}
      style={{
        overflow: "visible",
        pointerEvents: "none",
        position: "absolute",
        left: 0,
        top: 0,
        visibility: seed ? "visible" : "hidden",
        transform: seed
          ? `translate3d(${seed.start.x}px, ${seed.start.y}px, 0)`
          : undefined,
        willChange: "transform",
      }}
    >
      <path
        ref={path}
        data-snapline-part="line-path"
        className={pathClassName}
        d={seed ? linePath(seed) : undefined}
        markerEnd={showArrow ? `url(#${markerId})` : undefined}
        style={pathStyle}
      />
      {showArrow && (
        <marker
          id={markerId}
          viewBox="0 0 24 24"
          refX="0"
          refY="12"
          orient="auto"
        >
          <polygon data-snapline-part="line-arrow" points="4,4 20,12 4,22" />
        </marker>
      )}
    </svg>
  );
}
