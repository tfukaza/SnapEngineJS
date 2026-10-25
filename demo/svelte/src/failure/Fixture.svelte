<script lang="ts">
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { Engine } from "@snap-engine/core/svelte";
import { Camera, Background } from "@snap-engine/snapzap/svelte";
  import {
    armFailure,
    armPendingStageFailure,
  } from "../../../shared/failure-fixture";
  import {
    ControlledGraph,
    Node,
    Connector,
  } from "@snap-engine/snapline/svelte";
  import { Container, Item } from "@snap-engine/snapsort/svelte";
  import Probe from "./Probe.svelte";
  let left = $state.raw<CoreEngine | null>(null);
  let version = $state(0);
  let generation = $state(0);
  let mounted = $state(true);
  let debug = $state(false);
  let pending = $state(false);
  const parameters = new URLSearchParams(location.search);
  const intrinsic = parameters.has("intrinsic");
  const boxSizing =
    parameters.get("boxSizing") === "border-box" ? "border-box" : "content-box";
</script>

<button
  id="block-stage"
  onclick={() =>
    armPendingStageFailure(left!, () => {
      pending = true;
    })}>Block stage</button
>
<output id="pending-stage">{pending ? "pending" : "idle"}</output>
<button id="fail-stage" onclick={() => armFailure(left!, "stage")}
  >Fail stage</button
>
<button id="fail-animation" onclick={() => armFailure(left!, "animation")}
  >Fail animation</button
>
<button id="fail-frame" onclick={() => armFailure(left!, "frame")}
  >Fail frame</button
>
<button id="fail-drag" onclick={() => armFailure(left!, "drag")}
  >Fail drag</button
>
<button
  id="rerender"
  onclick={() => {
    version++;
    debug = !debug;
  }}>Rerender {version}</button
>
<button
  id="replace"
  onclick={() => {
    left = null;
    generation++;
  }}>Replace</button
>
<button id="unmount" onclick={() => (mounted = false)}>Unmount</button>
<div style="display:flex;align-items:flex-start;gap:20px">
  {#if mounted}
    {#key generation}
      <Engine
        bind:engine={left}
        id="failed-canvas"
        {debug}
        style={`width:320px;height:${intrinsic ? "auto" : "240px"};padding:${intrinsic ? 20 : 0}px;border:${intrinsic ? "3px solid" : "none"};box-sizing:${boxSizing}`}
      >
        {#if intrinsic}
          <div data-testid="intrinsic-content" style="height:100px">
              <Probe />
            </div>
        {:else}
          <Camera
            ><Background /><Probe />
            <ControlledGraph
              initialGraph={{ lines: [] }}
              onLineChangeRequest={() => []}
            >
              <Node id="saved-node" x={170} y={90} width={100} height={60}
                >Node<Connector id="saved-connector" name="out" /></Node
              >
            </ControlledGraph>
            <Container itemId="list" style="position:absolute;top:170px"
              ><Item itemId="first">Sortable content</Item></Container
            >
          </Camera>
        {/if}
      </Engine>
    {/key}
  {/if}
  <Engine id="healthy-canvas" style="width:320px;height:240px">
    <Camera
      ><Background /><Probe />
      <ControlledGraph
        initialGraph={{ lines: [] }}
        onLineChangeRequest={() => []}
      >
        <Node id="saved-node" x={170} y={90} width={100} height={60}
          >Node<Connector id="saved-connector" name="out" /></Node
        >
      </ControlledGraph>
      <Container itemId="list" style="position:absolute;top:170px"
        ><Item itemId="first">Sortable content</Item></Container
      >
    </Camera>
  </Engine>
</div>
