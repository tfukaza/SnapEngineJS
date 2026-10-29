<script lang="ts">
  import InteractionFixture from "./InteractionFixture.svelte";
  import { onMount, flushSync, untrack } from "svelte";
  import {
    pointerPositionFromScreen,
    type Engine as CoreEngine,
  } from "@snap-engine/core";
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera, Background } from "@snap-engine/snapzap/svelte";
  import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/svelte";
  import {
    applySortChange,
    createSortEntries,
    createSortEntry,
    createSortTree,
    KeyboardDragController,
    type Container as ContainerObject,
    type SortChange,
  } from "@snap-engine/snapsort";
  import {
    NodeGraph,
    Node,
    Connector,
    Line,
    Group,
    ResizeRegion,
    Select,
    Placement,
    Minimap,
    GraphCamera,
    CameraControls,
  } from "@snap-engine/snapline/svelte";
  import {
    ConnectorState,
  applyLineRemove,
  applyLineConnect,
    PlacementController,
    type LineGeometrySnapshot,
  } from "@snap-engine/snapline";
  import SortFixture from "./SortFixture.svelte";
  import CustomLineContent from "./CustomLineContent.svelte";
  let { url }: { url: string } = $props();
  const parameters = untrack(
    () => new URL(url, "http://localhost").searchParams,
  );
  let visible = $state(true);
  let tree = $state.raw(
    createSortTree(createSortEntries(["a", "b", "c"], (value) => value)),
  );
  let ghostRevision = $state(0);
  let locked = $state(false);
  let version = $state(0);
  let dragCount = $state(0);
  let lineVisible = $state(true);
  let gestureLines = $state.raw<readonly { id: string; fromConnectorId: string; toConnectorId: string | null }[]>([]);
  let hydrated = $state(false);
  let dragStatus = $state("idle");
  let immediate = $state("");
  let insertion = $state("");
  let mounts = $state(0);
  let disposals = $state(0);
  let connectorHidden = $state(false);
  let connectorClicks = $state(0);
  let connectorStatus = $state("");
  let checkedConnector: ConnectorState | undefined;
  let engine = $state.raw<CoreEngine | null>(null);
  let container = $state.raw<ContainerObject | null>(null);
  let customLine = $state.raw<HTMLSpanElement | null>(null);
  const nodeCallbacks = $derived.by(() => {
    const captured = version;
    return {
      onDrag: () => {
        dragCount = captured + 1;
      },
    };
  });
  const writer = $derived.by(() => {
    const target = customLine;
    return (geometry: LineGeometrySnapshot) => {
      if (target)
        target.dataset.painted = `${geometry.start.x},${geometry.start.y}`;
    };
  });
  /** Applies semantic changes through Svelte-owned state. */
  function apply(event: SortChange) {
    tree = applySortChange(tree, event);
  }
  onMount(() => {
    hydrated = true;
  });
  $effect(() => {
    if (engine) Object.assign(window, { fixtureEngine: engine });
  });
  $effect(() => {
    if (!container) return;
    const keyboard = new KeyboardDragController(container);
    return () => keyboard.destroy();
  });
  /** Uses Svelte's native synchronous commit for the explicit Add command. */
  function add() {
    flushSync(() => {
      tree = { entries: [...tree.entries, createSortEntry("d", "d")] };
    });
    const item = container!.itemOrderedList.find((item) => item.itemId === "d");
    insertion = `${item?.hydrated}:${item?.element?.isConnected}`;
  }
  /** Removes the owner before resetting its output binding for remount. */
  function toggle() {
    flushSync(() => {
      visible = !visible;
    });
    if (!visible) {
      engine = null;
      container = null;
    }
  }
  /** Records synchronous DOM reconciliation after a programmatic move. */
  function move() {
    container!.moveItem("a", container!, 3);
    immediate = Array.from(
      container!.element!.querySelectorAll("[data-snapsort-item-id]"),
      (element) => element.getAttribute("data-snapsort-item-id"),
    ).join(",");
  }
  /** Inspects the public query after a custom input host changes. */
  function checkConnector() {
    const connector = engine!.query
      .all(ConnectorState)
      .find((value) => value.connectorId === "custom-port");
    connectorStatus = `${connector?.hydrated}:${!checkedConnector || connector === checkedConnector}`;
    checkedConnector = connector;
  }
</script>

{#if parameters.get("suite") === "interaction"}<InteractionFixture {url} />
{:else if parameters.get("suite") === "sort"}<SortFixture
    mode={parameters.get("mode") === "swap"
      ? "swap"
      : parameters.get("mode") === "insertion"
        ? "insertion"
        : "euclidean"}
  />
{:else}
  <button id="add" onclick={add}>Add</button><output id="insertion"
    >{insertion}</output
  ><button id="check-connector" onclick={checkConnector}>Check connector</button
  ><output id="connector-status">{connectorStatus}</output><output
    id="connector-clicks">{connectorClicks}</output
  >
  <button
    id="connector-toggle"
    onclick={() => (connectorHidden = !connectorHidden)}
    >Toggle connector</button
  >
  <button id="ghost-refresh" onclick={() => ghostRevision++}
    >Refresh ghost</button
  >
  <button id="activate" onclick={() => engine!.hydrate()}>Activate</button
  ><button id="toggle" onclick={toggle}>Toggle</button><button
    id="lock"
    onclick={() => (locked = !locked)}>Lock</button
  ><button id="version" onclick={() => version++}>Update</button><button
    id="line"
    onclick={() => (lineVisible = !lineVisible)}>Line</button
  ><button id="move" onclick={move}>Move</button><button
    id="place"
    onclick={() =>
      engine!.query
        .get(PlacementController)
        ?.begin({ label: "New" }, { width: 90, height: 50 })}>Place</button
  >
  <output id="drag-status">{dragStatus}</output><output id="hydrated"
    >{String(hydrated)}</output
  ><output id="custom-mounts">{mounts}</output><output id="custom-disposals"
    >{disposals}</output
  ><output id="order"
    >{tree.entries
      .filter((entry) => !entry.isGhost)
      .map((entry) => entry.itemId)
      .join(",")}</output
  ><output id="immediate">{immediate}</output><output id="drag-count"
    >{dragCount}</output
  >
  {#if visible}<Engine
      bind:engine
      autoHydrate={parameters.get("manual") !== "true"}
      ssr={parameters.get("client") !== "true"}
      style="height:650px;width:1000px;overflow:hidden"
    >
      <Background /><Camera
        panLock={locked}
        cameraConfig={{
          initialOrigin: "top-left",
          zoomBounds: { min: 0.2, max: 3 },
        }}
      >
        <Container
          itemId="root"
          bind:container
          config={{
            callbacks: {
              onItemMove: apply,
              onItemSwap: apply,
              onItemRemove: apply,
              onGhostChange: apply,
              onDragStart: () => {
                dragStatus = "active";
              },
              onDropTargetChange: (event) => {
                dragStatus = `target:${event.current?.index}`;
              },
            },
          }}
          style="position:absolute;left:20px;top:20px;width:160px"
        >
          {#each tree.entries as entry (entry.itemId)}{#if entry.isGhost}<Ghost
                ghost={(() => {
                  void ghostRevision;
                  return { ...entry.ghost };
                })()}
              />{:else}<Item
                itemId={entry.itemId}
                style="width:150px;height:50px;background:#ddeeff;border:1px solid black"
                ><Handle
                  tabindex={0}
                  role="button"
                  aria-label={`Move ${entry.itemId}`}>{entry.value}</Handle
                ></Item
              >{/if}{/each}
        </Container>
        <NodeGraph style="pointer-events:none" callbacks={{
          createLineId: () => crypto.randomUUID(),
                onLineInsert: event => { gestureLines = [...gestureLines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
          onLineRemove: event => { gestureLines = applyLineRemove(gestureLines, event); },
          onLineConnect: event => { gestureLines = applyLineConnect(gestureLines, event); },
        }}>
          <GraphCamera
            config={{
              zoomStep: 0.1,
              animation: false,
              fitPadding: 20,
              maxFitZoom: 1,
            }}
          /><CameraControls
            style="position:absolute;left:800px;top:20px;pointer-events:auto"
          /><Select />
          <Node
            id="n1"
            initialGeometry={{ x: 250, y: 180, width: 120, height: 90 }}
            callbacks={nodeCallbacks}
            elementProps={{
              style:
                "pointer-events:auto;background:#def;border:1px solid black",
            }}
          >
            {#if parameters.get("custom") === "true"}<Connector
                id="custom-port"
                name="custom"
                callbacks={{
                  onPointerDown: () => {
                    connectorClicks++;
                  },
                }}
                >{#snippet children(
                  bind,
                )}{#if !connectorHidden}{#key version}<div
                        use:bind
                        data-custom-connector={version}
                        style="position:absolute;left:40px;top:-20px;width:18px;height:18px;background:purple"
                      ></div>{/key}{/if}{/snippet}</Connector
              >{/if}
            First <Connector id="out" name="out"
              >{#snippet children(bind)}<div
                  use:bind
                  data-snapline-type="connector"
                  data-snapline-name="out"
                  style="position:absolute;right:-8px;top:30px;width:16px;height:16px;background:blue"
                ></div>{/snippet}</Connector
            >
            <ResizeRegion
              handle="se"
              style="position:absolute;right:0;bottom:0;width:16px;height:16px;background:gray"
            />
          </Node>
          <Node
            id="n2"
            initialGeometry={{ x: 500, y: 180, width: 120, height: 90 }}
            elementProps={{ style: "pointer-events:auto;background:#fed" }}
            >Second<Connector id="in" name="in" rules={{ maxOutgoing: 0 }}
              >{#snippet children(bind)}<div
                  use:bind
                  data-snapline-type="connector"
                  style="position:absolute;left:-8px;top:30px;width:16px;height:16px;background:red"
                ></div>{/snippet}</Connector
            ></Node
          >
          {#if parameters.get("custom") === "true"}<Line
              id="custom"
              fromConnectorId="out"
              toConnectorId="in"
              geometryWriter={writer}
              >{#key version}<CustomLineContent
                  bind={(element) => {
                    customLine = element;
                  }}
                  mounted={() => {
                    mounts++;
                  }}
                  disposed={() => {
                    disposals++;
                  }}
                />{/key}</Line
            >{/if}
          {#if lineVisible}<Line
              id="saved"
              fromConnectorId="out"
              toConnectorId="in"
              initialGeometry={{
                lineId: "saved",
                fromConnectorId: "out",
                toConnectorId: "in",
                start: { x: 370, y: 218 },
                end: { x: 500, y: 218 },
              }}
              pathStyle="stroke:black;fill:none"
            />{/if}
          <Group
            id="group"
            initialGeometry={{ x: 700, y: 350, width: 180, height: 140 }}
            ><ResizeRegion handle="se" /></Group
          >
          <Minimap
            padding={8}
            theme={{
              background: "#fff",
              nodeFill: "#26e",
              groupStroke: "#2a5",
              viewportStroke: "#f43",
              strokeWidth: 2,
            }}
            style="position:absolute;left:750px;top:500px;width:200px;height:100px"
          />
          <Placement
            config={{
              screenToWorld: (screen) =>
                engine?.camera
                  ? pointerPositionFromScreen(engine.camera, screen.x, screen.y)
                  : null,
              callbacks: {},
            }}
            >{#snippet preview(snapshot)}<span>{String(snapshot.payload)}</span
              >{/snippet}</Placement
          >
        {#each gestureLines as line (line.id)}<Line {...line} />{/each}
        </NodeGraph>
      </Camera>
    </Engine>{/if}
{/if}
