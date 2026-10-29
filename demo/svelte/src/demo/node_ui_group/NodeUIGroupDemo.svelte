<script lang="ts">
  import DemoGraph from "../node_ui_demo/DemoGraph.svelte";
  import { Engine } from "@snap-engine/core/svelte";
  import { Group, ResizeRegion } from "@snap-engine/snapline/svelte";
  import SimpleNode from "../node_ui_demo/SimpleNode.svelte";

  // The framework hands the member NodeState to these callbacks; a consumer
  // hangs any visual cue off them. Here we tag the member's element so the e2e
  // (and the eye) can see which nodes belong to the group.
  function onMembershipChange(event: {
    added: Array<{ element?: HTMLElement | null }>;
    removed: Array<{ element?: HTMLElement | null }>;
  }) {
    for (const node of event.added) {
      node.element?.setAttribute("data-member", "true");
    }
    for (const node of event.removed) {
      node.element?.removeAttribute("data-member");
    }
  }
</script>

<Engine id="node-ui-group-canvas">
<DemoGraph>

  <div id="node-ui-group">
    <div id="sl-background"></div>
    <Group id="nodeuigroupdemo-0" initialGeometry={{ x: 60, y: 60, width: 520, height: 460 }}
      title="Group A"


      groupCallbacks={{ onMembershipChange }}
    >
      <ResizeRegion handle="se" class="group-resize-region" />
    </Group>
    <SimpleNode title="Node A" x={100} y={110} />
    <SimpleNode title="Node C" x={100} y={300} />
    <SimpleNode title="Node B" x={640} y={120} />
  </div>
</DemoGraph>
</Engine>

<style>
  #node-ui-group {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  :global(.node) {
    pointer-events: auto;
  }
  /* The group box renders first in DOM (behind the later-painted nodes). */
  :global(.snapline-group) {
    background: rgb(120 160 255 / 12%);
    border: 1px solid rgb(120 160 255 / 60%);
    border-radius: 8px;
  }
  :global(.snapline-group-header) {
    padding: 6px 10px;
    background: rgb(120 160 255 / 25%);
    border-radius: 8px 8px 0 0;
    font: 600 13px sans-serif;
  }
  :global(.group-resize-region) {
    position: absolute;
    right: -7px;
    bottom: -7px;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    background: rgb(120 160 255 / 60%);
    border-radius: 0 0 8px 0;
  }
  :global([data-member="true"]) {
    outline: 3px solid #d33;
    outline-offset: 2px;
  }
  #sl-background {
    position: absolute;
    inset: 0;
    pointer-events: auto;
  }
</style>
