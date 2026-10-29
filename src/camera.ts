import { observeContainer } from "./runtime-events";
import type { Engine, ContainerEventPayload } from "./engine";
import type { Bounds, PointerPosition, Rect } from "./geometry";

const cameraContainerObserver = Symbol("camera container");

/** A requested world-space center and absolute zoom, independent of viewport size. */
export interface CameraView {
  readonly center: Readonly<{ x: number; y: number }>;
  readonly zoom: number;
}

/** Copied visible world area and viewport dimensions in CSS pixels. */
export interface CameraViewSnapshot {
  readonly viewport: Readonly<{ width: number; height: number }>;
  readonly worldRect: Readonly<Rect>;
  readonly zoom: number;
}

/** Lifecycle-managed observation of the engine's active view. */
export interface CameraEventCallbacks {
  viewChanged: (() => void) | null;
}

export interface CameraConfig {
  /** Captured at construction; applied once at the first nonzero viewport size, subject to bounds. */
  initialOrigin?: "center" | "top-left";
  enableZoom?: boolean;
  zoomBounds?: {
    min: number;
    max: number;
  };
  enablePan?: boolean;
  panBounds?: {
    top: number | null;
    left: number | null;
    right: number | null;
    bottom: number | null;
  };
  /**
   * A rectangle in world coordinates that the view must stay inside, so the camera
   * never reveals anything beyond it.
   *
   * Unlike {@link CameraConfig.panBounds}, which limits the raw camera position, this
   * accounts for how much world the view covers at the current zoom — the limits
   * loosen as you zoom in and tighten as you zoom out. If the content is smaller than
   * the view on an axis, it is centered on that axis instead.
   */
  contentBounds?: {
    top: number;
    left: number;
    right: number;
    bottom: number;
  } | null;
  handleResize?: boolean; // Whether to handle resize events and update camera properties
}

/** Compares effective capabilities and bounds independently of nested object identity or property order. */
function cameraConfigKey(config: CameraConfig): string {
  return JSON.stringify([
    !!config.enableZoom,
    !!config.enablePan,
    config.handleResize,
    config.initialOrigin,
    config.zoomBounds?.min ?? 0.2,
    config.zoomBounds?.max ?? 1,
    config.panBounds?.top ?? null,
    config.panBounds?.left ?? null,
    config.panBounds?.right ?? null,
    config.panBounds?.bottom ?? null,
    config.contentBounds
      ? [
          config.contentBounds.top,
          config.contentBounds.left,
          config.contentBounds.right,
          config.contentBounds.bottom,
        ]
      : null,
  ]);
}

/** Formats startup placement for a viewport-sized layer with transform-origin at 0 0. */
function initialCameraTransform(
  origin: CameraConfig["initialOrigin"],
  zoom: number,
): string {
  const translation = origin === "center" ? "translate(50%, 50%) " : "";
  return `${translation}scale(${zoom})`;
}

/**
 * Maps world coordinates through a pan/zoom transform into container-relative
 * camera pixels and browser client coordinates. Camera position is the world's
 * top-left visible point; positive coordinates run right and down in each space.
 */
export class Camera {
  #runtimeId: string;
  #configObservers = new Set<() => void>();
  #configKey = "";
  #containerElement: HTMLElement | null; // The DOM element that represents the camera view
  #containerOffsetX: number; // The x coordinate of the container DOM on the browser viewport
  #containerOffsetY: number; // The y coordinate of the container DOM on the browser viewport
  #viewportWidth: number; // The width of the camera view. This should be the same as the container width.
  #viewportHeight: number; // The height of the camera view. This should be the same as the container height.
  #worldPositionX: number; // World position at the view's top-left corner
  #worldPositionY: number;
  #zoom: number; // The zoom level of the camera, 1 means no zoom, smaller values zoom out, larger values zoom in
  #config: CameraConfig;
  #transformStyle: string; // The CSS transform style that should be applied to the DOM element
  #engine: Engine;
  #initialOrigin: "center" | "top-left";
  #initialViewPending = true;
  #viewKey = "";
  #releaseContainerObservers: Array<() => void> = [];

  /**
   * Creates a new Camera instance for panning and zooming a DOM element.
   *
   * @param engine - The engine instance that manages the camera
   * @param config - Configuration options for camera behavior
   * @param config.enableZoom - Whether zoom functionality is enabled (default: true)
   * @param config.zoomBounds - Min/max zoom limits (default: {min: 0.2, max: 1})
   * @param config.enablePan - Whether pan functionality is enabled (default: true)
   * @param config.panBounds - Boundaries for panning (default: no bounds)
   * @param config.handleResize - Whether to handle window resize events (default: true)
   *
   * @example
   * ```typescript
   * const camera = new Camera(engine, {
   *   enableZoom: true,
   *   zoomBounds: { min: 0.1, max: 2.0 },
   *   enablePan: true
   * });
   * ```
   */
  constructor(engine: Engine, config: CameraConfig = {}) {
    this.#engine = engine;
    this.#runtimeId = engine.createId();
    this.#containerElement = null;
    this.#containerOffsetX = 0;
    this.#containerOffsetY = 0;
    this.#viewportWidth = 0;
    this.#viewportHeight = 0;
    this.#worldPositionX = 0;
    this.#worldPositionY = 0;
    this.#zoom = 1;

    const defaultConfig = {
      enableZoom: true,
      zoomBounds: { min: 0.2, max: 1 },
      enablePan: true,
      panBounds: { top: null, left: null, right: null, bottom: null },
    };
    this.#config = { ...defaultConfig, ...config };
    this.#configKey = cameraConfigKey(this.#config);
    this.#initialOrigin = config.initialOrigin ?? "top-left";
    this.#clampZoom();

    this.#transformStyle = "";
    this.refreshTransform();
  }

  /** Returns a dimension-independent startup transform for a viewport-sized layer. */
  static initialTransform(config: CameraConfig = {}): string {
    const bounds = config.zoomBounds ?? { min: 0.2, max: 1 };
    const zoom = Math.max(bounds.min, Math.min(bounds.max, 1));
    return initialCameraTransform(config.initialOrigin, zoom);
  }

  /**
   * Gets the current width of the camera viewport.
   * @returns The camera viewport width in pixels
   */
  /** Opaque runtime identity of this camera instance. */
  get id(): string {
    return this.#runtimeId;
  }

  get viewportWidth() {
    return this.#viewportWidth;
  }

  /**
   * Gets the current height of the camera viewport.
   * @returns The camera viewport height in pixels
   */
  get viewportHeight() {
    return this.#viewportHeight;
  }

  /**
   * Gets the current X position of the camera in world coordinates.
   * @returns The camera X position
   */
  get worldPositionX() {
    return this.#worldPositionX;
  }

  /**
   * Gets the current Y position of the camera in world coordinates.
   * @returns The camera Y position
   */
  get worldPositionY() {
    return this.#worldPositionY;
  }

  /**
   * Gets the current zoom level of the camera.
   * @returns The zoom level (1.0 = no zoom, <1 = zoomed out, >1 = zoomed in)
   */
  get zoom() {
    return this.#zoom;
  }

  /** Assigns bounded zoom without consuming pending startup placement or choosing a new position. */
  set zoom(value: number) {
    if (!Number.isFinite(value) || value <= 0)
      throw new Error("Camera zoom requires a finite positive value.");
    if (!this.#config.enableZoom) return;
    this.#zoom = this.#constrainTargetZoom(value);
    this.#clampCameraPosition();
    this.refreshTransform();
  }

  /**
   * Gets the X offset of the container element relative to the viewport.
   * @returns The container X offset in pixels
   */
  get containerOffsetX() {
    return this.#containerOffsetX;
  }

  /**
   * Gets the Y offset of the container element relative to the viewport.
   * @returns The container Y offset in pixels
   */
  get containerOffsetY() {
    return this.#containerOffsetY;
  }

  /**
   * Gets the camera's current configuration.
   */
  get config(): CameraConfig {
    return this.#config;
  }

  /**
   * Merges new options into the camera's configuration.
   *
   * @param config - Partial configuration to merge over the current one
   *
   * @remarks
   * Useful for bounds that can only be computed after layout, or that change on
   * resize. Applying new pan bounds immediately clamps the current position so the
   * camera can never be left outside the new bounds.
   *
   * @example
   * ```typescript
   * camera.config = { panBounds: { left: -500, right: 500, top: null, bottom: null } };
   * ```
   */
  set config(config: CameraConfig) {
    this.#config = { ...this.#config, ...config };
    this.#clampZoom();
    this.#clampCameraPosition();
    this.refreshTransform();
    const key = cameraConfigKey(this.#config);
    if (key === this.#configKey) return;
    this.#configKey = key;
    for (const callback of [...this.#configObservers])
      if (this.#configObservers.has(callback))
        this.#engine.runCallback(callback, "camera.config");
  }

  /** Observes configuration assignments, including capabilities that do not change the visible view. */
  subscribeConfig(callback: () => void): () => void {
    this.#configObservers.add(callback);
    return () => {
      this.#configObservers.delete(callback);
    };
  }

  /**
   * Clamps the camera position so the view stays within the configured pan bounds.
   * Bounds are expressed in world coordinates and applied to the camera position,
   * which is the top-left corner of the view.
   */
  #clampCameraPosition() {
    this.#clampToContentBounds();

    const bounds = this.#config.panBounds;
    if (!bounds) {
      return;
    }
    if (bounds.left !== null && this.#worldPositionX < bounds.left) {
      this.#worldPositionX = bounds.left;
    }
    if (bounds.right !== null && this.#worldPositionX > bounds.right) {
      this.#worldPositionX = bounds.right;
    }
    if (bounds.top !== null && this.#worldPositionY < bounds.top) {
      this.#worldPositionY = bounds.top;
    }
    if (bounds.bottom !== null && this.#worldPositionY > bounds.bottom) {
      this.#worldPositionY = bounds.bottom;
    }
  }

  /**
   * Keeps the view inside contentBounds, accounting for how much world is visible at
   * the current zoom. Recomputed per call, so the limits track the zoom level instead
   * of being fixed to one of them.
   */
  #clampToContentBounds() {
    const bounds = this.#config.contentBounds;
    if (!bounds || this.#zoom <= 0) {
      return;
    }

    const viewWidth = this.#viewportWidth / this.#zoom;
    const viewHeight = this.#viewportHeight / this.#zoom;
    const contentWidth = bounds.right - bounds.left;
    const contentHeight = bounds.bottom - bounds.top;

    // Center content smaller than the viewport so leftover space is symmetric.
    if (contentWidth <= viewWidth) {
      this.#worldPositionX = bounds.left - (viewWidth - contentWidth) / 2;
    } else {
      this.#worldPositionX = Math.min(
        Math.max(this.#worldPositionX, bounds.left),
        bounds.right - viewWidth,
      );
    }
    if (contentHeight <= viewHeight) {
      this.#worldPositionY = bounds.top - (viewHeight - contentHeight) / 2;
    } else {
      this.#worldPositionY = Math.min(
        Math.max(this.#worldPositionY, bounds.top),
        bounds.bottom - viewHeight,
      );
    }
  }

  /**
   * Clamps the current zoom into the configured bounds.
   */
  #clampZoom() {
    const bounds = this.#config.zoomBounds;
    if (!bounds) {
      return;
    }
    if (this.#zoom < bounds.min) {
      this.#zoom = bounds.min;
    } else if (this.#zoom > bounds.max) {
      this.#zoom = bounds.max;
    }
  }

  /** Tracks the container's client bounds and subscribes to engine geometry changes. */
  set containerElement(element: HTMLElement | null) {
    this.#containerElement = element;
    this.updateViewportBounds();
    this.refreshTransform();

    for (const release of this.#releaseContainerObservers) release();
    this.#releaseContainerObservers = [];
    if (!element) return;
    const updateBounds = (payload: ContainerEventPayload) => {
      this.updateViewportBounds(payload.bounds);
      this.refreshTransform();
    };
    this.#releaseContainerObservers.push(
      observeContainer(
        this.#engine,
        "resized",
        updateBounds,
        cameraContainerObserver,
      ),
      observeContainer(
        this.#engine,
        "moved",
        updateBounds,
        cameraContainerObserver,
      ),
    );
  }

  /**
   * Updates the camera's dimensional properties from the provided bounds or by reading from DOM.
   * This method is automatically called when the container is resized or moved.
   *
   * @param bounds - Optional pre-computed container bounds. If not provided, reads from DOM.
   */
  updateViewportBounds(bounds?: Bounds) {
    if (!this.#containerElement) {
      return;
    }
    const rect = bounds ?? this.#containerElement.getBoundingClientRect();
    this.#containerOffsetX = rect.left;
    this.#containerOffsetY = rect.top;
    this.#viewportWidth = rect.width;
    this.#viewportHeight = rect.height;
    if (this.#initialViewPending && rect.width > 0 && rect.height > 0) {
      this.#initialViewPending = false;
      if (this.#initialOrigin === "center") {
        this.#worldPositionX = -rect.width / (2 * this.#zoom);
        this.#worldPositionY = -rect.height / (2 * this.#zoom);
      }
      this.#clampCameraPosition();
    }
  }

  /**
   * Generates a CSS 3D transformation matrix string for converting world coordinates to camera view.
   *
   * @param cameraX - The X coordinate of the camera position in world space
   * @param cameraY - The Y coordinate of the camera position in world space
   * @param zoom - The zoom level to apply to the transformation
   * @returns A CSS matrix3d string that can be applied to DOM elements
   *
   * @example
   * ```typescript
   * const matrix = camera.worldToCameraMatrix(100, 50, 1.5);
   * element.style.transform = `matrix3d(${matrix})`;
   * ```
   */
  worldToCameraMatrix(cameraX: number, cameraY: number, zoom: number): string {
    const translationX = -cameraX * zoom;
    const translationY = -cameraY * zoom;
    return `${zoom},0,0,0,0,${zoom},0,0,0,0,1,0,${translationX},${translationY},0,1`;
  }

  /** Copies the usable visible world rectangle without reading layout. */
  get viewSnapshot(): CameraViewSnapshot | null {
    if (
      this.#viewportWidth <= 0 ||
      this.#viewportHeight <= 0 ||
      this.#zoom <= 0
    )
      return null;
    return Object.freeze({
      viewport: Object.freeze({
        width: this.#viewportWidth,
        height: this.#viewportHeight,
      }),
      worldRect: Object.freeze({
        x: this.#worldPositionX,
        y: this.#worldPositionY,
        width: this.#viewportWidth / this.#zoom,
        height: this.#viewportHeight / this.#zoom,
      }),
      zoom: this.#zoom,
    });
  }

  /** Generates the transform and invalidates observers only when view state changed. */
  refreshTransform() {
    if (this.#initialViewPending) {
      this.#transformStyle = initialCameraTransform(
        this.#initialOrigin,
        this.#zoom,
      );
      this.#notifyViewChange();
      return;
    }
    const matrix = this.worldToCameraMatrix(
      this.#worldPositionX,
      this.#worldPositionY,
      this.#zoom,
    );
    this.#transformStyle = `matrix3d(${matrix})`;
    this.#notifyViewChange();
  }

  /** Ignores container screen offsets, which do not change the visible world area. */
  #notifyViewChange(): void {
    const key = `${this.#worldPositionX},${this.#worldPositionY},${this.#viewportWidth},${this.#viewportHeight},${this.#zoom},${this.#initialViewPending}`;
    if (key === this.#viewKey) return;
    this.#viewKey = key;
    this.#engine.notifyCameraViewChanged(this);
  }

  /**
   * Gets the current CSS transformation style string for the camera.
   * @returns A CSS transform string that can be applied to DOM elements
   */
  get transformStyle() {
    return this.#transformStyle;
  }

  /** Copies the world-space top-left of the visible view. */
  get worldPosition(): { x: number; y: number } {
    return { x: this.#worldPositionX, y: this.#worldPositionY };
  }

  /** Moves the view to an explicit world-space top-left and consumes startup placement. */
  set worldPosition({ x, y }: { x: number; y: number }) {
    this.#initialViewPending = false;
    this.#worldPositionX = x;
    this.#worldPositionY = y;
    this.refreshTransform();
  }

  /** Centers the visible viewport on a world-space point and consumes startup placement. */
  set worldCenter({ x, y }: { x: number; y: number }) {
    this.#initialViewPending = false;
    this.#worldPositionX = x - this.#viewportWidth / (2 * this.#zoom);
    this.#worldPositionY = y - this.#viewportHeight / (2 * this.#zoom);
    this.refreshTransform();
  }

  /** Copies the world-space point at the center of the visible viewport. */
  get worldCenter(): { x: number; y: number } {
    return {
      x: this.#worldPositionX + this.#viewportWidth / (2 * this.#zoom),
      y: this.#worldPositionY + this.#viewportHeight / (2 * this.#zoom),
    };
  }

  /** Copies the current world center and zoom without reading layout. */
  get view(): CameraView {
    return { center: this.worldCenter, zoom: this.#zoom };
  }

  /** Applies center and zoom together, honoring enabled capabilities and all configured bounds. */
  set view(value: CameraView) {
    if (
      ![value.center.x, value.center.y, value.zoom].every(Number.isFinite) ||
      value.zoom <= 0
    )
      throw new Error(
        "Camera view requires a finite center and positive zoom.",
      );
    const center = this.#config.enablePan ? value.center : this.worldCenter;
    this.#initialViewPending = false;
    if (this.#config.enableZoom)
      this.#zoom = this.#constrainTargetZoom(value.zoom);
    this.#worldPositionX = center.x - this.#viewportWidth / (2 * this.#zoom);
    this.#worldPositionY = center.y - this.#viewportHeight / (2 * this.#zoom);
    this.#clampCameraPosition();
    this.refreshTransform();
  }

  /** Clips absolute zoom to the configured bounds. */
  #constrainTargetZoom(targetZoom: number) {
    const bounds = this.#config.zoomBounds ?? { min: 0.2, max: 1 };
    return Math.max(bounds.min, Math.min(bounds.max, targetZoom));
  }

  /**
   * Converts world coordinates to camera viewport coordinates.
   *
   * @param worldX - The X coordinate in world space
   * @param worldY - The Y coordinate in world space
   * @returns A tuple [cameraX, cameraY] representing the point in camera coordinates
   *
   * @example
   * ```typescript
   * const [cameraX, cameraY] = camera.getCameraFromWorld(100, 200);
   * console.log(`World point (100, 200) appears at camera position (${cameraX}, ${cameraY})`);
   * ```
   */
  getCameraFromWorld(worldX: number, worldY: number): [number, number] {
    const cameraX = (worldX - this.#worldPositionX) * this.#zoom;
    const cameraY = (worldY - this.#worldPositionY) * this.#zoom;
    return [cameraX, cameraY];
  }

  /**
   * Converts camera viewport coordinates to screen/browser viewport coordinates.
   *
   * @param cameraX - The X coordinate in camera space
   * @param cameraY - The Y coordinate in camera space
   * @returns A tuple [screenX, screenY] representing the point in screen coordinates
   *
   * @example
   * ```typescript
   * const [screenX, screenY] = camera.getScreenFromCamera(50, 75);
   * // Use screenX, screenY for positioning absolute elements relative to the viewport
   * ```
   */
  getScreenFromCamera(cameraX: number, cameraY: number): [number, number] {
    const screenX = cameraX + this.#containerOffsetX;
    const screenY = cameraY + this.#containerOffsetY;
    return [screenX, screenY];
  }

  /**
   * Converts camera viewport coordinates to world coordinates.
   *
   * @param cameraX - The X coordinate in camera space
   * @param cameraY - The Y coordinate in camera space
   * @returns A tuple [worldX, worldY] representing the point in world coordinates
   *
   * @example
   * ```typescript
   * // Convert mouse position in camera to world coordinates
   * const [worldX, worldY] = camera.getWorldFromCamera(mouseX, mouseY);
   * console.log(`Mouse is over world position: ${worldX}, ${worldY}`);
   * ```
   */
  getWorldFromCamera(cameraX: number, cameraY: number): [number, number] {
    const worldX = cameraX / this.#zoom + this.#worldPositionX;
    const worldY = cameraY / this.#zoom + this.#worldPositionY;
    return [worldX, worldY];
  }

  /**
   * Converts screen/browser viewport coordinates to camera viewport coordinates.
   *
   * @param mouseX - The X coordinate in screen space (e.g., from mouse event)
   * @param mouseY - The Y coordinate in screen space (e.g., from mouse event)
   * @returns A tuple [cameraX, cameraY] representing the point in camera coordinates
   *
   * @example
   * ```typescript
   * element.addEventListener('click', (e) => {
   *   const [cameraX, cameraY] = camera.getCameraFromScreen(e.clientX, e.clientY);
   *   console.log(`Clicked at camera position: ${cameraX}, ${cameraY}`);
   * });
   * ```
   */
  getCameraFromScreen(mouseX: number, mouseY: number): [number, number] {
    const cameraX = mouseX - this.#containerOffsetX;
    const cameraY = mouseY - this.#containerOffsetY;
    return [cameraX, cameraY];
  }

  /**
   * Converts a movement delta in world coordinates to camera viewport coordinates.
   * Useful for transforming movement or size values between coordinate systems.
   *
   * @param worldDeltaX - The X component of movement/size in world space
   * @param worldDeltaY - The Y component of movement/size in world space
   * @returns A tuple [cameraDeltaX, cameraDeltaY] representing the delta in camera coordinates
   *
   * @example
   * ```typescript
   * // Convert a 10x10 world space rectangle to camera space
   * const [projectedWidth, projectedHeight] = camera.getCameraDeltaFromWorldDelta(10, 10);
   * ```
   */
  getCameraDeltaFromWorldDelta(
    worldDeltaX: number,
    worldDeltaY: number,
  ): [number, number] {
    const cameraDeltaX = worldDeltaX * this.#zoom;
    const cameraDeltaY = worldDeltaY * this.#zoom;
    return [cameraDeltaX, cameraDeltaY];
  }

  /**
   * Converts a movement delta in camera viewport coordinates to world coordinates.
   * Useful for transforming movement or size values between coordinate systems.
   *
   * @param cameraDeltaX - The X component of movement/size in camera space
   * @param cameraDeltaY - The Y component of movement/size in camera space
   * @returns A tuple [worldDeltaX, worldDeltaY] representing the delta in world coordinates
   *
   * @example
   * ```typescript
   * // Convert a 50px camera movement to world space movement
   * const [worldDeltaX, worldDeltaY] = camera.getWorldDeltaFromCameraDelta(50, 30);
   * // Use worldDeltaX, worldDeltaY to move objects in world space
   * ```
   */
  getWorldDeltaFromCameraDelta(
    cameraDeltaX: number,
    cameraDeltaY: number,
  ): [number, number] {
    const worldDeltaX = cameraDeltaX / this.#zoom;
    const worldDeltaY = cameraDeltaY / this.#zoom;
    return [worldDeltaX, worldDeltaY];
  }
}

/** The default engine camera provides coordinate conversion without interactive controls. */
export class StationaryCamera extends Camera {}

/** The Camera conversions needed to resolve screen values into world space. */
export type ScreenToWorldMapper = Pick<
  Camera,
  "getCameraFromScreen" | "getWorldFromCamera" | "getWorldDeltaFromCameraDelta"
>;

/** The Camera conversions needed to resolve world values into screen space. */
export type WorldToScreenMapper = Pick<
  Camera,
  "getCameraFromWorld" | "getScreenFromCamera"
>;

/**
 * Resolve a viewport (client) point in world, camera, and screen space.
 * Without a camera, all three spaces coincide.
 */
export function pointerPositionFromScreen(
  camera: ScreenToWorldMapper | null,
  screenX: number,
  screenY: number,
): PointerPosition {
  const screen = { x: screenX, y: screenY };
  if (!camera) return { x: screenX, y: screenY, camera: screen, screen };
  const [cameraX, cameraY] = camera.getCameraFromScreen(screenX, screenY);
  const [worldX, worldY] = camera.getWorldFromCamera(cameraX, cameraY);
  return {
    x: worldX,
    y: worldY,
    camera: { x: cameraX, y: cameraY },
    screen,
  };
}

/**
 * Resolve a world point in world, camera, and screen space.
 * Without a camera, all three spaces coincide.
 */
export function pointerPositionFromWorld(
  camera: WorldToScreenMapper | null,
  worldX: number,
  worldY: number,
): PointerPosition {
  if (!camera) {
    const point = { x: worldX, y: worldY };
    return { x: worldX, y: worldY, camera: point, screen: point };
  }
  const [cameraX, cameraY] = camera.getCameraFromWorld(worldX, worldY);
  const [screenX, screenY] = camera.getScreenFromCamera(cameraX, cameraY);
  return {
    x: worldX,
    y: worldY,
    camera: { x: cameraX, y: cameraY },
    screen: { x: screenX, y: screenY },
  };
}

/**
 * Map a viewport (client) rectangle into world space: the origin through
 * the camera transform and the size by the camera zoom.
 */
export function worldRectFromScreenRect(
  camera: ScreenToWorldMapper | null,
  rect: Rect,
): Rect {
  if (!camera) {
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }
  const [cameraX, cameraY] = camera.getCameraFromScreen(rect.x, rect.y);
  const [x, y] = camera.getWorldFromCamera(cameraX, cameraY);
  const [width, height] = camera.getWorldDeltaFromCameraDelta(
    rect.width,
    rect.height,
  );
  return { x, y, width, height };
}
