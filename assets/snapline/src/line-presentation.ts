import type { ConnectorAnchor } from "./connector";
import { cloneAnchor, type LineGeometrySnapshot } from "./line";

/** Optional persisted world-space anchors, valid only for these exact endpoints. */
export interface SavedLineGeometry {
  lineId: string;
  fromConnectorId: string;
  toConnectorId: string;
  start: ConnectorAnchor;
  end: ConnectorAnchor;
}

/** Builds the stock curve in coordinates relative to its source anchor. */
export function linePath(geometry: LineGeometrySnapshot): string {
  const { x, y } = geometry.delta;
  const bend = Math.abs(x / 2);
  return `M 0,0 C ${bend}, 0 ${x - bend}, ${y} ${x}, ${y}`;
}

/** Validates persisted anchors before they reach SVG attributes. */
export function savedLineSnapshot(
  saved: SavedLineGeometry,
): LineGeometrySnapshot | null {
  for (const anchor of [saved.start, saved.end]) {
    if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y))
      return null;
    if (
      anchor.normal &&
      (!Number.isFinite(anchor.normal.x) || !Number.isFinite(anchor.normal.y))
    )
      return null;
  }
  const delta = {
    x: saved.end.x - saved.start.x,
    y: saved.end.y - saved.start.y,
  };
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) return null;
  const start = cloneAnchor(saved.start);
  const end = cloneAnchor(saved.end);
  if (start.normal) Object.freeze(start.normal);
  if (end.normal) Object.freeze(end.normal);
  return Object.freeze({
    start: Object.freeze(start),
    end: Object.freeze(end),
    delta: Object.freeze(delta),
  });
}
