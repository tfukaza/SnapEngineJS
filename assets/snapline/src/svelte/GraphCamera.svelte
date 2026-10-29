<script lang="ts">
  import { useNodeGraph } from "./graph-context";
  const graph = useNodeGraph();
  import { onMount, untrack } from "svelte";
  import { useSnapEngine } from "@snap-engine/core/svelte";
  import { mountObject } from "@snap-engine/core/internal";
  import { CameraControl } from "@snap-engine/snapzap";
  import { GraphCameraController, type GraphCameraConfig } from "@snap-engine/snapline";

  let { config, cameraId = undefined }: { config: GraphCameraConfig; cameraId?: string } = $props();
  const engine = useSnapEngine();
  let active = $state.raw<GraphCameraController | null>(null);
  $effect(() => { const next = config; if (active) active.config = next; });

  let mounted = $state(false);
  onMount(() => { mounted = true; return () => { mounted = false; }; });
  $effect(() => {
    if (!mounted) return;
    const targetId = cameraId;
    let release: (() => void) | undefined;
    const stop = untrack(() => engine.query.subscribe(CameraControl, () => {
      const camera = engine.query.get(CameraControl, targetId);
      if (active?.cameraControl === camera && active.hydrated) return;
      release?.();
      active = null;
      if (!camera) return;
      const controller = new GraphCameraController(graph, camera, untrack(() => config));
      active = controller;
      release = mountObject(controller, graph, () => controller.hydrate(), true);
    }));
    return () => { stop(); release?.(); active = null; };
  });
</script>
