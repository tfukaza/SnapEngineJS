<script lang="ts">
  import { Connector } from "@snap-engine/snapline/svelte";
  import Circle from "$lib/components/Circle.svelte";
  import { defaultToggleMaterialSettings } from "$lib/components/materialSurface";

  let { id, name, x, y, layer, onactivate, input = false }: {
    id: string;
    name: string;
    x: number;
    y: number;
    layer: number;
    onactivate: () => void;
    input?: boolean;
  } = $props();

  const portMaterial = {
    ...defaultToggleMaterialSettings,
    shadowDistance: 2.5, shadowBlur: 3, rimWidth: 0.4, rimBlur: 0.25, specularIntensity: 0.45,
  };
  const coreMaterial = { ...portMaterial, shadowDistance: 0.5, shadowBlur: 0.75, rimWidth: 0.2 };
</script>

<Connector {id} {name} colliderRadius={10} edgePan={false} rules={input ? { maxOutgoing: 0, maxIncoming: 1, onFull: "replace-oldest" } : { maxIncoming: 0 }}>
  {#snippet children(bindConnector)}
    <span use:bindConnector class="port" data-port={id} aria-label={`${name} ${input ? "input" : "output"}`} style:left={`${x - 6}px`} style:top={`${y - 6}px`} style:z-index={layer} onpointerdowncapture={(event) => { if (event.button === 0) onactivate(); }}>
      <Circle size={12} material={portMaterial} className="port-shell" style="--circle-color:#000;--material-diffuse-dark:#000;--material-diffuse-light:#181818;--material-specular-color:#555;" />
      <span class="port-core"><Circle size={5} material={coreMaterial} style="--circle-color:#fff;" /></span>
    </span>
  {/snippet}
</Connector>

<style>
  .port { position: absolute; display: grid; place-items: center; width: 12px; height: 12px; cursor: crosshair; pointer-events: auto; touch-action: none; }
  .port :global(*) { pointer-events: none; }
  .port-core { position: absolute; inset: 0; display: grid; place-items: center; }
</style>
