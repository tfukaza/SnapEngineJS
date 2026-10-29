<script lang="ts">
  import SortablePreview from "./hero/SortablePreview.svelte";
  import GraphPreview from "./hero/GraphPreview.svelte";
  import AnimatedHeadline from "./hero/AnimatedHeadline.svelte";
  import { assignIconSlots, headlineWords, initialHeadlineLines, initialIconOrder, type HeadlineLine } from "./hero/headline-content";

  let words = $state([...headlineWords]);
  let selected = $state(Array<boolean>(8).fill(false));
  let iconOrder = $state([...initialIconOrder]);
  let lines = $state<HeadlineLine[]>(initialHeadlineLines);
  let lineDragging = false;
  let headline: AnimatedHeadline;
  let documentationLink = $state<HTMLAnchorElement>();
  const layoutFollowers = $derived(documentationLink ? [documentationLink] : []);

  /** Updates measured line labels only when no drag owns their membership. */
  function updateLines(next: HeadlineLine[]) { if (!lineDragging) lines = next; }

  /** Moves the frozen visible-line ranges, preserving each word and its icon anchors. */
  function reorderLines(ids: string[]) {
    const wordIds = ids.flatMap((id) => lines.find((line) => line.id === id)!.words);
    headline.change(() => {
      const assignments = assignIconSlots(words, iconOrder);
      words = wordIds.map((id) => words.find((word) => word.id === id)!);
      iconOrder = words.flatMap((word) => word.slots.map((anchor) => assignments.get(anchor.slot)!));
    });
  }

  /** Moves icon identities between headline slots in the grid's committed reading order. */
  function reorderIcons(ids: string[]) {
    headline.change(() => { iconOrder = ids.map(Number); });
  }

  /** Toggles one stable icon inside the Engine's next layout transaction. */
  function toggleIcon(icon: number) {
    headline.change(() => { selected = selected.map((value, index) => index === icon ? !value : value); });
  }
</script>

<section id="landing" aria-label="SnapEngine interactive showcase">
  <div class="hero-grid">
    <div class="hero-copy">
      <span class="panel-label">SnapEngine</span>
      <AnimatedHeadline bind:this={headline} {words} {selected} {iconOrder} onlines={updateLines} {layoutFollowers} />
      <a bind:this={documentationLink} class="documentation-link" href="/docs/snapengine/learn">Documentation</a>
    </div>
    <div class="hero-demos">
      <div class="sort-demos">
        <SortablePreview mode="list" id="hero-sort-list" {lines} onreorder={reorderLines} ondragging={(value) => { lineDragging = value; }} />
        <SortablePreview mode="grid" id="hero-sort-grid" {selected} {iconOrder} ontoggle={toggleIcon} onreorder={reorderIcons} />
      </div>
      <div class="graph-demo"><GraphPreview /></div>
    </div>
  </div>
  <p class="hero-introduction">
    SnapEngine is a collection of code and components for agents to easily create interfaces with rich interaction
  </p>
</section>

<style>
  :global(body:has(#landing)) { background: #f6f6f6; }
  #landing {
    width: var(--content-width);
    margin: 78px auto 96px;
    color: #000;
    font-family: var(--font-body);
  }
  .hero-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    min-height: 800px;
    border: 1px solid #bfbfbf;
  }
  .hero-copy {
    position: relative;
    min-width: 0;
    padding-top: 202px;
    box-sizing: border-box;
  }
  .panel-label {
    position: absolute;
    top: 12px;
    left: 14px;
    color: #909090;
    font-size: 11px;
  }
  .documentation-link {
    transform-origin: top left;
    display: inline-flex;
    min-height: 34px;
    align-items: center;
    justify-content: center;
    padding: 0 32px;
    margin: 78px 0 0 46px;
    border: 1px solid #b8b8b8;
    background: #000;
    color: #fff;
    font-family: var(--font-label);
    font-size: 12px;
    text-decoration: none;
    box-shadow: inset 0 0 0 0 #f6f6f6;
    transition: box-shadow 160ms ease;
  }
  .documentation-link:hover { box-shadow: inset 0 0 0 2px #f6f6f6; }
  .documentation-link:active { box-shadow: inset 0 0 0 4px #f6f6f6; }
  .documentation-link:focus-visible { outline: 2px solid #000; outline-offset: 4px; }
  .hero-demos { display: grid; grid-template-rows: auto 1fr; gap: 10px; min-width: 0; }
  .sort-demos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-height: 0; container-type: inline-size; }
  .graph-demo { min-height: 0; }
  .hero-introduction {
    color: #000;
    max-width: 650px;
    margin: 190px auto 0;
    font-size: clamp(25px, 2.7vw, 36px);
    font-weight: 500;
    letter-spacing: -0.035em;
    line-height: 1.08;
    text-align: center;
    text-wrap: balance;
  }
  @media (max-width: 1100px) and (min-width: 761px) {
    .hero-grid { min-height: 700px; }
    .hero-copy { padding-top: 185px; }
    .documentation-link { margin-left: 28px; margin-top: 60px; }
  }
  @media (max-width: 760px) {
    #landing { margin-top: 32px; margin-bottom: 80px; }
    .hero-grid { grid-template-columns: 1fr; }
    .hero-copy { padding: 92px 0 64px; border-bottom: 1px solid #bfbfbf; }
    .documentation-link { margin: 40px 0 0 24px; }
    .hero-demos { grid-template-rows: auto 390px; }
    .hero-introduction { margin-top: 88px; max-width: 560px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .documentation-link { transition: none; }
  }
</style>
