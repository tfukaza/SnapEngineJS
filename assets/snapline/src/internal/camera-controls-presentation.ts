import type { GraphCameraAction, GraphCameraSnapshot } from "../camera";

export type CameraControlAction = Exclude<GraphCameraAction, "zoomTo">;

export interface CameraControlButton {
  readonly action: CameraControlAction;
  readonly label: string;
  readonly text: string;
  readonly disabled: boolean;
}

export const inactiveCameraState: GraphCameraSnapshot = Object.freeze({
  ready: false,
  animating: false,
  canZoomIn: false,
  canZoomOut: false,
  canFit: false,
  canFitSelection: false,
});

/** Describes accessible toolbar buttons without choosing their presentation. */
export function cameraControlButtons(
  actions: readonly CameraControlAction[],
  state: GraphCameraSnapshot,
): CameraControlButton[] {
  return actions.map((action) => {
    switch (action) {
      case "zoomOut":
        return {
          action,
          label: "Zoom out",
          text: "−",
          disabled: !state.canZoomOut,
        };
      case "zoomIn":
        return {
          action,
          label: "Zoom in",
          text: "+",
          disabled: !state.canZoomIn,
        };
      case "fit":
        return {
          action,
          label: "Fit all nodes",
          text: "Fit",
          disabled: !state.canFit,
        };
      case "fitSelection":
        return {
          action,
          label: "Fit selected nodes",
          text: "Fit selection",
          disabled: !state.canFitSelection,
        };
    }
  });
}
