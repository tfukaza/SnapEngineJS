<script lang="ts">
  import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/svelte";
  import type { SortTree } from "@snap-engine/snapsort";
  import Entries from "./Entries.svelte";
  let { tree }: { tree: SortTree<string> } = $props();
</script>

{#each tree.entries as entry (entry.itemId)}
  {#if entry.isGhost}<Ghost ghost={entry.ghost} />
  {:else if entry.childTree}<Container
      itemId={entry.itemId}
      data-list={entry.itemId}
      style="width:180px;min-height:230px;border:2px solid navy;padding:10px"
      ><Entries tree={entry.childTree} /></Container
    >
  {:else}<Item
      itemId={entry.itemId}
      style="width:150px;height:50px;background:#cef;margin:4px"
      ><Handle tabindex={0} style="width:100%;height:100%">{entry.value}</Handle
      ></Item
    >{/if}
{/each}
