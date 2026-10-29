<script lang="ts">
  import { Connector } from "@snap-engine/snapline/svelte";
  import type { ConnectorRules } from "@snap-engine/snapline";
  let {
    id,
    name,
    label = name,
    input = false,
    top = "50%",
    rules = {},
    inert = false,
  }: {
    id: string;
    name: string;
    label?: string;
    input?: boolean;
    top?: string;
    rules?: Partial<ConnectorRules>;
    inert?: boolean;
  } = $props();
</script>

<Connector
  {id}
  {name}
  colliderRadius={12}
  edgePan={false}
  rules={{
    ...(input
      ? { maxOutgoing: 0, maxIncoming: 1, onFull: "replace-oldest" }
      : { maxIncoming: 0 }),
    ...rules,
  }}
>
  {#snippet children(bindConnector)}
    <span use:bindConnector class="port" class:input class:inert style:top aria-label={`${label} ${input ? "input" : "output"}`} title={`${label} ${input ? "input" : "output"}`}></span>
  {/snippet}
</Connector>

<style>
  .port { position: absolute; top: 50%; right: -6px; width: 11px; height: 11px; transform: translateY(-50%); box-sizing: border-box; border: 3px solid #111; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px #0003; cursor: crosshair; touch-action: none; }
  .input { right: auto; left: -6px; }
  .inert { pointer-events: none; }
</style>
