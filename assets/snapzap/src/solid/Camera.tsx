import { createEffect, mergeProps, splitProps, type JSX } from "solid-js";
import { Camera as CoreCamera, type CameraConfig } from "@snap-engine/core";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  RuntimeParentContext,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import {
  CameraControl,
  type CameraWheelConfig,
  type CameraPointerConfig,
  type CameraEdgePanConfig,
} from "@snap-engine/snapzap";

export interface CameraProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style" | "ref"
> {
  style?: JSX.CSSProperties;
  cameraConfig?: CameraConfig;
  panLock?: boolean;
  pointerPanLock?: boolean | "touch";
  wheelZoomModifier?: "none" | "ctrlOrMeta";
  wheelPan?: boolean;
  zoomSensitivity?: number;
  wheelPanSensitivity?: number;
  panButton?: "left" | "middle" | "both";
  wheel?: CameraWheelConfig;
  pointer?: CameraPointerConfig;
  edgePan?: CameraEdgePanConfig;
  zoomLock?: boolean;
}

/** Owns optional camera interaction while Solid owns the world-layer element. */
export function Camera(input: CameraProps): JSX.Element {
  const props = mergeProps(
    {
      id: "snap-camera-control",
      panLock: false,
      zoomLock: false,
      pointerPanLock: false as boolean | "touch",
      wheelZoomModifier: "none" as const,
      wheelPan: false,
      zoomSensitivity: 1,
      wheelPanSensitivity: 1,
      panButton: "left" as const,
    },
    input,
  );
  const [local, attributes] = splitProps(props, [
    "children",
    "style",
    "cameraConfig",
    "panLock",
    "zoomLock",
    "pointerPanLock",
    "wheelZoomModifier",
    "wheelPan",
    "zoomSensitivity",
    "wheelPanSensitivity",
    "panButton",
    "wheel",
    "pointer",
    "edgePan",
  ]);
  const engine = useSnapEngine();
  const parent = useRuntimeParent();
  const initial = { ...local.cameraConfig };
  const transform = CoreCamera.initialTransform(initial);
  const options = () => ({
    panLock: local.panLock,
    zoomLock: local.zoomLock,
    pointerPanLock: local.pointerPanLock,
    wheelZoomModifier: local.wheelZoomModifier,
    wheelPan: local.wheelPan,
    zoomSensitivity: local.zoomSensitivity,
    wheelPanSensitivity: local.wheelPanSensitivity,
    panButton: local.panButton,
    wheel: local.wheel,
    pointer: local.pointer,
    edgePan: local.edgePan,
  });
  const control = new CameraControl(engine, { ...options(), camera: initial });
  let host!: HTMLDivElement;
  createEffect(() => {
    control.config = { ...control.config, ...options() };
  });
  createEffect(() => {
    if (local.cameraConfig) control.setCameraConfig(local.cameraConfig);
  });
  const element = (
    <div
      {...attributes}
      ref={host}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform,
        height: "100%",
        "transform-origin": "0 0",
        "user-select": "none",
        width: "100%",
        ...local.style,
      }}
    >
      <RuntimeParentContext.Provider value={control}>
        {local.children}
      </RuntimeParentContext.Provider>
    </div>
  );
  createAttachment(
    control,
    parent,
    () => host,
    () => {
      control.element = host;
      control.hydrate();
      return () => control.detachElement();
    },
  );
  return element;
}
