import type { AsciiArtwork } from "./image";
import type { AsciiCell } from "./matcher";

/** Identifies visible ink rather than whitespace or transparent background cells. */
function hasInk(cell: AsciiCell): boolean {
  return cell.character.trim() !== "" && cell.color !== "transparent";
}

/** Produces a repeatable fractional seed for a cell group or animation step. */
function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Scrambles matching grids in small groups, staying inside their combined silhouettes.
 * Intermediate glyphs reuse measured shapes and local source colors; inputs stay immutable.
 */
export function scrambleArtwork(from: AsciiArtwork, to: AsciiArtwork, progress: number): AsciiArtwork {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  if (from.cells.length !== to.cells.length || from.cells.some((row, index) => row.length !== to.cells[index].length)) {
    throw new RangeError("Scramble artwork must use matching grids");
  }
  const glyphs = [...from.cells.flat(), ...to.cells.flat()].filter(hasInk);
  if (!glyphs.length) return to;
  const cells = from.cells.map((row, y) => row.map((oldCell, x) => {
    const nextCell = to.cells[y][x];
    if (!hasInk(oldCell) && !hasInk(nextCell)) return oldCell;
    const group = Math.floor(y / 2) * 997 + Math.floor(x / 2);
    const start = noise(group) * 0.7;
    const localProgress = (progress - start) / 0.3;
    if (localProgress <= 0) return oldCell;
    if (localProgress >= 1) return nextCell;
    const glyph = glyphs[Math.floor(noise(y * 1597 + x * 31 + Math.floor(progress * 7) * 8191) * glyphs.length)];
    const color = hasInk(nextCell) && (localProgress > 0.5 || !hasInk(oldCell)) ? nextCell.color : oldCell.color;
    return { ...glyph, color };
  }));
  return { ...from, cells };
}
