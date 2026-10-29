import { InteractionFixture } from "./InteractionFixture";
import { createStore, reconcile, unwrap } from "solid-js/store";
import { SortFixture } from "./SortFixture";
import {
  createEffect,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import {
  pointerPositionFromScreen,
  type Engine as CoreEngine,
} from "@snap-engine/core";
import { Engine } from "@snap-engine/core/solid";
import { Camera, Background } from "@snap-engine/snapzap/solid";
import { CameraControl } from "@snap-engine/snapzap";
import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/solid";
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
} from "@snap-engine/snapline/solid";
import {
  type LineRecord,
  GraphController,
  ConnectorState,
  applyLineRemove,
  applyLineConnect,
  NodeState,
  PlacementController,
} from "@snap-engine/snapline";

/** Counts retained custom child lifetimes independently of geometry painting. */
function CustomLineContent(props: {
  bind: (element: HTMLSpanElement) => void;
  mounted: () => void;
  disposed: () => void;
}) {
  onMount(props.mounted);
  onCleanup(props.disposed);
  return (
    <span ref={props.bind} data-custom-line="true">
      Custom line
    </span>
  );
}

/** Small consumer fixture for source compilation, hydration, and framework ownership. */
export function Fixture(props: { url: string }) {
  const parameters = new URL(props.url, "http://localhost").searchParams;
  if (parameters.get("suite") === "interaction")
    return <InteractionFixture url={props.url} />;
  if (parameters.get("suite") === "sort")
    return (
      <SortFixture
        mode={
          parameters.get("mode") === "swap"
            ? "swap"
            : parameters.get("mode") === "insertion"
              ? "insertion"
              : "euclidean"
        }
      />
    );
  const [connectorHidden, setConnectorHidden] = createSignal(false);
  const [connectorClicks, setConnectorClicks] = createSignal(0);
  const [connectorStatus, setConnectorStatus] = createSignal("");
  let checkedConnector: ConnectorState | undefined;
  const [mounts, setMounts] = createSignal(0);
  const [disposals, setDisposals] = createSignal(0);
  let customLine: HTMLSpanElement | undefined;
  const writeCustomLine = (
    geometry: import("@snap-engine/snapline").LineGeometrySnapshot,
  ) => {
    if (customLine)
      customLine.dataset.painted = `${geometry.start.x},${geometry.start.y}`;
  };
  const [visible, setVisible] = createSignal(true);
  const [tree, setTree] = createStore(
    createSortTree(createSortEntries(["a", "b", "c"], (value) => value)),
  );
  const [ghostRevision, setGhostRevision] = createSignal(0);
  const [locked, setLocked] = createSignal(false);
  const [version, setVersion] = createSignal(0);
  const [dragCount, setDragCount] = createSignal(0);
  const [lineVisible, setLineVisible] = createSignal(true);
  const [gestureState, setGestureState] = createStore({
    lines: [] as readonly LineRecord[],
  });
  /** Preserves keyed line owners when callbacks replace immutable snapshots. */
  function setGestureLines(
    change: (lines: readonly LineRecord[]) => readonly LineRecord[],
  ) {
    setGestureState(
      "lines",
      reconcile(change(unwrap(gestureState.lines)), { key: "id" }),
    );
  }
  const [hydrated, setHydrated] = createSignal(false);
  const [dragStatus, setDragStatus] = createSignal("idle");
  const [insertion, setInsertion] = createSignal("");
  const [immediate, setImmediate] = createSignal("");
  let engine!: CoreEngine;
  let container!: ContainerObject;
  const [currentContainer, setContainer] = createSignal<ContainerObject>();
  const apply = (event: SortChange) =>
    setTree(reconcile(applySortChange(unwrap(tree), event), { key: "itemId" }));
  onMount(() => {
    setHydrated(true);
  });
  createEffect(() => {
    const root = currentContainer();
    if (!root || !hydrated()) return;
    const keyboard = new KeyboardDragController(root);
    onCleanup(() => keyboard.destroy());
  });
  return (
    <>
      <button
        id="add"
        onClick={() => {
          setTree((current) => ({
            entries: [...current.entries, createSortEntry("d", "d")],
          }));
          const added = container.itemOrderedList.find(
            (item) => item.itemId === "d",
          );
          setInsertion(`${added?.hydrated}:${added?.element?.isConnected}`);
        }}
      >
        Add
      </button>
      <output id="insertion">{insertion()}</output>
      <button
        id="check-connector"
        onClick={() => {
          const connector = engine.query
            .all(ConnectorState)
            .find((value) => value.connectorId === "custom-port");
          setConnectorStatus(
            `${connector?.hydrated}:${!checkedConnector || connector === checkedConnector}`,
          );
          checkedConnector = connector;
        }}
      >
        Check connector
      </button>
      <output id="connector-status">{connectorStatus()}</output>
      <output id="connector-clicks">{connectorClicks()}</output>
      <button
        id="connector-toggle"
        onClick={() => setConnectorHidden((value) => !value)}
      >
        Toggle connector
      </button>
      <button
        id="ghost-refresh"
        onClick={() => setGhostRevision((value) => value + 1)}
      >
        Refresh ghost
      </button>
      <button id="activate" onClick={() => engine.hydrate()}>
        Activate
      </button>
      <button id="toggle" onClick={() => setVisible((value) => !value)}>
        Toggle
      </button>
      <button id="lock" onClick={() => setLocked((value) => !value)}>
        Lock
      </button>
      <button id="version" onClick={() => setVersion((value) => value + 1)}>
        Update
      </button>
      <button id="line" onClick={() => setLineVisible((value) => !value)}>
        Line
      </button>
      <button
        id="move"
        onClick={() => {
          container.moveItem("a", container, 3);
          setImmediate(
            Array.from(
              container.element!.querySelectorAll("[data-snapsort-item-id]"),
              (element) => element.getAttribute("data-snapsort-item-id"),
            ).join(","),
          );
        }}
      >
        Move
      </button>
      <button
        id="place"
        onClick={() =>
          engine.query
            .get(PlacementController)
            ?.begin({ label: "New" }, { width: 90, height: 50 })
        }
      >
        Place
      </button>
      <output id="drag-status">{dragStatus()}</output>
      <output id="hydrated">{String(hydrated())}</output>
      <output id="custom-mounts">{mounts()}</output>
      <output id="custom-disposals">{disposals()}</output>
      <output id="order">
        {tree.entries
          .filter((entry) => !entry.isGhost)
          .map((entry) => entry.itemId)
          .join(",")}
      </output>
      <output id="immediate">{immediate()}</output>
      <output id="drag-count">{dragCount()}</output>
      <Show when={visible()}>
        <Engine
          ref={(value) => {
            engine = value;
            if (typeof window !== "undefined")
              Object.assign(window, { fixtureEngine: engine });
          }}
          autoHydrate={parameters.get("manual") !== "true"}
          ssr={parameters.get("client") !== "true"}
          style={{ height: "650px", width: "1000px", overflow: "hidden" }}
        >
          <Background />
          <Camera
            panLock={locked()}
            cameraConfig={{
              initialOrigin: "top-left",
              zoomBounds: { min: 0.2, max: 3 },
            }}
          >
            <Container
              itemId="root"
              ref={(value) => {
                container = value;
                setContainer(value);
              }}
              config={{
                callbacks: {
                  onItemMove: apply,
                  onItemSwap: apply,
                  onItemRemove: apply,
                  onGhostChange: apply,
                  onDragStart: () => {
                    setDragStatus("active");
                  },
                  onDropTargetChange: (event) =>
                    setDragStatus(`target:${event.current?.index}`),
                },
              }}
              style={{
                position: "absolute",
                left: "20px",
                top: "20px",
                width: "160px",
              }}
            >
              <For each={tree.entries}>
                {(entry) =>
                  entry.isGhost ? (
                    <Ghost
                      ghost={(() => {
                        void ghostRevision();
                        return { ...entry.ghost };
                      })()}
                    />
                  ) : (
                    <Item
                      itemId={entry.itemId}
                      style={{
                        width: "150px",
                        height: "50px",
                        background: "#ddeeff",
                        border: "1px solid black",
                      }}
                    >
                      <Handle
                        tabIndex={0}
                        role="button"
                        aria-label={`Move ${entry.itemId}`}
                      >
                        {entry.value}
                      </Handle>
                    </Item>
                  )
                }
              </For>
            </Container>
            <NodeGraph
              style={{ "pointer-events": "none" }}
              callbacks={{
                createLineId: () => crypto.randomUUID(),
                onLineInsert: (event) =>
                  setGestureLines((lines) => [
                    ...lines,
                    {
                      id: event.lineId,
                      fromConnectorId: event.fromConnectorId,
                      toConnectorId: null,
                    },
                  ]),
                onLineRemove: (event) =>
                  setGestureLines((lines) => applyLineRemove(lines, event)),
                onLineConnect: (event) =>
                  setGestureLines((lines) => applyLineConnect(lines, event)),
              }}
            >
              <GraphCamera
                config={{
                  zoomStep: 0.1,
                  animation: false,
                  fitPadding: 20,
                  maxFitZoom: 1,
                }}
              />
              <CameraControls
                style={{
                  position: "absolute",
                  left: "800px",
                  top: "20px",
                  "pointer-events": "auto",
                }}
              />
              <Select />
              <Node
                id="n1"
                initialGeometry={{ x: 250, y: 180, width: 120, height: 90 }}
                callbacks={(() => {
                  const captured = version();
                  return {
                    onDrag: () => {
                      setDragCount(captured + 1);
                    },
                  };
                })()}
                style={{
                  "pointer-events": "auto",
                  background: "#def",
                  border: "1px solid black",
                }}
              >
                <Show when={parameters.get("custom") === "true"}>
                  <Connector
                    id="custom-port"
                    name="custom"
                    callbacks={{
                      onPointerDown: () => {
                        setConnectorClicks((count) => count + 1);
                      },
                    }}
                    children={(() => {
                      const revision = version();
                      const hidden = connectorHidden();
                      return (bind: { ref: (element: HTMLElement) => void }) =>
                        hidden ? null : (
                          <div
                            ref={bind.ref}
                            data-custom-connector={revision}
                            style={{
                              position: "absolute",
                              left: "40px",
                              top: "-20px",
                              width: "18px",
                              height: "18px",
                              background: "purple",
                            }}
                          />
                        );
                    })()}
                  />
                </Show>
                First{" "}
                <Connector
                  id="out"
                  name="out"
                  style={{
                    position: "absolute",
                    right: "-8px",
                    top: "30px",
                    width: "16px",
                    height: "16px",
                    background: "blue",
                  }}
                />
                <ResizeRegion
                  handle="se"
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 0,
                    width: "16px",
                    height: "16px",
                    background: "gray",
                  }}
                />
              </Node>
              <Node
                id="n2"
                initialGeometry={{ x: 500, y: 180, width: 120, height: 90 }}
                style={{ "pointer-events": "auto", background: "#fed" }}
              >
                Second
                <Connector
                  id="in"
                  name="in"
                  rules={{ maxOutgoing: 0 }}
                  style={{
                    position: "absolute",
                    left: "-8px",
                    top: "30px",
                    width: "16px",
                    height: "16px",
                    background: "red",
                  }}
                />
              </Node>
              <Show when={parameters.get("custom") === "true"}>
                <Line
                  id="custom"
                  fromConnectorId="out"
                  toConnectorId="in"
                  geometryWriter={writeCustomLine}
                >
                  <Show keyed when={version() + 1}>
                    {(revision) => (
                      <CustomLineContent
                        bind={(element) => {
                          customLine = element;
                        }}
                        mounted={() => {
                          void revision;
                          setMounts((count) => count + 1);
                        }}
                        disposed={() => {
                          setDisposals((count) => count + 1);
                        }}
                      />
                    )}
                  </Show>
                </Line>
              </Show>
              <Show when={lineVisible()}>
                <Line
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
                  pathStyle={{ stroke: "black", fill: "none" }}
                />
              </Show>
              <Group
                id="group"
                initialGeometry={{ x: 700, y: 350, width: 180, height: 140 }}
                style={{ border: "1px solid green" }}
              >
                <ResizeRegion handle="se" />
              </Group>
              <Minimap
                padding={8}
                theme={{
                  background: "#fff",
                  nodeFill: "#26e",
                  groupStroke: "#2a5",
                  viewportStroke: "#f43",
                  strokeWidth: 2,
                }}
                style={{
                  position: "absolute",
                  left: "750px",
                  top: "500px",
                  width: "200px",
                  height: "100px",
                }}
              />
              <Placement
                config={{
                  screenToWorld: (screen) =>
                    engine.camera
                      ? pointerPositionFromScreen(
                          engine.camera,
                          screen.x,
                          screen.y,
                        )
                      : null,
                  callbacks: {},
                }}
              >
                {(snapshot) => <span>{String(snapshot.payload)}</span>}
              </Placement>
              <For each={gestureState.lines}>
                {(line) => <Line {...line} />}
              </For>
            </NodeGraph>
          </Camera>
        </Engine>
      </Show>
    </>
  );
}
export { CameraControl, GraphController, NodeState };
