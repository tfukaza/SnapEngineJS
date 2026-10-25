import type { Page } from "@playwright/test";
import type { SsrFixtureControls } from "../../../../demo/shared/ssr-fixture";

export interface CameraView {
  originX: number;
  originY: number;
  viewportWidth: number;
  viewportHeight: number;
  nodeOffsetX: number;
  nodeOffsetY: number;
}

interface CameraProbe {
  read(): CameraView;
  start(): void;
  stop(): CameraView[];
}

export interface CameraTestWindow extends Window, SsrFixtureControls {
  cameraProbe: CameraProbe;
}

/** Installs layout-only instrumentation without depending on runtime camera internals. */
export async function installCameraProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    let frameId: number | null = null;
    let samples: CameraView[] = [];

    /** Measures the origin relative to the canvas and node offset relative to the origin. */
    function read(): CameraView {
      const canvas = document
        .querySelector("#snap-canvas")!
        .getBoundingClientRect();
      const origin = document
        .querySelector("#world-origin")!
        .getBoundingClientRect();
      const node = document.querySelector("#node-a")!.getBoundingClientRect();
      return {
        originX: origin.x - canvas.x,
        originY: origin.y - canvas.y,
        viewportWidth: canvas.width,
        viewportHeight: canvas.height,
        nodeOffsetX: node.x - origin.x,
        nodeOffsetY: node.y - origin.y,
      };
    }

    /** Records visible frames; hidden layout does not establish an initial camera view. */
    function sample(): void {
      const view = read();
      if (view.viewportWidth > 0 && view.viewportHeight > 0) samples.push(view);
      frameId = requestAnimationFrame(sample);
    }

    (window as unknown as CameraTestWindow).cameraProbe = {
      read,
      /** Arms sampling before the action being observed. */
      start() {
        if (frameId !== null) cancelAnimationFrame(frameId);
        samples = [];
        sample();
      },
      /** Releases the frame callback and returns all observed visible views. */
      stop() {
        if (frameId !== null) cancelAnimationFrame(frameId);
        frameId = null;
        return samples;
      },
    };
  });
}

/** Reads the current rendered view, including when page JavaScript is disabled. */
export async function readCameraView(page: Page): Promise<CameraView> {
  return page.evaluate(() =>
    (window as unknown as CameraTestWindow).cameraProbe.read(),
  );
}

/** Starts sampling before framework hydration can activate the runtime. */
export async function sampleHydration(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window as unknown as CameraTestWindow;
    state.cameraProbe.start();
    state.startHydration();
  });
}

/** Stops instrumentation; callers also invoke this in finally after failed assertions. */
export async function stopCameraSampling(page: Page): Promise<CameraView[]> {
  return page.evaluate(() =>
    (window as unknown as CameraTestWindow).cameraProbe.stop(),
  );
}
