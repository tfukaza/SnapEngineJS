import { observeContainer } from "./runtime-events";
import type { Camera } from "./camera";
import type { Engine } from "./engine";
import type { Rect } from "./geometry";
import { ElementObject } from "./object";
import type { BaseObject, FrameStats } from "./object";

export interface DebugRendererInterface {
  enable(engine: Engine): void;
  disable(): void;
  renderFrame(
    stats: FrameStats,
    engine: Engine,
    objectTable: Record<string, BaseObject>,
  ): void;
  updateSize(width: number, height: number): void;
}

/** A world-space size in debug-canvas (camera) pixels. */
function cameraDelta(
  camera: Camera | null,
  width: number,
  height: number,
): [number, number] {
  return camera?.getCameraDeltaFromWorldDelta(width, height) ?? [width, height];
}

/** A world-space rectangle in debug-canvas (camera) pixels. */
function cameraRectFromWorldRect(camera: Camera | null, rect: Rect): Rect {
  const [x, y] = camera?.getCameraFromWorld(rect.x, rect.y) ?? [0, 0];
  const [width, height] = cameraDelta(camera, rect.width, rect.height);
  return { x, y, width, height };
}

const measuredBoxStyles = [
  { stage: "READ_1", tag: "dom-read-1", color: "#FF0000A0" },
  { stage: "READ_2", tag: "dom-read-2", color: "#00FF00A0" },
  { stage: "READ_3", tag: "dom-read-3", color: "#0000FFA0" },
] as const;

/** Owns a canvas overlay that paints measured geometry and world-space markers. */
export class DebugRenderer implements DebugRendererInterface {
  canvas: HTMLCanvasElement | null = null;
  canvasContext: CanvasRenderingContext2D | null = null;
  #engine: Engine | null = null;
  #releaseResize: (() => void) | null = null;
  enabledTags: Set<string> | null = null; // null = show all, Set = only show these tags

  /** Includes all untagged markers and any tag selected by the active filter. */
  isTagEnabled(tag: string | undefined): boolean {
    if (this.enabledTags === null) return true;
    if (tag === undefined) return true; // untagged markers always show
    return this.enabledTags.has(tag);
  }

  /** Mounts one overlay in the engine container and follows its resize notifications. */
  enable(engine: Engine): void {
    if (this.canvas) {
      return; // Already enabled
    }

    const containerElement = engine.containerElement;
    if (!containerElement) {
      return;
    }

    this.#engine = engine;

    this.canvas = document.createElement("canvas");
    this.canvas.style.position = "absolute";
    this.canvas.style.top = "0";
    this.canvas.style.left = "0";
    const containerRect = containerElement.getBoundingClientRect();
    this.canvas.width = containerRect.width;
    this.canvas.height = containerRect.height;
    this.canvas.style.zIndex = "1000";
    this.canvas.style.pointerEvents = "none";
    containerElement.appendChild(this.canvas);
    this.canvasContext = this.canvas.getContext("2d");

    // Subscribe to container resize events
    this.#releaseResize = observeContainer(engine, "resized", (props) => {
      this.updateSize(props.bounds.width, props.bounds.height);
    });
  }

  /** Removes the owned canvas and releases its resize subscription. */
  disable(): void {
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
      this.canvasContext = null;
    }

    // Unsubscribe from resize events
    if (this.#engine) {
      this.#releaseResize?.();
      this.#releaseResize = null;
      this.#engine = null;
    }
  }

  /** Sets the canvas backing dimensions in container pixels. */
  updateSize(width: number, height: number): void {
    if (this.canvas) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  /** Paints the current geometry and consumes nonpersistent debug markers. */
  renderFrame(
    _stats: FrameStats,
    engine: Engine,
    objectTable: Record<string, BaseObject>,
  ): void {
    if (this.canvas == null) {
      return;
    }
    this.canvasContext?.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (this.isTagEnabled("grid")) {
      this.#renderDebugGrid(engine);
    }

    for (const object of Object.values(objectTable)) {
      this.#debugObjectBoundingBox(object, engine);
    }

    if (this.canvasContext == null) {
      return;
    }
    for (const marker of Object.values(engine.debugMarkers)) {
      if (!this.isTagEnabled(marker.tag)) {
        continue;
      }
      const [cameraX, cameraY] = engine.camera?.getCameraFromWorld(
        marker.x,
        marker.y,
      ) ?? [0, 0];
      const [markerWidth, markerHeight] = cameraDelta(
        engine.camera,
        marker.width ?? 0,
        marker.height ?? 0,
      );
      if (marker.type == "point") {
        this.canvasContext.beginPath();
        this.canvasContext.fillStyle = marker.color;
        this.canvasContext.arc(cameraX, cameraY, 5, 0, 2 * Math.PI);
        this.canvasContext.fill();
      } else if (marker.type == "rect") {
        this.canvasContext.beginPath();
        if (marker.filled !== false) {
          this.canvasContext.fillStyle = marker.color;
          this.canvasContext.rect(cameraX, cameraY, markerWidth, markerHeight);
          this.canvasContext.fill();
        } else {
          this.canvasContext.strokeStyle = marker.color;
          this.canvasContext.lineWidth = marker.lineWidth ?? 1;
          this.canvasContext.strokeRect(
            cameraX,
            cameraY,
            markerWidth,
            markerHeight,
          );
        }
      } else if (marker.type == "circle") {
        this.canvasContext.beginPath();
        this.canvasContext.fillStyle = marker.color;
        const [radius] = cameraDelta(engine.camera, marker.radius ?? 0, 0);
        this.canvasContext.arc(cameraX, cameraY, radius, 0, 2 * Math.PI);
        this.canvasContext.fill();
      } else if (marker.type == "text") {
        this.canvasContext.fillStyle = marker.color;
        this.canvasContext.fillText(marker.text!, cameraX, cameraY);
      } else if (marker.type == "line") {
        const [cameraX2, cameraY2] = engine.camera?.getCameraFromWorld(
          marker.x2!,
          marker.y2!,
        ) ?? [0, 0];
        this.canvasContext.beginPath();
        this.canvasContext.strokeStyle = marker.color;
        this.canvasContext.lineWidth = marker.lineWidth ?? 2;
        this.canvasContext.moveTo(cameraX, cameraY);
        this.canvasContext.lineTo(cameraX2, cameraY2);
        this.canvasContext.stroke();

        // Draw arrowheads if requested
        const size = marker.arrowSize ?? 8;
        const angle = Math.atan2(cameraY2 - cameraY, cameraX2 - cameraX);
        if (marker.arrowEnd) {
          this.#drawArrowhead(cameraX2, cameraY2, angle, size, marker.color);
        }
        if (marker.arrowStart) {
          this.#drawArrowhead(
            cameraX,
            cameraY,
            angle + Math.PI,
            size,
            marker.color,
          );
        }
      }
    }

    for (const id in engine.debugMarkers) {
      if (!engine.debugMarkers[id].persistent) {
        delete engine.debugMarkers[id];
      }
    }
  }

  /** Fills an arrowhead ending at a camera-space point with the supplied direction. */
  #drawArrowhead(
    x: number,
    y: number,
    angle: number,
    size: number,
    color: string,
  ) {
    const context = this.canvasContext;
    if (!context) return;
    context.beginPath();
    context.fillStyle = color;
    context.moveTo(x, y);
    context.lineTo(
      x - size * Math.cos(angle - Math.PI / 6),
      y - size * Math.sin(angle - Math.PI / 6),
    );
    context.lineTo(
      x - size * Math.cos(angle + Math.PI / 6),
      y - size * Math.sin(angle + Math.PI / 6),
    );
    context.closePath();
    context.fill();
  }

  /** Paints stage measurements, transform extents, and current collider bounds. */
  #debugObjectBoundingBox(object: BaseObject, engine: Engine) {
    if (this.canvasContext == null) {
      return;
    }

    const objectWorld = object.worldTransform;
    const [cameraX, cameraY] = engine.camera?.getCameraFromWorld(
      objectWorld.x,
      objectWorld.y,
    ) ?? [0, 0];

    // If object has a dom, draw a rectangle around the object's width and height
    if (object instanceof ElementObject) {
      const elementObject = object;

      for (const { stage, tag, color } of measuredBoxStyles) {
        if (!this.isTagEnabled(tag)) continue;
        const box = elementObject.getStageBox(stage);
        this.canvasContext.stroke();
        this.canvasContext.beginPath();
        this.canvasContext.strokeStyle = color;
        this.canvasContext.lineWidth = 1;
        const rect = cameraRectFromWorldRect(engine.camera, box);
        this.canvasContext.rect(rect.x, rect.y, rect.width, rect.height);
        this.canvasContext.stroke();
      }

      // Black rectangle represents the object's transform property
      if (
        this.isTagEnabled("dom-read-1") ||
        this.isTagEnabled("dom-read-2") ||
        this.isTagEnabled("dom-read-3")
      ) {
        this.canvasContext.beginPath();
        this.canvasContext.strokeStyle = "black";
        this.canvasContext.lineWidth = 1;
        const [width, height] = cameraDelta(
          engine.camera,
          elementObject.box.width,
          elementObject.box.height,
        );
        this.canvasContext.rect(cameraX, cameraY, width, height);
        this.canvasContext.stroke();
      }
    }

    if (!this.isTagEnabled("hitboxes")) return;

    const COLLIDER_BLUE = "rgba(0, 247, 255, 0.5)";

    for (const collisionObject of object.colliders) {
      this.canvasContext.beginPath();
      this.canvasContext.strokeStyle = COLLIDER_BLUE;
      this.canvasContext.lineWidth = 1;
      const collisionWorld = collisionObject.worldTransform;
      const [colliderCameraX, colliderCameraY] =
        engine.camera?.getCameraFromWorld(
          collisionObject.type === "rect"
            ? collisionObject.worldLeft
            : collisionWorld.x,
          collisionObject.type === "rect"
            ? collisionObject.worldTop
            : collisionWorld.y,
        ) ?? [0, 0];
      if (collisionObject.type == "circle") {
        const [radius] = cameraDelta(
          engine.camera,
          collisionObject.worldRadius,
          0,
        );
        this.canvasContext.arc(
          colliderCameraX,
          colliderCameraY,
          radius,
          0,
          2 * Math.PI,
        );
        this.canvasContext.stroke();
      } else if (collisionObject.type == "rect") {
        const [width, height] = cameraDelta(
          engine.camera,
          collisionObject.worldWidth,
          collisionObject.worldHeight,
        );
        this.canvasContext.rect(
          colliderCameraX,
          colliderCameraY,
          width,
          height,
        );
        this.canvasContext.stroke();
      } else if (collisionObject.type == "point") {
        this.canvasContext.arc(
          colliderCameraX,
          colliderCameraY,
          2,
          0,
          2 * Math.PI,
        );
        this.canvasContext.fillStyle = COLLIDER_BLUE;
        this.canvasContext.fill();
      }
    }
  }

  /** Paints visible world grid lines and axes in camera-space pixels. */
  #renderDebugGrid(engine: Engine) {
    if (this.canvasContext == null) {
      return;
    }

    const gridSize = 100; // Size of each grid cell in world coordinates
    const camera = engine.camera;
    if (!camera) return;

    // Get the visible area in world coordinates
    const [worldLeft, worldTop] = camera.getWorldFromCamera(0, 0);
    const [worldRight, worldBottom] = camera.getWorldFromCamera(
      this.canvas!.width,
      this.canvas!.height,
    );

    // Calculate grid lines
    const startX = Math.floor(worldLeft / gridSize) * gridSize;
    const endX = Math.ceil(worldRight / gridSize) * gridSize;
    const startY = Math.floor(worldTop / gridSize) * gridSize;
    const endY = Math.ceil(worldBottom / gridSize) * gridSize;

    // Draw grid lines
    this.canvasContext.beginPath();
    this.canvasContext.strokeStyle = "rgba(200, 200, 200, 0.3)";
    this.canvasContext.lineWidth = 1;

    // Draw vertical grid lines
    for (let x = startX; x <= endX; x += gridSize) {
      const [screenX1, screenY1] = camera.getCameraFromWorld(x, worldTop);
      const [screenX2, screenY2] = camera.getCameraFromWorld(x, worldBottom);
      this.canvasContext.moveTo(screenX1, screenY1);
      this.canvasContext.lineTo(screenX2, screenY2);
    }

    // Draw horizontal grid lines
    for (let y = startY; y <= endY; y += gridSize) {
      const [screenX1, screenY1] = camera.getCameraFromWorld(worldLeft, y);
      const [screenX2, screenY2] = camera.getCameraFromWorld(worldRight, y);
      this.canvasContext.moveTo(screenX1, screenY1);
      this.canvasContext.lineTo(screenX2, screenY2);
    }

    this.canvasContext.stroke();

    // Draw X and Y axes
    this.canvasContext.beginPath();
    this.canvasContext.strokeStyle = "rgba(0, 0, 0, 0.8)";
    this.canvasContext.lineWidth = 2;

    // Find the visible portion of the axes
    const xAxisVisible = startY <= 0 && endY >= 0;
    const yAxisVisible = startX <= 0 && endX >= 0;

    // X-axis
    if (xAxisVisible) {
      const [xAxisStartX, xAxisStartY] = camera.getCameraFromWorld(startX, 0);
      const [xAxisEndX, xAxisEndY] = camera.getCameraFromWorld(endX, 0);
      this.canvasContext.moveTo(xAxisStartX, xAxisStartY);
      this.canvasContext.lineTo(xAxisEndX, xAxisEndY);
    }

    // Y-axis
    if (yAxisVisible) {
      const [yAxisStartX, yAxisStartY] = camera.getCameraFromWorld(0, startY);
      const [yAxisEndX, yAxisEndY] = camera.getCameraFromWorld(0, endY);
      this.canvasContext.moveTo(yAxisStartX, yAxisStartY);
      this.canvasContext.lineTo(yAxisEndX, yAxisEndY);
    }

    this.canvasContext.stroke();

    // Draw coordinate labels
    this.canvasContext.fillStyle = "rgba(0, 0, 0, 0.8)";
    this.canvasContext.font = "12px Arial";
    this.canvasContext.textAlign = "center";

    // X-axis labels
    for (let x = startX; x <= endX; x += gridSize) {
      if (x === 0) continue; // Skip 0 as it's the origin
      const [screenX, screenY] = camera.getCameraFromWorld(x, 0);
      // Only draw label if it's within the visible area
      if (screenY >= 0 && screenY <= this.canvas!.height) {
        this.canvasContext.fillText(x.toString(), screenX, screenY + 20);
      }
    }

    // Y-axis labels
    for (let y = startY; y <= endY; y += gridSize) {
      if (y === 0) continue; // Skip 0 as it's the origin
      const [screenX, screenY] = camera.getCameraFromWorld(0, y);
      // Only draw label if it's within the visible area
      if (screenX >= 0 && screenX <= this.canvas!.width) {
        this.canvasContext.fillText(y.toString(), screenX - 20, screenY + 4);
      }
    }

    // Draw origin label if it's visible
    const [originX, originY] = [0, 0];
    if (
      originX >= 0 &&
      originX <= this.canvas!.width &&
      originY >= 0 &&
      originY <= this.canvas!.height
    ) {
      this.canvasContext.fillText("(0,0)", originX + 20, originY - 10);
    }
  }
}
