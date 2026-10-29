<script lang="ts">
  import { onMount } from "svelte";
  import { devicePixelRatio } from "svelte/reactivity/window";
  import { asciiFontFamily } from "./ascii/glyph-atlas";
  import { paintAsciiArtwork } from "./ascii/canvas";
  import { renderAsciiImage, type AsciiArtwork } from "./ascii/image";
  import type { AsciiColorMode } from "./ascii/color";

  let { src, artwork: suppliedArtwork, alt, columns = 40, rows, dither = "none", width = 168, aspectRatio,
    colorMode = "source", inkColor = "#000", backgroundColor = "#fff", keyColor, keyTolerance = 24 }: {
    src: string;
    /** Precomputed cells bypass browser image conversion. All output is painted on canvas. */
    artwork?: AsciiArtwork;
    alt: string;
    columns?: number;
    /** Explicit row count takes precedence over columns. */
    rows?: number;
    dither?: "none" | "ordered";
    width?: number;
    aspectRatio?: number;
    colorMode?: AsciiColorMode;
    /** Concrete opaque CSS colors; keyColor removes matching source pixels. */
    inkColor?: string;
    backgroundColor?: string;
    keyColor?: string;
    keyTolerance?: number;
  } = $props();

  let canvas: HTMLCanvasElement;
  let mounted = $state(false);
  let convertedArtwork = $state.raw<AsciiArtwork | null>(null);
  const artwork = $derived(suppliedArtwork ?? convertedArtwork);
  const displayAspect = $derived(artwork
    ? artwork.cells[0].length * artwork.cellAspectRatio / artwork.cells.length
    : aspectRatio ?? 1);
  onMount(() => { mounted = true; });

  $effect(() => {
    if (!mounted) return;
    const controller = new AbortController();
    const supplied = suppliedArtwork;
    const options = { src, columns, rows, width, aspectRatio, colorMode, inkColor, backgroundColor, keyColor, keyTolerance, dither };
    const pixelRatio = devicePixelRatio.current ?? 1;

    /** Resolves one owned frame; obsolete requests cannot paint a newer image or detached canvas. */
    async function render() {
      let result = supplied;
      if (result) await document.fonts.load(`700 16px ${asciiFontFamily}`).catch(() => {});
      else result = await renderAsciiImage(options, controller.signal, pixelRatio);
      controller.signal.throwIfAborted();
      paintAsciiArtwork(canvas, result, options.width, options.backgroundColor, pixelRatio);
      if (!supplied) convertedArtwork = result;
    }
    void render().catch(() => {
      if (controller.signal.aborted) return;
      convertedArtwork = null;
      // A failed replacement must not keep displaying the previous source under a new label.
      canvas.width = 1;
      canvas.height = 1;
    });
    return () => controller.abort();
  });
</script>

<div class="ascii-image" role="img" aria-label={alt} style:width={`${width}px`}>
  <canvas bind:this={canvas} aria-hidden="true" width="1" height="1"
    style:aspect-ratio={displayAspect} style:background-color={backgroundColor}></canvas>
</div>

<style>
  .ascii-image { display: inline-block; max-width: 100%; }
  canvas { display: block; width: 100%; height: auto; }
</style>
