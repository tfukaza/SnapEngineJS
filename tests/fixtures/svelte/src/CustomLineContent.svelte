<script lang="ts">
  import { onMount } from "svelte";
  let {
    bind,
    mounted,
    disposed,
  }: {
    bind: (element: HTMLSpanElement) => void;
    mounted: () => void;
    disposed: () => void;
  } = $props();
  let element: HTMLSpanElement;
  onMount(() => {
    bind(element);
    mounted();
    return disposed;
  });
</script>

<span bind:this={element} data-custom-line="true">Custom line</span>
