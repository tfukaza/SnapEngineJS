<script lang="ts">
  import SeoHead from "$lib/components/SeoHead.svelte";
</script>

<SeoHead
  title="SnapZap | Zoom and pan anything"
  description="Zoom and pan anything with SnapZap, part of the SnapEngine ecosystem. The dedicated page and documentation are coming soon."
  path="/snapzap"
  noIndex
/>

<section class="snapzap-page" aria-labelledby="snapzap-title">
  <div class="placeholder">
    <p class="project-name">SnapZap</p>
    <h1 id="snapzap-title">Zoom and pan anything.</h1>
    <p class="status">Coming soon</p>
    <p class="description">
      SnapZap brings zoom and pan to the SnapEngine ecosystem.
      Its dedicated page and documentation are on the way.
    </p>
    <a class="documentation-link" href="/docs/snapzap/introduction">Documentation</a>
  </div>
</section>

<style>
  .snapzap-page {
    width: var(--content-width);
    margin: 78px auto 96px;
    color: #000;
    font-family: var(--font-body);
  }
  .placeholder {
    padding: clamp(24px, 5vw, 64px);
    border: 1px solid #bfbfbf;
  }
  .project-name {
    margin: 0 0 64px;
    font: 16px/1.4 var(--font-label);
  }
  h1 {
    max-width: 900px;
    margin: 0;
    color: #000;
    font: 500 clamp(44px, 7vw, 96px)/1 var(--font-body);
    letter-spacing: -0.055em;
    text-wrap: balance;
  }
  .status {
    margin: 40px 0 20px;
    font: 20px/1.4 var(--font-label);
  }
  .description {
    max-width: 480px;
    margin: 0;
    font-size: 17px;
    line-height: 1.6;
  }
  .documentation-link {
    display: inline-flex;
    min-height: 34px;
    align-items: center;
    justify-content: center;
    margin-top: 36px;
    padding: 0 32px;
    border: 1px solid #b8b8b8;
    background: #000;
    color: #fff;
    font: 12px/1.4 var(--font-label);
    text-decoration: none;
  }
  .documentation-link:focus-visible {
    outline: 2px solid #000;
    outline-offset: 4px;
  }
  @media (max-width: 768px) {
    .snapzap-page { margin-top: 32px; margin-bottom: 64px; }
    .project-name { margin-bottom: 48px; }
  }
</style>
