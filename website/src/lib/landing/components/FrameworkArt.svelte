<script lang="ts">
  import { onMount } from "svelte";
  import AsciiModel from "$lib/components/AsciiModel.svelte";
  import type { AsciiArtwork } from "$lib/components/ascii/image";
  import { scrambleArtwork } from "$lib/components/ascii/scramble";
  import manifest from "./framework-logos.json";
  import generated from "./framework-art.generated.json";

  const logos = manifest.logos;
  const options = { ...manifest.options, colorMode: "monochrome" as const, dither: "ordered" as const };
  let active = $state(0);
  let transitionArtwork = $state.raw<AsciiArtwork | null>(null);
  let latestArtwork = $state.raw<AsciiArtwork>(generated.artworks[0]);
  let width = $state(180);
  let stage: HTMLDivElement;
  let interacting = false;
  let syncPlayback = () => {};

  /** Pauses the carousel while rotation belongs to the visitor. */
  function handleInteraction(value: boolean) {
    if (interacting === value) return;
    interacting = value;
    syncPlayback();
  }

  onMount(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stepTimer: ReturnType<typeof setInterval> | undefined;
    let destination: number | undefined;

    /** Settles interrupted scrambling to its complete, fixed destination view. */
    function settleTransition() {
      clearInterval(stepTimer);
      stepTimer = undefined;
      if (destination !== undefined) {
        active = destination;
        latestArtwork = generated.artworks[active];
      }
      destination = undefined;
      transitionArtwork = null;
    }

    /** Freezes both endpoints before scrambling; live rotation stays paused until completion. */
    function startTransition() {
      const startedAt = performance.now();
      const from = latestArtwork;
      destination = (active + 1) % logos.length;
      const to = generated.artworks[destination];
      transitionArtwork = from;
      let step = 0;
      stepTimer = setInterval(() => {
        step++;
        if (step === 7) { settleTransition(); scheduleCycle(Math.max(0, 3200 - (performance.now() - startedAt))); }
        else transitionArtwork = scrambleArtwork(from, to, step / 7);
      }, 60);
    }

    /** Includes scrambling in the 3.2-second cycle instead of adding another hold after it. */
    function scheduleCycle(delay: number) {
      clearTimeout(timer);
      timer = undefined;
      if (visible && !document.hidden && !motion.matches && !interacting && destination === undefined) timer = setTimeout(startTransition, delay);
    }

    /** Restarts a single countdown only when automatic playback is allowed. */
    syncPlayback = () => {
      clearTimeout(timer);
      timer = undefined;
      if (!visible || document.hidden || motion.matches) settleTransition();
      scheduleCycle(3200);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncPlayback(); });
    observer.observe(stage);
    motion.addEventListener("change", syncPlayback);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      clearTimeout(timer);
      settleTransition();
      observer.disconnect();
      motion.removeEventListener("change", syncPlayback);
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  });
</script>

<div class="framework-art" bind:this={stage} bind:clientWidth={width}>
  <AsciiModel modelUrl={logos[active].model} alt={`${logos[active].name} sculpture rendered as monochrome ASCII`}
    initialArtwork={generated.artworks[active]} overrideArtwork={transitionArtwork}
    width={Math.min(manifest.options.width, width)} {options} enabled={!transitionArtwork}
    onframe={(artwork) => { latestArtwork = artwork; }} oninteracting={handleInteraction} />
</div>

<style>
  .framework-art { position: relative; width: 180px; height: 180px; max-width: 100%; flex: none; }
</style>
