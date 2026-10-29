
<script lang="ts">
	import "./doc.scss";
	import { page } from "$app/stores";
	import { onMount } from "svelte";
	import ArticleOutline from "$lib/components/docs/ArticleOutline.svelte";
	import { goto } from "$app/navigation";
	import SeoHead from "$lib/components/SeoHead.svelte";
	import {
		docNavigationNodeContains,
		entries,
		docProjects,
		findDocProject,
		getDocNavigation,
		getProjectEntries,
		type DocNavigationNode
	} from "$lib/docsCatalog";
	import {
		frameworkLabels,
		initializeFrameworkPreference,
		isFramework,
		selectedFramework,
		setSelectedFramework,
		type Framework
	} from "$lib/stores/frameworkState.svelte";
	let { data } = $props();

	const allEntries = entries();
	let collapsedDocGroups = $state<string[]>([]);
	let mobileTreeOpen = $state(false);

	const currentSlug = $derived($page.params.slug || "");
	const currentProject = $derived(currentSlug.split("/")[0] ?? "");
	const currentProjectConfig = $derived(findDocProject(currentProject));
	const currentProjectTitle = $derived(currentProjectConfig?.title ?? "SnapEngine");
	const showFrameworkSelect = $derived((currentProjectConfig?.frameworks.length ?? 0) > 1);
	const docDescription = $derived(
		currentProjectConfig?.description ?? "SnapEngine documentation."
	);
	const docTitle = $derived(
		data.metadata?.title
			? `${data.metadata.title} | ${currentProjectTitle} Docs`
			: `${currentProjectTitle} Docs`
	);
	const visibleDocNavigation = $derived(
		getDocNavigation(currentProject, $selectedFramework)
	);
	const currentProjectEntries = $derived(
		getProjectEntries(currentProject, $selectedFramework)
	);
	const currentIndex = $derived(
		currentProjectEntries.findIndex((entry) => entry.slug === currentSlug)
	);
	const prevEntry = $derived(currentIndex > 0 ? currentProjectEntries[currentIndex - 1] : null);
	const nextEntry = $derived(
		currentIndex >= 0 && currentIndex < currentProjectEntries.length - 1
			? currentProjectEntries[currentIndex + 1]
			: null
	);
	const articleHeadings = $derived(data.metadata?.headings ?? []);
	const breadcrumbs = $derived.by(() => {
		if (!data.docEntry) {
			return [{ name: "Docs", href: null, current: true }];
		}

		const project = findDocProject(data.docEntry.project);
		const projectHref = project?.href ?? `/docs/${data.docEntry.project}`;
		const projectSlug = projectHref.replace(/^\/docs\//, "");
		if (data.docEntry.slug === projectSlug) {
			return [
				{ name: "Docs", href: "/docs", current: false },
				{ name: project?.title ?? data.docEntry.projectTitle, href: null, current: true }
			];
		}

		return [
			{ name: "Docs", href: "/docs", current: false },
			{
				name: project?.title ?? data.docEntry.projectTitle,
				href: projectHref,
				current: false
			},
			{ name: data.docEntry.sectionTitle, href: null, current: false },
			...data.docAncestors.map((ancestor) => ({
				name: ancestor.title,
				href: ancestor.kind === "page" ? `/docs/${ancestor.slug}` : null,
				current: false
			})),
			{ name: data.docEntry.title, href: null, current: true }
		];
	});

	/** Returns the stable disclosure target for a navigation group. */
	function docGroupChildrenId(slug: string): string {
		return `desktop-doc-group-${slug.replaceAll("/", "-")}`;
	}

	/** Toggles a branch without changing the selected documentation page. */
	function toggleDocGroup(slug: string) {
		collapsedDocGroups = !collapsedDocGroups.includes(slug)
			? [...collapsedDocGroups, slug]
			: collapsedDocGroups.filter((entry) => entry !== slug);
	}

	/** Opens the equivalent framework page when one exists, preserving the preference otherwise. */
	function handleFrameworkChange(framework: Framework) {
		const currentEntry = allEntries.find((entry) => entry.slug === currentSlug);
		const equivalentEntry = currentEntry?.frameworkKey
			? allEntries.find(
					(entry) =>
						entry.project === currentProject &&
						entry.section === currentEntry.section &&
						entry.framework === framework &&
						entry.frameworkKey === currentEntry.frameworkKey
				)
			: null;

		setSelectedFramework(framework, !equivalentEntry);

		if (equivalentEntry) {
			window.location.href = `/docs/${equivalentEntry.slug}?framework=${framework}`;
		}
	}

	onMount(() => {
		initializeFrameworkPreference(window.location.search);

		const currentEntry = allEntries.find((entry) => entry.slug === currentSlug);
		const currentEntryFramework = currentEntry?.framework ?? null;
		if (isFramework(currentEntryFramework)) {
			setSelectedFramework(currentEntryFramework, false);
		}
	});
</script>

{#snippet desktopDocTree(nodes: DocNavigationNode[], depth: number, listId: string | undefined, listHidden: boolean)}
	<ul id={listId} class="doc-tree" class:nested={depth > 0} hidden={listHidden}>
		{#each nodes as node (node.entry.slug)}
			<li>
				{#if node.entry.kind === "group"}
					<button
						type="button"
						class="doc-navigation-group"
						class:ancestor={docNavigationNodeContains(node, currentSlug)}
						aria-expanded={!collapsedDocGroups.includes(node.entry.slug)}
						aria-controls={docGroupChildrenId(node.entry.slug)}
						onclick={() => toggleDocGroup(node.entry.slug)}
					>
						<span>{node.entry.title}</span>
						<svg
							class="doc-navigation-chevron"
							width="12"
							height="12"
							viewBox="0 0 12 12"
							fill="none"
							aria-hidden="true"
						>
							<path d="m3 4.5 3 3 3-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					</button>
				{:else}
					<a
						href={`/docs/${node.entry.slug}`}
						class:active={node.entry.slug === currentSlug}
						class:ancestor={node.entry.slug !== currentSlug &&
							docNavigationNodeContains(node, currentSlug)}
						aria-current={node.entry.slug === currentSlug ? "page" : undefined}
					>
						{node.entry.title}
					</a>
				{/if}
				{#if node.children.length > 0}
					{@render desktopDocTree(
						node.children,
						depth + 1,
						node.entry.kind === "group"
							? docGroupChildrenId(node.entry.slug)
							: undefined,
						node.entry.kind === "group" && collapsedDocGroups.includes(node.entry.slug)
					)}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<SeoHead
	title={docTitle}
	description={docDescription}
	path={`/docs/${currentSlug}`}
	imageAlt={`${currentProjectTitle} documentation preview`}
	noIndex={currentProject === 'snapline' || currentProject === 'snapzap' || data.docEntry?.hidden}
/>

<div class="doc-layout">
	<aside class="doc-sidebar">
		<div class="doc-sidebar-inner">
			<div class="doc-selectors">
				<select
					aria-label="Documentation library"
					value={currentProject}
					onchange={(event) => {
						const project = findDocProject(event.currentTarget.value);
						mobileTreeOpen = false;
						goto(project?.href ?? "/docs");
					}}
				>
					<option value="">Documentation</option>
					{#each docProjects as project}
						<option value={project.slug}>{project.slug === "snapengine" ? "SnapEngine" : project.title}</option>
					{/each}
				</select>
				{#if showFrameworkSelect}
					<select
						aria-label="Documentation framework"
						value={$selectedFramework}
						onchange={(event) => handleFrameworkChange(event.currentTarget.value as Framework)}
					>
						{#each currentProjectConfig?.frameworks ?? [] as framework}
							<option value={framework}>{frameworkLabels[framework]}</option>
						{/each}
					</select>
				{/if}
			</div>
			<button class="mobile-tree-toggle" aria-expanded={mobileTreeOpen} aria-controls="doc-page-tree" onclick={() => mobileTreeOpen = !mobileTreeOpen}>
				Browse pages <span aria-hidden="true">{mobileTreeOpen ? "−" : "+"}</span>
			</button>
			<nav id="doc-page-tree" class:mobile-open={mobileTreeOpen} aria-label="Documentation">
				{#each visibleDocNavigation?.sections ?? [] as section}
					<div class="sidebar-section">
						{#if section.name}<p class="section-title">{section.title}</p>{/if}
						{@render desktopDocTree(section.nodes, 0, undefined, false)}
					</div>
				{/each}
			</nav>
		</div>
	</aside>
	<div class="doc-content">
		{#if data.metadata?.title}
			<h1 class="doc-title">{data.metadata.title}</h1>
		{/if}
		<div class="doc-frame">
			<div class="doc-header">
				<nav class="doc-breadcrumb" aria-label="Breadcrumb">
					{#each breadcrumbs as crumb, i}
						{#if i > 0} <span class="breadcrumb-sep" aria-hidden="true">›</span> {/if}
						{#if crumb.href}
							<a href={crumb.href}>{crumb.name}</a>
						{:else}
							<span aria-current={crumb.current ? "page" : undefined}>{crumb.name}</span>
						{/if}
					{/each}
				</nav>
				<ArticleOutline headings={articleHeadings} variant="inline" />
			</div>
			<article class="doc-article" data-framework={$selectedFramework}>
				<data.component />
			</article>

			<nav class="doc-pagination" aria-label="Documentation pages">
				{#if prevEntry}
					<a href={prevEntry.slug ? `/docs/${prevEntry.slug}` : '/docs'} class="pagination-link prev">
						<span class="pagination-label">Previous</span>
						<span class="pagination-title">{prevEntry.title}</span>
					</a>
				{/if}
				{#if nextEntry}
					<a href={nextEntry.slug ? `/docs/${nextEntry.slug}` : '/docs'} class="pagination-link next">
						<span class="pagination-label">Next</span>
						<span class="pagination-title">{nextEntry.title}</span>
					</a>
				{/if}
			</nav>
		</div>
	</div>
	<aside class="doc-outline-rail" aria-label="Article navigation">
		<ArticleOutline headings={articleHeadings} variant="rail" />
	</aside>
</div>

<style lang="scss">
.doc-layout {
	--doc-rule: #999;
	--doc-guide: #cecece;
	--doc-reading-width: 750px;
	--doc-wide-width: calc(var(--doc-reading-width) + 200px);
	display: grid;
	grid-template-columns: 260px minmax(0, 1fr) 190px;
	align-items: stretch;
	min-height: calc(100vh - 88px);
	background: #f6f6f6;
	color: #161616;
}
.doc-sidebar {
	--doc-navigation-size: 13px;
	border-right: 0.5px solid var(--doc-guide);
	min-width: 0;
	font-family: var(--font-label);
	font-size: var(--doc-navigation-size);
	line-height: 1.45;
	nav {
		padding: 24px 22px 48px;
	}
	.sidebar-section + .sidebar-section {
		margin-top: 20px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	ul[hidden] {
		display: none;
	}
	.doc-tree {
		--tree-junction: calc(8px + var(--doc-navigation-size) * 1.45 / 2);
		padding-left: 24px;
	}
	.doc-tree.nested {
		padding-left: 20px;
	}
	li {
		position: relative;
	}
	.doc-tree > li::before,
	.doc-tree > li::after {
		content: "";
		position: absolute;
		left: -20px;
		pointer-events: none;
	}
	.doc-tree > li::before {
		top: 0;
		bottom: 0;
		border-left: 1px solid #111;
	}
	.doc-tree > li:last-child::before {
		bottom: auto;
		height: var(--tree-junction);
	}
	.doc-tree > li::after {
		top: var(--tree-junction);
		width: 14px;
		border-top: 1px solid #111;
	}
	a, .doc-navigation-group {
		display: block;
		padding: 8px 0;
		color: #333;
		font: inherit;
		text-align: left;
		font-family: var(--font-label);
		font-size: var(--doc-navigation-size);
		text-decoration: none;
		background: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	a:hover, .doc-navigation-group:hover {
		color: #000;
		text-decoration: underline;
		text-underline-offset: 4px;
	}
	a.active {
		color: #000;
		text-decoration: underline;
		text-underline-offset: 4px;
	}
	.doc-navigation-group {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		cursor: pointer;
	}
	.doc-navigation-chevron {
		flex-shrink: 0;
		margin-top: calc((1.45em - 12px) / 2);
	}
	.doc-navigation-group[aria-expanded="false"] .doc-navigation-chevron {
		transform: rotate(-90deg);
	}
}
.doc-sidebar-inner {
	position: sticky;
	top: 0;
	max-height: 100vh;
	overflow-y: auto;
	scrollbar-width: thin;
}
.doc-selectors select {
	appearance: auto;
	display: block;
	width: 100%;
	height: 48px;
	min-height: 48px;
	margin: 0;
	padding: 12px 30px 12px 22px;
	border: 0;
	border-bottom: 1px solid var(--doc-rule);
	border-radius: 0;
	box-shadow: none;
	background-color: transparent;
	color: #111;
	font-family: var(--font-label);
	font-size: 16px;
	cursor: pointer;
	&:focus {
		box-shadow: none;
		border-color: var(--doc-rule);
	}
}
.section-title {
	margin: 0 0 6px;
	color: #111;
	font: inherit;
}
.doc-content {
	min-width: 0;
	padding: clamp(80px, 10vw, 190px) clamp(28px, 4vw, 80px) 80px;
}
.doc-title, .doc-breadcrumb {
	width: min(100%, var(--doc-reading-width));
	margin-inline: auto;
	box-sizing: border-box;
}
.doc-title {
	position: relative;
	z-index: 2;
	margin-block: 0;
	text-box-trim: trim-end;
	text-box-edge: cap alphabetic;
	font-family: "Geist", sans-serif;
	font-size: clamp(48px, 5vw, 72px);
	font-weight: 500;
	color: #080808;
	letter-spacing: -0.065em;
	line-height: 1.05;
	overflow-wrap: anywhere;
}
.doc-frame {
	width: min(100%, var(--doc-wide-width));
	margin-inline: auto;
	position: relative;
	isolation: isolate;
	border-block: 1px solid var(--doc-rule);
	&::before, &::after {
		content: "";
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: -1;
		box-sizing: border-box;
		border-inline: 0.5px solid var(--doc-guide);
		pointer-events: none;
	}
	&::before {
		inset-inline: 0;
		z-index: 1;
	}
	&::after {
		width: min(100%, var(--doc-reading-width));
		left: 50%;
		transform: translateX(-50%);
	}
}
.doc-header {
	padding-bottom: 36px;
	border-bottom: 1px solid var(--doc-rule);
}
.doc-breadcrumb {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding: 12px 10px 0;
	color: #333;
	font-family: var(--font-label);
	font-size: 12px;
	line-height: 1.6;
	a {
		color: inherit;
		font: inherit;
		text-decoration: none;
	}
	a:hover {
		text-decoration: underline;
	}
}
.breadcrumb-sep {
	color: #777;
}
.doc-outline-rail {
	border-left: 0.5px solid var(--doc-guide);
	min-width: 0;
	padding: 40px 22px;
}
.doc-pagination {
	display: flex;
	width: 100%;
	gap: 0;
	margin: 5rem 0 0;
	padding: 0;
	border-top: 1px solid var(--doc-rule);
}
.pagination-link {
	display: flex;
	flex: 1;
	min-width: 0;
	min-height: 64px;
	flex-direction: column;
	justify-content: center;
	gap: 6px;
	padding: 12px 16px;
	box-sizing: border-box;
	border: 0;
	border-radius: 0;
	background: #000;
	color: #fff;
	font-family: var(--font-label);
	text-decoration: none;
	overflow-wrap: anywhere;
	box-shadow: inset 0 0 0 0 #f6f6f6;
	transition: box-shadow 160ms ease;
}
.pagination-link.next {
	text-align: right;
	align-items: flex-end;
}
.pagination-label {
	font-family: var(--font-label);
	font-size: 11px;
	color: inherit;
}
.pagination-title {
	font-family: var(--font-label);
	font-size: 13px;
	color: inherit;
	line-height: 1.45;
}
.pagination-link:hover,
.pagination-link:focus-visible {
	color: #fff;
	box-shadow: inset 0 0 0 2px #f6f6f6;
}
.pagination-link:active {
	box-shadow: inset 0 0 0 4px #f6f6f6;
}
.doc-layout .pagination-link:focus-visible {
	outline: 2px solid #000;
	outline-offset: 3px;
}
.pagination-link + .pagination-link {
	border-left: 1px solid var(--doc-rule);
}
.mobile-tree-toggle {
	display: none;
}
.doc-layout :is(a, button, select):focus-visible {
	outline: 2px solid #111;
	outline-offset: -2px;
}
@media (max-width: 1199px) {
	.doc-layout {
		grid-template-columns: 240px minmax(0, 1fr);
	}
	.doc-outline-rail {
		display: none;
	}
}
@media (max-width: 768px) {
	.doc-layout {
		display: block;
	}
	.doc-sidebar-inner {
		position: static;
		max-height: none;
	}
	.doc-sidebar {
		border-right: 0;
		border-bottom: 1px solid var(--doc-rule);
	}
	.doc-selectors {
		display: flex;
	}
	.doc-selectors select {
		flex: 1;
		min-width: 0;
	}
	.doc-selectors select + select {
		border-left: 0.5px solid var(--doc-guide);
	}
	.mobile-tree-toggle {
		display: flex;
		justify-content: space-between;
		width: 100%;
		padding: 14px 22px;
		border: 0;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		color: #111;
		font-family: var(--font-label);
		font-size: 13px;
		cursor: pointer;
	}
	.doc-sidebar nav {
		display: none;
		padding-block: 12px 28px;
	}
	.doc-sidebar nav.mobile-open {
		display: block;
	}
	.doc-content {
		padding: 56px 22px;
	}
	.doc-title {
		font-size: clamp(40px, 10vw, 64px);
	}
}
@media (prefers-reduced-motion: reduce) {
	.pagination-link {
		transition: none;
	}
}
</style>
