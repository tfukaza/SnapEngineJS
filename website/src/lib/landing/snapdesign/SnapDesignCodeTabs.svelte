<script module lang="ts">
  export type SnapDesignCodeTab = {
    id: string;
    label: string;
    html: string;
  };
</script>

<script lang="ts">
  let {
    tabs,
    label = "Framework examples",
  }: {
    tabs: SnapDesignCodeTab[];
    label?: string;
  } = $props();

  let activeTabId = $state<string>();
  const selectedTabId = $derived(activeTabId ?? tabs[0]?.id ?? "");

  /** Selects a framework example and optionally moves keyboard focus to its tab. */
  function selectTab(tabId: string, focusTarget?: HTMLButtonElement) {
    activeTabId = tabId;
    focusTarget?.focus();
  }

  /** Supports arrow, Home, and End navigation within the framework tab list. */
  function handleKeydown(event: KeyboardEvent) {
    if (!(event.currentTarget instanceof HTMLElement)) return;

    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
    const currentIndex = buttons.indexOf(event.target as HTMLButtonElement);
    if (currentIndex < 0) return;

    let nextIndex: number | null = null;
    if (event.key === "ArrowRight")
      nextIndex = (currentIndex + 1) % buttons.length;
    if (event.key === "ArrowLeft")
      nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = buttons.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    const nextButton = buttons[nextIndex];
    selectTab(nextButton.dataset.tabId ?? "", nextButton);
  }
</script>

<div class="code-tabs">
  <div
    class="code-tabs-header"
    role="tablist"
    aria-label={label}
    tabindex="-1"
    onkeydown={handleKeydown}
  >
    {#each tabs as tab}
      <button
        type="button"
        role="tab"
        id={`snapdesign-${tab.id}-tab`}
        aria-selected={selectedTabId === tab.id}
        aria-controls={`snapdesign-${tab.id}-panel`}
        tabindex={selectedTabId === tab.id ? 0 : -1}
        data-tab-id={tab.id}
        onclick={() => selectTab(tab.id)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  {#each tabs as tab}
    <div
      class="code-tab-panel"
      id={`snapdesign-${tab.id}-panel`}
      role="tabpanel"
      aria-labelledby={`snapdesign-${tab.id}-tab`}
      hidden={selectedTabId !== tab.id}
    >
      {@html tab.html}
    </div>
  {/each}
</div>

<style lang="scss">
  .code-tabs {
    min-width: 0;
  }
  .code-tabs-header {
    display: flex;
    width: fit-content;
    max-width: 100%;
    overflow-x: auto;
    background: #000;
  }
  .code-tabs-header button {
    flex: 0 0 auto;
    min-width: 88px;
    padding: 8px 15px;
    border: 1px solid #000;
    background: #000;
    color: #fff;
    font-family: var(--font-label);
    font-size: 11px;
    line-height: 1;
    cursor: pointer;
    box-shadow: inset 0 0 0 0 var(--sheet-paper, #f6f6f6);
    transition: box-shadow 160ms ease;
  }
  .code-tabs-header button[aria-selected="true"] {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .code-tabs-header button:hover,
  .code-tabs-header button:focus-visible {
    box-shadow: inset 0 0 0 2px var(--sheet-paper, #f6f6f6);
  }
  .code-tabs-header button:active {
    box-shadow: inset 0 0 0 4px var(--sheet-paper, #f6f6f6);
  }
  .code-tabs-header button:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: -4px;
  }
  .code-tab-panel[hidden] {
    display: none;
  }
  .code-tab-panel {
    min-width: 0;
    border: 1px solid var(--sheet-rule, #999);
    background: #fff;
  }
  .code-tab-panel :global(pre.shiki.display) {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: #fff !important;
    box-shadow: none;
  }
  .code-tab-panel :global(pre.shiki.display::before),
  .code-tab-panel :global(pre.shiki.display::after) {
    display: none;
  }
  .code-tab-panel :global(code) {
    display: block;
    padding: var(--code-block-padding, 24px) 0;
    overflow-x: auto;
    background: transparent !important;
    font-family: var(--font-code);
    font-size: 10px;
    line-height: 1.65;
  }
  .code-tab-panel :global(.line::before) {
    content: attr(data-line);
    display: inline-block;
    width: 3ch;
    margin-right: 16px;
    padding: 0 12px;
    border-right: 1px solid #ddd;
    color: #000;
    text-align: right;
    user-select: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .code-tabs-header button {
      transition: none;
    }
  }
</style>
