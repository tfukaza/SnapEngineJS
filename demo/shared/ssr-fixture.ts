import type { CameraConfig } from "@snap-engine/core";

export interface SsrFixtureOptions {
  ssr?: boolean;
  multipleGraphs?: boolean;
  cameraConfig?: CameraConfig;
  autoHydrate?: boolean;
  initiallyHidden?: boolean;
}

export interface SsrFixtureControls {
  startHydration(): void;
  unmountFixture(): void;
}

/** Shares request options between server rendering and browser hydration. */
export function fixtureOptions(url: string): SsrFixtureOptions {
  const params = new URL(url, "http://fixture.local").searchParams;
  const initialOrigin: CameraConfig["initialOrigin"] =
    params.get("origin") === "center" ? "center" : "top-left";
  return {
    cameraConfig: {
      initialOrigin,
      zoomBounds: { min: 0.2, max: params.has("zoom") ? 0.5 : 1 },
    },
    multipleGraphs: params.has("graphScopes"),
    autoHydrate: params.has("auto"),
    ssr: !params.has("clientOnly"),
    initiallyHidden: params.has("hidden"),
  };
}
