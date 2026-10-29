import { resolve } from "node:path";
import { createServer, type Plugin } from "vite";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import solid from "vite-plugin-solid";
import react from "@vitejs/plugin-react";
import manifest from "../package.json";

const [framework, portArgument = "3001", mode = "development"] =
  process.argv.slice(2);
const port = Number(portArgument);
if (
  !["vanilla", "svelte", "react", "solid"].includes(framework ?? "") ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  !["development", "acceptance", "adapters"].includes(mode)
) {
  throw new Error(
    "Usage: bun scripts/demo-server.ts <vanilla|svelte|react|solid> [port] [development|acceptance]",
  );
}

const root = resolve(import.meta.dir, "..");
const acceptance = mode !== "development";
const plugins = [];
if (framework === "svelte")
  plugins.push(svelte({ configFile: false, preprocess: vitePreprocess() }));
if (framework === "react") plugins.push(react());
if (framework === "solid") plugins.push(solid({ ssr: true }));

// The fixed fixture endpoint exercises the same source in server and browser builds.
if (framework !== "vanilla") {
  const ssrFixture: Plugin = {
    name: "ssr-acceptance-fixture",
    configureServer(vite) {
      vite.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (pathname === "/failure" || pathname === "/failure-vanilla") {
          const entry =
            pathname === "/failure-vanilla"
              ? `/@fs${root}/demo/shared/failure-vanilla.ts`
              : `/src/failure/client.${framework === "react" || framework === "solid" ? "tsx" : "ts"}`;
          try {
            const html = await vite.transformIndexHtml(
              pathname,
              `<!doctype html><html><head></head><body><div id="failure-root"></div><script type="module" src="${entry}"></script></body></html>`,
            );
            response.setHeader("Content-Type", "text/html");
            response.end(html);
          } catch (error) {
            next(error);
          }
          return;
        }
        if (pathname !== "/ssr") return next();
        try {
          const extension =
            framework === "react" || framework === "solid" ? "tsx" : "ts";
          const fixture = await vite.ssrLoadModule(
            `/src/ssr/server.${extension}`,
          );
          const body = fixture.renderFixture(request.url);
          const html = await vite.transformIndexHtml(
            "/ssr",
            `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="ssr-root">${body}</div><script type="module" src="/src/ssr/client.${extension}"></script></body></html>`,
          );
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  };
  plugins.push(ssrFixture);
}

const server = await createServer({
  root:
    framework === "solid" || mode === "adapters"
      ? resolve(root, "tests/fixtures", framework)
      : resolve(root, "demo", framework),
  configFile: false,
  plugins,
  resolve: {
    // The workspace root is published Core, rather than a child workspace link.
    alias: Object.entries(manifest.exports)
      .sort(([a], [b]) => b.length - a.length)
      .map(([subpath, entry]) => ({
        find:
          subpath === "."
            ? /^@snap-engine\/core$/
            : `@snap-engine/core/${subpath.slice(2)}`,
        replacement: resolve(root, entry.import),
      })),
  },
  ssr: { noExternal: [/^@snap-engine\//] },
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
