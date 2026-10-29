import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const websiteRoot = new URL("../", import.meta.url);
const componentRoot = "src/lib/landing/components/";
const manifestPath = `${componentRoot}framework-logos.json`;
const outputPath = new URL(`${componentRoot}framework-art.generated.json`, websiteRoot);
const manifest = JSON.parse(await readFile(new URL(manifestPath, websiteRoot), "utf8"));
const inputs = [
  manifestPath,
  "scripts/generate-framework-art.mjs",
  "src/lib/components/AsciiImage.svelte",
  "src/lib/components/ascii/model-renderer.ts",
  "src/lib/components/ascii/model-pose.ts",
  "scripts/generate-framework-models.py",
  "package.json",
  ...["image", "glyph-atlas", "color", "matcher", "raster"].map((name) => `src/lib/components/ascii/${name}.ts`),
  "static/fonts/geist-mono/GeistMono-Variable.woff2",
  ...manifest.logos.flatMap((logo) => [`static${logo.src}`, `static${logo.model}`]),
];
const hash = createHash("sha256");
for (const input of inputs) {
  hash.update(input);
  hash.update(await readFile(new URL(input, websiteRoot)));
}
const fingerprint = hash.digest("hex");

if (process.argv.includes("--check")) {
  const generated = JSON.parse(await readFile(outputPath, "utf8"));
  if (generated.fingerprint !== fingerprint) {
    throw new Error("Framework artwork is stale. Run a local website and bun run ascii:generate.");
  }
  console.log("Framework artwork matches its sources, renderer, font, and settings.");
} else {
  const urlOption = process.argv.indexOf("--url");
  const baseUrl = urlOption < 0 ? "http://localhost:5174" : process.argv[urlOption + 1];
  if (!baseUrl) throw new Error("--url requires the local website URL");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    await page.route("**/__ascii-generator", (route) => route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><head></head><body></body></html>",
    }));
    await page.goto(new URL("/__ascii-generator", baseUrl).href);
    await page.addStyleTag({ content: '@font-face { font-family: "Geist Mono"; src: url("/fonts/geist-mono/GeistMono-Variable.woff2"); font-weight: 100 900; }' });
    const artworks = await page.evaluate(async ({ options, logos }) => {
      const { AsciiModelRenderer } = await import("/src/lib/components/ascii/model-renderer.ts");
      const { initialModelPose } = await import("/src/lib/components/ascii/model-pose.ts");
      const results = [];
      const controller = new AbortController();
      const renderer = await AsciiModelRenderer.create(options, controller.signal);
      try {
        for (const logo of logos) results.push(await renderer.render(logo.model, initialModelPose.yaw, initialModelPose.pitch, controller.signal));
        return results;
      } finally { renderer.dispose(); }
    }, manifest);
    const generated = {
      fingerprint,
      provenance: {
        browser: browser.version(),
        platform: process.platform,
        font: "Geist Mono 700, DejaVu Sans Mono, Courier New, monospace",
        devicePixelRatio: 1,
      },
      artworks,
    };
    await writeFile(outputPath, `${JSON.stringify(generated)}\n`);
    console.log(`Generated ${artworks.length} framework logos in ${fileURLToPath(outputPath)}`);
  } finally {
    await browser.close();
  }
}
