# SnapEngine Project Structure

## Overview

SnapEngine is an interactivity engine for the web, structured as a Bun workspace monorepo with a core engine and multiple asset packages.

## Repository Structure

```
SnapEngineJS/
├── src/                    # Core engine source (snap-engine package)
├── assets/                 # Asset packages (Bun workspaces)
│   ├── snapzap/
│   ├── snapsort/
│   └── snapline/
├── demo/                   # Demo applications
│   ├── svelte/
│   ├── react/
│   └── vanilla/
├── docs/                   # Documentation
├── tests/                  # Test suites
├── dist/                   # Build output (generated)
├── package.json            # Root workspace config
├── tsconfig.json           # TypeScript config
├── bun.lock                # Workspace dependency lockfile
└── bunfig.toml             # Bun test discovery
```

## Core Engine (`src/`)

**Package:** `@snap-engine/core`
**Purpose:** Core interactivity engine
**Build:** Raw-source package (`exports` → `src/*.ts`); `bun run build` emits `dist/` through Bun and TypeScript as a build check

See `src/AGENTS.md` for module details.

**Entry points:**
- `@snap-engine/core` - Main export
- `@snap-engine/core/animation` - Animation system
- `@snap-engine/core/collision` - Collision detection
- `@snap-engine/core/geometry` - Shared geometry types and pure helpers
- `@snap-engine/core/layout` - Layout simulation over measured box trees
- `@snap-engine/core/debug` - Debug utilities
- `@snap-engine/core/svelte`, `/react` - Engine component and context

## Asset Packages (`assets/`)

SnapZap, SnapSort, and SnapLine use the unified-package layout: core,
Svelte, and React
source live in one workspace and are exposed through package subpaths.

### 1. SnapZap
- **Packages:** `@snap-engine/snapzap`, `@snap-engine/snapzap/svelte`, `@snap-engine/snapzap/react`
- **Purpose:** Optional zoom, pan, edge-pan, Camera, and Background
- **Status:** Active
- See `assets/snapzap/AGENTS.md`

### 2. SnapSort
- **Package:** `@snap-engine/snapsort`
- **Bindings:** `@snap-engine/snapsort/svelte`, `@snap-engine/snapsort/react`
- **Purpose:** Drag-and-drop list reordering
- **Status:** Active
- See `assets/snapsort/AGENTS.md`

### 3. SnapLine
- **Package:** `@snap-engine/snapline`
- **Bindings:** `@snap-engine/snapline/svelte`, `@snap-engine/snapline/react`
- **Purpose:** Node graph UI system
- **Status:** Experimental public package
- See `assets/snapline/AGENTS.md`

## Package Naming

All packages use the `@snap-engine` organization:

- **Core engine:** `@snap-engine/core`
- **Camera interaction:** `@snap-engine/snapzap`, `@snap-engine/snapzap/svelte`, `@snap-engine/snapzap/react`
- **Split products:** `@snap-engine/{product}`, `@snap-engine/{product}-svelte`, `@snap-engine/{product}-react`
- **Unified products:** `@snap-engine/{product}` with `/{framework}` subpath exports

## Import Patterns

Asset packages must import from published package names:

```typescript
// ✅ Correct
import { Engine } from "@snap-engine/core";
import { CameraControl } from "@snap-engine/snapzap";

// ❌ Wrong - no relative imports to src/
import { Engine } from "../../../src/index";
```

## Workspace Setup

**Root `package.json`:**
```json
{
  "workspaces": [
    "assets/snapzap",
    "assets/snapsort",
    "assets/snapline",
    "website"
  ]
}
```

**Asset package structure:**
```
{product-name}/
├── core/
│   ├── package.json          # @snap-engine/{product}
│   ├── tsconfig.json         # Path mappings to @snap-engine/core
│   └── src/
│       ├── index.ts
│       └── *.ts
└── svelte/
    ├── package.json          # @snap-engine/{product}-svelte
    ├── tsconfig.json         # Path mappings
    └── src/
        ├── index.ts
        └── *.svelte
```

**Unified asset structure (SnapZap, SnapSort, and SnapLine):**
```
{product-name}/
├── package.json              # @snap-engine/{product}
├── tsconfig.json
└── src/
    ├── index.ts              # Framework-neutral root
    ├── *.ts                  # Core implementation
    ├── svelte/               # /svelte binding
    └── react/                # /react binding
```

## TypeScript Configuration

The root `tsconfig.json` owns compiler defaults and package path mappings.
Asset configs extend it and select their own `src/**/*`; do not duplicate
`paths` or change their base directory in child configs. Root `typecheck` also
covers tests, tooling scripts, and Playwright configuration, with Node/Bun types
and DOM iterable support. Compile-time API fixtures keep their dedicated check.
The website extends SvelteKit's generated config for route types and aliases.

## Development Workflow

Use the exact Bun canary in `packageManager` (`bun@1.4.4-canary.20261023.1`); Node 24 remains required for Playwright
and npm package packing/publishing. SvelteKit/Vite run through Bun; the website
keeps its existing SSR and Vercel adapter.

**Install dependencies:**
```bash
bun install
```

**Build core engine:**
```bash
bun run build
```

**Run demo:**
```bash
bun run dev:svelte    # Svelte demo
bun run dev:react     # React demo
```

**Run tests:**
```bash
bun test                  # every unit suite (tests/ut)
bun run test:e2e          # full focused browser/framework acceptance matrix
bun run test:snapsort     # one project: core, snapzap, snapline,
                          # snapsort, or layout
```

See `tests/AGENTS.md` for test ownership, behavioral coverage, and fixture rules.
Unit suites live in `tests/ut/<package>/<feature>/`.
End-to-end suites live in `tests/e2e/<project>/<feature>/`, selected by projects
in `tests/playwright.config.ts`. Servers and
ports come from `tests/e2e/shared/servers.ts`. Tests that never open a page
belong in `tests/ut/`.

Unit tests run with Bun; browser tests share `tests/playwright.config.ts`.
Tests cover the engine and asset packages, driven through the `demo/` apps.
The website is not tested: do not add specs for its pages or gallery.

## Release Workflow

Publishing is triggered by pushing version tags, not by pushing `main`.

**Core engine tag:**
```bash
git tag core-v{version}
git push origin core-v{version}
```

**Asset package tags:**
```bash
git tag snapzap-v{version}
git tag snapsort-v{version}
git tag snapline-v{version}
git push origin snapzap-v{version}
git push origin snapsort-v{version}
git push origin snapline-v{version}
```

Push release tags one at a time and verify each publish workflow before sending the next tag.

Tag versions must match each package's `package.json` version. The publish workflows live in `.github/workflows/publish.yml` and `.github/workflows/publish-assets.yml`.

SnapZap publishes one unified package with root, `/svelte`, and `/react` exports.
Engine bindings ship from Core. Asset Base is retired in this source tree; npm
deprecation is a separate release operation after the replacement is published.

SnapSort 0.5 and later publish core plus both bindings from
`@snap-engine/snapsort`; do not create `snapsort-svelte-v*` or
`snapsort-react-v*` tags. After the unified release is verified on npm,
deprecate the old `@snap-engine/snapsort-svelte` and
`@snap-engine/snapsort-react` packages with messages pointing to the new
subpaths. Deprecation is a separate registry operation, not part of the tag
workflow.

SnapLine 0.4 and later follows the same rule: publish only `snapline-v*`, then
deprecate `@snap-engine/snapline-svelte` and
`@snap-engine/snapline-react` after verifying the unified release. Do not
create framework-specific SnapLine tags.

## Build System

- **Core engine:** Bun bundles and TypeScript declaration emission → `dist/`
- **Asset packages:** Not built, export raw source
- **Workspaces:** One root Bun install and committed `bun.lock`, including the private website

## Adding New Asset Package

1. Choose a split or unified package layout and create the source directories
2. Create the package manifest(s) and explicit subpath exports
3. Add tsconfig.json extending the root compiler settings
4. Create AGENTS.md documenting the package
5. Update root package.json workspaces (if needed)
6. Run `bun install`

## Coding Conventions

// Comments: Use single-line `//` comments. Only use `/** */` for JSDoc function documentation.

// Privacy: Use `#` (JS private class fields) for private fields and methods, not the `private` keyword.

// Naming: camelCase for all variables, functions, methods, and properties.

// API style: Prefer property-style access (getters/setters) over explicit get/set methods.
// Example: `obj.worldPosition = [x, y]` not `obj.setWorldPosition(x, y)`.
// This keeps the API minimal and clean-looking.

## Key Principles

- **Separation:** Core TypeScript logic stays separate from framework wrappers, even when shipped from one package
- **No relative imports:** Asset packages import from package names
- **No build for assets:** Raw source exported, not built bundles
- **Workspace linking:** Automatic via Bun workspaces

### Framework DOM ownership

Framework adapters must treat framework state as the single source of truth for
rendered collections. Svelte and React examples must update their arrays
synchronously from SnapSort mutation callbacks and let the framework reconcile
the DOM. Never call `insertBefore`, `appendChild`, `remove`, or another
structural DOM API for framework-rendered items or ghosts. SnapSort's default
DOM mutation callbacks are for the framework-agnostic/Vanilla API only.

## Documentation

- **Project structure:** This file and subdirectory AGENTS.md files
- **API reference:** See `docs/` directory
- **Module details:** See `src/AGENTS.md` and package-specific AGENTS.md

## Shared agent skills and planning

Repository skills are agent-independent files in `.agents/skills`:

- [Write readable TypeScript](.agents/skills/write-readable-typescript/SKILL.md):
  use for TypeScript implementation and refactoring.
- [Maintain tests](.agents/skills/maintain-tests/SKILL.md): use for test authoring,
  runner migrations, and coverage maintenance.

[TODO.md](TODO.md) is the canonical open-work roadmap and records the current
feature-freeze status. Focused design docs retain contracts and deferred proposals;
do not duplicate task lists or treat a deferred proposal as implementation approval.
Generated reports, recordings, bundles, and scratch work are disposable.

Linting and formatting use Bun's built-in commands. `bun run lint` checks Core
and SnapLine TypeScript with the preserved rule policy in `bunfig.toml`, then
checks formatting over the same files. `bun run format` formats Core source.
The two legacy semicolon/indentation lint rules are covered by the formatter check.
Do not install ESLint, its TypeScript plugins, or Prettier for these commands.
The npm package version pins an exact canary artifact; `bun --revision` reports
`1.4.4-canary.1+5c6d4e24c`. Do not replace the pin with a moving `canary` tag.

## SolidJS bindings

Solid bindings ship as raw TSX from `/solid` subpath exports. Core owns the
Engine provider; each asset owns its Solid components. Use native Solid
reactivity, contexts, and lifecycle hooks. Solid owns rendered collections;
mutation callbacks update signals/stores synchronously and keyed `<For>`
rendering reconciles items and ghosts. Do not directly mutate their structure.

`bun run check:solid` checks the isolated Solid JSX compilation configuration.
`bun run test:adapters` runs the same package-owned browser specs against native
Svelte, React, and Solid fixtures in `tests/fixtures`. `bun run test:solid`
selects the Solid matrix entries. These fixtures are not a demo gallery.
