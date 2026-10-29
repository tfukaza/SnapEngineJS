import { createEffect, createSignal, For, onCleanup, type JSX } from "solid-js";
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
import { useNodeGraph } from "./NodeGraph";
export interface CameraControlsProps {
  controllerId?: string;
  actions?: readonly CameraControlAction[];
  id?: string;
  class?: string;
  style?: JSX.CSSProperties;
  label?: string;
  children?: (button: CameraControlButton) => JSX.Element;
}

/** Renders native buttons for the graph's discovered camera controller. */
export function CameraControls(props: CameraControlsProps): JSX.Element {
  const graph = useNodeGraph();
  const [active, setActive] = createSignal<GraphCameraController | null>(null);
  const [state, setState] =
    createSignal<GraphCameraSnapshot>(inactiveCameraState);
  createEffect(() => {
    const id = props.controllerId;
    onCleanup(
      graph.query.subscribe(GraphCameraController, () =>
        setActive(graph.query.get(GraphCameraController, id)),
      ),
    );
  });
  createEffect(() => {
    setState(inactiveCameraState);
    const stop = active()?.subscribeSnapshot(setState);
    if (stop) onCleanup(stop);
  });
  const actions = () => props.actions ?? (["zoomOut", "zoomIn"] as const);
  return (
    <div
      id={props.id}
      class={props.class}
      style={props.style}
      role="toolbar"
      aria-label={props.label ?? "Camera controls"}
      tabIndex={-1}
      on:pointerdown={(event) => event.stopPropagation()}
      on:wheel={(event) => event.stopPropagation()}
      data-snapline-type="camera-controls"
      data-ready={state().ready}
    >
      <For each={actions()}>
        {(action) => {
          const button = () => cameraControlButtons([action], state())[0]!;
          return (
            <button
              type="button"
              aria-label={button().label}
              disabled={button().disabled}
              data-snapline-action={action}
              onClick={(event) => {
                void active()?.[action]({ originalEvent: event });
              }}
            >
              {props.children ? props.children(button()) : button().text}
            </button>
          );
        }}
      </For>
    </div>
  );
}
