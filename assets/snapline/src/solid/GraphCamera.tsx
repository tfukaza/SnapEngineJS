import {
  createEffect,
  createSignal,
  onCleanup,
  untrack,
  type JSX,
} from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import { mountObject } from "@snap-engine/core/internal";
import { CameraControl } from "@snap-engine/snapzap";
import {
  GraphCameraController,
  type GraphCameraConfig,
} from "@snap-engine/snapline";
import { useNodeGraph } from "./NodeGraph";
export interface GraphCameraProps {
  config: GraphCameraConfig;
  cameraId?: string;
}

/** Owns graph camera commands for the discovered active CameraControl. */
export function GraphCamera(props: GraphCameraProps): JSX.Element {
  const engine = useSnapEngine();
  const graph = useNodeGraph();
  const [active, setActive] = createSignal<GraphCameraController | null>(null);
  createEffect(() => {
    const cameraId = props.cameraId;
    let release: (() => void) | undefined;
    let controller: GraphCameraController | null = null;
    const stop = engine.query.subscribe(CameraControl, () =>
      untrack(() => {
        const camera = engine.query.get(CameraControl, cameraId);
        if (controller?.cameraControl === camera && controller.hydrated) return;
        release?.();
        controller = null;
        setActive(null);
        if (!camera) return;
        controller = new GraphCameraController(graph, camera, props.config);
        release = mountObject(controller, graph, () => controller!.hydrate());
        setActive(controller);
      }),
    );
    onCleanup(() => {
      stop();
      release?.();
      setActive(null);
    });
  });
  createEffect(() => {
    const controller = active();
    if (controller) controller.config = props.config;
  });
  return null;
}
