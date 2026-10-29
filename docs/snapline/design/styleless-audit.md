---
title: Component styling audit
hidden: true
---

# Component styling audit

Reviewed on 2026-10-27 against the current source tree. This records current
ownership and remaining findings; it does not authorize changes to other
packages.

## SnapLine

The React and Svelte bindings retain only geometry and interaction mechanics.
The optional `@snap-engine/snapline/styles.css` owns the built-in connector's
size, color, border, radius, shadow, and cursor; line stroke and arrow colors;
selection fill; group-header cursor; camera toolbar appearance; and line
layering. The Svelte-only node blur transition was removed rather than carried
into the stylesheet, so importing the skin does not opt applications into an
entrance animation.

Custom connector roots and line components remain application-owned. The
minimap paints with an explicitly supplied theme, rather than hidden color
defaults. Runtime transforms, world sizes, pointer routing, SVG overflow,
and pre-measurement visibility remain mechanical component responsibilities.

## Core

The Engine bindings contain host layout rules and a layout-only runtime-failure
fallback: relative positioning, full height, overflow, centering, and a minimum
fallback height. The fallback text inherits application typography and colors.
No component theme colors, borders, or shadows were found in the Core bindings.
Debug rendering is an explicit diagnostic feature, separate from component
presentation.

## SnapZap

`Background.svelte` and `Background.tsx` currently provide a white background,
a gray radial-dot pattern, and a `40px` background tile size. These are visual
defaults embedded in the components. The framework-neutral `Background` also
sets its background size to its internal tile size, which is used to align the
moving background. The ownership of that pattern and its grid pitch should be
separated deliberately in a future SnapZap change.

Camera control host sizing, transforms, and overflow are mechanical rules and
can remain with the camera binding.

## SnapSort

The insertion-marker branch of `Ghost.svelte` and `Ghost.tsx` currently embeds
a blue color (`rgb(37, 99, 235)`), current-color fill, zero border, rounded
radius, and overlay z-index of `1000`. The ordinary flow ghost is largely
geometric: measured size, margins, and border-box sizing. Moving the marker
appearance and presentation layering to optional CSS remains a separate
SnapSort change; its placement and framework-owned ghost geometry are not part
of this styling cutover.
