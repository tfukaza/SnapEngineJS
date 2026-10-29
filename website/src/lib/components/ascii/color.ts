export type Rgb = readonly [number, number, number];
export type AsciiColorMode = "source" | "grayscale" | "monochrome";

/** Restricts a normalized channel or coverage to the displayable range. */
export function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Converts one sRGB byte to a linear-light channel. */
export function toLinear(byte: number): number {
  const channel = byte / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** Converts an sRGB color to linear light. */
export function toLinearRgb(color: Rgb): Rgb {
  return [toLinear(color[0]), toLinear(color[1]), toLinear(color[2])];
}

/** Encodes a linear-light channel as an sRGB byte. */
export function toByte(channel: number): number {
  const bounded = clampUnit(channel);
  const encoded = bounded <= 0.0031308 ? bounded * 12.92 : 1.055 * bounded ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
}

/** Measures relative luminance from linear RGB channels. */
export function luminance(red: number, green: number, blue: number): number {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Resolves a concrete, opaque CSS color without silently accepting canvas defaults. */
export function parseColor(value: string): Rgb {
  const contextual = /\bvar\(|\bcurrentcolor\b|^(inherit|initial|unset|revert|revert-layer)$/i.test(value.trim());
  if (contextual || !CSS.supports("color", value)) throw new Error("Expected a concrete CSS color");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable");
  context.fillStyle = "#010203";
  context.fillStyle = value;
  const first = context.fillStyle;
  context.fillStyle = "#040506";
  context.fillStyle = value;
  if (context.fillStyle !== first) throw new Error("Unsupported canvas color");
  context.fillRect(0, 0, 1, 1);
  const data = context.getImageData(0, 0, 1, 1).data;
  if (data[3] !== 255) throw new Error("Expected an opaque color");
  return [data[0], data[1], data[2]];
}

/** Serializes linear RGB without introducing non-neutral grayscale rounding. */
export function colorToCss(color: Rgb): string {
  return `rgb(${toByte(color[0])} ${toByte(color[1])} ${toByte(color[2])})`;
}
