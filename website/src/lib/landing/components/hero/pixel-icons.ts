import { pixelIconSprites } from "./pixel-icon-sprites";

/** Orders occupied pixels along a diagonal, with deterministic local scatter. */
function rankPixels(rows: readonly string[]): readonly string[] {
  const pixels = rows.flatMap((row, y) => [...row].flatMap((pixel, x) => {
    if (pixel !== "#") return [];
    const scatter = ((x * 73 + y * 151 + x * y * 19) % 101) / 101;
    return [{ x, y, rank: x + y + scatter * 8 }];
  }));
  pixels.sort((a, b) => a.rank - b.rank || a.y - b.y || a.x - b.x);
  return pixels.map(({ x, y }) => `M${x} ${y}h1v1h-1z`);
}

const rankedPixels = pixelIconSprites.map(rankPixels);

/** Returns binary black pixel geometry at a clamped reveal fraction, from empty to complete. */
export function pixelIconPath(icon: number, progress: number): string {
  const pixels = rankedPixels[icon];
  const count = Math.floor(Math.max(0, Math.min(1, progress)) * pixels.length);
  return pixels.slice(0, count).join("");
}
