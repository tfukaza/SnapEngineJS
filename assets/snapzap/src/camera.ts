import { observeContainer } from "@snap-engine/core/internal";
import { pinch } from "@snap-engine/core/gestures";
import type {
  PointerDownEventPayload,
  PointerMoveEventPayload,
  PointerUpEventPayload,
  MouseWheelEventPayload,
  PinchEventPayload,
  PointerPosition,
  EdgePanController,
} from "@snap-engine/core";
import { ElementObject, pointerPositionFromScreen } from "@snap-engine/core";
import { Camera } from "@snap-engine/core";
import { pointIntersectsRect, type Point } from "@snap-engine/core/geometry";
import type { CameraConfig, CameraView } from "@snap-engine/core";

/** What the mouse wheel / trackpad two-finger scroll does. */
export type CameraWheelConfig = {
  /**
   * What an unmodified wheel event does. "zoom" (default) zooms; "pan" is the
   * trackpad "map" convention — two-finger scroll pans while a ctrl/cmd wheel
   * (and trackpad pinch, which browsers report as a ctrl-wheel) still zooms.
   */
  action?: "zoom" | "pan";
  /**
   * Requires a modifier key for wheel zoom. With "ctrlOrMeta", an unmodified
   * wheel event is left alone so the page scrolls normally; trackpad pinch
   * still zooms, because browsers report it as a wheel event with ctrlKey set.
   */
  zoomModifier?: "none" | "ctrlOrMeta";
  /** Multiplies wheel-zoom speed (default 1). */
  zoomSensitivity?: number;
  /** Multiplies wheel-pan speed (default 1 = 1:1 screen pixels). */
  panSensitivity?: number;
  /**
   * Extra gain applied to trackpad pinch zoom (default 10). Chrome/Safari
   * deliver a pinch as a ctrl-wheel whose deltaY is roughly an order of
   * magnitude smaller than a mouse scroll notch; this brings it up to a
   * comparable rate so pinch doesn't feel dead.
   */
  pinchZoomGain?: number;
};

/** What pointer (mouse/touch drag) input does. */
export type CameraPointerConfig = {
  /**
   * Which mouse button starts a pointer pan. "left" (the default) preserves the
   * original behavior; "middle" frees the left button for other gestures (e.g.
   * rubber-band select) while the middle button pans; "both" pans on either.
   */
  panButton?: "left" | "middle" | "both";
  /**
   * Disables panning with a single pointer while leaving two-finger pinch
   * panning intact. Pass "touch" to restrict the lock to touch pointers.
   */
  panLock?: boolean | "touch";
};

export type CameraEdgePanConfig = {
  /** Enables edge-panning for consumers that explicitly request it. */
  enabled?: boolean;
  /** Screen-pixel width of the activation zone at each viewport edge. */
  edgeDistance?: number;
  /** Maximum camera speed in screen pixels per second. */
  maxSpeed?: number;
};

export type CameraControlConfig = {
  zoomLock?: boolean;
  panLock?: boolean;
  /** Wheel/trackpad behavior, grouped. Wins over the flat deprecated aliases. */
  wheel?: CameraWheelConfig;
  /** Pointer behavior, grouped. Wins over the flat deprecated aliases. */
  pointer?: CameraPointerConfig;
  /** Programmatic edge-pan behavior used by drag owners such as SnapLine. */
  edgePan?: CameraEdgePanConfig;
  /** @deprecated Use `pointer.panLock` instead. */
  pointerPanLock?: boolean | "touch";
  /** @deprecated Use `wheel.zoomModifier` instead. */
  wheelZoomModifier?: "none" | "ctrlOrMeta";
  /** @deprecated Use `wheel.action: "pan"` instead. */
  wheelPan?: boolean;
  /** @deprecated Use `wheel.zoomSensitivity` instead. */
  zoomSensitivity?: number;
  /** @deprecated Use `wheel.panSensitivity` instead. */
  wheelPanSensitivity?: number;
  /** @deprecated Use `pointer.panButton` instead. */
  panButton?: "left" | "middle" | "both";
  /** Options forwarded to the underlying Camera, e.g. zoomBounds and contentBounds. */
  camera?: CameraConfig;
};

const DEFAULT_CONFIG: CameraControlConfig = {
  zoomLock: false,
  panLock: false,
  pointerPanLock: false,
  wheelZoomModifier: "none",
  wheelPan: false,
  panButton: "left",
  zoomSensitivity: 1,
  wheelPanSensitivity: 1,
};

export interface ResolvedCameraOptions {
  wheelAction: "zoom" | "pan";
  wheelZoomModifier: "none" | "ctrlOrMeta";
  zoomSensitivity: number;
  wheelPanSensitivity: number;
  pinchZoomGain: number;
  panButton: "left" | "middle" | "both";
  pointerPanLock: boolean | "touch";
}

/**
 * Resolves the effective camera options at READ time: a grouped key, when
 * defined, wins over its flat deprecated alias; an undefined grouped key falls
 * back to the flat key, then to the default. Resolution happens per-read (not
 * at construction) because `config` is a public field that adapters reassign
 * wholesale when props change.
 */
export function resolveCameraOptions(
  config: CameraControlConfig,
): ResolvedCameraOptions {
  return {
    wheelAction: config.wheel?.action ?? (config.wheelPan ? "pan" : "zoom"),
    wheelZoomModifier:
      config.wheel?.zoomModifier ?? config.wheelZoomModifier ?? "none",
    zoomSensitivity:
      config.wheel?.zoomSensitivity ?? config.zoomSensitivity ?? 1,
    wheelPanSensitivity:
      config.wheel?.panSensitivity ?? config.wheelPanSensitivity ?? 1,
    pinchZoomGain: config.wheel?.pinchZoomGain ?? 10,
    panButton: config.pointer?.panButton ?? config.panButton ?? "left",
    pointerPanLock: config.pointer?.panLock ?? config.pointerPanLock ?? false,
  };
}

/** Ignores recreated adapter option objects when effective input capabilities are unchanged. */
function cameraControlConfigKey(config: CameraControlConfig): string {
  return JSON.stringify([
    config.zoomLock ?? false,
    config.panLock ?? false,
    resolveCameraOptions(config),
    config.edgePan?.enabled ?? false,
    config.edgePan?.edgeDistance ?? 64,
    config.edgePan?.maxSpeed ?? 720,
  ]);
}

type PinchAnchor = {
  centerX: number;
  centerY: number;
  distance: number;
  worldX: number;
  worldY: number;
  zoom: number;
};

class CameraControl extends ElementObject {
  #state: "idle" | "panning" | "pinching" = "idle";
  #mouseDownX: number;
  #mouseDownY: number;
  #panPointerId: number | null = null;
  #panStart: Point | null = null;
  #pinchAnchor: PinchAnchor | null = null;
  #edgePanRequest: {
    pointerId: number;
    position: PointerPosition;
    onFrame: (position: PointerPosition) => void;
  } | null = null;
  #releaseEdgePanFrame: (() => void) | null = null;
  #edgePanTimestamp: number | null = null;

  #config: CameraControlConfig = {};
  #configKey = cameraControlConfigKey(this.#config);
  #configObservers = new Set<() => void>();

  get config(): CameraControlConfig {
    return this.#config;
  }
  set config(value: CameraControlConfig) {
    this.#config = value;
    const key = cameraControlConfigKey(value);
    if (key === this.#configKey) return;
    this.#configKey = key;
    for (const callback of [...this.#configObservers])
      if (this.#configObservers.has(callback))
        this.engine.runCallback(callback, "camera-control.config");
  }

  /** Observes explicit configuration assignments without replacing camera input callbacks. */
  subscribeConfig(callback: () => void): () => void {
    this.#configObservers.add(callback);
    return () => {
      this.#configObservers.delete(callback);
    };
  }

  camera: Camera | null = null;

  constructor(engine: any, config: CameraControlConfig = {}) {
    super(engine, null);
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.#mouseDownX = 0;
    this.#mouseDownY = 0;
    this.#state = "idle";
    this.event.global.pointerDown = this.onCursorDown;
    this.event.global.pointerMove = this.onCursorMove;
    this.event.global.pointerUp = this.onCursorUp;
    this.event.global.mouseWheel = this.onZoom;
    this.event.global.pinchStart = this.onPinchStart;
    this.event.global.pinch = this.onPinch;
    this.event.global.pinchEnd = this.onPinchEnd;
    this.transformMode = "direct";

    this.style = {
      position: "absolute",
      left: "0px",
      top: "0px",
      width: "100%",
      height: "100%",
    };
  }

  /**
   * Merges options into the underlying Camera's configuration, e.g. to apply pan or
   * zoom bounds that can only be computed once the container has been laid out.
   */
  setCameraConfig(config: CameraConfig) {
    this.config = {
      ...this.config,
      camera: { ...this.config.camera, ...config },
    };
    this.#commitCamera((camera) => {
      camera.config = config;
    });
  }

  /** Acquires the Engine's camera slot and commits the initial view before descendants activate. */
  protected override hydrateResources(): void {
    if (!this.element)
      throw new Error("CameraControl requires an assigned element.");
    if (
      this.engine.edgePanController &&
      this.engine.edgePanController !== this
    ) {
      throw new Error("Engine already has an active camera controller.");
    }
    const previousCamera = this.engine.camera;
    super.hydrateResources();
    this.engine.edgePanController = this as EdgePanController;
    this.ownHydrationCleanup(() => {
      if (this.#edgePanRequest)
        this.stopEdgePan(this.#edgePanRequest.pointerId);
      this.#state = "idle";
      this.#panPointerId = null;
      this.#panStart = null;
      this.#pinchAnchor = null;
      if (this.engine.edgePanController === this)
        this.engine.edgePanController = null;
      if (this.engine.camera === this.camera)
        this.engine.camera = previousCamera;
    });
    this.ownHydrationCleanup(this.engine.input.acquire(pinch()));
    this.camera ??= new Camera(this.engine, this.config.camera);
    this.engine.camera = this.camera;
    this.camera.containerElement = this.engine.containerElement ?? this.element;
    this.paintCamera();
    this.ownHydrationCleanup(
      observeContainer(this.engine, "resized", () => this.paintCamera()),
    );
  }

  /**
   * Paint the camera transform. The paint happens in the same commit as the
   * camera state change whenever the stage allows a write: a DOM read later
   * in the frame must never see the new zoom against the old transform, or
   * it would convert the old on-screen size with the new zoom.
   */
  paintCamera() {
    this.engine.camera?.refreshTransform();
    this.style.transform = this.engine.camera?.transformStyle as string;
    if (this.element && this.#canWriteNow()) {
      this.writeTransform();
      return;
    }
    this.schedule(() => this.writeTransform(), {
      stage: "WRITE_2",
      taskId: `${this.id}-transform`,
    });
  }

  #canWriteNow(): boolean {
    const stage = this.global.currentStage;
    return stage === "IDLE" || stage.startsWith("WRITE");
  }

  /**
   * Apply a programmatic camera change and paint it as one commit. Requested
   * during a read stage, both wait for the next write stage, so no read in
   * this frame observes a camera the DOM does not show yet.
   */
  #commitCamera(mutate: (camera: Camera) => void): void {
    if (!this.hydrated) return;
    const commit = () => {
      const camera = this.engine.camera;
      if (!camera) return;
      mutate(camera);
      this.paintCamera();
    };
    if (this.#canWriteNow()) {
      commit();
      return;
    }
    this.schedule(commit, { stage: "WRITE_2" });
  }

  // Camera Methods

  /** Copies the camera view, or null before its first activation. */
  get view(): CameraView | null {
    return this.camera?.view ?? null;
  }

  /** Commits a bounded view and its DOM transform together; locks retain the locked capability. */
  set view(value: CameraView) {
    if (
      !value ||
      ![value.center.x, value.center.y, value.zoom].every(Number.isFinite) ||
      value.zoom <= 0
    )
      throw new Error(
        "Camera view requires a finite center and positive zoom.",
      );
    const requested = { center: { ...value.center }, zoom: value.zoom };
    this.#commitCamera((camera) => {
      const current = camera.view;
      camera.view = {
        center: this.config.panLock ? current.center : requested.center,
        zoom: this.config.zoomLock ? current.zoom : requested.zoom,
      };
    });
  }

  updateCameraCenterPosition(x: number = 0, y: number = 0) {
    this.#commitCamera((camera) => (camera.worldCenter = { x: x, y: y }));
  }

  setCameraPosition(x: number, y: number) {
    this.#commitCamera((camera) => (camera.worldPosition = { x: x, y: y }));
  }

  setCameraCenterPosition(x: number, y: number) {
    this.#commitCamera((camera) => (camera.worldCenter = { x: x, y: y }));
  }

  getCameraCenterPosition() {
    return this.engine.camera?.worldCenter || { x: 0, y: 0 };
  }

  zoomBy(deltaZoom: number, originX?: number, originY?: number) {
    if (this.config.zoomLock) {
      return;
    }
    this.#commitCamera((camera) => {
      this.#zoomAt(
        camera,
        camera.zoom + deltaZoom,
        originX ?? camera.viewportWidth / 2,
        originY ?? camera.viewportHeight / 2,
      );
    });
  }

  /** Resolves effective zoom before calculating the world-space anchor compensation. */
  #boundedZoom(camera: Camera, requested: number): number {
    if (!camera.config.enableZoom) return camera.zoom;
    const bounds = camera.config.zoomBounds ?? { min: 0.2, max: 1 };
    return Math.max(bounds.min, Math.min(bounds.max, requested));
  }

  /** Zooms around a camera-space point; disabled pan retains the world's top-left. */
  #zoomAt(camera: Camera, requested: number, x: number, y: number): void {
    if (!camera.config.enableZoom) return;
    const zoom = this.#boundedZoom(camera, requested);
    if (
      !camera.config.enablePan ||
      camera.viewportWidth <= 0 ||
      camera.viewportHeight <= 0
    ) {
      camera.zoom = zoom;
      return;
    }
    const [worldX, worldY] = camera.getWorldFromCamera(x, y);
    camera.view = {
      center: {
        x: worldX + (camera.viewportWidth / 2 - x) / zoom,
        y: worldY + (camera.viewportHeight / 2 - y) / zoom,
      },
      zoom,
    };
  }

  /** Applies a screen-pixel pan increment through the Core view's bounds and capabilities. */
  #panBy(camera: Camera, deltaX: number, deltaY: number): void {
    if (!camera.config.enablePan) return;
    const center = camera.worldCenter;
    camera.view = {
      center: {
        x: center.x + deltaX / camera.zoom,
        y: center.y + deltaY / camera.zoom,
      },
      zoom: camera.zoom,
    };
  }

  /** Starts frame-coordinated edge panning only while this controller is active. */
  startEdgePan(
    pointerId: number,
    position: PointerPosition,
    onFrame: (position: PointerPosition) => void,
  ): void {
    if (!this.hydrated || !this.config.edgePan?.enabled) {
      return;
    }
    this.#edgePanRequest = { pointerId, position, onFrame };
    this.#edgePanTimestamp = null;
    this.#scheduleEdgePanFrame();
  }

  /** Updates the pointer location of the matching active edge-pan request. */
  updateEdgePan(pointerId: number, position: PointerPosition): void {
    if (!this.config.edgePan?.enabled) {
      this.stopEdgePan(pointerId);
      return;
    }
    if (!this.#edgePanRequest) {
      return;
    }
    if (this.#edgePanRequest.pointerId !== pointerId) {
      return;
    }
    this.#edgePanRequest.position = position;
    this.#scheduleEdgePanFrame();
  }

  /** Releases the matching request and its shared frame subscription. */
  stopEdgePan(pointerId: number): void {
    if (this.#edgePanRequest && this.#edgePanRequest.pointerId !== pointerId) {
      return;
    }
    this.#edgePanRequest = null;
    this.#edgePanTimestamp = null;
    this.#releaseEdgePanFrame?.();
    this.#releaseEdgePanFrame = null;
  }

  /** Runs camera movement before the shared frame's geometry reads and paints. */
  #scheduleEdgePanFrame(): void {
    if (this.#releaseEdgePanFrame || !this.#edgePanRequest) return;
    const callbacks = this.engine.frameController.callbacks;
    const key = Symbol("camera edge pan");
    callbacks[key] = {
      callback: ({ timestamp }) => this.#runEdgePanFrame(timestamp),
      signal: this.hydrationSignal,
    };
    this.#releaseEdgePanFrame = () => {
      callbacks[key] = null;
    };
  }

  /** Advances the camera and drag owner together before geometry is measured. */
  #runEdgePanFrame = (timestamp: number): void => {
    const request = this.#edgePanRequest;
    const camera = this.engine.camera;
    const config = this.config.edgePan;
    if (!request || !camera || !config?.enabled) {
      this.#edgePanTimestamp = null;
      return;
    }

    const edgeDistance = Math.max(1, config.edgeDistance ?? 48);
    const maxSpeed = Math.max(0, config.maxSpeed ?? 600);
    const left = camera.containerOffsetX;
    const top = camera.containerOffsetY;
    const right = left + camera.viewportWidth;
    const bottom = top + camera.viewportHeight;
    const axisSpeed = (value: number, min: number, max: number): number => {
      if (value < min + edgeDistance) {
        return -Math.min(1, (min + edgeDistance - value) / edgeDistance);
      }
      if (value > max - edgeDistance) {
        return Math.min(1, (value - (max - edgeDistance)) / edgeDistance);
      }
      return 0;
    };
    const velocityX =
      axisSpeed(request.position.screen.x, left, right) * maxSpeed;
    const velocityY =
      axisSpeed(request.position.screen.y, top, bottom) * maxSpeed;
    const previousTimestamp = this.#edgePanTimestamp ?? timestamp;
    const elapsedSeconds =
      Math.min(32, Math.max(0, timestamp - previousTimestamp)) / 1000;
    this.#edgePanTimestamp = timestamp;

    if (
      !this.config.panLock &&
      (velocityX !== 0 || velocityY !== 0) &&
      elapsedSeconds > 0
    ) {
      this.#panBy(
        camera,
        velocityX * elapsedSeconds,
        velocityY * elapsedSeconds,
      );
      this.paintCamera();
      request.onFrame(
        this.#positionFromScreen(
          request.position.screen.x,
          request.position.screen.y,
        ),
      );
    }
  };

  #positionFromScreen(screenX: number, screenY: number): PointerPosition {
    return pointerPositionFromScreen(this.engine.camera, screenX, screenY);
  }

  /** Whether a viewport point lies inside the camera's container. */
  #isWithinCamera(camera: Camera, screen: Point): boolean {
    return pointIntersectsRect(screen, {
      x: camera.containerOffsetX,
      y: camera.containerOffsetY,
      width: camera.viewportWidth,
      height: camera.viewportHeight,
    });
  }

  // Event Handlers

  onCursorDown(prop: PointerDownEventPayload) {
    const options = resolveCameraOptions(this.config);
    // Left button is 0, middle button is 1. The pan button is configurable so
    // consumers can reserve the left button for another gesture.
    const panButton = options.panButton;
    const buttonPans =
      (panButton === "left" || panButton === "both") && prop.event.button === 0
        ? true
        : (panButton === "middle" || panButton === "both") &&
          prop.event.button === 1;
    if (!buttonPans) {
      return;
    }
    if (this.#state !== "idle") {
      return;
    }
    if (this.config.panLock) {
      return;
    }
    const pointerPanLock = options.pointerPanLock;
    if (
      pointerPanLock === true ||
      (pointerPanLock === "touch" && prop.event.pointerType === "touch")
    ) {
      return;
    }
    // Gesture owners block the camera at the input-dispatch layer (pointer
    // claims); this legacy boolean remains for third-party writers only.
    if (this.global.data.allowCameraControl === false) {
      return;
    }
    if (prop.isWithinEngine === false) {
      return;
    }
    this.#state = "panning";
    this.#panPointerId = prop.event.pointerId;
    this.#mouseDownX = prop.position.screen.x;
    this.#mouseDownY = prop.position.screen.y;
    this.#pinchAnchor = null;
    this.#panStart = this.engine.camera?.worldPosition ?? null;
    prop.event.preventDefault();
  }

  onCursorMove(prop: PointerMoveEventPayload) {
    if (this.#state != "panning") {
      return;
    }
    if (prop.event?.pointerId !== this.#panPointerId) {
      return;
    }
    // Gesture owners block the camera at the input-dispatch layer (pointer
    // claims); this legacy boolean remains for third-party writers only.
    if (this.global.data.allowCameraControl === false) {
      return;
    }
    const dx = prop.position.screen.x - this.#mouseDownX;
    const dy = prop.position.screen.y - this.#mouseDownY;
    const camera = this.engine.camera;
    if (!camera || !this.#panStart || !camera.config.enablePan) return;
    camera.view = {
      center: {
        x: this.#panStart.x + (camera.viewportWidth / 2 - dx) / camera.zoom,
        y: this.#panStart.y + (camera.viewportHeight / 2 - dy) / camera.zoom,
      },
      zoom: camera.zoom,
    };
    this.paintCamera();
  }

  onCursorUp(prop: PointerUpEventPayload) {
    this.stopEdgePan(prop.event.pointerId);
    if (this.#state != "panning") {
      return;
    }
    if (prop.event.pointerId !== this.#panPointerId) {
      return;
    }
    this.#state = "idle";
    this.#panPointerId = null;
    this.#panStart = null;
    this.paintCamera();
  }

  onZoom(prop: MouseWheelEventPayload) {
    const options = resolveCameraOptions(this.config);
    const event = prop.event as WheelEvent;
    const zoomIntent = event.ctrlKey || event.metaKey;
    // Trackpad two-finger scroll pans; a modifier (and trackpad pinch, reported as
    // a ctrl-wheel) falls through to zoom.
    if (options.wheelAction === "pan" && !zoomIntent) {
      this.panByWheel(prop, options.wheelPanSensitivity);
      return;
    }
    if (this.config.zoomLock) {
      return;
    }
    if (options.wheelZoomModifier === "ctrlOrMeta" && !zoomIntent) {
      // Return without preventDefault so the page keeps scrolling.
      return;
    }
    const camera = this.engine.camera!;
    if (!this.#isWithinCamera(camera, prop.position.screen)) {
      return;
    }
    // A trackpad pinch is a ctrl-wheel; Cmd+scroll is a meta-wheel with much larger
    // deltas, so only the pinch gets the extra gain. Negate so pinch-out / scroll-up
    // zooms in — the natural direction on every platform.
    const pinch = event.ctrlKey && !event.metaKey;
    const sensitivity =
      options.zoomSensitivity * (pinch ? options.pinchZoomGain : 1);
    this.zoomBy(
      (-prop.delta * sensitivity) / 2000,
      prop.position.camera.x,
      prop.position.camera.y,
    );
    prop.event.preventDefault();
  }

  private panByWheel(prop: MouseWheelEventPayload, sensitivity: number) {
    if (this.config.panLock) {
      return;
    }
    // Gesture owners block the camera at the input-dispatch layer (pointer
    // claims); this legacy boolean remains for third-party writers only.
    if (this.global.data.allowCameraControl === false) {
      return;
    }
    const camera = this.engine.camera;
    if (!camera) {
      return;
    }
    if (!this.#isWithinCamera(camera, prop.position.screen)) {
      return;
    }
    // Wheel deltas are screen pixels; positive deltas move the view down/right.
    const event = prop.event as WheelEvent;
    this.#panBy(camera, event.deltaX * sensitivity, event.deltaY * sensitivity);
    this.paintCamera();
    prop.event.preventDefault();
  }

  onPinchStart() {
    if (this.config.zoomLock && this.config.panLock) {
      return;
    }
    // Gesture owners block the camera at the input-dispatch layer (pointer
    // claims); this legacy boolean remains for third-party writers only.
    if (this.global.data.allowCameraControl === false) {
      return;
    }
    this.#state = "pinching";
    this.#panPointerId = null;
    this.#pinchAnchor = null;
    this.#panStart = null;
  }

  onPinch(prop: PinchEventPayload) {
    if (this.config.zoomLock && this.config.panLock) {
      return;
    }
    // Gesture owners block the camera at the input-dispatch layer (pointer
    // claims); this legacy boolean remains for third-party writers only.
    if (this.global.data.allowCameraControl === false) {
      return;
    }
    const [pointer0, pointer1] = prop.current.pointerPositions;
    const center = {
      x: (pointer0.camera.x + pointer1.camera.x) / 2,
      y: (pointer0.camera.y + pointer1.camera.y) / 2,
    };
    const camera = this.engine.camera;
    if (!camera) {
      return;
    }

    if (!camera.config.enablePan && !camera.config.enableZoom) return;

    if (this.#state !== "pinching") {
      this.#state = "pinching";
      this.#pinchAnchor = this.#createPinchAnchor(
        center,
        prop.current.distance,
      );
      return;
    }
    if (this.#pinchAnchor == null || this.#pinchAnchor.distance === 0) {
      this.#pinchAnchor = this.#createPinchAnchor(
        center,
        prop.current.distance,
      );
      return;
    }

    const anchor = this.#pinchAnchor;
    const zoom = this.#boundedZoom(
      camera,
      prop.current.distance <= 0
        ? camera.zoom
        : this.config.zoomLock
          ? anchor.zoom
          : anchor.zoom * (prop.current.distance / anchor.distance),
    );
    if (!camera.config.enablePan) {
      camera.zoom = zoom;
    } else {
      const x = this.config.panLock ? anchor.centerX : center.x;
      const y = this.config.panLock ? anchor.centerY : center.y;
      camera.view = {
        center: {
          x: anchor.worldX + (camera.viewportWidth / 2 - x) / zoom,
          y: anchor.worldY + (camera.viewportHeight / 2 - y) / zoom,
        },
        zoom,
      };
    }

    this.paintCamera();
  }

  onPinchEnd() {
    if (this.#state === "pinching") {
      this.#state = "idle";
    }
    this.#panPointerId = null;
    this.#pinchAnchor = null;
  }

  protected override destroyResources(removeDom: boolean): void {
    if (this.#edgePanRequest) {
      this.stopEdgePan(this.#edgePanRequest.pointerId);
    }
    if (this.engine.edgePanController === this) {
      this.engine.edgePanController = null;
    }
    super.destroyResources(removeDom);
    this.#configObservers.clear();
  }

  #createPinchAnchor(center: Point, distance: number) {
    const camera = this.engine.camera!;
    const [worldX, worldY] = camera.getWorldFromCamera(center.x, center.y);
    return {
      centerX: center.x,
      centerY: center.y,
      distance,
      worldX,
      worldY,
      zoom: camera.zoom,
    };
  }
}

export { CameraControl };
