<script lang="ts">
  import { getContext, onMount } from "svelte";
  import type { Engine } from "@snap-engine/core";
  import { mountFailureProbe } from "../../../shared/failure-fixture";
  const engine = getContext<Engine>("engine");
  let element: HTMLButtonElement;
  let frames = $state(0);
  let pointers = $state(0);
  onMount(() =>
    mountFailureProbe(
      engine,
      element,
      () => {
        frames++;
      },
      () => {
        pointers++;
      },
    ),
  );
</script>

<button
  type="button"
  bind:this={element}
  data-testid="drag-target"
  style="position:relative;z-index:1;width:120px;height:80px;background:#ddd;touch-action:none"
>
  Drag here <output data-testid="frames">{frames}</output>
  <output data-testid="pointers">{pointers}</output>
</button>
