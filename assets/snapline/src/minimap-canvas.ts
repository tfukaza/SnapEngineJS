import type { MinimapGeometrySnapshot } from "./minimap";

export interface MinimapTheme {
  nodeFill: string;
  groupStroke: string;
  viewportStroke: string;
  background: string;
  strokeWidth: number;
}

/** Paints CSS-pixel geometry at the requested device resolution, clipping original outlines. */
export function paintMinimap(
  canvas: HTMLCanvasElement,
  geometry: MinimapGeometrySnapshot,
  theme: MinimapTheme,
  pixelRatio: number,
): void {
  if (!Number.isFinite(pixelRatio) || pixelRatio <= 0)
    throw new Error("Minimap pixel ratio must be finite and positive.");
  if (!Number.isFinite(theme.strokeWidth) || theme.strokeWidth < 0)
    throw new Error("Minimap stroke width must be finite and nonnegative.");
  const width = Math.round(geometry.size.width * pixelRatio);
  const height = Math.round(geometry.size.height * pixelRatio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, geometry.size.width, geometry.size.height);
  context.fillStyle = theme.background;
  context.fillRect(0, 0, geometry.size.width, geometry.size.height);
  context.lineWidth = theme.strokeWidth;
  context.strokeStyle = theme.groupStroke;
  if (theme.strokeWidth > 0) {
    for (const node of geometry.nodes) {
      if (!node.group) continue;
      const rect = node.rect;
      context.strokeRect(rect.x, rect.y, rect.width, rect.height);
    }
  }
  context.fillStyle = theme.nodeFill;
  for (const node of geometry.nodes) {
    if (node.group) continue;
    const rect = node.rect;
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
  if (geometry.viewport && theme.strokeWidth > 0) {
    context.strokeStyle = theme.viewportStroke;
    const rect = geometry.viewport;
    context.strokeRect(rect.x, rect.y, rect.width, rect.height);
  }
}
