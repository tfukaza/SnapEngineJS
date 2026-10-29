"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import { useNodeGraph } from "./NodeGraph";
import { useClientLayoutEffect } from "@snap-engine/core/internal/react";
import {
  GraphCameraController,
  type GraphCameraSnapshot,
} from "@snap-engine/snapline";
import {
  cameraControlButtons,
  inactiveCameraState,
  type CameraControlAction,
  type CameraControlButton,
} from "../internal/camera-controls-presentation";
export interface CameraControlsProps {
  controllerId?: string;
  actions?: readonly CameraControlAction[];
  id?: string;
  className?: string;
  style?: CSSProperties;
  label?: string;
  children?: (button: CameraControlButton) => ReactNode;
}
/** Renders controls for a discovered graph camera without owning its lifetime. */
export function CameraControls({
  controllerId,
  actions = ["zoomOut", "zoomIn"],
  id,
  className,
  style,
  label = "Camera controls",
  children,
}: CameraControlsProps) {
  const graph = useNodeGraph();
  const [active, setActive] = useState<GraphCameraController | null>(null);
  const [state, setState] = useState<GraphCameraSnapshot>(inactiveCameraState);
  useClientLayoutEffect(
    () =>
      graph.query.subscribe(GraphCameraController, () => {
        setActive(graph.query.get(GraphCameraController, controllerId));
      }),
    [graph, controllerId],
  );
  useClientLayoutEffect(() => {
    setState(inactiveCameraState);
    return active?.subscribeSnapshot(setState);
  }, [active]);
  return (
    <div
      id={id}
      className={className}
      style={style}
      role="toolbar"
      aria-label={label}
      tabIndex={-1}
      onPointerDownCapture={(event) => event.stopPropagation()}
      onWheelCapture={(event) => event.stopPropagation()}
      data-snapline-type="camera-controls"
      data-ready={state.ready}
    >
      {cameraControlButtons(actions, state).map((button) => (
        <button
          key={button.action}
          type="button"
          aria-label={button.label}
          disabled={button.disabled}
          data-snapline-action={button.action}
          onClick={(event) => {
            void active?.[button.action]({ originalEvent: event.nativeEvent });
          }}
        >
          {children ? children(button) : button.text}
        </button>
      ))}
    </div>
  );
}
