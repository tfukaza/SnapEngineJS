import { resolve } from "node:path";
import { rm } from "node:fs/promises";
import ts from "typescript";
import manifest from "../package.json";

const root = resolve(import.meta.dir, "..");
const outdir = resolve(root, "dist");
await rm(outdir, { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: Object.entries(manifest.exports)
    .filter(([name]) => !name.includes("svelte") && !name.includes("solid"))
    .map(([, entry]) => resolve(root, entry.import)),
  outdir,
  target: "browser",
  format: "esm",
  splitting: true,
  minify: true,
  external: ["react", "react-dom"],
  naming: { entry: "[dir]/[name].mjs", chunk: "[name]-[hash].mjs" },
});
if (!result.success)
  throw new AggregateError(result.logs, "Core bundling failed");

const config = ts.readConfigFile(
  resolve(root, "tsconfig.json"),
  ts.sys.readFile,
);
if (config.error)
  throw new Error(
    ts.flattenDiagnosticMessageText(config.error.messageText, "\n"),
  );
const parsed = ts.parseJsonConfigFileContent(
  { ...config.config, include: ["src"], exclude: ["src/solid/**"] },
  ts.sys,
  root,
  {
    declaration: true,
    declarationMap: false,
    emitDeclarationOnly: true,
    outDir: outdir,
    rootDir: resolve(root, "src"),
  },
);
const program = ts.createProgram(parsed.fileNames, parsed.options);
const emitted = program.emit();
const diagnostics = [
  ...parsed.errors,
  ...ts.getPreEmitDiagnostics(program),
  ...emitted.diagnostics,
];
if (diagnostics.length > 0 || emitted.emitSkipped) {
  process.stderr.write(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (file) => file,
      getCurrentDirectory: () => root,
      getNewLine: () => "\n",
    }),
  );
  process.exit(1);
}
const solidConfig = ts.parseJsonConfigFileContent(
  { ...config.config, include: ["src/solid"], exclude: [] },
  ts.sys,
  root,
  {
    jsx: ts.JsxEmit.Preserve,
    jsxImportSource: "solid-js",
    declaration: true,
    declarationMap: false,
    emitDeclarationOnly: true,
    outDir: outdir,
    rootDir: resolve(root, "src"),
  },
);
const solidProgram = ts.createProgram(
  solidConfig.fileNames,
  solidConfig.options,
);
const solidEmission = solidProgram.emit();
const solidDiagnostics = [
  ...ts.getPreEmitDiagnostics(solidProgram),
  ...solidEmission.diagnostics,
];
if (solidDiagnostics.length || solidEmission.emitSkipped)
  throw new Error(
    ts.formatDiagnosticsWithColorAndContext(solidDiagnostics, {
      getCanonicalFileName: (file) => file,
      getCurrentDirectory: () => root,
      getNewLine: () => "\n",
    }),
  );
console.log(
  `Built ${Object.keys(manifest.exports).length} core entrypoints and declarations.`,
);
