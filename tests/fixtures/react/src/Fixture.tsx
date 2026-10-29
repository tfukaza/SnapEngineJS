import { InteractionFixture } from "./InteractionFixture";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  pointerPositionFromScreen,
  type Engine as CoreEngine,
} from "@snap-engine/core";
import { Engine } from "@snap-engine/core/react";
import { Camera, Background } from "@snap-engine/snapzap/react";
import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/react";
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
} from "@snap-engine/snapline/react";
import {
  ConnectorState,
  applyLineRemove,
  applyLineConnect,
  PlacementController,
  type LineGeometrySnapshot,
} from "@snap-engine/snapline";
import { SortFixture } from "./SortFixture";

/** Exposes actual mounted child lifetimes to shared retention assertions. */
function CustomLineContent({
  bind,
  mounted,
  disposed,
}: {
  bind: (element: HTMLSpanElement | null) => void;
  mounted(): void;
  disposed(): void;
}) {
  useEffect(() => {
    mounted();
    return disposed;
  }, [mounted, disposed]);
  return (
    <span ref={bind} data-custom-line="true">
      Custom line
    </span>
  );
}

/** Routes static fixture options without changing hook order. */
export function Fixture({ url }: { url: string }) {
  const parameters = new URL(url, "http://localhost").searchParams;
  if (parameters.get("suite") === "interaction")
    return <InteractionFixture url={url} />;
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
  return <Scene parameters={parameters} />;
}

/** Uses native React state, keyed elements, and refs for shared adapter contracts. */
function Scene({ parameters }: { parameters: URLSearchParams }) {
  const [visible, setVisible] = useState(true);
  const [tree, setTree] = useState(() =>
    createSortTree(createSortEntries(["a", "b", "c"], (value) => value)),
  );
  const [ghostRevision, setGhostRevision] = useState(0);
  const [locked, setLocked] = useState(false);
  const [version, setVersion] = useState(0);
  const [dragCount, setDragCount] = useState(0);
  const [lineVisible, setLineVisible] = useState(true);
  const [gestureLines, setGestureLines] = useState<
    readonly {
      id: string;
      fromConnectorId: string;
      toConnectorId: string | null;
    }[]
  >([]);
  const [hydrated, setHydrated] = useState(false);
  const [dragStatus, setDragStatus] = useState("idle");
  const [immediate, setImmediate] = useState("");
  const [insertion, setInsertion] = useState("");
  const [mounts, setMounts] = useState(0);
  const [disposals, setDisposals] = useState(0);
  const [connectorHidden, setConnectorHidden] = useState(false);
  const [connectorClicks, setConnectorClicks] = useState(0);
  const [connectorStatus, setConnectorStatus] = useState("");
  const checkedConnector = useRef<ConnectorState | undefined>(undefined);
  const engine = useRef<CoreEngine | null>(null);
  const [container, setContainer] = useState<ContainerObject | null>(null);
  const customLine = useRef<HTMLSpanElement | null>(null);
  const bindEngine = useCallback((value: CoreEngine | null) => {
    engine.current = value;
    if (value && typeof window !== "undefined")
      Object.assign(window, { fixtureEngine: value });
  }, []);
  const bindLine = useCallback((element: HTMLSpanElement | null) => {
    customLine.current = element;
  }, []);
  const mounted = useCallback(() => setMounts((count) => count + 1), []);
  const disposed = useCallback(() => setDisposals((count) => count + 1), []);
  const writeCustomLine = useCallback((geometry: LineGeometrySnapshot) => {
    if (customLine.current)
      customLine.current.dataset.painted = `${geometry.start.x},${geometry.start.y}`;
  }, []);
  const connectorContent = useMemo(
    () => (bind: { ref: (element: HTMLElement | null) => void }) =>
      connectorHidden ? null : (
        <div
          key={version}
          ref={bind.ref}
          data-custom-connector={version}
          style={{
            position: "absolute",
            left: "40px",
            top: "-20px",
            width: "18px",
            height: "18px",
            background: "purple",
          }}
        />
      ),
    [version, connectorHidden],
  );
  const apply = (event: SortChange) =>
    setTree((current) => applySortChange(current, event));
  useEffect(() => {
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!container) return;
    const keyboard = new KeyboardDragController(container);
    return () => keyboard.destroy();
  }, [container]);
  return (
    <>
      <button
        id="add"
        onClick={() => {
          flushSync(() =>
            setTree((current) => ({
              entries: [...current.entries, createSortEntry("d", "d")],
            })),
          );
          const added = container!.itemOrderedList.find(
            (item) => item.itemId === "d",
          );
          setInsertion(`${added?.hydrated}:${added?.element?.isConnected}`);
        }}
      >
        Add
      </button>
      <output id="insertion">{insertion}</output>
      <button
        id="check-connector"
        onClick={() => {
          const connector = engine
            .current!.query.all(ConnectorState)
            .find((value) => value.connectorId === "custom-port");
          setConnectorStatus(
            `${connector?.hydrated}:${!checkedConnector.current || connector === checkedConnector.current}`,
          );
          checkedConnector.current = connector;
        }}
      >
        Check connector
      </button>
      <output id="connector-status">{connectorStatus}</output>
      <output id="connector-clicks">{connectorClicks}</output>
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
      <button id="activate" onClick={() => engine.current!.hydrate()}>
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
          container!.moveItem("a", container!, 3);
          setImmediate(
            Array.from(
              container!.element!.querySelectorAll("[data-snapsort-item-id]"),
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
          engine
            .current!.query.get(PlacementController)
            ?.begin({ label: "New" }, { width: 90, height: 50 })
        }
      >
        Place
      </button>
      <output id="drag-status">{dragStatus}</output>
      <output id="hydrated">{String(hydrated)}</output>
      <output id="custom-mounts">{mounts}</output>
      <output id="custom-disposals">{disposals}</output>
      <output id="order">
        {tree.entries
          .filter((entry) => !entry.isGhost)
          .map((entry) => entry.itemId)
          .join(",")}
      </output>
      <output id="immediate">{immediate}</output>
      <output id="drag-count">{dragCount}</output>
      {visible && (
        <Engine
          ref={bindEngine}
          autoHydrate={parameters.get("manual") !== "true"}
          ssr={parameters.get("client") !== "true"}
          style={{ height: "650px", width: "1000px", overflow: "hidden" }}
        >
          <Background />
          <Camera
            panLock={locked}
            cameraConfig={{
              initialOrigin: "top-left",
              zoomBounds: { min: 0.2, max: 3 },
            }}
          >
            <Container
              itemId="root"
              ref={setContainer}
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
              {tree.entries.map((entry) => (
                <Fragment key={entry.itemId}>
                  {entry.isGhost ? (
                    <Ghost
                      ghost={(() => {
                        void ghostRevision;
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
                  )}
                </Fragment>
              ))}
            </Container>
            <NodeGraph
              style={{ pointerEvents: "none" }}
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
                  pointerEvents: "auto",
                }}
              />
              <Select />
              <Node
                id="n1"
                initialGeometry={{ x: 250, y: 180, width: 120, height: 90 }}
                callbacks={{
                  onDrag: () => {
                    setDragCount(version + 1);
                  },
                }}
                style={{
                  pointerEvents: "auto",
                  background: "#def",
                  border: "1px solid black",
                }}
              >
                {parameters.get("custom") === "true" && (
                  <Connector
                    id="custom-port"
                    name="custom"
                    callbacks={{
                      onPointerDown: () =>
                        setConnectorClicks((count) => count + 1),
                    }}
                  >
                    {connectorContent}
                  </Connector>
                )}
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
                style={{ pointerEvents: "auto", background: "#fed" }}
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
              {parameters.get("custom") === "true" && (
                <Line
                  id="custom"
                  fromConnectorId="out"
                  toConnectorId="in"
                  geometryWriter={writeCustomLine}
                >
                  <CustomLineContent
                    key={version}
                    bind={bindLine}
                    mounted={mounted}
                    disposed={disposed}
                  />
                </Line>
              )}
              {lineVisible && (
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
              )}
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
                    engine.current!.camera
                      ? pointerPositionFromScreen(
                          engine.current!.camera,
                          screen.x,
                          screen.y,
                        )
                      : null,
                  callbacks: {},
                }}
              >
                {(snapshot) => <span>{String(snapshot.payload)}</span>}
              </Placement>
              {gestureLines.map((line) => (
                <Line key={line.id} {...line} />
              ))}
            </NodeGraph>
          </Camera>
        </Engine>
      )}
    </>
  );
}
