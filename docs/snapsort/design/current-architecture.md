---
title: SnapSort current architecture
hidden: true
---

# SnapSort current architecture

Status: implemented contracts, reconciled 2026-10-23. Open work lives in the
root [roadmap](../../../TODO.md). This replaces the completed simplification
phase log; it does not authorize new API changes.

## Ownership and transactions

Application data owns ordinary entries. React and Svelte update their arrays
synchronously in mutation callbacks and reconcile structural DOM themselves.
Only the Vanilla adapter supplies structural DOM mutation callbacks.
`onItemMove`, `onItemInsert`, `onItemRemove`, and `onItemSwap` are distinct
developer-owned data primitives. Metadata remains application data.

One optional application-owned `RenderTree` represents an independent sortable
root. Its nodes retain stable Container refs and immutable `entries` sequences
containing ordinary entries and ghosts. `reduceRenderTree` handles moves, swaps,
removals, and explicit ghost insert/move/remove events across nested containers.
`ItemInsertEvent` cannot supply the application's value and is not reducible;
application commands create entries and update their own state directly.

Ghosts are engine-created transient representation. Root callbacks publish their
insert/move/remove transitions. Ordinary Item mount/unmount follows application
state without echoing an additional data mutation callback. Root adapters own
the synchronous commit boundary; descendants configure local policy, geometry,
and hover behavior.

Ordinary nested Containers render as Containers directly, rather than being
wrapped in another Item. Ghost components accept `GhostState` and bind the
engine-owned ghost Item. Stable Item/ghost IDs share one collision-checked
namespace; reducers reject ambiguous identities.

Delete, archive, copy, and conversion semantics belong to the application.
For a trash target, set `session.dropEffect = "none"`, inspect the destination
in `onDragEnd`, and remove application data explicitly.

## Session and failure boundaries

The public `DragSession` exposes observations plus `dragVisual` and `dropEffect`.
Pointer and direct input share lifecycle, policy, visual, and mutation behavior.
Direct input selects exact logical candidates; derived presentation coordinates
do not select candidates. See the [direct-drag contract](./direct-drag-accessibility.md).

Consumer callbacks are synchronous representation commands. An error escaping
runtime work retires the owning Engine and skips its remaining queued mutations.
The Engine abort signal clears session ownership and transient references without
firing application lifecycle callbacks. Cleanup continues across failed resource
finalizers. Arbitrary consumer side effects are not rolled back; recovery mounts
a fresh Engine and a fresh application-owned tree.

## Insertion targeting and presentation

Insertion candidates are zero-thickness gaps between retained Items. Ranking
uses pointer-to-gap-center Euclidean distance. Exact ties compare the virtual
dragged Item's leading cross-axis edge with adjacent frozen Item rectangles,
preserving the original grab offset; remaining ties use stable traversal order.
Nested inside/outside selection follows real layout geometry, not painted indent.

Non-swap placement hover considers direct children and the nested destination
Container itself. Hitboxes and callbacks resolve through each Item's actual
owner; smaller hitboxes win, then direct children on equal-area ties. Root
self-hover is invalid. Swap and direct hover queries stay direct-child-only.

Wrapped rows and columns use the selected visual line's measured cross-axis
band. Wrap boundaries use the next line's leading edge; append uses the previous
line's trailing edge.

`InsertionMarkerState` carries the canonical world-space gap, frozen neighbors,
current-placement flag, ghost identity, and slot location. Presentation changes
emit `onGhostMove` even when container/index remain unchanged.
`onDropTargetChange` reports semantic destination changes.

`insertionMarkerRect` requires finite, nonnegative thickness and inset options;
insets exceeding gap length throw. The named stock options are `3/0/0`.
`toContainerLocalRect` projects world overlays from the mounted destination's
padding-box outer edge using border widths and live scroll, without subtracting
padding. React, Svelte, and Vanilla renderer options change presentation only.
