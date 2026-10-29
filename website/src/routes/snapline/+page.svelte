<script lang="ts">
  import SeoHead from "$lib/components/SeoHead.svelte";
  import SnapLineHero from "./components/SnapLineHero.svelte";
  import CalculatorDemo from "./components/CalculatorDemo.svelte";
  import DiagramDemo from "./components/DiagramDemo.svelte";
</script>

<SeoHead title="SnapLine | Node-based UI primitives" description="Build node editors, live calculations, and interactive diagrams with SnapLine. Try the connected interfaces yourself." path="/snapline" imageAlt="SnapLine node graph preview" noIndex />

<div class="snapline-page">
  <SnapLineHero />
  <div class="examples">
    <section class="example" aria-labelledby="calculator-title">
      <h2 id="calculator-title">Low Code, No Code</h2>
      <CalculatorDemo />
    </section>
    <section class="example" aria-labelledby="diagram-title">
      <h2 id="diagram-title">Diagram</h2>
      <DiagramDemo />
    </section>
  </div>
  <div class="page-note"><p>Your nodes, your logic, your interface.</p><a href="/docs/snapline/introduction">Explore SnapLine</a></div>
</div>

<style>
  :global(body:has(.snapline-page)) { background: #f6f6f6; }
  .snapline-page { width: min(1140px, calc(100% - 48px)); margin: 68px auto 0; color: #000; }
  .examples { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); margin-top: clamp(100px, 16vw, 240px); border: 1px solid #ccc; }
  .example { min-width: 0; width: 100%; margin: 0; }
  .example + .example { border-left: 1px solid #ccc; }
  h2 { display: flex; align-items: center; min-height: 96px; box-sizing: border-box; margin: 0; padding: 24px 36px; font: 400 clamp(23px, 2.6vw, 32px)/1.3 var(--font-label); letter-spacing: -0.04em; }
  .page-note { display: flex; justify-content: space-between; gap: 24px; padding: 36px 0 80px; font: 13px/1.5 var(--font-body); color: #777; }
  .page-note p { margin: 0; }
  .page-note a { color: #111; text-decoration: underline; text-underline-offset: 4px; }
  @media (max-width: 800px) {
    .snapline-page { width: calc(100% - 32px); margin-top: 32px; }
    .examples { grid-template-columns: 1fr; }
    .example + .example { border-left: 0; border-top: 1px solid #ccc; }
    h2 { padding: 24px; min-height: 86px; }
  }
  @media (max-width: 480px) { .page-note { flex-direction: column; gap: 12px; } }
</style>
