import type { SavedLineGeometry } from "@snap-engine/snapline";

interface NodePlacement {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const graphGridSpacing = 32;
export const graphGridOrigin = 16;

/** Selects the nearest lattice coordinate within the permitted grid-aligned bounds. */
function snapAxis(value: number, minimum: number, maximum: number): number {
  const first = Math.ceil((minimum - graphGridOrigin) / graphGridSpacing);
  const last = Math.max(first, Math.floor((maximum - graphGridOrigin) / graphGridSpacing));
  const index = Math.round((value - graphGridOrigin) / graphGridSpacing);
  return graphGridOrigin + Math.min(last, Math.max(first, index)) * graphGridSpacing;
}

/** Snaps a node's top-left corner to the plus grid while keeping its card and protruding ports inside the viewport. */
export function snapHeroNodePosition(node: NodePlacement, width: number, height: number): NodePlacement {
  return {
    ...node,
    x: snapAxis(node.x, graphGridOrigin, width - node.width - 8),
    y: snapAxis(node.y, graphGridOrigin + graphGridSpacing, height - node.height - 8),
  };
}

export interface HeroGraphLayout {
  readonly color: NodePlacement;
  readonly font: NodePlacement;
  readonly size: NodePlacement;
  readonly output: NodePlacement;
}

/** Fits demo nodes in CSS/world pixels, retaining full-sized controls on narrow screens. */
export function layoutHeroGraph(width: number, height: number): HeroGraphLayout {
  const compact = width < 430;
  return {
    color: snapHeroNodePosition({ x: compact ? 16 : width * 0.147, y: compact ? 48 : height * 0.205, width: 128, height: 96 }, width, height),
    font: snapHeroNodePosition({ x: compact ? 16 : width * 0.14, y: compact ? 176 : height * 0.51, width: 160, height: 96 }, width, height),
    size: snapHeroNodePosition({ x: compact ? 16 : width * 0.323, y: compact ? 368 : height * 0.832, width: 160, height: 32 }, width, height),
    output: snapHeroNodePosition({ x: width - (compact ? 80 : 96), y: compact ? 240 : height * 0.536, width: 64, height: 96 }, width, height),
  };
}

/** Saves grid-aligned border anchors so all three paths are visible in SSR markup. */
export function initialHeroGraphLines(layout: HeroGraphLayout): SavedLineGeometry[] {
  return (["color", "size", "font"] as const).map((channel, index) => ({
    lineId: `hero-${channel}-connection`,
    fromConnectorId: `hero-${channel}-output`,
    toConnectorId: `hero-${channel}-input`,
    start: { x: layout[channel].x + layout[channel].width, y: layout[channel].y + layout[channel].height / 2 },
    end: { x: layout.output.x, y: layout.output.y + graphGridSpacing * (index + 0.5) },
  }));
}
