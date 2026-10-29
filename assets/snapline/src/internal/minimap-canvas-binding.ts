import { MinimapController, type MinimapGeometrySnapshot } from "../minimap";
import { paintMinimap, type MinimapTheme } from "../minimap-canvas";

/** Connects a framework-owned canvas to staged measurement and event-driven resolution updates. */
export function bindMinimapCanvas(
  controller: MinimapController,
  canvas: HTMLCanvasElement,
  initialTheme: MinimapTheme,
) {
  let theme = initialTheme;
  let geometry: MinimapGeometrySnapshot | null = null;
  let disposed = false;
  const view = canvas.ownerDocument.defaultView!;
  let resolution: MediaQueryList | null = null;
  const paint = () => {
    if (!disposed && geometry)
      paintMinimap(canvas, geometry, theme, view.devicePixelRatio);
  };
  const schedulePaint = () =>
    controller.schedule(paint, {
      stage: "WRITE_3",
      taskId: `${controller.id}-canvas`,
    });
  const measure = () =>
    controller.schedule(
      () => {
        if (disposed) return;
        controller.size = {
          width: canvas.clientWidth,
          height: canvas.clientHeight,
        };
        schedulePaint();
      },
      { stage: "READ_1", taskId: `${controller.id}-canvas-size` },
    );
  const onResolution = () => {
    resolution?.removeEventListener("change", onResolution);
    resolution = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
    resolution.addEventListener("change", onResolution);
    measure();
  };
  const observer = new ResizeObserver(measure);
  let unbind: (() => void) | undefined;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    resolution?.removeEventListener("change", onResolution);
    unbind?.();
  };
  try {
    observer.observe(canvas);
    unbind = controller.bindGeometryWriter((next) => {
      geometry = next;
      paint();
    });
    onResolution();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    /** Repaints a changed application theme without invalidating graph geometry. */
    set theme(value: MinimapTheme) {
      theme = value;
      schedulePaint();
    },
    /** Releases browser resources while leaving the framework's canvas in place. */
    dispose,
  };
}
