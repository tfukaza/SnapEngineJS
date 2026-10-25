"use client";
import { useClientLayoutEffect } from "@snap-engine/core/internal/react";
import { linePath as pathForGeometry } from "../line-presentation";
import { useRef, type CSSProperties } from "react";
import type { LineRenderEntry } from "@snap-engine/snapline";

export interface LineProps {
  line: LineRenderEntry;
  className?: string;
  pathClassName?: string;
  pathStyle?: CSSProperties;
  showArrow?: boolean;
  data?: Record<string, string>;
}

/** Renders retained SVG structure and binds its geometry to the line mirror. */
export function Line({
  line,
  className,
  pathClassName = "sl-connector-line",
  pathStyle,
  showArrow = true,
  data = {},
}: LineProps) {
  const lineDomRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const initialGeometry = useRef(line.initialGeometry).current;

  useClientLayoutEffect(() => {
    return line.mirror?.bindGeometryWriter((geometry) => {
      if (!line.mirror?.geometryReady) return;
      const svg = lineDomRef.current;
      const path = pathRef.current;
      if (!svg || !path) return;
      svg.style.visibility = "visible";
      svg.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
      path.setAttribute("d", pathForGeometry(geometry));
    });
  }, [line.mirror]);

  return (
    <svg
      data-snapline-type="connector-line"
      data-line-id={line.id}
      className={className}
      {...Object.fromEntries(
        Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
      )}
      height="4"
      ref={lineDomRef}
      style={{
        overflow: "visible",
        pointerEvents: "none",
        position: "absolute",
        visibility: initialGeometry ? "visible" : "hidden",
        transform: initialGeometry
          ? `translate3d(${initialGeometry.start.x}px, ${initialGeometry.start.y}px, 0)`
          : undefined,
        willChange: "transform",
        zIndex: 1000,
      }}
      width="4"
    >
      <path
        ref={pathRef}
        className={pathClassName}
        d={initialGeometry ? pathForGeometry(initialGeometry) : undefined}
        markerEnd={showArrow ? `url(#arrow-${line.id})` : undefined}
        style={{
          fill: "none",
          stroke: "#545454",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          strokeWidth: 4,
          ...pathStyle,
        }}
      />
      {showArrow ? (
        <marker
          id={`arrow-${line.id}`}
          viewBox="0 0 24 24"
          refX="0"
          refY="12"
          orient="auto"
        >
          <polygon points="4,4 20,12 4,22" fill="#545454" />
        </marker>
      ) : null}
    </svg>
  );
}
