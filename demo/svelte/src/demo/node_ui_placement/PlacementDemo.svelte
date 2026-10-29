<script lang="ts">
  import { NodeGraph } from "@snap-engine/snapline/svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { pointerPositionFromScreen, type Engine as CoreEngine } from "@snap-engine/core";
  import { Node, Placement } from "@snap-engine/snapline/svelte";
  import { PlacementController, type PlacementConfig } from "@snap-engine/snapline";
  type Item = { label: string };
  let engine = $state<CoreEngine | null>(null);
  let ownerVisible = $state(true);
  let ready = $state(false);
  let active = $state(false);
  let reason = $state("");
  let nodes = $state<Array<{ id: string; x: number; y: number; label: string }>>([]);
  const config: PlacementConfig<Item> = {
    screenToWorld: screen => engine?.camera ? pointerPositionFromScreen(engine.camera, screen.x, screen.y) : null,
    callbacks: {
      canPlace: ({ screen }) => {
        const rect = engine?.containerElement?.getBoundingClientRect();
        return !!rect && screen.x >= rect.left && screen.x <= rect.right && screen.y >= rect.top && screen.y <= rect.bottom;
      },
      onCommit: ({ position, payload }) => { nodes = [...nodes, { id: crypto.randomUUID(), ...position, label: payload.label }]; },
      onCancel: event => { reason = event.reason; },
      onChange: snapshot => { active = snapshot.active; },
    },
  };
  $effect(() => {
    const current = engine;
    if (!current) return;
    let live = true;
    const stop = current.query.subscribe(PlacementController<Item>, objects => {
      ready = false;
      const controller = objects.length === 1 ? objects[0] : null;
      if (!controller) return;
      // Font layout can move the canvas without resizing it.
      // Publish readiness only after refreshing its viewport origin.
      void document.fonts.ready.then(() => {
        if (!live || current.query.get(PlacementController<Item>) !== controller) return;
        controller.schedule(() => {
          current.camera?.updateViewportBounds();
          controller.schedule(() => {
            if (live && current.query.get(PlacementController<Item>) === controller) ready = true;
          }, { stage: "WRITE_3", taskId: "placement-layout-ready" });
        }, { stage: "READ_1", taskId: "placement-layout-measure" });
      });
    });
    return () => { live = false; stop(); };
  });
</script>

<button onclick={() => { reason = ""; engine?.query.get(PlacementController<Item>)?.begin({ label: "Placed item" }, { width: 80, height: 40 }); }}>Place item</button>
<button onclick={() => { ownerVisible = !ownerVisible; }}>Toggle placement</button>
<button onclick={() => { nodes = nodes.slice(1); }}>Remove first node</button>
<output data-testid="placement-status" data-ready={ready} data-active={active} data-reason={reason}>{nodes.length}</output>
<Engine bind:engine id="placement-canvas" style="width:600px;height:400px;background:#eee;position:relative">
<NodeGraph>

  {#if ownerVisible}
    <Placement {config} cancelOnOutside={false}>
      {#snippet preview(snapshot)}<div style="width:80px;height:40px;background:#93c5fd">{snapshot.payload?.label}</div>{/snippet}
    </Placement>
  {/if}
  {#each nodes as node (node.id)}
    <Node initialGeometry={{ ...node, width: 80, height: 40 }} {...node}   elementProps={{ style: "background:#fff;border:1px solid #333" }}>{node.label}</Node>
  {/each}
</NodeGraph>
</Engine>
