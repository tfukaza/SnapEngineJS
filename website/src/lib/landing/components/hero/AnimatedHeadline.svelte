<script lang="ts">
  import { flushSync, onMount, untrack } from "svelte";
  import { Engine, ElementObject } from "@snap-engine/core";
  import { AnimationObject } from "@snap-engine/core/animation";
  import PixelIcon from "./PixelIcon.svelte";
  import { assignIconSlots, createHeadlineLine, wordParts, type HeadlineLine, type HeadlineWord } from "./headline-content";

  let { words, selected, iconOrder, onlines, layoutFollowers = [] }: {
    words: readonly HeadlineWord[];
    selected: readonly boolean[];
    iconOrder: readonly number[];
    onlines: (lines: HeadlineLine[]) => void;
    layoutFollowers?: readonly HTMLElement[];
  } = $props();

  type LayoutTarget = { node: HTMLElement; object?: ElementObject };
  type TargetSnapshot = { rect: DOMRectReadOnly; opacity: number };
  type BaselineRule = { row: number; top: number; exiting: boolean };
  const layoutTiming = { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
  type ExitIcon = { icon: number; x: number; y: number; width: number; height: number };
  let heading: HTMLHeadingElement;
  let engine: Engine | undefined;
  let coordinator: ElementObject | undefined;
  let reducedMotion = false;
  let disposed = false;
  let stopPixels: (() => void) | undefined;
  let lastPixelTime = 0;
  const pixelTransitions = new Map<number, { progress: number; target: number }>();
  let pixelProgress = $state.raw<Record<number, number>>({});
  let exits = $state<ExitIcon[]>([]);
  let rules = $state<BaselineRule[]>([]);
  const assignments = $derived(assignIconSlots(words, iconOrder));
  const targets = new Map<string, LayoutTarget>();
  let pending: (() => void)[] = [];
  let shouldAnimate = false;

  /** Registers a framework-owned animation target with the headline's active Engine. */
  function activate(target: LayoutTarget) {
    if (!engine || !coordinator) return;
    const object = new ElementObject(engine, coordinator);
    object.transformMode = "none";
    object.element = target.node;
    object.hydrate();
    target.object = object;
  }

  /** Binds stable target identity without giving the Engine structural DOM ownership. */
  function bindTarget(node: HTMLElement, id: string) {
    const target: LayoutTarget = { node };
    targets.set(id, target);
    activate(target);
    return { destroy: () => {
      target.object?.destroy(false);
      target.node.style.removeProperty("transform");
      target.node.style.removeProperty("opacity");
      if (targets.get(id) === target) targets.delete(id);
    } };
  }

  $effect(() => {
    const followers = layoutFollowers;
    return untrack(() => {
      const bindings = followers.map((node, index) => bindTarget(node, `follower-${index}`));
      return () => { for (const binding of bindings) binding.destroy(); };
    });
  });

  /** Advances every icon on the Engine clock and releases the subscription when settled. */
  function advancePixels(timestamp: number) {
    const elapsed = Math.max(0, timestamp - lastPixelTime);
    lastPixelTime = timestamp;
    let moving = false;
    for (const [icon, transition] of pixelTransitions) {
      const direction = transition.target === 1 ? 1 : -1;
      const duration = direction === 1 ? 320 : 240;
      transition.progress = Math.max(0, Math.min(1, transition.progress + direction * elapsed / duration));
      if (transition.progress !== transition.target) moving = true;
      if (transition.progress === 0 && transition.target === 0) {
        pixelTransitions.delete(icon);
        exits = exits.filter((exit) => exit.icon !== icon);
      }
    }
    pixelProgress = Object.fromEntries([...pixelTransitions].map(([icon, transition]) => [icon, transition.progress]));
    if (!moving) {
      stopPixels?.();
      stopPixels = undefined;
    }
  }

  /** Retargets stable icon identities without restarting partially revealed pixels. */
  function syncPixels(animate: boolean) {
    const visible = new Set([...targets.values()].flatMap((glyph) => {
      const icon = glyph.node.dataset.icon;
      return icon === undefined ? [] : [Number(icon)];
    }));
    exits = exits.filter((exit) => !visible.has(exit.icon));
    for (const icon of visible) {
      const existing = pixelTransitions.get(icon);
      pixelTransitions.set(icon, { progress: existing?.progress ?? (animate ? 0 : 1), target: 1 });
    }
    for (const [icon, transition] of pixelTransitions) {
      if (!visible.has(icon)) transition.target = 0;
      if (reducedMotion) transition.progress = transition.target;
    }
    advancePixels(lastPixelTime);
    if ([...pixelTransitions.values()].some((transition) => transition.progress !== transition.target) && !stopPixels) {
      lastPixelTime = performance.now();
      const frameCallbacks = engine!.frameController.callbacks;
      const frameCallbackKey = Symbol("headline pixels");
      frameCallbacks[frameCallbackKey] = { callback: ({ timestamp }) => advancePixels(timestamp) };
      stopPixels = () => { frameCallbacks[frameCallbackKey] = null; };
    }
  }

  /** Queues a content mutation behind an Engine-owned visual-position snapshot. */
  export function change(commit: () => void) {
    if (!coordinator) { commit(); return; }
    pending.push(commit);
    requestLayout(true);
  }

  /** Coalesces layout work onto Snap Engine's read/write stages. */
  function requestLayout(animate = false) {
    if (!coordinator || disposed) return;
    shouldAnimate ||= animate;
    coordinator.schedule(() => {
      const first = new Map<string, TargetSnapshot>([...targets].map(([id, target]) => [id, {
        rect: target.node.getBoundingClientRect(),
        opacity: id.startsWith("rule-") ? Number(getComputedStyle(target.node).opacity) : 1,
      }]));
      const origin = heading.getBoundingClientRect();
      for (const exit of exits) {
        const node = heading.querySelector<HTMLElement>(`[data-exit-icon="${exit.icon}"]`);
        if (node) first.set(`icon-${exit.icon}`, { rect: node.getBoundingClientRect(), opacity: 1 });
      }
      const oldIcons = [...targets].filter(([, glyph]) => glyph.node.dataset.icon !== undefined).map(([id, glyph]) => ({
        id, icon: Number(glyph.node.dataset.icon), rect: first.get(id)!.rect,
      }));
      const animateChange = shouldAnimate && !reducedMotion;
      shouldAnimate = false;
      coordinator!.schedule(() => {
        for (const target of targets.values()) {
          target.object?.cancelAnimations();
          target.node.style.removeProperty("transform");
          target.node.style.removeProperty("opacity");
        }
        heading.style.removeProperty("font-size");
        const commits = pending;
        pending = [];
        flushSync(() => { for (const commit of commits) commit(); });
        if (animateChange) {
          exits = [...exits, ...oldIcons.filter((icon) => !targets.has(icon.id)).map(({ icon, rect }) => ({
            icon, x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height,
          }))];
        }
        syncPixels(animateChange);
        coordinator!.schedule(() => {
          const style = getComputedStyle(heading);
          const available = heading.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const widest = Math.max(1, ...[...heading.querySelectorAll<HTMLElement>(".headline-word")].map((word) => word.offsetWidth));
          if (widest > available) {
            const size = parseFloat(style.fontSize) * available / widest;
            coordinator!.schedule(() => {
              heading.style.fontSize = `${size}px`;
              coordinator!.schedule(() => finishLayout(first, animateChange, "WRITE_3"), { stage: "READ_3", taskId: "headline-fit-read" });
            }, { stage: "WRITE_2", taskId: "headline-fit-write" });
          } else finishLayout(first, animateChange, "WRITE_2");
        }, { stage: "READ_2", taskId: "headline-last" });
      }, { stage: "WRITE_1", taskId: "headline-commit" });
    }, { stage: "READ_1", taskId: "headline-first" });
  }

  /** Plays position and size changes from the last visible bounds without animating layout properties. */
  function playLayout(target: LayoutTarget, before: DOMRectReadOnly, after: DOMRectReadOnly) {
    if (!target.object || after.width <= 0 || after.height <= 0) return;
    const dx = before.left - after.left;
    const dy = before.top - after.top;
    const sizeChange = Math.abs(before.width - after.width) + Math.abs(before.height - after.height);
    if (Math.abs(dx) + Math.abs(dy) + sizeChange < 0.1) return;
    const transform = `translate(${dx}px, ${dy}px) scale(${before.width / after.width}, ${before.height / after.height})`;
    target.object.addAnimation(new AnimationObject(target.node, { transform: [transform, "none"] }, layoutTiming)).play();
  }

  /** Fades row membership changes while allowing a later transaction to retarget the same row. */
  function fadeRule(target: LayoutTarget, from: number, to: number, row: number) {
    target.object!.addAnimation(new AnimationObject(target.node, { opacity: [from, to] }, {
      ...layoutTiming,
      finish: () => {
        if (to === 0) rules = rules.filter((rule) => rule.row !== row || !rule.exiting);
      },
    }), { replaceExisting: false }).play();
  }

  /** Measures final layout before transforms, then publishes rows and plays owned FLIP effects. */
  function finishLayout(first: Map<string, TargetSnapshot>, animate: boolean, stage: "WRITE_2" | "WRITE_3") {
    const last = new Map([...targets].map(([id, target]) => [id, target.node.getBoundingClientRect()]));
    const origin = heading.getBoundingClientRect();
    const lines: HeadlineWord[][] = [];
    let previousTop = -Infinity;
    for (const word of words) {
      const node = heading.querySelector<HTMLElement>(`[data-word="${word.id}"]`)!;
      if (Math.abs(node.offsetTop - previousTop) > 1) lines.push([]);
      lines[lines.length - 1].push(word);
      previousTop = node.offsetTop;
    }
    const baselines = measureBaselines(lines);
    const nextRules: BaselineRule[] = baselines.map((top, row) => ({ row, top, exiting: false }));
    if (animate && !reducedMotion) {
      for (const rule of rules) {
        if (rule.row < baselines.length) continue;
        const before = first.get(`rule-${rule.row}`);
        if (before) nextRules.push({ row: rule.row, top: before.rect.top - origin.top, exiting: true });
      }
    }
    coordinator!.schedule(() => {
      flushSync(() => {
        rules = nextRules;
        onlines(lines.map(createHeadlineLine));
      });
      if (!animate || reducedMotion) return;
      for (const [id, target] of targets) {
        if (id.startsWith("rule-")) continue;
        const before = first.get(id);
        const after = last.get(id);
        if (before && after) playLayout(target, before.rect, after);
      }
      for (const rule of nextRules) {
        const id = `rule-${rule.row}`;
        const target = targets.get(id)!;
        const before = first.get(id);
        const after = new DOMRect(origin.left, origin.top + rule.top, origin.width, 1);
        if (before) playLayout(target, before.rect, after);
        if (rule.exiting || !before || before.opacity < 1) {
          fadeRule(target, before?.opacity ?? 0, rule.exiting ? 0 : 1, rule.row);
        }
      }
    }, { stage, taskId: "headline-play" });
  }

  /** Returns alphabetic baselines in heading-local CSS pixels, leaving descenders below the rules. */
  function measureBaselines(lines: readonly HeadlineWord[][]): number[] {
    const origin = heading.getBoundingClientRect().top;
    return lines.map((line) => {
      const baselines = line.map((word) => {
        const marker = heading.querySelector<HTMLElement>(`[data-word="${word.id}"] .baseline-marker`)!;
        return marker.getBoundingClientRect().top - origin;
      });
      return Math.max(...baselines);
    });
  }

  onMount(() => {
    engine = new Engine();
    engine.assignDom(heading);
    engine.hydrate();
    coordinator = new ElementObject(engine);
    coordinator.element = heading;
    coordinator.transformMode = "none";
    coordinator.hydrate();
    for (const target of targets.values()) activate(target);
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion = preference.matches;
    const onPreference = () => { reducedMotion = preference.matches; requestLayout(); };
    preference.addEventListener("change", onPreference);
    let width = heading.clientWidth;
    const observer = new ResizeObserver(() => {
      if (heading.clientWidth === width) return;
      width = heading.clientWidth;
      requestLayout();
    });
    observer.observe(heading);
    const onFonts = () => requestLayout();
    document.fonts.addEventListener("loadingdone", onFonts);
    void document.fonts.ready.then(() => { if (!disposed) requestLayout(); });
    requestLayout();
    return () => {
      disposed = true;
      observer.disconnect();
      preference.removeEventListener("change", onPreference);
      document.fonts.removeEventListener("loadingdone", onFonts);
      pending = [];
      stopPixels?.();
      pixelTransitions.clear();
      for (const target of targets.values()) target.object?.destroy(false);
      coordinator?.destroy(false);
      engine?.destroy();
    };
  });
</script>

<h1 bind:this={heading} aria-label={words.map((word) => word.text).join(" ")}>
  {#each words as word (word.id)}
    <span class="headline-word" data-word={word.id} aria-hidden="true">
      {#each wordParts(word, selected, assignments) as part (part.id)}
        <span class="glyph" class:icon={part.icon !== undefined} data-glyph={part.id} data-icon={part.icon} use:bindTarget={part.id}>
          {#if part.icon !== undefined}<PixelIcon icon={part.icon} progress={pixelProgress[part.icon] ?? 1} />{:else}{part.character}{#if part.id === `${word.id}-0`}<span class="baseline-marker"></span>{/if}{/if}
        </span>
      {/each}
    </span>
  {/each}
  {#each rules as rule (rule.row)}
    <span class="headline-rule" aria-hidden="true" style:top={`${rule.top}px`} use:bindTarget={`rule-${rule.row}`}></span>
  {/each}
  {#each exits as icon (icon.icon)}
    <span class="exiting-icon" aria-hidden="true" style:left={`${icon.x}px`} style:top={`${icon.y}px`} style:width={`${icon.width}px`} style:height={`${icon.height}px`} data-exit-icon={icon.icon}><PixelIcon icon={icon.icon} progress={pixelProgress[icon.icon] ?? 0} /></span>
  {/each}
</h1>

<style>
  h1 {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    column-gap: 0.18em;
    margin: 0;
    padding: 0 24px 0 46px;
    color: #000;
    font-family: var(--font-body);
    font-size: clamp(56px, 6.3vw, 88px);
    font-weight: 500;
    letter-spacing: -0.065em;
    line-height: 1.04;
  }
  .headline-word { display: inline-flex; align-items: center; white-space: nowrap; }
  .glyph { position: relative; z-index: 1; display: inline-block; transform-origin: top left; }
  .icon { width: 0.6em; height: 0.6em; margin-inline: 0.06em; flex: none; }
  .exiting-icon { position: absolute; z-index: 1; pointer-events: none; }
  .baseline-marker { display: inline-block; width: 0; height: 0; vertical-align: baseline; }
  .headline-rule { transform-origin: top left; position: absolute; z-index: 0; left: 0; right: 0; height: 1px; background: #ccc; pointer-events: none; }
  @media (max-width: 1100px) and (min-width: 761px) { h1 { font-size: 6.1vw; padding-left: 28px; } }
  @media (max-width: 760px) { h1 { font-size: clamp(46px, 10.8vw, 76px); padding-left: 24px; } }
</style>
