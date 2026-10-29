<script lang="ts">
  import { getContext, onMount } from "svelte";
  import type { Engine } from "@snap-engine/core";

  let { reaction }: { reaction: { kind: "idle" | "correct" | "incorrect"; revision: number } } = $props();
  const uid = $props.id();
  const engine = getContext<Engine>("engine");
  let svg: SVGSVGElement;
  let body: SVGGElement;
  let eye: SVGGElement;
  let pupil: SVGGElement;
  let reactionStart = -Infinity;
  let reactionKind = "idle";

  $effect(() => {
    if (reaction.revision > 0) {
      reactionKind = reaction.kind;
      reactionStart = performance.now();
    }
  });

  onMount(() => {
    const hero = svg.closest(".snapsort-hero")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let elapsed = 0;
    let previous = 0;
    let unsubscribe: (() => void) | undefined;
    let target = { x: 0, y: 0 };
    let current = { x: 0, y: 0 };
    let bounds = svg.getBoundingClientRect();

    /** Restores the authored pose whenever motion is suspended. */
    function neutral() {
      body.removeAttribute("transform");
      eye.removeAttribute("transform");
      pupil.removeAttribute("transform");
      current = { x: 0, y: 0 };
    }

    /** Keeps one Engine subscription only while the mascot can be seen. */
    function syncPlayback() {
      unsubscribe?.();
      unsubscribe = undefined;
      previous = 0;
      const active = visible && !motion.matches && document.visibilityState === "visible";
      svg.dataset.animating = String(active);
      if (!active) {
        neutral();
        reactionStart = -Infinity;
        return;
      }
      const frameCallbacks = engine.frameController.callbacks;
const frameCallbackKey = Symbol("frame update");
frameCallbacks[frameCallbackKey] = { callback: ({ timestamp }) => {
        const delta = previous ? Math.min(40, timestamp - previous) : 0;
        previous = timestamp;
        elapsed += delta;
        const smoothing = 1 - Math.exp(-delta / 110);
        current.x += (target.x - current.x) * smoothing;
        current.y += (target.y - current.y) * smoothing;
        pupil.setAttribute("transform", `translate(${current.x.toFixed(2)} ${current.y.toFixed(2)})`);
        const breath = 1 + Math.sin(elapsed / 4500 * Math.PI * 2) * 0.008;
        const reactionProgress = (timestamp - reactionStart) / 550;
        let tilt = 0;
        if (reactionProgress >= 0 && reactionProgress < 1) {
          const direction = reactionKind === "correct" ? 1 : -1;
          tilt = Math.sin(reactionProgress * Math.PI * 2) * 2 * direction;
        }
        body.setAttribute("transform", `translate(300 470) rotate(${tilt.toFixed(3)}) scale(1 ${breath.toFixed(5)}) translate(-300 -470)`);
        const blinkTime = elapsed % 6100 - 5200;
        const openness = blinkTime >= 0 && blinkTime < 140
          ? 1 - Math.sin(blinkTime / 140 * Math.PI) * 0.94 : 1;
        eye.setAttribute("transform", `translate(0 181) scale(1 ${openness.toFixed(3)}) translate(0 -181)`);
      } };
unsubscribe = () => { frameCallbacks[frameCallbackKey] = null; };
    }

    /** Caches SVG screen geometry outside the animation loop. */
    function measure() { bounds = svg.getBoundingClientRect(); }

    /** Aims the pupil within the white eye using pointer coordinates in CSS pixels. */
    function follow(event: Event) {
      const pointer = event as PointerEvent;
      if (pointer.pointerType === "touch" || motion.matches) return;
      const centerX = bounds.left + bounds.width * 379.5 / 656;
      const centerY = bounds.top + bounds.height * 181 / 656;
      target = {
        x: Math.max(-6, Math.min(6, (pointer.clientX - centerX) / 28)),
        y: Math.max(-5, Math.min(5, (pointer.clientY - centerY) / 28)),
      };
    }

    /** Smoothly returns the gaze to the original pose. */
    function leave() { target = { x: 0, y: 0 }; }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(svg);
    const resize = new ResizeObserver(measure);
    resize.observe(svg);
    hero.addEventListener("pointermove", follow, { passive: true });
    hero.addEventListener("pointerleave", leave);
    window.addEventListener("scroll", measure, { passive: true });
    document.addEventListener("visibilitychange", syncPlayback);
    motion.addEventListener("change", syncPlayback);
    return () => {
      unsubscribe?.();
      observer.disconnect();
      resize.disconnect();
      hero.removeEventListener("pointermove", follow);
      hero.removeEventListener("pointerleave", leave);
      window.removeEventListener("scroll", measure);
      document.removeEventListener("visibilitychange", syncPlayback);
      motion.removeEventListener("change", syncPlayback);
    };
  });
</script>

<svg bind:this={svg} viewBox="0 0 656 656" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" data-toucan-mascot>
<path d="M336.749 465.5V501.5M336.749 501.5L373.749 511.414M336.749 501.5L310.624 508.5" stroke="#E5550D" stroke-width="19" stroke-linecap="round"/>
<path d="M298.124 465.5V501.5M298.124 501.5L335.124 511.414M298.124 501.5L272 508.5" stroke="#FF6E26" stroke-width="19" stroke-linecap="round"/>
<g bind:this={body} data-toucan-body>
<path d="M51.6477 512.132L206.5 398.75L217.5 414.25L79.9808 543.407C73.8513 549.163 64.5529 549.909 57.5842 545.203L52.2077 541.572C41.8808 534.598 41.5935 519.494 51.6477 512.132Z" fill="#1A1A1A"/>
<path d="M58.828 555.323L201.629 427.094L214.117 441.423L90.1325 583.623C84.6064 589.961 75.4283 591.629 68.0259 587.639L62.3147 584.561C51.3451 578.65 49.5562 563.649 58.828 555.323Z" fill="black"/>
<path d="M129.9 528.622L265.397 392.698L278.658 406.314L162.721 555.148C157.553 561.782 148.481 563.954 140.87 560.38L134.997 557.623C123.718 552.326 121.103 537.447 129.9 528.622Z" fill="#1A1A1A"/>
<path d="M272 226.25C272 174.25 303.5 119.25 357 119.25H422.5L415 164.75L390 198.25L435.5 296.75V307.25H272V226.25Z" fill="black"/>
<path d="M417.219 119C472.484 119 506.234 123.019 548 130.052L548 225H446.328L417.219 207.417L413 137.085L417.219 119Z" fill="#FF6E26"/>
<path d="M602.471 200.251C595.707 167.446 579.95 135.613 548 130V225H580.985C594.448 225 605.189 213.436 602.471 200.251Z" fill="#FF6E26"/>
<path d="M391.5 137.75L410.5 137.75L412 188.25L435.5 221.25C430.34 228.99 428.14 238.33 429.303 247.559L435.5 296.75H402.101C378.451 296.75 356.202 285.536 342.134 266.525C332.63 253.682 327.5 238.127 327.5 222.149V201.75C327.5 166.404 356.154 137.75 391.5 137.75Z" fill="#F0EEEE"/>
<g bind:this={eye} data-toucan-eye><rect x="358" y="154.25" width="43" height="54" rx="21.5" fill="white"/>
<g bind:this={pupil} data-toucan-pupil><rect x="370" y="166.25" width="23" height="33" rx="11.5" fill="black"/>
<ellipse cx="374" cy="172.75" rx="7" ry="6.5" fill="white"/></g>
</g>
<mask id={`${uid}-beak-base`} style="mask-type:alpha" maskUnits="userSpaceOnUse" x="413" y="119" width="190" height="106">
<path d="M417.219 119C472.484 119 506.234 123.019 548 130.052L548 225H446.328L417.219 207.417L413 137.085L417.219 119Z" fill="#FF6E26"/>
<path d="M602.471 200.251C595.707 167.446 579.95 135.613 548 130V225H580.985C594.448 225 605.189 213.436 602.471 200.251Z" fill="#FF6E26"/>
</mask>
<g mask={`url(#${uid}-beak-base)`}>
<path d="M482.485 166.623L416.5 180.25V102.75H548.5L613 194.25L533.831 169.249C517.221 164.004 499.544 163.1 482.485 166.623Z" fill="#FFC124"/>
</g>
<path d="M251 341.25L271 306.75L435.5 296.75C437 303.75 441.5 317.25 443 341.25C445.28 377.735 417.747 423.749 372.995 457.594C361.308 466.433 346.74 470.25 332.086 470.25H254.759C246.646 470.25 238.594 468.86 230.951 466.139L154 438.75L251 341.25Z" fill="black"/>
<circle cx="300" cy="359.75" r="63" fill="#252525"/>
<path d="M153.517 416.847L253.5 317.25L331 414.75L220.414 466.276C215.302 468.658 209.514 469.163 204.066 467.704L164.243 457.033C146.377 452.246 140.413 429.901 153.517 416.847Z" fill="#252525"/>
<path d="M418 180.116V119.25H406V185.248C406 195.494 410.07 205.32 417.315 212.565C425.117 220.367 435.699 224.75 446.732 224.75H463L442.171 216.187C427.547 210.175 418 195.928 418 180.116Z" fill="black"/>
<mask id={`${uid}-beak-tip`} style="mask-type:alpha" maskUnits="userSpaceOnUse" x="413" y="119" width="190" height="106">
<path d="M417.219 119C472.484 119 506.234 123.019 548 130.052L548 225H446.328L417.219 207.417L413 137.085L417.219 119Z" fill="#FF6E26"/>
<path d="M602.471 200.251C595.707 167.446 579.95 135.613 548 130V225H580.985C594.448 225 605.189 213.436 602.471 200.251Z" fill="#FF6E26"/>
</mask>
<g mask={`url(#${uid}-beak-tip)`}>
<path d="M529.359 207.387C511.487 202.599 500.882 184.229 505.67 166.358C510.459 148.487 528.828 137.882 546.699 142.67L715.253 187.834L697.913 252.551L529.359 207.387Z" fill="#252525"/>
</g>
</g>
</svg>

<style>
  svg { display: block; width: 100%; height: auto; overflow: visible; pointer-events: none; }
</style>
