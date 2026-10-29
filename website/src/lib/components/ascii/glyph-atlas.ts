export const tileWidth = 8;
export const tileHeight = 12;
export const tilePixels = tileWidth * tileHeight;
export const asciiFontFamily = '"Geist Mono", "DejaVu Sans Mono", "Courier New", monospace';

export interface Glyph {
  character: string;
  mask: Float32Array;
  descriptor: Float32Array;
  density: number;
  scaleX: number;
}

export interface GlyphAtlas {
  glyphs: Glyph[];
  cellAspectRatio: number;
  fontSize: number;
}

const atlasCache = new Map<string, Promise<GlyphAtlas>>();
const palette = [..." .·•▪◼■█"];

/** Yields a conversion batch so input and paint are not blocked by image processing. */
export function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Summarizes normalized ink coverage into sixteen spatial regions. */
export function describeMask(mask: Float32Array): Float32Array {
  const descriptor = new Float32Array(16);
  for (let y = 0; y < tileHeight; y++) {
    for (let x = 0; x < tileWidth; x++) {
      const region = Math.floor(y / 3) * 4 + Math.floor(x / 2);
      descriptor[region] += mask[y * tileWidth + x] / 6;
    }
  }
  return descriptor;
}

/** Uses the primary font's line-box metrics for both canvas and displayed glyph baselines. */
export function measureCellAspectRatio(): number {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.font = `700 100px ${asciiFontFamily}`;
  return context.measureText("M").width / 100;
}

/** Rasterizes every candidate using the exact font size, fitting, and clipping used in the DOM. */
async function buildAtlas(fontSize: number, pixelRatio: number): Promise<GlyphAtlas> {
  const cellAspectRatio = measureCellAspectRatio();
  const cellWidth = fontSize * cellAspectRatio;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(cellWidth * pixelRatio));
  canvas.height = Math.max(1, Math.ceil(fontSize * pixelRatio));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const normalized = document.createElement("canvas");
  normalized.width = tileWidth;
  normalized.height = tileHeight;
  const sample = normalized.getContext("2d", { willReadFrequently: true });
  if (!context || !sample) throw new Error("Canvas is unavailable");
  context.font = `700 ${fontSize}px ${asciiFontFamily}`;
  context.textAlign = "center";
  context.fillStyle = "#000";
  const metrics = context.measureText("M");
  const baseline = (fontSize - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 + metrics.fontBoundingBoxAscent;
  const glyphs: Glyph[] = [];
  let batchStarted = performance.now();
  for (const character of palette) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    const glyphMetrics = context.measureText(character);
    const inkWidth = glyphMetrics.actualBoundingBoxLeft + glyphMetrics.actualBoundingBoxRight;
    const advance = Math.max(glyphMetrics.width, inkWidth);
    // Full blocks join into solid fills; smaller shapes retain their character spacing.
    const widthRatio = character === "█" ? 1 : 0.8;
    const scaleX = advance > 0 ? Math.min(1, cellWidth * widthRatio / advance) : 1;
    context.setTransform(pixelRatio * scaleX, 0, 0, pixelRatio, cellWidth * pixelRatio / 2, 0);
    context.fillText(character, 0, baseline);
    sample.clearRect(0, 0, tileWidth, tileHeight);
    sample.drawImage(canvas, 0, 0, cellWidth * pixelRatio, fontSize * pixelRatio, 0, 0, tileWidth, tileHeight);
    const pixels = sample.getImageData(0, 0, tileWidth, tileHeight).data;
    const mask = new Float32Array(tilePixels);
    let density = 0;
    for (let index = 0; index < tilePixels; index++) {
      mask[index] = pixels[index * 4 + 3] / 255;
      density += mask[index] / tilePixels;
    }
    glyphs.push({ character, mask, density, scaleX, descriptor: describeMask(mask) });
    if (performance.now() - batchStarted > 8) {
      await yieldToBrowser();
      batchStarted = performance.now();
    }
  }
  return { glyphs, cellAspectRatio, fontSize };
}

/** Shares immutable atlases across images; retains at most eight font/size/DPR combinations. */
export function getGlyphAtlas(fontSize: number, pixelRatio: number): Promise<GlyphAtlas> {
  const key = `${asciiFontFamily}:${fontSize}:${pixelRatio}`;
  const cached = atlasCache.get(key);
  if (cached) return cached;
  const atlas = buildAtlas(fontSize, pixelRatio).catch((error) => {
    atlasCache.delete(key);
    throw error;
  });
  atlasCache.set(key, atlas);
  if (atlasCache.size > 8) atlasCache.delete(atlasCache.keys().next().value!);
  return atlas;
}
