import { defineConfig, type PlaywrightTestProject } from "@playwright/test";
import {
  BROWSERS,
  PORTS,
  baseURL,
  demoServer,
  sharedUse,
} from "./e2e/shared/servers";

const suites = ["core", "asset-base", "snapline", "snapsort"] as const;
type Suite = (typeof suites)[number];
const requestedSuite = process.env.E2E_SUITE;
if (requestedSuite && !suites.some((suite) => suite === requestedSuite)) {
  throw new Error(`Unknown E2E_SUITE: ${requestedSuite}`);
}
const selectedSuites = suites.filter(
  (suite) => !requestedSuite || suite === requestedSuite,
);

/** Builds the existing package/browser/framework acceptance matrix exactly once. */
function projectsFor(suite: Suite): PlaywrightTestProject[] {
  const testDir = `./e2e/${suite}`;
  if (suite === "core") {
    return (["chromium", "firefox", "webkit"] as const).map((browser) => ({
      name: `core-${browser}`,
      testDir,
      use: {
        ...BROWSERS[browser],
        baseURL: baseURL(PORTS.core),
        viewport: { width: 1280, height: 900 },
      },
    }));
  }
  let viewport = { width: 1280, height: 900 };
  if (suite === "snapsort") viewport = { width: 1400, height: 950 };
  if (suite === "asset-base") viewport = { width: 1280, height: 820 };
  const ports = {
    "asset-base": [PORTS.assetBaseSvelte, PORTS.assetBaseReact],
    snapline: [PORTS.snaplineSvelte, PORTS.snaplineReact],
    snapsort: [PORTS.snapsortSvelte, PORTS.snapsortReact],
  }[suite];
  const projects: PlaywrightTestProject[] = [
    {
      name: `${suite}-svelte-chromium`,
      testDir,
      testIgnore: ["**/*.react.spec.ts"],
      use: { ...BROWSERS.chromium, viewport, baseURL: baseURL(ports[0]) },
    },
    {
      name: `${suite}-react-chromium`,
      testDir,
      ...(suite === "snapline"
        ? { testMatch: ["**/*.react.spec.ts"] }
        : { testIgnore: ["**/*.svelte.spec.ts"] }),
      use: { ...BROWSERS.chromium, viewport, baseURL: baseURL(ports[1]) },
    },
  ];
  if (suite === "snapsort") {
    for (const browser of ["firefox", "webkit"] as const) {
      projects.push({
        name: `snapsort-svelte-${browser}`,
        testDir,
        grep: /@layout/,
        testIgnore: ["**/*.react.spec.ts"],
        use: { ...BROWSERS[browser], viewport, baseURL: baseURL(ports[0]) },
      });
    }
  }
  return projects;
}

/** Starts only the servers owned by the requested package suites. */
function serversFor(suite: Suite) {
  switch (suite) {
    case "core":
      return [demoServer("svelte", PORTS.core)];
    case "asset-base":
      return [
        demoServer("svelte", PORTS.assetBaseSvelte),
        demoServer("react", PORTS.assetBaseReact),
      ];
    case "snapline":
      return [
        demoServer("svelte", PORTS.snaplineSvelte),
        demoServer("react", PORTS.snaplineReact),
      ];
    case "snapsort":
      return [
        demoServer("svelte", PORTS.snapsortSvelte),
        demoServer("react", PORTS.snapsortReact),
      ];
  }
}

export default defineConfig({
  outputDir: "../test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: sharedUse,
  projects: selectedSuites.flatMap((suite) =>
    projectsFor(suite).map((project) => ({
      ...project,
      outputDir: `../test-results/${suite}/${project.name}`,
    })),
  ),
  webServer: selectedSuites.flatMap(serversFor),
});
