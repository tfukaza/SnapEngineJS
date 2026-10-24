import { resolve } from "node:path";
import { createServer } from "vite";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import manifest from "../package.json";

const [framework, portArgument = "3001", mode = "development"] =
  process.argv.slice(2);
const port = Number(portArgument);
if (
  !["vanilla", "svelte", "react"].includes(framework ?? "") ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  !["development", "acceptance"].includes(mode)
) {
  throw new Error(
    "Usage: bun scripts/demo-server.ts <vanilla|svelte|react> [port] [development|acceptance]",
  );
}

const root = resolve(import.meta.dir, "..");
const acceptance = mode === "acceptance";
const plugins = [];
if (framework === "svelte")
  plugins.push(svelte({ configFile: false, preprocess: vitePreprocess() }));
if (framework === "react") plugins.push(react());

const server = await createServer({
  root: resolve(root, "demo", framework),
  configFile: false,
  plugins,
  resolve: {
    // The workspace root is published Core, rather than a child workspace link.
    alias: Object.entries(manifest.exports).map(([subpath, entry]) => ({
      find:
        subpath === "."
          ? /^@snap-engine\/core$/
          : `@snap-engine/core/${subpath.slice(2)}`,
      replacement: resolve(root, entry.import),
    })),
  },
  publicDir: resolve(root, "website/static"),
  cacheDir: resolve(root, "node_modules/.vite", `${mode}-${framework}-${port}`),
  optimizeDeps: { force: acceptance },
  server: {
    host: acceptance ? "127.0.0.1" : "0.0.0.0",
    port,
    strictPort: true,
    open: false,
    preTransformRequests: false,
    fs: { allow: [root] },
    // Frozen fixtures prevent edits from resetting an in-progress gesture.
    ...(acceptance ? { hmr: false, watch: null } : {}),
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
await server.listen();
server.printUrls();
