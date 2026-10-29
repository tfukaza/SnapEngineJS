"use client";
import { useNodeGraph } from "./NodeGraph";
import { useRef } from "react";
import { useSnapEngine } from "@snap-engine/core/react";
import { useClientLayoutEffect } from "@snap-engine/core/internal/react";
import { mountObject } from "@snap-engine/core/internal";
import { CameraControl } from "@snap-engine/snapzap";
import {
  GraphCameraController,
  type GraphCameraConfig,
} from "@snap-engine/snapline";

export interface GraphCameraProps {
  config: GraphCameraConfig;
  cameraId?: string;
}

/** Owns graph-camera commands independently of toolbar presentation. */
export function GraphCamera({ config, cameraId }: GraphCameraProps) {
  const engine = useSnapEngine();
  const graph = useNodeGraph();
  const latest = useRef(config);
  latest.current = config;
  const active = useRef<GraphCameraController | null>(null);
  useClientLayoutEffect(() => {
    let release: (() => void) | undefined;
    const stop = engine.query.subscribe(CameraControl, () => {
      const camera = engine.query.get(CameraControl, cameraId);
      if (active.current?.cameraControl === camera && active.current.hydrated)
        return;
      release?.();
      active.current = null;
      if (!camera) return;
      const controller = new GraphCameraController(
        graph,
        camera,
        latest.current,
      );
      active.current = controller;
      release = mountObject(
        controller,
        graph,
        () => controller.hydrate(),
        true,
      );
    });
    return () => {
      stop();
      release?.();
      active.current = null;
    };
  }, [engine, cameraId]);
  useClientLayoutEffect(() => {
    if (active.current) active.current.config = config;
  }, [config]);
  return null;
}
