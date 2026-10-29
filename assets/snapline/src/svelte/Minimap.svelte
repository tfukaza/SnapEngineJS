<script lang="ts">
  import { useNodeGraph } from "./graph-context";
  const graph = useNodeGraph();
  import { onMount, untrack } from "svelte";
  import { mountObject } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  import { MinimapController, type MinimapTheme } from "../index";
  import { bindMinimapCanvas } from "../internal/minimap-canvas-binding";

  let { padding, theme, className = "", style = "", id = undefined }: {
    padding: number;
    theme: MinimapTheme;
    className?: string;
    style?: string;
    id?: string;
  } = $props();
  const parent = getRuntimeParent();
  const controller = untrack(() => new MinimapController(graph, { padding }));
  let canvas: HTMLCanvasElement;
  let binding: ReturnType<typeof bindMinimapCanvas> | undefined;
  $effect(() => { controller.padding = padding; });
  $effect(() => { const currentTheme = theme; if (binding) binding.theme = currentTheme; });

  onMount(() => mountObject(controller, parent, () => {
    controller.hydrate();
    binding = bindMinimapCanvas(controller, canvas, theme);
    return () => { binding?.dispose(); binding = undefined; };
  }, true, null));

</script>

<canvas bind:this={canvas} {id} class={className} {style}
  style:pointer-events="none" aria-hidden="true" data-snapline-type="minimap"></canvas>
