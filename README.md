<img src="./docs/assets/images/banner.png" alt="SnapEngine" width="100%" />

> [!WARNING]
> The engine is still in early stages of development. Expect frequent updates and breaking changes.

# SnapEngine: Interactivity Engine for the Web

SnapEngine is the shared, DOM-first foundation behind a growing family of
interaction tools for the web. It provides:

- Input handling with a common API for mouse and touch events.
- Collision detection for basic shapes and lines.
- Helpers for batching DOM updates.
- Camera and world coordinate translation for pan-and-zoom interfaces.
- A built-in WAAPI-based animation engine.
- A visual debugger for inspecting engine internals.
- Zero-dependency, framework-agnostic APIs.

Most application developers should start with
[SnapSort](https://snapengine.dev/docs/snapsort/learn), an
unstyled drag-and-drop toolkit built on SnapEngine. See the
[website](https://snapengine.dev) to explore the ecosystem.

## Using SnapEngine Core directly

Install Core directly when authoring an interaction tool or asset, or when an
application needs advanced custom behavior at the engine level.

```bash
npm install @snap-engine/core
```

## Core example

```ts
import { Engine, ElementObject } from "@snap-engine/core";

const engine = new Engine();
engine.assignDom(document.getElementById("container") as HTMLElement);
engine.hydrate();

const object = new ElementObject(engine, null);
object.element = document.getElementById("item");
object.hydrate();

object.schedule(() => {
  object.worldPosition = [100, 200];
  object.writeTransform();
}, { stage: "WRITE_1" });
```

## Framework bindings and SSR

Import `Engine` from `@snap-engine/core/svelte` or `@snap-engine/core/react`.
Optional Camera and Background components live in `@snap-engine/snapzap`'s
matching framework subpath. SnapLine and SnapSort also work in a stationary
Engine without SnapZap.

Objects construct inert, and server markup remains visible. Framework mount
hooks attach DOM and activate interactivity. Vanilla callers explicitly hydrate
the Engine, then their assets in parent-first order. `dehydrate()` releases
runtime resources while preserving authored state; `destroy()` is terminal.

## License

MIT

## Contributing

Use the pinned Bun canary (`bun@1.4.4-canary.20261023.1`) and Node 24.
Install it with `npm install --global bun@1.4.4-canary.20261023.1`.
Install the entire workspace, including the website,
with `bun install`; CI uses `bun install --frozen-lockfile`.

```bash
bun test                 # unit suites
bun run test:e2e         # browser/framework acceptance
bun run ci               # package, type, lint, adapter, website, and build checks
bun run dev:svelte       # Svelte demo (also dev:react and dev:vanilla)
bun run dev:website      # SvelteKit website
```

Bun builds Core and runs unit tests. Vite serves the framework demos and
SvelteKit website. Packages continue exporting raw source for consumer bundlers.
See [AGENTS.md](AGENTS.md) for repository conventions and [TODO.md](TODO.md)
for current maintenance priorities and deferred work.

Linting and formatting use Bun's built-in commands. `bun run lint` checks Core
and SnapLine TypeScript with the preserved rule policy in `bunfig.toml`, then
checks formatting over the same files. `bun run format` formats Core source.
The two legacy semicolon/indentation lint rules are covered by the formatter check.
Do not install ESLint, its TypeScript plugins, or Prettier for these commands.
The npm package version pins an exact canary artifact; `bun --revision` reports
`1.4.4-canary.1+5c6d4e24c`. Do not replace the pin with a moving `canary` tag.

To pin the same build tool on Vercel, set its Install Command to
`bunx bun@1.4.4-canary.20261023.1 install --frozen-lockfile`, following
[Vercel's version-pinning guide](https://vercel.com/kb/guide/how-to-pin-a-specific-bun-version-for-vercel-builds).
The website retains its SvelteKit adapter and production runtime.

## SolidJS

Core and all three assets provide native Solid bindings through `/solid`:
`@snap-engine/core/solid`, `@snap-engine/snapzap/solid`,
`@snap-engine/snapsort/solid`, and `@snap-engine/snapline/solid`.
They use Solid contexts, reactive props, lifecycle cleanup, and SSR hydration.
See [Solid setup and API](docs/snapengine/develop/solid.mdx).

Run `bun run check:solid` for compiler/API checks and `bun run test:solid`
for its focused browser acceptance entries. `bun run test:adapters` runs the
identical behavior specs against Svelte, React, and Solid. The fixture application is for
acceptance testing; there is no separate Solid demo gallery.
