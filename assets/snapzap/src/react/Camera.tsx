"use client";
import { mountObject } from "@snap-engine/core/internal";
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { CameraControl } from "@snap-engine/snapzap";
import type {
  CameraEdgePanConfig,
  CameraWheelConfig,
  CameraPointerConfig,
} from "@snap-engine/snapzap";
import { Camera as CoreCamera, type CameraConfig } from "@snap-engine/core";
import { useSnapEngine } from "@snap-engine/core/react";
import {
  RuntimeParentContext,
  useRuntimeParent,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";

export const CameraControlContext = createContext<
  CameraControl | null | undefined
>(undefined);

export function useCameraControl(): CameraControl | null {
  const cameraControl = useContext(CameraControlContext);
  if (cameraControl === undefined) {
    throw new Error(
      "SnapEngine React camera consumers must be rendered inside <Camera>.",
    );
  }
  return cameraControl;
}

export interface CameraProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  cameraControl?: CameraControl | null;
  /** Options forwarded to the underlying Camera, e.g. zoomBounds and panBounds. */
  cameraConfig?: CameraConfig;
  children: ReactNode;
  panLock?: boolean;
  /** Disable single-pointer panning while leaving pinch panning intact. */
  pointerPanLock?: boolean | "touch";
  /** Require ctrl/cmd for wheel zoom so unmodified scrolling pans the page. */
  wheelZoomModifier?: "none" | "ctrlOrMeta";
  /** Pan on unmodified wheel (trackpad two-finger scroll); ctrl/cmd wheel zooms. */
  wheelPan?: boolean;
  /** Multiplies wheel-zoom speed (default 1); trackpad pinch is scaled up further. */
  zoomSensitivity?: number;
  /** Multiplies wheel-pan speed (default 1 = 1:1 screen pixels), independent of zoom. */
  wheelPanSensitivity?: number;
  /** Which mouse button starts a pointer pan (default "left"). */
  panButton?: "left" | "middle" | "both";
  /** Wheel/trackpad behavior, grouped. Wins over the flat deprecated props. */
  wheel?: CameraWheelConfig;
  /** Pointer behavior, grouped. Wins over the flat deprecated props. */
  pointer?: CameraPointerConfig;
  /** Programmatic edge-pan behavior for drag owners such as SnapLine. */
  edgePan?: CameraEdgePanConfig;
  zoomLock?: boolean;
}

export const Camera = forwardRef<CameraControl, CameraProps>(function Camera(
  {
    cameraControl: providedCameraControl = null,
    cameraConfig,
    children,
    className,
    id = "snap-camera-control",
    panLock = false,
    pointerPanLock = false,
    wheelZoomModifier = "none",
    wheelPan = false,
    zoomSensitivity = 1,
    wheelPanSensitivity = 1,
    panButton = "left",
    wheel = undefined,
    pointer = undefined,
    edgePan = undefined,
    style,
    zoomLock = false,
    ...divProps
  },
  ref,
) {
  const engine = useSnapEngine();
  // Preserve the server view until attachment, even if props change while pending.
  const initialCameraConfig = useRef({ ...cameraConfig }).current;
  const initialTransform = useRef(
    CoreCamera.initialTransform(initialCameraConfig),
  ).current;
  const elementRef = useRef<HTMLDivElement>(null);
  const parent = useRuntimeParent();

  const cameraControl = useObject(
    () =>
      providedCameraControl ??
      new CameraControl(engine, {
        panLock,
        zoomLock,
        pointerPanLock,
        wheelZoomModifier,
        wheelPan,
        zoomSensitivity,
        wheelPanSensitivity,
        panButton,
        wheel,
        pointer,
        edgePan,
        camera: initialCameraConfig,
      }),
  );
  useClientLayoutEffect(
    () =>
      mountObject(
        cameraControl,
        parent,
        () => {
          if (cameraControl.engine !== engine)
            throw new Error(
              "The injected CameraControl belongs to another Engine.",
            );
          cameraControl.element = elementRef.current!;
          cameraControl.hydrate();
          return () => {
            cameraControl.detachElement();
          };
        },
        providedCameraControl == null,
        elementRef.current,
      ),
    [cameraControl, parent],
  );
  const activeCameraControl = cameraControl;

  useEffect(() => {
    if (!activeCameraControl) {
      return;
    }
    activeCameraControl.config = {
      ...activeCameraControl.config,
      panLock,
      zoomLock,
      pointerPanLock,
      wheelZoomModifier,
      wheelPan,
      zoomSensitivity,
      wheelPanSensitivity,
      panButton,
      wheel,
      pointer,
      edgePan,
    };
  }, [
    activeCameraControl,
    panLock,
    zoomLock,
    pointerPanLock,
    wheelZoomModifier,
    wheelPan,
    zoomSensitivity,
    wheelPanSensitivity,
    panButton,
    wheel,
    pointer,
    edgePan,
  ]);

  // Bounds often depend on measured layout, so keep applying them as they change.
  useEffect(() => {
    if (!activeCameraControl || !cameraConfig) {
      return;
    }
    activeCameraControl.setCameraConfig(cameraConfig);
  }, [activeCameraControl, cameraConfig]);

  useImperativeHandle(ref, () => activeCameraControl as CameraControl, [
    activeCameraControl,
  ]);

  return (
    <div
      {...divProps}
      id={id}
      className={className}
      ref={elementRef}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: initialTransform,
        height: "100%",
        transformOrigin: "0 0",
        userSelect: "none",
        width: "100%",
        ...style,
      }}
    >
      <RuntimeParentContext.Provider value={cameraControl}>
        <CameraControlContext.Provider value={activeCameraControl}>
          {children}
        </CameraControlContext.Provider>
      </RuntimeParentContext.Provider>
    </div>
  );
});
