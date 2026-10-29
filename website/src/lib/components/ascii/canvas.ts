import { asciiFontFamily } from "./glyph-atlas";
import type { AsciiArtwork } from "./image";

/** Paints the converted text grid, preserving its font metrics, glyph fitting, and row clipping. */
export function paintAsciiArtwork(canvas: HTMLCanvasElement, artwork: AsciiArtwork, width: number, background: string, pixelRatio = window.devicePixelRatio || 1): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas text rendering is unavailable");
  const columns = artwork.cells[0].length;
  const fontSize = width / (columns * artwork.cellAspectRatio);
  const cellWidth = fontSize * artwork.cellAspectRatio;
  const height = fontSize * artwork.cells.length;
  const ratio = Math.max(1, Math.min(2, pixelRatio));
  const pixelWidth = Math.ceil(width * ratio);
  const pixelHeight = Math.ceil(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);
  context.font = `700 ${fontSize}px ${asciiFontFamily}`;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  const metrics = context.measureText("M");
  const baseline = (fontSize - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 + metrics.fontBoundingBoxAscent;
  let color = background;
  for (let row = 0; row < artwork.cells.length; row++) {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.save();
    context.beginPath();
    context.rect(0, row * fontSize, width, fontSize);
    context.clip();
    for (let column = 0; column < columns; column++) {
      const cell = artwork.cells[row][column];
      if (cell.color === "transparent" || cell.character.trim() === "") continue;
      if (cell.color !== color) { context.fillStyle = cell.color; color = cell.color; }
      context.setTransform(ratio * cell.scaleX, 0, 0, ratio, (column + 0.5) * cellWidth * ratio, 0);
      context.fillText(cell.character, 0, row * fontSize + baseline);
    }
    context.restore();
    color = context.fillStyle as string;
  }
}
