# Project roadmap

Reconciled against the working tree on 2026-10-25. This is the canonical list
of open work. Design documents explain contracts and proposals; they do not
maintain parallel task lists or authorize deferred implementation.

**Feature freeze: lifted.**

## Maintenance and documentation

- [ ] Review SnapLine's CSS minimum-size behavior. Its configured minimums
      default to zero; stylesheet minimums can make north/west resize anchors
      drift. Decide between computed CSS defaults and post-gesture geometry
      reconciliation before changing the contract.
- [ ] Review connector responsibilities, adapter symmetry, callback tense, and
      snapshot naming in SnapLine. Separate genuine improvements from stale
      findings about removed virtual connector surfaces and old package paths.
- [ ] Choose SnapLine's public type exports deliberately rather than exporting
      every internal declaration. Preserve the supported public contract until
      a specific API change is approved.
- [ ] Consider moving duplicate placement input policy from the framework
      wrappers into PlacementController, keeping DOM listener ownership in the
      adapters.
- [ ] Broaden lint and direct type-check coverage of asset implementations.
      The current lint gate covers Core and SnapLine; other asset code is checked
      through the adapter/consumer checks. Resolve existing lint findings before
      expanding the gate.
- [ ] Review the insertion demo's animation quality; simplify its presentation
      if needed without changing placement semantics.
- [ ] Verify package release communication and npm deprecations for the unified
      framework subpaths using the release procedure in [AGENTS.md](AGENTS.md).
      Deprecating old packages is a separate registry operation after release
      verification, not an automatic consequence of this cleanup.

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

- [ ] Design mixed candidate-selection algorithms within one tree: nested
      priorities, algorithm boundaries, and ghost placement need explicit rules.
- [ ] Clarify insertItemAt and index conventions before any API change; do not
      silently change live versus pre-move indices in existing callbacks.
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

- [ ] Resolve and schedule the [NodeGraph composition proposal](docs/snapline/design/nodegraph-composition.md):
      graph containers, named topology commands, history, and graph-scoped
      composition. Keep its unresolved interfaces unimplemented until their
      decisions are complete. SSR presentation and graph-owned line rendering
      are implemented through ControlledGraph.
- [ ] Consider direction-neutral connector interactions where callbacks choose
      create/reconnect/no-op semantics instead of inferred connector roles.
- [ ] Add a maintained worked example and browser coverage for spawning a node
      after an empty-space line drop. Unit behavior already covers the outcome;
      the remaining work is the complete application workflow.
- [ ] Specify insertion of a dropped node into an existing line. The app owns
      replacing one record with two; Core still needs a suitable line-drop hit
      test before the workflow is supported.
- [ ] Measure connector collision overhead on large graphs before deciding
      whether hitboxes should exist only during line drags.

## Implemented references

Completed phase histories and stale file-review checklists have been removed.
Current behavior and continuing decisions live in:

- [Universal assets and SnapZap](docs/snapengine/design/ssr-hydration-plan.md):
  shared explicit asset hydration/dehydration, actual-object framework contexts,
  Core Engine bindings, client-only Engine option, and optional SnapZap camera
  controls. Asset Base and product Engine aliases are retired.

- [SSR and hydration](docs/snapengine/design/ssr-hydration-plan.md): inert Core
  construction, automatic/manual client activation, server-rendered SnapZap
  and SnapSort content, positioned SnapLine nodes, and optional saved line
  geometry. ControlledGraph owns the retained line layer in both frameworks.
  [Camera startup](docs/snapengine/reference/camera.mdx) supports stable centered
  and top-left world origins through activation.

- [Engine failure isolation](docs/snapengine/reference/engine.mdx#runtime-failure-isolation):
  terminal per-engine runtime boundaries, application-visible failure state,
  framework-owned canvas fallbacks, and centralized idempotent object disposal.
  Retirement releases pending task waits; diagnostic failures cannot interrupt
  cleanup, and fallbacks preserve padded, content-sized canvas dimensions.

- [Shared geometry evaluation](docs/snapengine/reference/layout.mdx#geometry-ownership):
  objects, collision, and layout already share geometry types and pure
  calculations. DOM measurements, current collider bounds, and simulated layout
  results retain distinct ownership and lifetimes; no additional interface or
  layout-to-collision integration was justified.

- [SnapSort architecture](docs/snapsort/design/current-architecture.md).
- [SnapSort direct-drag and keyboard contracts](docs/snapsort/design/direct-drag-accessibility.md).
- [SnapLine architecture](docs/snapline/design/current-architecture.md),
  [ownership specification](docs/snapline/design/ownership-specification.md), and
  [migration reference](docs/snapline/design/migration-notes.md).

The completed simplification work includes root-owned framework transactions,
ghost identity/cleanup, layout simulation in Core, native pointer capture and
handoff, collision point queries, and controlled SnapLine topology. Recheck
source and behavioral coverage before reviving a historical audit finding.
