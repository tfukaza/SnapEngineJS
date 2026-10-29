import { defineConfig, type PlaywrightTestProject } from "@playwright/test";
import {
  BROWSERS,
  PORTS,
  baseURL,
  demoServer,
  adapterServer,
  sharedUse,
} from "./e2e/shared/servers";

const suites = ["core", "snapzap", "snapline", "snapsort"] as const;
type Suite = (typeof suites)[number];
const adapterSelection = process.env.E2E_ADAPTERS;
const adapterFrameworks = (["svelte", "react", "solid"] as const).filter(
  (framework) =>
    !adapterSelection ||
    adapterSelection === "all" ||
    adapterSelection === framework,
);
if (adapterSelection && !adapterFrameworks.length)
  throw new Error(`Unknown E2E_ADAPTERS: ${adapterSelection}`);
const adapterPorts = {
  svelte: PORTS.adapterSvelte,
  react: PORTS.adapterReact,
  solid: PORTS.adapterSolid,
};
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
      testIgnore: ["**/*.adapters.spec.ts"],
      use: {
        ...BROWSERS[browser],
        baseURL: baseURL(PORTS.core),
        viewport: { width: 1280, height: 900 },
      },
    }));
  }
  let viewport = { width: 1280, height: 900 };
  if (suite === "snapsort") viewport = { width: 1400, height: 950 };
  if (suite === "snapzap") viewport = { width: 1280, height: 820 };
  const ports = {
    snapzap: [PORTS.snapzapSvelte, PORTS.snapzapReact],
    snapline: [PORTS.snaplineSvelte, PORTS.snaplineReact],
    snapsort: [PORTS.snapsortSvelte, PORTS.snapsortReact],
  }[suite];
  const projects: PlaywrightTestProject[] = [
    {
      name: `${suite}-svelte-chromium`,
      testDir,
      testIgnore: ["**/*.react.spec.ts", "**/*.adapters.spec.ts"],
      use: { ...BROWSERS.chromium, viewport, baseURL: baseURL(ports[0]) },
    },
    {
      name: `${suite}-react-chromium`,
      testDir,
      ...(suite === "snapline"
        ? { testMatch: ["**/*.react.spec.ts"] }
        : { testIgnore: ["**/*.svelte.spec.ts", "**/*.adapters.spec.ts"] }),
      use: { ...BROWSERS.chromium, viewport, baseURL: baseURL(ports[1]) },
    },
  ];
  if (suite === "snapsort") {
    for (const browser of ["firefox", "webkit"] as const) {
      projects.push({
        name: `snapsort-svelte-${browser}`,
        testDir,
        grep: /@layout/,
        testIgnore: ["**/*.react.spec.ts", "**/*.adapters.spec.ts"],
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
    case "snapzap":
      return [
        demoServer("svelte", PORTS.snapzapSvelte),
        demoServer("react", PORTS.snapzapReact),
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
  // Parallelize files conservatively so frame-sampled gestures retain CPU time.
  workers: 2,
  retries: 0,
  reporter: [["list"]],
  use: sharedUse,
  projects: selectedSuites.flatMap((suite) =>
    [
      ...(adapterSelection ? [] : projectsFor(suite)),
      ...adapterFrameworks.map((framework) => ({
        name: `${suite}-${framework}-adapters-chromium`,
        testDir: `./e2e/${suite}`,
        testMatch: ["**/*.adapters.spec.ts"],
        use: {
          ...BROWSERS.chromium,
          baseURL: baseURL(adapterPorts[framework]),
          viewport: { width: 1280, height: 900 },
        },
      })),
    ].map((project) => ({
      ...project,
      outputDir: `../test-results/${suite}/${project.name}`,
    })),
  ),
  webServer: [
    ...(adapterSelection ? [] : selectedSuites.flatMap(serversFor)),
    ...adapterFrameworks.map((framework) =>
      adapterServer(framework, adapterPorts[framework]),
    ),
  ],
});
