# Framework acceptance coverage

The adapter matrix runs the same specifications against native Svelte, React,
and Solid fixtures. Assertions live once under each package's `adapters/` folder;
framework differences belong in fixture state and lifecycle code. Run it with
`bun run test:adapters` or select Solid with `bun run test:solid`.

| Boundary | Shared browser contracts | Other coverage owner |
| --- | --- | --- |
| Engine | SSR identity, deferred/manual activation, terminal cleanup/remount | Core unit lifecycle/failure suites and cross-browser input tests |
| SnapZap | Reactive camera configuration, pan locks, wheel anchor/bounds, native touch pinch and subsequent gesture recovery | Camera-control suite covers gesture options and edge pan; unit tests cover coordinate mathematics |
| SnapSort | Synchronous imperative moves, replacement membership, keyed state, keyboard/pointer ownership, ghost snapshot stability | Unit suites own placement algorithms, mutation validation, and session policy |
| SnapSort interaction | Back-to-back gestures, drag-time subtree removal, animation interpolation/retention, varying-size wrapped rows | Legacy animation, final-slot, spacer stability, nested insertion, and layout suites retain their distinct trajectories and browser combinations |
| SnapLine | Saved geometry replay, retained line painting, callback replacement, custom host replacement, resize, placement cancellation, connection cancellation/recovery | Graph/scopes/edges/selection/minimap suites and unit geometry/rules tests own detailed domain behavior |
| Composition | SnapSort inside a SnapLine node at different camera zooms; item gestures preserve graph geometry and node gestures carry the list | Core layout fuzz suites own CSS model parity; website sources supply examples rather than test destinations |

Frame sampling protects visible continuity and retained DOM; it is not a
machine-dependent throughput benchmark. Timing-sensitive cases use native input,
observable completion, and bounded frame samples with retries disabled. Gallery
and landing-page demos inspire small package fixtures; acceptance never navigates
to website pages.
