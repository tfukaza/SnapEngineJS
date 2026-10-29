---
title: Core readability and callback API cutover
hidden: true
---

# Core readability and callback API cutover

Core's runtime behavior remains centered on one shared frame clock, six staged
queues, explicit hydration, and per-engine failure isolation. This cleanup names
those responsibilities directly and changes callback registration to property
assignment. Old API names are removed without forwarding aliases.

## Event registration

Single-owner event hooks retain their existing shape:

```ts
object.event.input.dragStart = handleDragStart;
object.event.input.dragStart = null;
```

Multiple listeners use independent named slots:

```ts
engine.event.container.resized.layout = handleResize;
engine.frameController.callbacks.interaction = {
  callback: advanceInteraction,
  signal: lifetime.signal,
};
engine.frameController.callbacks.interaction = null;
```

String and symbol keys are supported. Reassigning a named slot replaces its
registration; null removes it. Frame entries run in assignment order from a
snapshot. Replacements move to the end, callbacks added during dispatch wait
until the next frame, and removed entries are skipped. Aborting an old entry
cannot remove a replacement. Frame entry records are copied at assignment. Assign a new record when changing
a callback or signal; removal deletes the dictionary entry.

Application dictionaries contain no engine-owned listeners. Camera tracking,
framework activation, and input recognizers use private registrations. Internal
observation helpers are available only through the unsupported internal entry
point. The public callback-proxy factory and event subscription methods are
removed. Scheduling methods still accept callbacks as work to execute.

## API reference

| Previous API | Current API |
| --- | --- |
| `engine.subscribeEvent("containerResized", name, handler)` | `engine.event.container.resized[name] = handler` |
| `engine.unsubscribeEvent("containerResized", name)` | `engine.event.container.resized[name] = null` |
| `frameController.subscribe(handler, { signal })` | `frameController.callbacks[name] = { callback: handler, signal }` |
| `input.subscribeGlobalCursorEvent(...)` | `object.event.global[event] = handler` or `engine.event.global[event] = handler` |
| `queueId` | `taskId`, scoped to one object and stage |
| `global.queue` | `global.frameTaskQueues` |
| `task.callback` | `task.callbacks` |
| `FrameStages`, `FrameReadStages`, `FrameWriteStages` | `FrameStage`, `FrameReadStage`, `FrameWriteStage` |
| Input and gesture `*Prop` types | PascalCase `*EventPayload` types |
| `mouseButtonBitmap`, `mouseButton`, `pointerData` | `MouseButtonMask`, `MouseButton`, `PointerState` |
| `gestureID`, `cancelled`, `PinchSnapshot.pointerList` | `gestureId`, `canceled`, `pointerPositions` |
| `event.dom.onAssignDom`, `event.dom.onResize` | `event.dom.bound`, `event.dom.resized` |
| `event.collider.onCollide/onBeginContact/onEndContact` | `contactDetected/contactStarted/contactEnded` |
| `event.camera.viewInvalidated` | `event.camera.viewChanged` |
| `isDeleteRequested` | `destroyed` |
| `requestDestroy()` | `scheduleDomRemoval()`; removes DOM without terminal object destruction |
| `SequenceObject`, `animateSequence()` | `AnimationGroup`, `addAnimationGroup()`; playback remains simultaneous |
| `AnimationInterface`, `requestDelete` | `AnimationPlayback`, `removalRequested` |
| `KeyframeList`, `KeyframeProperty` | `AnimationKeyframes`, `AnimationOptions` |
| `colliderList`, `animationList`, `debugMarkerList`, `object.animation` | `colliders`, `animations`, `debugMarkers`, `object.latestAnimation` |
| `transform.getWorld/setWorld/getLocal/setLocal` | `transform.world` and `transform.local` properties |
| `camera.setCameraPosition(x, y)` | `camera.worldPosition = { x, y }` |
| `camera.getCameraCenterPosition/setCameraCenterPosition` | `camera.worldCenter` property |
| `camera.cameraPositionX/Y`, `camera.cameraWidth/Height` | `worldPositionX/Y`, `viewportWidth/Height` |
| `camera.containerDom`, `camera.canvasStyle` | `containerElement`, `transformStyle` |
| `camera.updateCameraProperty()`, `camera.updateCamera()` | `updateViewportBounds()`, `refreshTransform()` |
| `camera.setConfig(options)` | `camera.config = options`; still merges options and clamps bounds |
| `collisionEngine.addObject/removeObject` | `addCollider/removeCollider` |
| `engine.setDebugRenderer(renderer)` | `engine.enableDebug(renderer)` |
| `renderer.debugWindow`, `renderer.debugCtx` | `renderer.canvas`, `renderer.canvasContext` |

The empty Engine configuration placeholder and the never-dispatched
`onAfterReadDom` hook are removed. SnapZap CameraControl's own camera commands
remain unchanged; only its calls into Core migrate.

## Organization

`object.ts` owns lifecycle and object behavior. `object-transform.ts` owns local
and world composition, `object-events.ts` owns object callback binding, and
`frame-task.ts` owns scheduled work contracts. GlobalManager owns queue mutations.
`callback-slots.ts` owns ordered named callback entries and their cancellation;
`runtime-events.ts` keeps private observation services off public classes.
