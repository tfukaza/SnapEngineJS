<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { AsciiArtwork } from "./ascii/image";
  import type { AsciiRasterOptions } from "./ascii/raster";
  import type { AsciiModelRenderer } from "./ascii/model-renderer";
  import { initialModelPose, modelAngleStep, modelFrameInterval, snapModelPose } from "./ascii/model-pose";
  import { paintAsciiArtwork } from "./ascii/canvas";
  import { asciiFontFamily } from "./ascii/glyph-atlas";
  import { advanceModelMomentum, momentumHasSettled, type ModelMomentum } from "./ascii/model-motion";

  let { modelUrl, alt, initialArtwork, overrideArtwork, width = 168, options, enabled = true, onframe, oninteracting }: {
    modelUrl: string;
    alt: string;
    initialArtwork: AsciiArtwork;
    overrideArtwork?: AsciiArtwork | null;
    width?: number;
    options: AsciiRasterOptions;
    enabled?: boolean;
    onframe?: (artwork: AsciiArtwork) => void;
    oninteracting?: (active: boolean) => void;
  } = $props();

  let host: HTMLButtonElement;
  let canvas: HTMLCanvasElement;
  let currentArtwork: AsciiArtwork | null = null;
  let yaw = $state(initialModelPose.yaw);
  let pitch = $state(initialModelPose.pitch);
  let dragging = $state(false);
  let failed = $state(false);
  let syncPlayback = () => {};
  let updateModel = () => {};
  let beginPointer = (_event: PointerEvent) => {};
  let movePointer = (_event: PointerEvent) => {};
  let endPointer = (_event: PointerEvent) => {};
  let handleKey = (_event: KeyboardEvent) => {};
  let handleClick = (_event: MouseEvent) => {};
  let drawCurrent = () => false;
  const dragDegreesPerPixel = 0.6;

  $effect(() => { modelUrl; untrack(() => updateModel()); });
  $effect(() => { enabled; untrack(() => syncPlayback()); });
  $effect(() => { overrideArtwork; width; untrack(() => drawCurrent()); });

  onMount(() => {
    const lifetime = new AbortController();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let renderer: AsciiModelRenderer | undefined;
    let loading: Promise<AsciiModelRenderer> | undefined;
    let frame: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let playbackGeneration = 0;
    let interactionTimer: ReturnType<typeof setTimeout> | undefined;
    let visible = false;
    let busy = false;
    let fontReady = false;
    let model = modelUrl;
    const initialPose = snapModelPose(initialModelPose.yaw, initialModelPose.pitch);
    let lastPose = `${model}|${initialPose.yaw}|${initialPose.pitch}`;
    let lastRenderedAt = -Infinity;
    let lastIdle = performance.now();
    let lastInteraction = -Infinity;
    let suppressClick = false;
    let momentum: ModelMomentum | undefined;
    let lastMomentumAt = performance.now();
    let pointer: { id: number; x: number; y: number; yaw: number; pitch: number; touch: boolean; claimed: boolean;
      lastX: number; lastY: number; lastAt: number; yawVelocity: number; pitchVelocity: number; sampled: boolean; distance: number } | undefined;

    /** Keeps the current model's precomputed view on the same canvas after a live rendering failure. */
    function fail() {
      failed = true;
      currentArtwork = initialArtwork;
      renderer?.dispose();
      try { paintAsciiArtwork(canvas, initialArtwork, width, options.backgroundColor); } catch {
        // The accessible canvas label remains when 2D rendering is unavailable.
      }
      onframe?.(initialArtwork);
      syncPlayback();
    }

    /** Paints initial, live, and transition artwork without replacing the display surface. */
    drawCurrent = () => {
      const artwork = overrideArtwork ?? currentArtwork ?? initialArtwork;
      if (!fontReady || lifetime.signal.aborted) return false;
      try {
        paintAsciiArtwork(canvas, artwork, width, options.backgroundColor);
        return true;
      } catch {
        fail();
        return false;
      }
    };
    currentArtwork = initialArtwork;
    void document.fonts.load(`700 16px ${asciiFontFamily}`).catch(() => {}).then(() => {
      if (lifetime.signal.aborted) return;
      fontReady = true;
      drawCurrent();
    });

    /** Imports WebGL code only after a visible model needs a changed pose. */
    async function ensureRenderer() {
      if (!loading) loading = import("./ascii/model-renderer").then(({ AsciiModelRenderer }) => AsciiModelRenderer.create(options, lifetime.signal, fail));
      renderer = await loading;
      return renderer;
    }

    /** Quantizes input to the same angle grid as idle playback. */
    function setPose(nextYaw: number, nextPitch: number) {
      const pose = snapModelPose(nextYaw, nextPitch);
      yaw = pose.yaw;
      pitch = pose.pitch;
    }

    /** Extends the user-owned interaction window and restarts idle rotation after one second. */
    function interact() {
      momentum = undefined;
      lastInteraction = performance.now();
      lastIdle = lastInteraction;
      oninteracting?.(true);
      clearTimeout(interactionTimer);
      interactionTimer = setTimeout(() => { if (!dragging && !momentum) oninteracting?.(false); }, 1000);
    }

    /** Renders changed poses at up to 24 FPS, measuring the frame limit between starts. */
    async function tick() {
      if (!visible || !enabled || document.hidden || failed || lifetime.signal.aborted) return;
      const now = performance.now();
      const idleStart = Math.max(lastIdle, lastInteraction + 1000);
      if (momentum && !motion.matches && !dragging) {
        momentum = advanceModelMomentum(momentum, (now - lastMomentumAt) / 1000);
        lastMomentumAt = now;
        setPose(momentum.yaw, momentum.pitch);
        if (momentumHasSettled(momentum)) {
          momentum = undefined;
          lastInteraction = now - 1000;
          lastIdle = now;
          oninteracting?.(false);
        }
      } else if (!motion.matches && !dragging && now - idleStart >= modelFrameInterval) {
        const steps = Math.floor((now - idleStart) / modelFrameInterval);
        setPose(yaw + steps * modelAngleStep, pitch);
        lastIdle = idleStart + steps * modelFrameInterval;
      }
      const key = `${modelUrl}|${((yaw % 360) + 360) % 360}|${pitch}`;
      if (busy || key === lastPose || now - lastRenderedAt < modelFrameInterval) return;
      busy = true;
      frame = new AbortController();
      const request = frame;
      const url = modelUrl;
      const pose = { yaw, pitch };
      try {
        const live = await ensureRenderer();
        request.signal.throwIfAborted();
        lastRenderedAt = performance.now();
        const artwork = await live.render(url, pose.yaw, pose.pitch, request.signal);
        if (!lifetime.signal.aborted && !request.signal.aborted && modelUrl === url && enabled && visible && !document.hidden) {
          currentArtwork = artwork;
          if (drawCurrent()) {
            lastPose = key;
            onframe?.(artwork);
          }
        }
      } catch {
        if (!lifetime.signal.aborted && !request.signal.aborted) fail();
      } finally {
        busy = false;
      }
    }

    /** Schedules from the previous start, avoiding dropped interval slots or queued catch-up frames. */
    async function runFrame(generation: number) {
      if (generation !== playbackGeneration || lifetime.signal.aborted) return;
      timer = undefined;
      const previousStart = lastRenderedAt;
      await tick();
      if (generation !== playbackGeneration || lifetime.signal.aborted) return;
      const delay = lastRenderedAt === previousStart
        ? Math.ceil(modelFrameInterval)
        : Math.max(0, Math.ceil(lastRenderedAt + modelFrameInterval - performance.now()));
      timer = setTimeout(() => { void runFrame(generation); }, delay);
    }

    /** Starts and stops the only frame scheduler; reduced motion still permits explicit user rotation. */
    syncPlayback = () => {
      playbackGeneration++;
      clearTimeout(timer);
      timer = undefined;
      frame?.abort();
      lastIdle = performance.now();
      if (momentum && (!enabled || !visible || document.hidden || motion.matches || failed)) {
        momentum = undefined;
        oninteracting?.(false);
      }
      if (visible && enabled && !document.hidden && !failed && !lifetime.signal.aborted) {
        const generation = playbackGeneration;
        timer = setTimeout(() => { void runFrame(generation); }, Math.ceil(modelFrameInterval));
      }
      if (!enabled || !visible || document.hidden || failed) {
        const capturedPointer = pointer?.id;
        pointer = undefined;
        dragging = false;
        if (capturedPointer !== undefined && host.hasPointerCapture(capturedPointer)) host.releasePointerCapture(capturedPointer);
        clearTimeout(interactionTimer);
        oninteracting?.(false);
      }
    };

    /** Drops stale frames and restores the authored starting pose on a model change. */
    updateModel = () => {
      if (model === modelUrl) return;
      model = modelUrl;
      frame?.abort();
      if (momentum) { momentum = undefined; oninteracting?.(false); }
      currentArtwork = initialArtwork;
      setPose(initialModelPose.yaw, initialModelPose.pitch);
      lastPose = `${model}|${initialPose.yaw}|${initialPose.pitch}`;
      lastIdle = performance.now();
      drawCurrent();
    };

    beginPointer = (event) => {
      if (!enabled || failed || event.button !== 0) return;
      if (momentum) {
        momentum = undefined;
        lastInteraction = performance.now();
        lastIdle = lastInteraction;
        oninteracting?.(false);
      }
      suppressClick = false;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, touch: event.pointerType === "touch", claimed: event.pointerType !== "touch",
        lastX: event.clientX, lastY: event.clientY, lastAt: event.timeStamp, yawVelocity: 0, pitchVelocity: 0, sampled: false, distance: 0 };
      if (pointer.claimed) { dragging = true; host.setPointerCapture(event.pointerId); interact(); }
    };
    movePointer = (event) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.claimed) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 6) { pointer = undefined; return; }
        if (Math.abs(dx) < 6) return;
        pointer.claimed = true;
        dragging = true;
        host.setPointerCapture(event.pointerId);
      }
      const deltaX = event.clientX - pointer.lastX;
      const deltaY = pointer.touch ? 0 : event.clientY - pointer.lastY;
      // Sub-step jitter must neither reverse the release velocity nor refresh a stationary gesture.
      if (Math.hypot(deltaX, deltaY) >= modelAngleStep / dragDegreesPerPixel) {
        const seconds = Math.max(8, event.timeStamp - pointer.lastAt) / 1000;
        const blend = pointer.sampled ? 1 - Math.exp(-seconds / 0.05) : 1;
        const yawVelocity = Math.max(-720, Math.min(720, deltaX * dragDegreesPerPixel / seconds));
        const pitchVelocity = Math.max(-720, Math.min(720, deltaY * dragDegreesPerPixel / seconds));
        pointer.yawVelocity += (yawVelocity - pointer.yawVelocity) * (yawVelocity * pointer.yawVelocity < 0 ? 1 : blend);
        pointer.pitchVelocity += (pitchVelocity - pointer.pitchVelocity) * (pitchVelocity * pointer.pitchVelocity < 0 ? 1 : blend);
        pointer.lastX = event.clientX;
        pointer.lastY = event.clientY;
        pointer.lastAt = event.timeStamp;
        pointer.sampled = true;
      }
      pointer.distance = Math.max(pointer.distance, Math.hypot(dx, dy));
      if (Math.abs(dx) + Math.abs(dy) > 3) suppressClick = true;
      interact();
      setPose(pointer.yaw + dx * dragDegreesPerPixel, pointer.touch ? pointer.pitch : pointer.pitch + dy * dragDegreesPerPixel);
    };
    endPointer = (event) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const gesture = pointer;
      pointer = undefined;
      dragging = false;
      if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
      if (gesture.claimed) {
        interact();
        const now = performance.now();
        if (event.type === "pointerup" && !motion.matches && gesture.distance >= 8 && event.timeStamp - gesture.lastAt < 100 && Math.hypot(gesture.yawVelocity, gesture.pitchVelocity) > 45) {
          clearTimeout(interactionTimer);
          momentum = { yaw, pitch, yawVelocity: gesture.yawVelocity, pitchVelocity: gesture.pitchVelocity };
          lastMomentumAt = now;
        }
      }
    };
    handleClick = (event) => {
      if (enabled && !failed && (event.detail === 0 || !suppressClick)) { interact(); setPose(yaw + 15, pitch); }
      suppressClick = false;
    };
    handleKey = (event) => {
      if (!enabled || failed || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(event.key)) return;
      event.preventDefault();
      interact();
      if (event.key === "Home") setPose(initialModelPose.yaw, initialModelPose.pitch);
      else setPose(yaw + (event.key === "ArrowRight" ? 15 : event.key === "ArrowLeft" ? -15 : 0), pitch + (event.key === "ArrowDown" ? 15 : event.key === "ArrowUp" ? -15 : 0));
    };

    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncPlayback(); });
    observer.observe(host);
    motion.addEventListener("change", syncPlayback);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      lifetime.abort();
      frame?.abort();
      clearTimeout(timer);
      clearTimeout(interactionTimer);
      observer.disconnect();
      motion.removeEventListener("change", syncPlayback);
      document.removeEventListener("visibilitychange", syncPlayback);
      renderer?.dispose();
      void loading?.then((loaded) => loaded.dispose(), () => {});
    };
  });
</script>

<button type="button" class="ascii-model" class:dragging bind:this={host}
  aria-label={`${alt}. Drag horizontally to rotate. Arrow keys rotate and tilt; Home resets.`}
  data-yaw={yaw} data-pitch={pitch} data-model={modelUrl}
  onpointerdown={(event) => beginPointer(event)} onpointermove={(event) => movePointer(event)}
  onpointerup={(event) => endPointer(event)} onpointercancel={(event) => endPointer(event)} onlostpointercapture={(event) => endPointer(event)}
  onclick={(event) => handleClick(event)} onkeydown={(event) => handleKey(event)}>
  <canvas bind:this={canvas} width="1" height="1" aria-hidden="true"
    style:width={`${width}px`} style:aspect-ratio={`${initialArtwork.cells[0].length * initialArtwork.cellAspectRatio / initialArtwork.cells.length}`}></canvas>
</button>

<style>
  .ascii-model { padding: 0; margin: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; appearance: none; min-width: 0; color: inherit; font: inherit; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; width: 100%; height: 100%; cursor: grab; touch-action: pan-y; user-select: none; outline: none; }
  .ascii-model.dragging { cursor: grabbing; }
  .ascii-model:focus-visible { outline: 1px dashed #777; outline-offset: 3px; }
  canvas { max-width: 100%; height: auto; pointer-events: none; }
</style>
