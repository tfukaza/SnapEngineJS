# Test maintenance

Tests protect current public behavior and documented contracts. Prefer a
failure that explains a broken feature over one that exposes implementation
bookkeeping. Pure mathematical algorithms also deserve precise unit tests.

## Ownership and discovery

- `ut/<package>/<feature>/`: pure tests and in-process integration tests under
  Bun. JSDOM supplies DOM objects, not browser layout or native input behavior.
- `e2e/<package>/<feature>/`: browser contracts and demo-driven interactions.
  `tests/playwright.config.ts` owns the package/browser/framework matrix. Core owns layout simulation parity;
  SnapSort owns drag/drop behavior that consumes it.
- `types/`: compile-time consumer contracts. Keep useful invalid-input and
  readonly guarantees; remove checks naming retired exports or properties.
- `_support/` beside a package contains its fixtures. `shared/` is reserved for
  data fixtures used across test environments. Browser-wide support lives in
  `e2e/shared/`.
- `manual/` and `promo/` are outside automated acceptance. Do not test website
  pages or the gallery; engine reproductions belong in demo fixtures.

`bun test` runs all unit suites once; `bunfig.toml` limits discovery to `ut/`. `test:core-ut`, `test:snapline-ut`, and
`test:snapsort-ut` select package directories. `bun run test:e2e` runs each E2E
package once, including its intentional browser/framework combinations.
`test:core`, `test:snapzap`, `test:snapline`, and `test:snapsort` set
`E2E_SUITE` to select one
package. `test:layout` is a focused convenience command, not an additional
acceptance job.

Browser acceptance uses two workers, with tests inside each file kept sequential.
Each test retains a fresh browser context; frame sampling, input pacing, retries,
and the browser/framework matrix stay unchanged. Use Playwright's `--workers=1`
override when diagnosing a failure on a constrained machine. Unit suites remain
sequential because their DOM globals and engine singleton are process-owned.

Core browser contracts run on Chromium, Firefox, and WebKit. SnapZap,
SnapLine, and SnapSort exercise applicable Svelte/React bindings on Chromium.
SnapSort suites tagged `@layout` also run on Firefox/WebKit with Svelte.
Use the shared server/port table and Playwright-managed browser binaries.
The shared launcher in `scripts/demo-server.ts` disables file watching and hot reload and isolates its
dependency cache by framework and port. Restart a run to test source changes;
do not let development reloads reset a fixture during an interaction.

## Assertions and fixtures

- Group cases by a recognizable feature; split mixed suites without creating
  files per helper or imposing size/test-count quotas.
- Prefer public package entry points and real owned collaborators. Use typed
  data builders for pure algorithms; do not recreate engines or registries.
- Assert committed state, output, public callbacks, identity, diagnostics, and
  recovery. Callback order/count is appropriate when the API guarantees it.
- Avoid source scans, internal queue names, private-map inventories, and tests
  proving removed features stay absent. Preserve cancellation, validation,
  immutable-state, teardown, and isolation contracts.
- Expected values must come from explicit examples, independent mathematics,
  or browser measurements, not another call to the operation under test.
- Framework callbacks synchronously update framework state. Never structurally
  mutate framework-rendered items or ghosts from a test helper.
- Restore globals and clock hooks and destroy engines in fixture teardown.
  Keep normal input drivers separate from optional transient-geometry tracing.
- Wait for observable completion. Intentional input pacing must explain the
  behavior it exercises; do not use fixed sleeps to wait for readiness.
- Seed randomized cases and retain failing inputs. Unsupported capabilities
  belong in documentation, not tests requiring continued failure.

## Changing coverage

Before deleting a case, identify its surviving contract test or why its
contract is obsolete. Preserve distinct boundary cases while merging repeated
scenarios. After moves compare collected cases; after rewrites run affected
suites and type checks, then `bun run ci` and `bun run test:e2e`. Repeat changed
timing-sensitive cases with retries disabled. Never weaken supported behavior
to conceal a failure.

Unit tests import runners and assertions from `bun:test`. Suites needing a
shared engine environment call `useEngineEnvironment()` at file scope so each
test owns its DOM globals and teardown. Keep these suites sequential: their
engine singleton and JSDOM globals are process-owned. Mock-based identity
assertions may explicitly use a matcher type argument when the fixture is a
structural stand-in or TypeScript cannot observe callback mutation.

Browser project names include package, framework, and browser (for example,
`snapsort-react-chromium`; Core projects omit the framework). Promotional
recording keeps a separate config and is never discovered by acceptance.

## Shared framework acceptance

Package-owned `adapters/*.adapters.spec.ts` cases run unchanged against Svelte,
React, and Solid on Chromium, using identical viewport settings and native
fixture apps in `tests/fixtures/<framework>`. The shared demo-server launcher
uses `adapters` mode for these fixture roots. Existing demo projects exclude
adapter specs and retain their separate focused coverage.

`bun run test:adapters` selects the entire shared matrix; `bun run test:solid`
selects its Solid entries. Package filters (`E2E_SUITE`) also apply. The full
`test:e2e` command includes each case/framework pair exactly once. Add common
behavior assertions to the shared spec, with framework differences expressed
through native fixture code rather than conditional assertions or skips.
