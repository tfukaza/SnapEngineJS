<script lang="ts">
  let {
    text,
    characters,
    cursor = false,
    selected = false,
  }: {
    text: string;
    characters: number;
    cursor?: boolean;
    selected?: boolean;
  } = $props();

  const visibleText = $derived(text.slice(0, Math.max(0, characters)));
  const showSelection = $derived(selected && visibleText.length > 0);
</script>

<span class="header-text" aria-hidden="true">
  {#if showSelection}<span class="selection-marker opening">[</span>{/if}
  <span class="reserved-text">{text}</span>
  <span class="visible-text"
    >{visibleText}{#if cursor}<span class="cursor"></span>{/if}</span
  >
  {#if showSelection}<span class="selection-marker closing">]</span>{/if}
</span>

<style>
  .header-text {
    position: relative;
    display: inline-grid;
    vertical-align: baseline;
    white-space: pre;
    text-decoration: none;
  }

  :global(a:hover) > .header-text,
  :global(button:hover) > .header-text {
    background: #e8e8e8;
  }

  .reserved-text,
  .visible-text {
    grid-area: 1 / 1;
  }

  .reserved-text {
    visibility: hidden;
  }

  .visible-text {
    position: relative;
    justify-self: start;
    text-decoration: none;
  }

  .selection-marker {
    position: absolute;
    top: 0;
  }

  .opening {
    right: calc(100% + 0.12em);
  }
  .closing {
    left: calc(100% + 0.12em);
  }

  .cursor {
    position: absolute;
    top: 50%;
    left: 100%;
    width: 0.6em;
    height: 1em;
    background: currentColor;
    transform: translateY(-50%);
    animation: blink 700ms step-end infinite;
  }

  @keyframes blink {
    50% {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cursor {
      display: none;
    }
  }
</style>
