// Shared browser defaults and distinct ports keep package suites independent.
import { devices } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

/**
 * Vite `/@fs` URL of core's entry, for in-page `import()` so a test can reach
 * the same module instances (GlobalManager, containers) as the demo it drives.
 */
export const coreImportPath = `/@fs${repoRoot}/src/index.ts`;

export const BROWSERS = {
  chromium: devices["Desktop Chrome"],
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
} as const;
export type BrowserName = keyof typeof BROWSERS;

export type FrameworkName = "svelte" | "react" | "solid";

function port(envName: string, fallback: number): number {
  return Number(process.env[envName] ?? fallback);
}

/** Every dev server port used by the e2e suites; each is unique. */
export const PORTS = {
  adapterSolid: port("SOLID_E2E_PORT", 3045),
  adapterSvelte: port("ADAPTER_SVELTE_E2E_PORT", 3046),
  adapterReact: port("ADAPTER_REACT_E2E_PORT", 3047),
  core: port("CORE_E2E_PORT", 3040),
  snapzapSvelte: port("SNAPZAP_SVELTE_E2E_PORT", 3041),
  snapzapReact: port("SNAPZAP_REACT_E2E_PORT", 3042),
  snaplineSvelte: port("SNAPLINE_SVELTE_E2E_PORT", 3043),
  snaplineReact: port("SNAPLINE_REACT_E2E_PORT", 3044),
  snapsortSvelte: port("SNAPSORT_SVELTE_E2E_PORT", 3027),
  snapsortReact: port("SNAPSORT_REACT_E2E_PORT", 3031),
} as const;

/** Failure artifacts every suite keeps. */
export const sharedUse = {
  screenshot: "only-on-failure" as const,
  trace: "retain-on-failure" as const,
};

export function baseURL(serverPort: number): string {
  return `http://127.0.0.1:${serverPort}`;
}

/**
 * Starts one framework's demo with file watching and hot reload disabled.
 * Each port has its own dependency cache so simultaneous suites and local
 * development cannot invalidate a running test's modules.
 */
export function demoServer(framework: FrameworkName, serverPort: number) {
  return {
    cwd: repoRoot,
    command: `bun scripts/demo-server.ts ${framework} ${serverPort} acceptance`,
    url: baseURL(serverPort),
    reuseExistingServer: false,
    timeout: 30_000,
  };
}

/** Serves native framework fixtures for the identical adapter contract matrix. */
export function adapterServer(framework: FrameworkName, serverPort: number) {
  return {
    ...demoServer(framework, serverPort),
    command: `bun scripts/demo-server.ts ${framework} ${serverPort} adapters`,
  };
}
