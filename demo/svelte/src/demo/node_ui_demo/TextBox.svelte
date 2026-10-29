<script lang="ts">
  const domainId = $props.id();
  import { Connector, Node } from "@snap-engine/snapline/svelte";

  import { onMount } from "svelte";

  let { text }: { text?: string | null } = $props();
  let input: HTMLInputElement | null = null;

  // Dataflow is application-owned now: SnapLine no longer propagates values
  // through connectors; the input edits local state only.
  onMount(() => {
    if (text) {
      input!.value = text;
    }
  });
</script>

<Node id={domainId} initialGeometry={{ x: 0, y: 0 }} className="node card">
  <div class="row-container">
    <input type="text" bind:this={input} />
    <Connector id={`${domainId}:text`} name="text" rules={{ maxIncoming: 0 }} />
  </div>
</Node>

<style lang="scss">

 input {
    grid-column: 1 / 3;
    width: 100px;
    margin-left: var(--size-12);
    height: var(--size-24);
 }

</style>
