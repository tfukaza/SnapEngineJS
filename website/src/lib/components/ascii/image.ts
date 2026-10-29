import { createAsciiRasterConverter, type AsciiRasterOptions } from "./raster";
import type { AsciiCell } from "./matcher";

export interface AsciiImageOptions extends AsciiRasterOptions {
  src: string;
}

export interface AsciiArtwork {
  cells: AsciiCell[][];
  cellAspectRatio: number;
  fontSize: number;
}

/** Loads a CORS-readable image, releasing handlers and cancelling its request when abandoned. */
function loadImage(source: string, signal: AbortSignal): Promise<HTMLImageElement> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    /** Releases only this image's listeners. */
    function cleanup() {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener("abort", abort);
    }
    /** Stops a superseded image without committing a stale frame. */
    function abort() {
      cleanup();
      image.src = "";
      reject(signal.reason);
    }
    image.onload = () => { cleanup(); resolve(image); };
    image.onerror = () => { cleanup(); reject(new Error("Unable to load image")); };
    signal.addEventListener("abort", abort, { once: true });
    image.src = source;
  });
}

/** Fits an image into a character grid, accounting for the cell's actual physical proportions. */
function sampleImage(image: HTMLImageElement, grid: Awaited<ReturnType<typeof createAsciiRasterConverter>>): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = grid.sampleWidth;
  canvas.height = grid.sampleHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable");
  const sampledHeight = image.naturalHeight * (grid.sampleHeight / grid.rows) * grid.cellAspectRatio / (grid.sampleWidth / grid.columns);
  const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / sampledHeight);
  const width = image.naturalWidth * scale;
  const height = sampledHeight * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Converts one source image with a shared measured atlas; aborted work never returns an artwork. */
export async function renderAsciiImage(options: AsciiImageOptions, signal: AbortSignal, pixelRatio = window.devicePixelRatio || 1): Promise<AsciiArtwork> {
  const image = await loadImage(options.src, signal);
  signal.throwIfAborted();
  const converter = await createAsciiRasterConverter({ ...options, aspectRatio: options.aspectRatio ?? image.naturalWidth / image.naturalHeight }, pixelRatio);
  signal.throwIfAborted();
  return converter.convert(sampleImage(image, converter), signal);
}
