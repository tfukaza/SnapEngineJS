# Project roadmap

Reconciled against the working tree on 2026-10-27. This is the canonical list
of open work. Design documents explain contracts and proposals; they do not
maintain parallel task lists or authorize deferred implementation.

**Feature freeze: lifted.**

## Maintenance and documentation

- [ ] Review SnapLine's CSS minimum-size behavior. Its configured minimums
      default to zero; stylesheet minimums can make north/west resize anchors
      drift. Decide between computed CSS defaults and post-gesture geometry
      reconciliation before changing the contract.
- [ ] Finish reviewing connector responsibilities, adapter symmetry, and
      callback tense in SnapLine. State/controller and snapshot naming have
      already been standardized. Separate remaining improvements from stale
      findings about removed virtual connector surfaces and old package paths.
- [ ] Choose SnapLine's public type exports deliberately rather than exporting
      every internal declaration. Explicit export lists are already in place;
      the remaining work is reviewing which types belong to the supported
      public contract before approving any further API change.
- [ ] Consider moving duplicate placement input policy from the framework
      wrappers into PlacementController, keeping DOM listener ownership in the
      adapters.
- [ ] Broaden lint coverage of asset implementations. The current lint gate
      covers Core and SnapLine; SnapSort and SnapZap remain outside it.
      Package-level source type checks are already included in CI through
      `check:adapters`. Resolve existing lint findings before expanding the gate.
- [ ] Review the insertion demo's animation quality; simplify its presentation
      if needed without changing placement semantics.
- [ ] Verify package release communication and npm deprecations for the unified
      framework subpaths using the release procedure in [AGENTS.md](AGENTS.md).
      Deprecating old packages is a separate registry operation after release
      verification, not an automatic consequence of this cleanup. Registry
      publication and deprecation status were not verified in this audit.

## Engine backlog

- [ ] Evaluate collision labels/query filtering when a concrete asset operation
      establishes the required behavior. Shared geometry does not require
      routing layout calculations through registered colliders.
- [ ] Evaluate screen/world virtual-pointer behavior. Native basic input and
      optional drag, pinch, and swipe recognition are implemented; virtual
      pointer sources remain deferred.
- [ ] Reconsider Engine/Object composition only with a concrete simplification
      and an explicit public-contract decision.
- [ ] Consider a queued element(s)FromPoint helper in the READ stage when an
      actual asset needs it.

## SnapSort backlog

- [ ] Review SnapSort docs one page at a time, following Learn then Develop.
      Verify snippets against the implementation and plan API or naming changes
      when each mismatch is found; keep runtime contract changes deliberate.
      The Quickstart callback/helper review and its implementation are complete;
      the full page-by-page review remains open.
- [ ] Complete dedicated Develop references for the framework-neutral Container/Item API,
      sort-state helpers, insertion geometry, Handle, and keyboard controller.
      Overview guidance and examples embedded in component pages already exist;
      they do not yet form a complete shared API reference.
      Decide how shared APIs and framework component pages should be grouped;
      review the current React-only overview and names such as
      `defaultAnimations` (an opt-in preset) and `Standard Callbacks` (drop policies).
- [ ] Migrate the retained, hidden `docs/snapsort/03_examples` content: keep basic
      recipes as learning examples and move complete interfaces and advanced
      session examples into a future gallery. Review the commented-out advanced
      session draft before publishing it.
- [ ] Design mixed candidate-selection algorithms within one tree: nested
      priorities, algorithm boundaries, and ghost placement need explicit rules.
- [ ] Clarify insertItemAt and index conventions before any API change; do not
      silently change live versus pre-move indices in existing callbacks.
      The callback/helper cutover preserved and tested the current pre-removal
      destination convention for programmatic moves; the broader API and
      documentation decision remains open.
- [ ] Decide whether detached Items may be rehomed between independent roots.
      The old scratch review raised this as a contract question; current
      cross-root guards must not be removed based on that historical note.
- [ ] Add deliberate clone-during-drag and multi-item copy behavior/coverage.
      Existing single-item copy does not prove multi-selection copy semantics.
- [ ] Design scrolling candidates into view and auto-scroll behavior.
- [ ] Expand built-in keyboard behavior only after specifying multidirectional
      navigation, selection UX, and announcement ownership. The shipped
      [direct-drag/keyboard contract](docs/snapsort/design/direct-drag-accessibility.md)
      remains linear and supports application-authored controllers.
- [ ] "Widget" mode to simulate a smartphone home screen with widgets

## SnapLine backlog

- [ ] Design whole nodes positioned by SnapSort, CSS, or another external layout
      only when a concrete use case needs it. Keep callback/scheduled-geometry
      seams available; ordinary SnapLine nodes remain engine-positioned without
      edit/view or geometry ownership modes.
- [ ] Consider direction-neutral connector interactions where callbacks choose
      create/reconnect/no-op semantics instead of inferred connector roles.
      Also need additional callbacks to decide handling for connectors with multiple lines.
- [ ] Add a maintained worked example and browser coverage for spawning a node
      after an empty-space line drop. Unit behavior already covers the outcome;
      the remaining work is the complete application workflow.
- [ ] Specify insertion of a dropped node into an existing line. The app owns
      replacing one record with two; Core still needs a suitable line-drop hit
      test before the workflow is supported.
- [ ] Measure connector collision overhead on large graphs before deciding
      whether hitboxes should exist only during line drags.

## Implemented references

- [SnapLine NodeGraph composition](docs/snapline/design/nodegraph-composition.md):
  explicit graph scopes, component-declared lines, synchronous named render
  handlers, stable keyed rendering, and committed geometry capture/restore.
  The cutover includes both framework bindings, application-owned history,
  retained custom rendering, and SSR. CI and the complete browser acceptance
  matrix passed; whole-node external layout remains a separate backlog item.

- [SnapSort documentation organization](docs/snapsort/02_develop/01_index.mdx):
  Learn combines the former introduction and guides; Develop replaces reference.
  The old examples remain available at their direct URLs but are hidden from
  navigation and discovery. Their content migration remains in the backlog.

- [SnapSort state ownership](docs/snapsort/design/current-architecture.md):
  explicit `onItemMove` and unified `onGhostChange` callbacks, optional
  `SortTree` / `applySortChange` helpers, and synchronous adapter commits.
  The `createSortEntry`, `createSortEntries`, and `createSortTree` names replace
  their former render-state names throughout code, docs, demos, and tests.

- [Asset source type checks](package.json): CI's `check:adapters` checks Core
  bindings and each asset's source through its own TypeScript configuration,
  including Svelte and React bindings. Expanding lint is a separate open task.

- [SnapLine minimap](docs/snapline/reference/vanilla/minimap.mdx): stable node-bound
  fitting, gesture-held projection, canvas rendering, and Svelte/React bindings.
  Core camera callbacks support lifecycle-managed view observation.

Completed phase histories and stale file-review checklists have been removed.
Current behavior and continuing decisions live in:

- [Universal assets and SnapZap](docs/snapengine/design/ssr-hydration-plan.md):
  shared explicit asset hydration/dehydration, actual-object framework contexts,
  Core Engine bindings, client-only Engine option, and optional SnapZap camera
  controls. Asset Base and product Engine aliases are retired.

- [SSR and hydration](docs/snapengine/design/ssr-hydration-plan.md): inert Core
  construction, automatic/manual client activation, server-rendered SnapZap
  and SnapSort content, positioned SnapLine nodes, and optional saved line
  geometry. NodeGraph composition preserves application-keyed retained line rendering.
  [Camera startup](docs/snapengine/develop/camera.mdx) supports stable centered
  and top-left world origins through activation.

- [Engine failure isolation](docs/snapengine/develop/engine.mdx#runtime-failure-isolation):
  terminal per-engine runtime boundaries, application-visible failure state,
  framework-owned canvas fallbacks, and centralized idempotent object disposal.
  Retirement releases pending task waits; diagnostic failures cannot interrupt
  cleanup, and fallbacks preserve padded, content-sized canvas dimensions.

- [Shared geometry evaluation](docs/snapengine/develop/layout.mdx#geometry-ownership):
  objects, collision, and layout already share geometry types and pure
  calculations. DOM measurements, current collider bounds, and simulated layout
  results retain distinct ownership and lifetimes; no additional interface or
  layout-to-collision integration was justified.

- [SnapSort architecture](docs/snapsort/design/current-architecture.md).
- [SnapSort direct-drag and keyboard contracts](docs/snapsort/design/direct-drag-accessibility.md).
- [SnapLine architecture](docs/snapline/design/current-architecture.md),
  [ownership specification](docs/snapline/design/ownership-specification.md), and
  [migration reference](docs/snapline/design/migration-notes.md).
  Graph entities use `*State`, tools use `*Controller`, and runtime observations
  use `snapshot`, `geometrySnapshot`, and `viewSnapshot`; the naming cutover is
  implemented in both framework bindings.

The completed simplification work includes root-owned framework transactions,
ghost identity/cleanup, layout simulation in Core, native pointer capture and
handoff, collision point queries, and component-declared SnapLine topology. Recheck
source and behavioral coverage before reviving a historical audit finding.
