import { clampUnit, colorToCss, luminance, toLinear, toLinearRgb, type AsciiColorMode, type Rgb } from "./color";
import { describeMask, tileHeight, tilePixels, tileWidth, yieldToBrowser, type Glyph, type GlyphAtlas } from "./glyph-atlas";

export interface AsciiCell {
  readonly character: string;
  readonly color: string;
  readonly scaleX: number;
}

export interface MatchOptions {
  columns: number;
  rows: number;
  atlas: GlyphAtlas;
  colorMode: AsciiColorMode;
  background: Rgb;
  ink: Rgb;
  keyColor?: Rgb;
  keyTolerance: number;
  signal: AbortSignal;
  dither?: "none" | "ordered";
}

interface Tile {
  descriptor: Float32Array;
  density: number;
  edge: number;
  color: Rgb;
}

/** Separates source color from coverage so transparent pixels cannot tint the foreground. */
function sampleTile(raster: ImageData, column: number, row: number, options: MatchOptions, background: Rgb, ink: Rgb): Tile {
  const mask = new Float32Array(tilePixels);
  const foreground: [number, number, number] = [0, 0, 0];
  let coverage = 0;
  for (let y = 0; y < tileHeight; y++) {
    for (let x = 0; x < tileWidth; x++) {
      const offset = ((row * tileHeight + y) * raster.width + column * tileWidth + x) * 4;
      let alpha = raster.data[offset + 3] / 255;
      if (options.keyColor) {
        const difference = Math.max(...options.keyColor.map((channel, index) => Math.abs(raster.data[offset + index] - channel)));
        alpha *= clampUnit((difference - options.keyTolerance) / 32);
      }
      const color = [toLinear(raster.data[offset]), toLinear(raster.data[offset + 1]), toLinear(raster.data[offset + 2])];
      let contrast = 0;
      for (let channel = 0; channel < 3; channel++) {
        foreground[channel] += color[channel] * alpha;
        contrast = Math.max(contrast, Math.abs(color[channel] - background[channel]));
      }
      const inkContrast = luminance(...background) - luminance(...ink);
      const tone = Math.abs(inkContrast) < 0.0001 ? 0 : clampUnit((luminance(...background) - luminance(color[0], color[1], color[2])) / inkContrast);
      mask[y * tileWidth + x] = alpha * (options.colorMode === "monochrome" ? tone : Math.sqrt(contrast));
      coverage += alpha;
    }
  }
  if (coverage > 0) {
    for (let channel = 0; channel < 3; channel++) foreground[channel] /= coverage;
  }
  let color: Rgb = foreground;
  if (options.colorMode === "grayscale") {
    const gray = luminance(...foreground);
    color = [gray, gray, gray];
  } else if (options.colorMode === "monochrome") {
    color = ink;
  }
  const descriptor = describeMask(mask);
  const density = mask.reduce((sum, value) => sum + value, 0) / tilePixels;
  const edge = descriptor.reduce((sum, value) => sum + (value - density) ** 2, 0) / 16;
  return { descriptor, density, edge, color };
}

const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Quantizes coverage between neighboring measured densities using a stationary 4×4 pattern. */
function chooseDitheredGlyph(density: number, glyphs: Glyph[], column: number, row: number): Glyph {
  const target = density * glyphs[glyphs.length - 1].density;
  let lower = glyphs[0];
  for (const upper of glyphs) {
    if (upper.density >= target) {
      const range = upper.density - lower.density;
      const fraction = range > 0 ? (target - lower.density) / range : 0;
      const threshold = (bayer[(row % 4) * 4 + column % 4] + 0.5) / 16;
      return fraction > threshold ? upper : lower;
    }
    lower = upper;
  }
  return lower;
}

const linearBytes = Float64Array.from({ length: 256 }, (_, value) => toLinear(value));

/** Measures monochrome coverage directly; ordered dithering does not consume spatial descriptors. */
function sampleMonochromeDensity(raster: ImageData, column: number, row: number, options: MatchOptions, backgroundLight: number, inkContrast: number, cellWidth: number, cellHeight: number): number {
  if (Math.abs(inkContrast) < 0.0001) return 0;
  const pixels = raster.data;
  let density = 0;
  for (let y = 0; y < cellHeight; y++) {
    const start = ((row * cellHeight + y) * raster.width + column * cellWidth) * 4;
    for (let x = 0; x < cellWidth; x++) {
      const offset = start + x * 4;
      let alpha = pixels[offset + 3] / 255;
      if (alpha === 0) continue;
      if (options.keyColor) {
        const difference = Math.max(Math.abs(pixels[offset] - options.keyColor[0]), Math.abs(pixels[offset + 1] - options.keyColor[1]), Math.abs(pixels[offset + 2] - options.keyColor[2]));
        alpha *= clampUnit((difference - options.keyTolerance) / 32);
      }
      const light = luminance(linearBytes[pixels[offset]], linearBytes[pixels[offset + 1]], linearBytes[pixels[offset + 2]]);
      // Match the float precision of the measured mask used by the general matcher.
      density += Math.fround(alpha * clampUnit((backgroundLight - light) / inkContrast));
    }
  }
  return density / (cellWidth * cellHeight);
}

/** Balances ink density with spatial detail, without reconstructing painted RGB pixels. */
function chooseGlyph(tile: Tile, atlas: GlyphAtlas, maximumDensity: number): Glyph {
  const target = tile.density * maximumDensity;
  let best = atlas.glyphs[0];
  let bestError = Infinity;
  for (const glyph of atlas.glyphs) {
    let shapeError = 0;
    for (let region = 0; region < 16; region++) {
      shapeError += (glyph.descriptor[region] - tile.descriptor[region] * maximumDensity) ** 2 / 16;
    }
    const error = (glyph.density - target) ** 2 * 3 + shapeError * (1 + 12 * tile.edge);
    if (error < bestError) {
      best = glyph;
      bestError = error;
    }
  }
  return best;
}

/** Matches independent cells to measured dots, squares, and full blocks; inputs stay immutable. */
export async function rasterToAscii(raster: ImageData, options: MatchOptions): Promise<AsciiCell[][]> {
  const { columns, rows, atlas, signal } = options;
  const orderedMonochrome = options.colorMode === "monochrome" && options.dither === "ordered";
  const cellWidth = raster.width / columns;
  const cellHeight = raster.height / rows;
  const validCells = orderedMonochrome
    ? Number.isInteger(cellWidth) && Number.isInteger(cellHeight) && cellWidth >= 1 && cellHeight >= 1
    : cellWidth === tileWidth && cellHeight === tileHeight;
  if (!validCells || columns < 1 || rows < 1) {
    throw new RangeError("Raster dimensions must match the character grid");
  }
  signal.throwIfAborted();
  const background = toLinearRgb(options.background);
  const ink = toLinearRgb(options.ink);
  const maximumDensity = Math.max(...atlas.glyphs.map((glyph) => glyph.density));
  const byDensity = [...atlas.glyphs].sort((a, b) => a.density - b.density);
  const result: AsciiCell[][] = Array.from({ length: rows }, () => []);
  const backgroundLight = luminance(...background);
  const inkContrast = backgroundLight - luminance(...ink);
  const inkCss = colorToCss(ink);
  let batchStarted = performance.now();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (performance.now() - batchStarted > 8) {
        await yieldToBrowser();
        signal.throwIfAborted();
        batchStarted = performance.now();
      }
      let glyph: Glyph;
      let color: string;
      if (orderedMonochrome) {
        const density = sampleMonochromeDensity(raster, column, row, options, backgroundLight, inkContrast, cellWidth, cellHeight);
        glyph = chooseDitheredGlyph(density, byDensity, column, row);
        color = inkCss;
      } else {
        const tile = sampleTile(raster, column, row, options, background, ink);
        glyph = options.dither === "ordered"
          ? chooseDitheredGlyph(tile.density, byDensity, column, row)
          : chooseGlyph(tile, atlas, maximumDensity);
        color = colorToCss(tile.color);
      }
      result[row][column] = {
        character: glyph.character,
        color: glyph.density > 0 ? color : "transparent",
        scaleX: glyph.scaleX,
      };
    }
  }
  return result;
}
