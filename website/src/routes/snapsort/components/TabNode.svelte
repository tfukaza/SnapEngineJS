<script lang="ts" module>
  export type TabValue = { id: string; label: string };
</script>

<script lang="ts">
  import { getContext } from "svelte";
  import { Container, Ghost, Handle } from "@snap-engine/snapsort/svelte";
  import { defaultAnimations, type ContainerCallbacks, type SortEntry } from "@snap-engine/snapsort";
  import TabNode from "./TabNode.svelte";

  let { entry, collapsed, selected, callbacks, ontoggle, onselect, parent = "root" }: {
    entry: Extract<SortEntry<TabValue>, { isGhost: false }>;
    collapsed: Set<string>;
    selected: string;
    callbacks: Pick<ContainerCallbacks, "getDropPriority" | "getItemHitbox">;
    ontoggle: (id: string) => void;
    onselect: (id: string) => void;
    parent?: string;
  } = $props();
  const motion = getContext<{ reduced: boolean }>("snapsort-motion");

  const open = $derived(!collapsed.has(entry.itemId));
  const hasChildren = $derived(entry.childTree?.entries.some((child) => !child.isGhost) ?? false);
</script>

<Container
  itemId={entry.itemId}
  className="sort-tab-node"
  locked={false}
  metadata={{ tabId: entry.itemId }}
  config={{
    mode: "insertion",
    direction: "column",
    animation: motion.reduced ? {} : defaultAnimations,
    callbacks,
  }}
  data-tab-id={entry.itemId}
  data-tab-parent={parent}
>
  <div class="sort-tab-row" class:active={selected === entry.itemId}>
    <button
      class="sort-tab-chevron"
      class:open
      disabled={!hasChildren}
      aria-label={`${open ? "Collapse" : "Expand"} ${entry.value.label}`}
      aria-expanded={hasChildren ? open : undefined}
      onpointerdown={(event) => event.stopPropagation()}
      onclick={() => ontoggle(entry.itemId)}
    ><span aria-hidden="true">›</span></button>
    <Handle className="sort-tab-handle">
      <button
        class="sort-tab-label"
        aria-pressed={selected === entry.itemId}
        onclick={() => onselect(entry.itemId)}
      >{entry.value.label}</button>
    </Handle>
  </div>
  {#if open && entry.childTree}
    {#each entry.childTree.entries as child (child.itemId)}
      {#if child.isGhost}
        <Ghost ghost={child.ghost} className="sort-ghost" insertionMarker={{ thickness: 2, startInset: 16, endInset: 0 }} />
      {:else}
        <TabNode entry={child} {collapsed} {selected} {callbacks} {ontoggle} {onselect} parent={entry.itemId} />
      {/if}
    {/each}
  {/if}
</Container>
