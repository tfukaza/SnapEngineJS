# Project roadmap

Reconciled against the working tree on 2026-10-23. This is the canonical list
of open work. Design documents explain contracts and proposals; they do not
maintain parallel task lists or authorize deferred implementation.

## Feature freeze

**Active until explicitly lifted.** Prioritize polishing existing behavior,
documentation, website improvements, adoption, and release communication.
Critical fixes, cleanup, and supporting tooling/tests are in scope. New engine
features and assets remain deferred, including proposals listed below.

## Maintenance and documentation

- [ ] Make [SNAPZEN.md](SNAPZEN.md) the single source of design principles.
      Move the canonical text into published docs before linking user-facing
      pages to it; update the SnapSort introduction and agent guidance to refer
      to that copy instead of duplicating principles.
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

## Deferred engine work

- [ ] Design SSR/hydration activation for Core and asset adapters. The
      [SSR proposal](docs/snapengine/design/ssr-hydration-plan.md) is unimplemented;
      website SvelteKit SSR is a separate, existing capability.
- [ ] Evaluate collision labels and whether specific layout operations benefit
      from collision queries. Do not force SnapSort's pure layout geometry
      through the collision engine without a demonstrated need.
- [ ] Evaluate additional gestures and screen/world virtual-pointer behavior.
- [ ] Revisit global failure isolation and an application-visible crashed-engine
      state. Existing per-callback error isolation is not a complete policy for
      terminal engine failures.
- [ ] Reconsider Engine/Object composition only with a concrete simplification
      and an explicit public-contract decision.
- [ ] Consider a queued element(s)FromPoint helper in the READ stage when an
      actual asset needs it.
- [ ] Resume SnapZap only after lifting the feature freeze.

## Deferred SnapSort work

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

## Deferred SnapLine work

- [ ] Resolve and schedule the [NodeGraph composition proposal](docs/snapline/design/nodegraph-composition.md):
      explicit line rendering, graph containers, named topology commands,
      history, and eventual SSR. Keep its unresolved interfaces unimplemented
      until their decisions are complete and the freeze is lifted.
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

- [SnapSort architecture](docs/snapsort/design/current-architecture.md).
- [SnapSort direct-drag and keyboard contracts](docs/snapsort/design/direct-drag-accessibility.md).
- [SnapLine architecture](docs/snapline/design/current-architecture.md),
  [ownership specification](docs/snapline/design/ownership-specification.md), and
  [migration reference](docs/snapline/design/migration-notes.md).

The completed simplification work includes root-owned framework transactions,
ghost identity/cleanup, layout simulation in Core, native pointer capture and
handoff, collision point queries, and controlled SnapLine topology. Recheck
source and behavioral coverage before reviving a historical audit finding.
