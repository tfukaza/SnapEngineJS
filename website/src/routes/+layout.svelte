<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { slide } from "svelte/transition";
  import HeaderText from "$lib/components/header/HeaderText.svelte";
  import { TypingAnimation } from "$lib/components/header/typing-animation.svelte";
  import { page } from "$app/state";
  import "../../../css/snapdesign.scss";
  import DebugLayoutToolbar from "$lib/components/DebugLayoutToolbar.svelte";
  import FrameworkSelect from "$lib/components/FrameworkSelect.svelte";
  import {
    projectNavigationEntries,
    topNavigationItemIsCurrent,
    type ProjectTopNavigationItem,
  } from "$lib/projectNavigation";
  import {
    docNavigationNodeContains,
    filterDocNavigation,
    flattenDocNavigation,
    type DocNavigation,
    type DocNavigationNode,
  } from "$lib/docsCatalog";
  import "$lib/fonts.css";
  import { debugLayoutFooterControl } from "$lib/stores/debugLayoutFooter";
  import {
    selectedFramework,
    initializeFrameworkPreference,
    setSelectedFramework,
    type Framework,
  } from "$lib/stores/frameworkState.svelte";

  let { children } = $props();

  const repositoryUrl = "https://github.com/tfukaza/SnapEngineJS";
  const assetProjects = projectNavigationEntries.filter(
    (project) => project.group === "asset",
  );
  const primaryNavigation: readonly (ProjectTopNavigationItem & {
    typing: TypingAnimation;
  })[] = [
    {
      label: "Design",
      href: "/snapdesign",
      activePathPrefixes: ["/snapdesign"],
      typing: new TypingAnimation(380, "Design".length),
    },
  ];
  const brandTyping = new TypingAnimation(0, "SnapEngineJS".length);
  const assetsTyping = new TypingAnimation(120, "Assets".length);
  const docsTyping = new TypingAnimation(260, "Docs".length);
  const treeTyping = new TypingAnimation();
  const docsTreeTyping = new TypingAnimation();
  const typingAnimations = [
    brandTyping,
    assetsTyping,
    docsTyping,
    ...primaryNavigation.map((item) => item.typing),
    treeTyping,
    docsTreeTyping,
  ];
  let treeOffset = 0;
  const assetTreeRows = [
    { prefix: "│", label: "", href: null },
    { prefix: "├── ", label: "SnapSort", href: "/snapsort" },
    { prefix: "│", label: "", href: null },
    { prefix: "├── ", label: "SnapLine", href: "/snapline" },
    { prefix: "│", label: "", href: null },
    { prefix: "└── ", label: "SnapZap", href: "/snapzap" },
  ].map((row) => {
    const offset = treeOffset;
    treeOffset += row.prefix.length + row.label.length + 1;
    return { ...row, offset };
  });
  const treeLength = treeOffset - 1;
  let docsTreeOffset = 0;
  const docsTreeRows = [
    { prefix: "│", label: "", href: null },
    { prefix: "├── ", label: "SnapEngine", href: "/docs/snapengine/learn", matchPrefix: "/docs/snapengine" },
    { prefix: "│", label: "", href: null },
    { prefix: "├── ", label: "SnapLine", href: "/docs/snapline/introduction", matchPrefix: "/docs/snapline" },
    { prefix: "│", label: "", href: null },
    { prefix: "├── ", label: "SnapSort", href: "/docs/snapsort/learn", matchPrefix: "/docs/snapsort" },
    { prefix: "│", label: "", href: null },
    { prefix: "└── ", label: "SnapZap", href: "/docs/snapzap/introduction", matchPrefix: "/docs/snapzap" },
  ].map((row) => {
    const offset = docsTreeOffset;
    docsTreeOffset += row.prefix.length + row.label.length + 1;
    return { ...row, offset };
  });
  const docsTreeLength = docsTreeOffset - 1;
  type HeaderTreeRow = {
    prefix: string;
    label: string;
    href: string | null;
    offset: number;
    matchPrefix?: string;
  };
  let headerMounted = $state(false);
  let desktopNavigation = $state(false);
  let reducedMotion = $state(false);
  let mobileNavOpen = $state(false);
  let assetsOpen = $state(false);
  let docsOpen = $state(false);
  const navigationVisible = $derived(desktopNavigation || mobileNavOpen);
  let treePresent = $state(false);
  let docsTreePresent = $state(false);
  let handledDocsRequest = false;

  // Render the zero-character frame before an outro freezes its children's props.
  $effect(() => {
    if (assetsOpen) treePresent = true;
    else if (treeTyping.characters === 0) treePresent = false;
  });

  $effect(() => {
    if (docsOpen) docsTreePresent = true;
    else if (docsTreeTyping.characters === 0) docsTreePresent = false;
  });

  $effect(() => {
    const requested = page.url.pathname === "/" && page.url.searchParams.has("docs");
    if (!requested) {
      handledDocsRequest = false;
    } else if (!handledDocsRequest) {
      handledDocsRequest = true;
      initializeFrameworkPreference(page.url.search);
      assetsOpen = false;
      docsOpen = true;
      mobileNavOpen = window.matchMedia("(max-width: 768px)").matches;
    }
  });

  onMount(() => {
    const desktop = window.matchMedia("(min-width: 769px)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    /** Synchronizes native viewport and motion preferences with the header's animation owners. */
    function syncPreferences() {
      desktopNavigation = desktop.matches;
      reducedMotion = motion.matches;
      for (const animation of typingAnimations)
        animation.immediate = motion.matches;
    }
    syncPreferences();
    headerMounted = true;
    desktop.addEventListener("change", syncPreferences);
    motion.addEventListener("change", syncPreferences);
    return () => {
      desktop.removeEventListener("change", syncPreferences);
      motion.removeEventListener("change", syncPreferences);
      for (const animation of typingAnimations) animation.dispose();
    };
  });

  $effect(() => {
    if (!headerMounted) return;
    const showNavigation = navigationVisible;
    const showTree = assetsOpen && showNavigation;
    const showDocsTree = docsOpen && showNavigation;
    untrack(() => {
      brandTyping.target = "SnapEngineJS".length;
      assetsTyping.target = showNavigation ? "Assets".length : 0;
      docsTyping.target = showNavigation ? "Docs".length : 0;
      for (const item of primaryNavigation)
        item.typing.target = showNavigation ? item.label.length : 0;
      treeTyping.target = showTree ? treeLength : 0;
      docsTreeTyping.target = showDocsTree ? docsTreeLength : 0;
    });
  });

  let assetsTrigger = $state<HTMLElement | null>(null);
  let docsTrigger = $state<HTMLElement | null>(null);
  let collapsedMobileDocGroups = $state<string[]>([]);
  let headerRoot = $state<HTMLElement | null>(null);
  let mobileNavTrigger = $state<HTMLButtonElement | null>(null);
  const currentPath = $derived(page.url.pathname);
  const mobileDocsNavigation = $derived(page.data.mobileDocsNavigation ?? null);
  const currentDocSlug = $derived(page.params.slug ?? "");
  const visibleMobileDocSections = $derived(
    mobileDocsNavigation
      ? filterDocNavigation(mobileDocsNavigation, $selectedFramework).sections
      : [],
  );

  /** Opens or closes the primary links and mobile documentation tree. */
  function toggleMobileNav() {
    mobileNavOpen = !mobileNavOpen;
    assetsOpen = false;
    docsOpen = false;
  }

  /** Dismisses header navigation after a link or outside interaction. */
  function closeNavigation() {
    mobileNavOpen = false;
    assetsOpen = false;
    docsOpen = false;
  }

  /** Reverses the asset disclosure from its current typing or erasing position. */
  function toggleAssets() {
    assetsOpen = !assetsOpen;
    docsOpen = false;
  }

  /** Reverses the documentation disclosure and closes the asset tree. */
  function toggleDocs() {
    docsOpen = !docsOpen;
    assetsOpen = false;
  }

  function mobileDocGroupChildrenId(slug: string): string {
    return `mobile-doc-group-${slug.replaceAll("/", "-")}`;
  }

  function toggleMobileDocGroup(slug: string) {
    collapsedMobileDocGroups = !collapsedMobileDocGroups.includes(slug)
      ? [...collapsedMobileDocGroups, slug]
      : collapsedMobileDocGroups.filter((entry) => entry !== slug);
  }

  function handleMobileFrameworkChange(framework: Framework) {
    if (!mobileDocsNavigation) return;

    const allEntries = flattenDocNavigation(mobileDocsNavigation);
    const currentEntry = allEntries.find(
      (entry) => entry.slug === currentDocSlug,
    );
    const equivalentEntry = currentEntry?.frameworkKey
      ? allEntries.find(
          (entry) =>
            entry.project === mobileDocsNavigation.project &&
            entry.section === currentEntry.section &&
            entry.framework === framework &&
            entry.frameworkKey === currentEntry.frameworkKey,
        )
      : null;

    setSelectedFramework(framework, !equivalentEntry);
    closeNavigation();

    if (equivalentEntry) {
      window.location.href = `/docs/${equivalentEntry.slug}?framework=${framework}`;
    }
  }

  function handleWindowPointerDown(event: PointerEvent) {
    if (
      headerRoot &&
      event.target instanceof Node &&
      headerRoot.contains(event.target)
    )
      return;
    closeNavigation();
  }

  /** Dismisses navigation on Escape and restores focus to its trigger. */
  function handleWindowKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    if (assetsOpen) {
      assetsOpen = false;
      assetsTrigger?.focus();
      return;
    }

    if (docsOpen) {
      docsOpen = false;
      docsTrigger?.focus();
      return;
    }

    const focusTarget = mobileNavOpen ? mobileNavTrigger : null;

    closeNavigation();
    focusTarget?.focus();
  }
</script>

{#snippet mobileDocTree(
  nodes: DocNavigationNode[],
  depth: number,
  listId: string | undefined,
  listHidden: boolean,
)}
  <ul id={listId} hidden={listHidden}>
    {#each nodes as node (node.entry.slug)}
      <li>
        {#if node.entry.kind === "group"}
          <button
            type="button"
            class="mobile-doc-group"
            style={`--mobile-doc-indent: calc(${depth} * var(--size-16))`}
            class:ancestor={docNavigationNodeContains(node, currentDocSlug)}
            aria-expanded={!collapsedMobileDocGroups.includes(node.entry.slug)}
            aria-controls={mobileDocGroupChildrenId(node.entry.slug)}
            onclick={() => toggleMobileDocGroup(node.entry.slug)}
          >
            <span>{node.entry.title}</span>
            <svg
              class="mobile-doc-chevron"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m3 4.5 3 3 3-3"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        {:else}
          <a
            href={`/docs/${node.entry.slug}`}
            style={`--mobile-doc-indent: calc(${depth} * var(--size-16))`}
            class:active={node.entry.slug === currentDocSlug}
            class:ancestor={node.entry.slug !== currentDocSlug &&
              docNavigationNodeContains(node, currentDocSlug)}
            aria-current={node.entry.slug === currentDocSlug
              ? "page"
              : undefined}
            onclick={closeNavigation}
          >
            {node.entry.title}
          </a>
        {/if}
        {#if node.children.length > 0}
          {@render mobileDocTree(
            node.children,
            depth + 1,
            node.entry.kind === "group"
              ? mobileDocGroupChildrenId(node.entry.slug)
              : undefined,
            node.entry.kind === "group" &&
              collapsedMobileDocGroups.includes(node.entry.slug),
          )}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet headerTree(rows: readonly HeaderTreeRow[], typing: TypingAnimation)}
  {#each rows as row}
    {@const rowCharacters = typing.characters - row.offset}
    <li aria-hidden={!row.href}>
      <span class="tree-branch">
        <HeaderText
          text={row.prefix}
          characters={Math.min(rowCharacters, row.prefix.length)}
          cursor={typing.active && rowCharacters >= 0 && rowCharacters < row.prefix.length}
        />
      </span>
      {#if row.href}
        {@const prefix = row.matchPrefix ?? row.href}
        {@const selected = currentPath === prefix || currentPath.startsWith(`${prefix}/`)}
        <a
          href={row.href}
          aria-label={row.label}
          aria-current={selected ? "page" : undefined}
          onclick={closeNavigation}
        >
          <HeaderText
            text={row.label}
            characters={rowCharacters - row.prefix.length}
            cursor={typing.active && rowCharacters >= row.prefix.length &&
              rowCharacters <= row.prefix.length + row.label.length}
            {selected}
          />
        </a>
      {/if}
    </li>
  {/each}
{/snippet}

<svelte:window
  onpointerdown={handleWindowPointerDown}
  onkeydown={handleWindowKeyDown}
/>

<a class="skip-link button primary small" href="#main-content"
  >Skip to content</a
>

<header class="site-header" bind:this={headerRoot}>
  <nav class="nav-bar" aria-label="Primary navigation">
    <a
      class="wordmark"
      href="/"
      aria-label="SnapEngineJS"
      onclick={closeNavigation}
    >
      <HeaderText
        text="SnapEngineJS"
        characters={brandTyping.characters}
        cursor={brandTyping.active}
      />
    </a>

    <button
      bind:this={mobileNavTrigger}
      type="button"
      class="mobile-nav-trigger"
      aria-label="Toggle navigation"
      aria-expanded={mobileNavOpen}
      aria-controls="primary-nav-links"
      onclick={toggleMobileNav}
    >
      <span class="mobile-nav-icon" aria-hidden="true"
        >{mobileNavOpen ? "×" : "≡"}</span
      >
    </button>

    <div id="primary-nav-links" class="nav-right" class:is-open={mobileNavOpen}>
      <div class="asset-menu">
        <button
          type="button"
          class="nav-link assets-trigger"
          bind:this={assetsTrigger}
          aria-label="Assets"
          aria-expanded={assetsOpen}
          aria-controls="header-asset-tree"
          onclick={toggleAssets}
          ><HeaderText
            text="Assets"
            characters={assetsTyping.characters}
            cursor={assetsTyping.active}
          /></button
        >
        {#if treePresent}
          <ul
            id="header-asset-tree"
            class="asset-tree"
            inert={!assetsOpen}
            aria-hidden={!assetsOpen}
            transition:slide={{ duration: reducedMotion ? 0 : 220 }}
          >
            {@render headerTree(assetTreeRows, treeTyping)}
          </ul>
        {/if}
      </div>
      <div class="asset-menu">
        <button
          type="button"
          class="nav-link assets-trigger docs-trigger"
          bind:this={docsTrigger}
          aria-label="Docs"
          aria-expanded={docsOpen}
          aria-controls="header-docs-tree"
          onclick={toggleDocs}
        ><HeaderText
          text="Docs"
          characters={docsTyping.characters}
          cursor={docsTyping.active}
          selected={currentPath.startsWith("/docs/")}
        /></button>
        {#if docsTreePresent}
          <ul
            id="header-docs-tree"
            class="asset-tree"
            inert={!docsOpen}
            aria-hidden={!docsOpen}
            transition:slide={{ duration: reducedMotion ? 0 : 220 }}
          >
            {@render headerTree(docsTreeRows, docsTreeTyping)}
          </ul>
        {/if}
      </div>
      {#each primaryNavigation as item}
        {@const isCurrent = topNavigationItemIsCurrent(item, currentPath)}
        <a
          href={item.href}
          aria-label={item.label}
          class="nav-link"
          aria-current={isCurrent ? "page" : undefined}
          onclick={closeNavigation}
        >
          <HeaderText
            text={item.label}
            characters={item.typing.characters}
            cursor={item.typing.active}
            selected={isCurrent}
          />
        </a>
      {/each}
      {#if mobileDocsNavigation}
        <div
          class="mobile-doc-navigation"
          role="group"
          aria-label={`${mobileDocsNavigation.projectTitle} documentation`}
        >
          <p class="mobile-doc-project-title">
            {mobileDocsNavigation.projectTitle} docs
          </p>
          {#if mobileDocsNavigation.frameworks.length > 1}
            <FrameworkSelect
              id="mobile-header-doc-framework"
              value={$selectedFramework}
              onFrameworkChange={handleMobileFrameworkChange}
            />
          {/if}
          {#each visibleMobileDocSections as section}
            <div class="mobile-doc-section">
              {#if section.name}
                <p class="mobile-doc-section-title">{section.title}</p>
              {/if}
              {@render mobileDocTree(section.nodes, 0, undefined, false)}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </nav>
  <noscript>
    <nav class="no-script-navigation" aria-label="Navigation without JavaScript">
      {#each primaryNavigation as item}
        <a class="no-script-primary" href={item.href}>{item.label}</a>
      {/each}
      {#each assetTreeRows as row}
        {#if row.href}
          <a href={row.href}>{row.label}</a>
        {/if}
      {/each}
      {#each docsTreeRows as row}
        {#if row.href}
          <a href={row.href}>{row.label} documentation</a>
        {/if}
      {/each}
    </nav>
  </noscript>
</header>

<main id="main-content" class="page-content" class:docs-page={currentPath.startsWith("/docs")} tabindex="-1">
  {@render children()}
</main>

<footer>
  <div class="app-footer">
    <div class="footer-content">
      <div class="footer-brand">
        <span class="brand-name">SnapEngine</span>
        <span class="copyright">© {new Date().getFullYear()}</span>
      </div>
      <div class="footer-sections">
        <nav class="footer-column" aria-labelledby="footer-engine">
          <h2 id="footer-engine">Engine</h2>
          <a href="/">SnapEngine Core</a>
          <a href="/docs/snapengine/learn">Core documentation</a>
        </nav>
        <nav class="footer-column" aria-labelledby="footer-assets">
          <h2 id="footer-assets">Assets</h2>
          {#each assetProjects as entry}
            {#if entry.marketingHref}
              <a href={entry.marketingHref}>{entry.title}{entry.status === "coming-soon" ? " · Coming soon" : ""}</a>
            {:else}
              <span class="footer-link-disabled"
                >{entry.title} · Coming soon</span
              >
            {/if}
          {/each}
        </nav>
        <nav class="footer-column" aria-labelledby="footer-project">
          <h2 id="footer-project">Project</h2>
          <a href="/about">About</a>
          <a href="/docs">All documentation</a>
          <a href={repositoryUrl} target="_blank" rel="noopener noreferrer"
            >GitHub</a
          >
        </nav>
        {#if $debugLayoutFooterControl}
          <div class="footer-column footer-debug-column">
            <h2>Debug</h2>
            <DebugLayoutToolbar
              debugLayout={$debugLayoutFooterControl.debugLayout}
              onToggle={$debugLayoutFooterControl.onToggle}
            />
          </div>
        {/if}
      </div>
    </div>
  </div>
</footer>

<style lang="scss">
  .skip-link {
    position: fixed;
    z-index: 1000;
    top: var(--size-8);
    left: var(--size-8);
    transform: translateY(calc(-100% - var(--size-16)));

    &:focus {
      transform: translateY(0);
    }
  }

  .no-script-navigation {
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    width: var(--content-width);
    margin: 0 auto;
    padding-bottom: 16px;
    font-family: var(--font-label);
    font-size: 14px;

    a { color: #000; }
    .no-script-primary { display: none; }
  }

  :global(body:has(.no-script-navigation)) :is(.assets-trigger, .mobile-nav-trigger) {
    display: none;
  }

  @media (max-width: 768px) {
    .no-script-navigation .no-script-primary { display: inline; }
  }

  .page-content.docs-page {
    width: 100%;
    max-width: none;
    margin: 0;
    padding: 0;
    background: #f6f6f6;
  }

  .page-content:focus {
    outline: none;
  }

  .site-header {
    width: 100%;
    border-bottom: 1px solid #d7d7d7;
    background: #f6f6f6;
  }

  .nav-bar {
    position: relative;
    z-index: 30;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: start;
    gap: var(--size-32);
    width: var(--content-width);
    min-height: 64px;
    padding: 22px 0;
    margin: 0 auto;
    box-sizing: border-box;
  }

  .wordmark {
    justify-self: start;
    color: #000;
    font-family: var(--font-label);
    font-size: 20px;
    font-weight: 400;
    line-height: 1;
    text-decoration: none;
    white-space: nowrap;
  }

  .nav-right {
    grid-column: 2;
    grid-row: 1;
    display: flex;
    align-items: flex-start;
    gap: 48px;
  }

  .nav-link,
  .mobile-nav-trigger {
    color: #000;
    font-family: var(--font-label);
    font-size: 14px;
    font-weight: 400;
    line-height: 1.3;
  }

  .nav-link {
    text-decoration: none;
  }

  .asset-menu {
    width: max-content;
    flex: 0 0 auto;
    color: #000;
    font-family: var(--font-label);
    font-size: 14px;
    line-height: 1.3;
  }

  .assets-trigger {
    display: block;
    width: fit-content;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
    cursor: pointer;
  }

  .asset-tree {
    contain: inline-size;
    margin: 0 0 0 8px;
    padding: 0;
    list-style: none;
    font-family: var(--font-label);
    font-size: 14px;
    line-height: 1;
    letter-spacing: 0;

    li {
      display: flex;
      align-items: start;
    }

    a {
      display: block;
      flex: none;
      width: max-content;
      padding: 0;
      color: inherit;
      font: inherit;
      text-decoration: none;
      white-space: nowrap;

      &:focus-visible {
        outline: 1px solid #000;
        outline-offset: 8px;
      }
    }
  }

  .tree-branch {
    flex: none;
    font: inherit;
  }

  :is(.wordmark, .nav-link, .mobile-nav-trigger):focus-visible {
    outline: 1px solid #000;
    outline-offset: 8px;
  }

  .mobile-nav-trigger {
    display: none;
    gap: var(--size-8);
  }

  .mobile-nav-icon {
    font-family: var(--font-code);
    font-size: 1.25rem;
    line-height: 1;
  }

  .mobile-doc-navigation {
    display: none;
  }

  @media (max-width: 768px) {
    .nav-bar {
      grid-template-columns: 1fr auto;
      gap: var(--size-16);
      min-height: 56px;
      padding: 6px 0;
      align-items: center;
    }

    .mobile-nav-trigger {
      display: inline-flex;
      align-items: center;
      grid-column: 2;
      grid-row: 1;
      border: 0;
      background: transparent;
      cursor: pointer;
      justify-content: center;
      width: 44px;
      min-height: 44px;
      padding: var(--size-8);
    }

    .nav-right {
      position: absolute;
      grid-column: 1 / -1;
      top: calc(100% + var(--size-4));
      right: 0;
      left: 0;
      display: none;
      align-items: stretch;
      flex-direction: column;
      gap: var(--size-4);
      padding: var(--size-12);
      border: 1px solid #ccc;
      background: #f6f6f6;
      max-height: calc(100svh - 4.5rem);
      overflow-y: auto;
      box-sizing: border-box;

      &.is-open {
        display: flex;
      }
    }

    .nav-link {
      width: 100%;
      min-height: 44px;
      justify-content: space-between;
      padding: var(--size-8) var(--size-12);
      box-sizing: border-box;
    }

    .asset-menu {
      width: 100%;
      flex: 0 0 auto;
    }

    .assets-trigger {
      width: 100%;
      text-align: left;
    }

    .asset-tree {
      margin-left: 20px;
    }

    .wordmark {
      font-size: 18px;
    }

    .mobile-doc-navigation {
      display: block;
      margin-top: var(--size-8);
      padding: var(--size-20) var(--size-12) var(--size-8);
      border-top: 1px solid rgba(58, 42, 34, 0.1);
    }

    .mobile-doc-project-title {
      margin: 0 0 var(--size-20);
      color: var(--color-background-dark);
      font-family: var(--font-display);
      font-size: 1.05rem;
      font-weight: 600;
      line-height: 1.2;
    }

    .mobile-doc-section {
      margin-bottom: var(--size-20);

      &:last-child {
        margin-bottom: 0;
      }

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      li {
        margin: 0;
      }

      a,
      .mobile-doc-group {
        display: block;
        padding: var(--size-8) var(--size-12);
        padding-left: calc(var(--size-12) + var(--mobile-doc-indent, 0px));
        border-radius: var(--size-8);
        color: var(--color-text);
        font-size: 0.9rem;
        font-weight: 400;
        line-height: 1.3;
        text-decoration: none;

        &:hover,
        &:focus-visible {
          color: var(--color-action);
        }

        &.ancestor {
          color: var(--color-action);
          font-weight: 500;
        }
      }

      a.active {
        color: var(--color-action);
        font-weight: 600;
      }

      .mobile-doc-group {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--size-8);
        width: 100%;
        border: 0;
        background: transparent;
        font-family: inherit;
        text-align: left;
        cursor: pointer;
      }

      .mobile-doc-chevron {
        flex: 0 0 auto;
        transition: transform 0.15s ease;
      }

      .mobile-doc-group[aria-expanded="false"] .mobile-doc-chevron {
        transform: rotate(-90deg);
      }
    }

    .mobile-doc-section-title {
      margin: 0 0 var(--size-8);
      padding: 0 var(--size-12);
      color: var(--color-background-dark);
      font-family: var(--font-label);
      font-size: 0.86rem;
      font-weight: 400;
      line-height: 1.2;
    }
  }

  footer {
    width: 100%;
    border-top: 1px solid rgba(0, 0, 0, 0.06);
  }

  .app-footer {
    width: var(--content-width);
    margin: var(--size-96) auto var(--size-64);
    box-sizing: border-box;
  }

  .footer-content {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--size-32);
  }

  .footer-brand {
    display: flex;
    align-items: center;
    gap: var(--size-8);
    color: var(--color-text-subtle);
    font-family: var(--font-body);
    font-size: 0.875rem;
    line-height: 1.4;

    .brand-name {
      color: #3a2a22;
      font-family: var(--font-display);
      font-weight: 600;
    }
  }

  .footer-sections {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: var(--size-48) var(--size-80);
  }

  .footer-column {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--size-12);

    h2 {
      margin: 0 0 var(--size-4);
      color: var(--color-text);
      font-family: var(--font-label);
      font-size: 0.875rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      line-height: 1.4;
      text-transform: uppercase;
    }

    a,
    .footer-link-disabled {
      margin: 0;
      color: var(--color-text-subtle);
      font-size: 0.9rem;
      font-weight: 400;
      line-height: 1.4;
      text-decoration: none;
    }

    a:hover {
      color: var(--color-action);
    }

    .footer-link-disabled {
      cursor: default;
    }
  }

  @media (max-width: 720px) {
    .footer-sections {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--size-32);
    }
  }

  @media (max-width: 420px) {
    .footer-sections {
      grid-template-columns: 1fr;
    }
  }
</style>
