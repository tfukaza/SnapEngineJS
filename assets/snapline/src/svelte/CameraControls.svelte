<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { useNodeGraph } from "./graph-context";
  import { GraphCameraController, type GraphCameraSnapshot } from "@snap-engine/snapline";
  import { cameraControlButtons, inactiveCameraState, type CameraControlAction, type CameraControlButton } from "../internal/camera-controls-presentation";
  let { controllerId = undefined, actions = ["zoomOut", "zoomIn"], id = undefined,
    className = "", style = "", label = "Camera controls", children = undefined,
  }: { controllerId?: string; actions?: readonly CameraControlAction[]; id?: string;
    className?: string; style?: string; label?: string; children?: Snippet<[CameraControlButton]>;
  } = $props();
  const graph = useNodeGraph();
  let active = $state.raw<GraphCameraController | null>(null);
  let controlState = $state.raw<GraphCameraSnapshot>(inactiveCameraState);
  const buttons = $derived(cameraControlButtons(actions, controlState));
  let mounted = $state(false);
  onMount(() => { mounted = true; return () => { mounted = false; }; });
  $effect(() => {
    if (!mounted) return;
    const targetId = controllerId;
    return untrack(() => graph.query.subscribe(GraphCameraController, () => {
      active = graph.query.get(GraphCameraController, targetId);
    }));
  });
  $effect(() => {
    controlState = inactiveCameraState;
    return active?.subscribeSnapshot(next => { controlState = next; });
  });
</script>

<div {id} class={className} {style} role="toolbar" aria-label={label} tabindex="-1"
  onpointerdowncapture={(event) => event.stopPropagation()}
  onwheelcapture={(event) => event.stopPropagation()}
  data-snapline-type="camera-controls" data-ready={controlState.ready}>
  {#each buttons as button (button.action)}
    <button type="button" aria-label={button.label} disabled={button.disabled}
      data-snapline-action={button.action}
      onclick={(event) => { void active?.[button.action]({ originalEvent: event }); }}>
      {#if children}{@render children(button)}{:else}{button.text}{/if}
    </button>
  {/each}
</div>
