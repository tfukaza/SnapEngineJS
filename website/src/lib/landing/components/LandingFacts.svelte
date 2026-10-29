<script lang="ts">
  import FrameworkArt from "./FrameworkArt.svelte";
</script>

<section class="landing-facts" aria-label="SnapEngine at a glance">
  <div class="fact">
    <p class="value">0</p>
    <p class="label">dependency</p>
  </div>
  <div class="fact framework-fact">
    <FrameworkArt />
    <p class="label">Framework Agnostic</p>
  </div>
  <a class="fact" href="https://github.com/tfukaza/SnapEngineJS" aria-label="6 stars on GitHub">
    <p class="value">6</p>
    <p class="label">Stars</p>
  </a>
</section>

<style>
  .landing-facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0;
    width: var(--content-width);
    margin: 128px auto 96px;
    border: 1px solid #ccc;
    color: #000;
    font-family: var(--font-label);
  }
  .fact {
    display: flex;
    min-width: 0;
    min-height: 336px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 32px 16px;
    box-sizing: border-box;
    color: inherit;
    text-align: center;
    text-decoration: none;
  }
  .fact + .fact { border-left: 1px solid #ccc; }
  .value,
  .label {
    margin: 0;
    color: #000;
    font-family: var(--font-label);
  }
  .value { font-size: 76px; line-height: 1; }
  .label { font-size: clamp(18px, 2vw, 28px); line-height: 1.25; }
  .framework-fact { justify-content: center; gap: 20px; }
  .framework-fact .label { font-size: clamp(16px, 1.7vw, 24px); }
  a.fact:focus-visible { outline: 2px solid #000; outline-offset: -5px; }
  @media (max-width: 760px) {
    .landing-facts { margin-top: 80px; }
    .fact { min-height: 220px; padding-inline: 8px; }
    .value { font-size: 56px; }
    .label { font-size: 14px; }
    .framework-fact .label { font-size: 14px; }
  }
  @media (max-width: 480px) {
    .landing-facts { grid-template-columns: 1fr; }
    .fact { min-height: 220px; }
    .fact + .fact { border-left: 0; border-top: 1px solid #ccc; }
    .framework-fact { justify-content: center; padding: 32px 16px; }
    .label,
    .framework-fact .label { font-size: 22px; }
  }
</style>
