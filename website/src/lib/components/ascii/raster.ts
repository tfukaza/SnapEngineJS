import { parseColor, type AsciiColorMode } from "./color";
import { asciiFontFamily, getGlyphAtlas, measureCellAspectRatio, tileHeight, tileWidth } from "./glyph-atlas";
import { rasterToAscii } from "./matcher";
import type { AsciiArtwork } from "./image";

export interface AsciiRasterOptions {
  columns?: number;
  /** Explicit rows take precedence over columns; dimensions are bounded to 160×320 cells. */
  rows?: number;
  width: number;
  aspectRatio?: number;
  colorMode: AsciiColorMode;
  inkColor: string;
  backgroundColor: string;
  keyColor?: string;
  keyTolerance: number;
  dither?: "none" | "ordered";
}

/** Prepares immutable font/color data once for repeated raster conversions of the same grid. */
export async function createAsciiRasterConverter(options: AsciiRasterOptions, pixelRatio = 1) {
  if (!Number.isFinite(options.width) || options.width <= 0) throw new RangeError("Image width must be positive");
  if (options.rows !== undefined && (!Number.isInteger(options.rows) || options.rows < 1 || options.rows > 320)) {
    throw new RangeError("Image rows must be an integer between 1 and 320");
  }
  const aspectRatio = options.aspectRatio ?? 1;
  if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) throw new RangeError("Image aspect ratio must be positive");
  await document.fonts.load(`700 16px ${asciiFontFamily}`);
  const cellAspectRatio = measureCellAspectRatio();
  const columns = options.rows === undefined
    ? Math.max(1, Math.min(160, Math.round(options.columns ?? 40) || 40))
    : Math.max(1, Math.min(160, Math.round(options.rows * aspectRatio / cellAspectRatio)));
  const rows = options.rows ?? Math.max(1, Math.min(320, Math.round(columns * cellAspectRatio / aspectRatio)));
  const fontSize = options.width / (columns * cellAspectRatio);
  const atlas = await getGlyphAtlas(fontSize, pixelRatio);
  const background = parseColor(options.backgroundColor);
  const ink = parseColor(options.inkColor);
  const keyColor = options.keyColor ? parseColor(options.keyColor) : undefined;
  const keyTolerance = Number.isFinite(options.keyTolerance) ? Math.max(0, Math.min(255, options.keyTolerance)) : 24;
  // Density-only dithering needs coverage samples, rather than a full spatial glyph mask.
  const densityOnly = options.colorMode === "monochrome" && options.dither === "ordered";
  return {
    columns, rows, cellAspectRatio, sampleWidth: columns * (densityOnly ? 4 : tileWidth), sampleHeight: rows * (densityOnly ? 4 : tileHeight),
    /** Converts an exactly sized sRGB raster into immutable glyph cells. */
    async convert(raster: ImageData, signal: AbortSignal): Promise<AsciiArtwork> {
      const cells = await rasterToAscii(raster, { columns, rows, atlas, colorMode: options.colorMode, background, ink, keyColor, keyTolerance, dither: options.dither, signal });
      signal.throwIfAborted();
      return { cells, cellAspectRatio, fontSize };
    },
  };
}
