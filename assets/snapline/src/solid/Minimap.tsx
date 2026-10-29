import { createEffect, type JSX } from "solid-js";
import {
  createAttachment,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import { MinimapController, type MinimapTheme } from "@snap-engine/snapline";
import { bindMinimapCanvas } from "../internal/minimap-canvas-binding";
import { useNodeGraph } from "./NodeGraph";
export interface MinimapProps {
  padding: number;
  theme: MinimapTheme;
  class?: string;
  style?: JSX.CSSProperties;
  id?: string;
}

/** Owns the minimap canvas while Core schedules projection and painting. */
export function Minimap(props: MinimapProps): JSX.Element {
  const parent = useRuntimeParent();
  const controller = new MinimapController(useNodeGraph(), {
    padding: props.padding,
  });
  let canvas!: HTMLCanvasElement;
  let binding: ReturnType<typeof bindMinimapCanvas> | undefined;
  const element = (
    <canvas
      ref={canvas}
      id={props.id}
      class={props.class}
      style={{ ...props.style, "pointer-events": "none" }}
      aria-hidden="true"
      data-snapline-type="minimap"
    />
  );
  createAttachment(
    controller,
    parent,
    () => canvas,
    () => {
      controller.hydrate();
      binding = bindMinimapCanvas(controller, canvas, props.theme);
      return () => {
        binding?.dispose();
        binding = undefined;
      };
    },
  );
  createEffect(() => {
    controller.padding = props.padding;
  });
  createEffect(() => {
    const theme = props.theme;
    if (binding) binding.theme = theme;
  });
  return element;
}
