"use client";
import { useNodeGraph } from "./NodeGraph";
import { useRef, type CSSProperties } from "react";
import { mountObject } from "@snap-engine/core/internal";
import {
  useObject,
  useRuntimeParent,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import { MinimapController, type MinimapTheme } from "../index";
import { bindMinimapCanvas } from "../internal/minimap-canvas-binding";

export interface MinimapProps {
  padding: number;
  theme: MinimapTheme;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/** Owns a decorative canvas while the engine schedules its geometry and painting. */
export function Minimap({
  padding,
  theme,
  className,
  style,
  id,
}: MinimapProps) {
  const graph = useNodeGraph();
  const parent = useRuntimeParent();
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useObject(() => new MinimapController(graph, { padding }));
  const binding = useRef<ReturnType<typeof bindMinimapCanvas> | null>(null);
  const latestTheme = useRef(theme);
  latestTheme.current = theme;
  useClientLayoutEffect(
    () =>
      mountObject(
        controller,
        parent,
        () => {
          controller.hydrate();
          const current = bindMinimapCanvas(
            controller,
            canvas.current!,
            latestTheme.current,
          );
          binding.current = current;
          return () => {
            current.dispose();
            binding.current = null;
          };
        },
        true,
        null,
      ),
    [controller, parent],
  );
  useClientLayoutEffect(() => {
    controller.padding = padding;
  }, [controller, padding]);
  useClientLayoutEffect(() => {
    if (binding.current) binding.current.theme = theme;
  }, [theme]);
  return (
    <canvas
      ref={canvas}
      id={id}
      className={className}
      style={{ ...style, pointerEvents: "none" }}
      aria-hidden="true"
      data-snapline-type="minimap"
    />
  );
}
