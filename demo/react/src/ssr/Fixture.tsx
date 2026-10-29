import { GraphController, NodeState } from "@snap-engine/snapline";
import { AdoptedItems } from "./AdoptedItems";
import type { SsrFixtureOptions } from "../../../shared/ssr-fixture";
import { CameraControl } from "@snap-engine/snapzap";
import { StrictMode, useEffect, useState } from "react";
import type { Engine as CoreEngine } from "@snap-engine/core";
import { Engine } from "@snap-engine/core/react";
import { Camera, Background } from "@snap-engine/snapzap/react";
import {
  Node,
  Connector,
  NodeGraph,
  Line,
  Group,
  ResizeRegion,
  CameraControls,
  GraphCamera,
} from "@snap-engine/snapline/react";
import { Container } from "@snap-engine/snapsort/react";

/** Exercises ordinary adapter markup before explicit Engine activation, including Strict Mode replay. */
export function Fixture({
  cameraConfig,
  autoHydrate = false,
  ssr = true,
  initiallyHidden = false,
  multipleGraphs = false,
}: SsrFixtureOptions) {
  const [cameraControl, setCameraControl] = useState<CameraControl | null>(
    null,
  );
  const [currentCameraConfig, setCameraConfig] = useState(cameraConfig);
  const [hidden, setHidden] = useState(initiallyHidden);
  const [nodeX, setNodeX] = useState(80);
  const [groupWidth, setGroupWidth] = useState(180);
  const [height, setHeight] = useState(600);
  const [engine, setEngine] = useState<CoreEngine | null>(null);
  const [document, setDocument] = useState({
    lines: [{ id: "saved", fromConnectorId: "a:out", toConnectorId: "b:in" }],
  });
  useEffect(
    () =>
      engine?.query.subscribe(CameraControl, () =>
        setCameraControl(engine.query.get(CameraControl)),
      ),
    [engine],
  );
  const savedLineGeometry: import("@snap-engine/snapline").SavedLineGeometry[] =
    [
      {
        lineId: "saved",
        fromConnectorId: "a:out",
        toConnectorId: "b:in",
        start: { x: 180, y: 130 },
        end: { x: 420, y: 170 },
      },
    ];
  const [dragCount, setDragCount] = useState(0);
  const [version, setVersion] = useState(0);
  return (
    <StrictMode>
      <button
        id="replace-graph-via-query"
        onClick={() =>
          setDocument({
            lines: [
              {
                id: "replacement",
                fromConnectorId: "a:out",
                toConnectorId: "b:in",
              },
            ],
          })
        }
      >
        Replace via query
      </button>
      <button
        id="observe-node-drag"
        onClick={() => {
          const node = engine?.query
            .all(NodeState)
            .find((state) => state.nodeId === "a");
          if (node)
            node.callbacks.onDrag = () => setDragCount((count) => count + 1);
        }}
      >
        Observe node drag
      </button>
      <output id="node-drag-count">{dragCount}</output>
      <button
        id="reactivate-camera"
        onClick={() => {
          cameraControl?.dehydrate();
          cameraControl?.hydrate();
        }}
      >
        Reactivate camera
      </button>
      <button id="activate" onClick={() => engine?.hydrate()}>
        Activate
      </button>
      <button id="rerender" onClick={() => setVersion((value) => value + 1)}>
        Rerender {version}
      </button>
      <button
        id="replace-graph"
        onClick={() => {
          const next = {
            lines: [
              {
                id: "replacement",
                fromConnectorId: "a:out",
                toConnectorId: "b:in",
              },
            ],
          };
          setDocument(next);
        }}
      >
        Replace graph
      </button>
      <button id="reveal" onClick={() => setHidden(false)}>
        Reveal
      </button>
      <button
        id="resize"
        onClick={() => setHeight((value) => (value === 600 ? 500 : 600))}
      >
        Resize
      </button>
      <output id="configured-origin">
        {currentCameraConfig?.initialOrigin ?? "top-left"}
      </output>
      <output id="camera-ready">{cameraControl ? "ready" : "pending"}</output>
      <button
        id="change-origin"
        onClick={() =>
          setCameraConfig((current) => ({
            ...current,
            initialOrigin:
              current?.initialOrigin === "center" ? "top-left" : "center",
          }))
        }
      >
        Change origin
      </button>
      <button
        id="change-geometry"
        onClick={() => {
          setNodeX(140);
          setGroupWidth(220);
          engine?.query.get(GraphController)?.restoreGeometry({
            nodes: [
              {
                nodeId: "a",
                geometry: { x: 140, y: 90, width: 180, height: 100 },
              },
              {
                nodeId: "group",
                geometry: { x: 40, y: 350, width: 220, height: 100 },
              },
            ],
            lines: [],
          });
        }}
      >
        Change saved geometry
      </button>
      <Engine
        ssr={ssr}
        ref={setEngine}
        autoHydrate={autoHydrate}
        style={{ height, display: hidden ? "none" : "block" }}
      >
        <NodeGraph>
          <Camera cameraConfig={currentCameraConfig}>
            <span
              id="world-origin"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 1,
                height: 1,
              }}
            />
            <Background />
            {document.lines.map((line) => (
              <Line
                key={line.id}
                {...line}
                initialGeometry={savedLineGeometry.find(
                  (saved) => saved.lineId === line.id,
                )}
              />
            ))}
            <Node
              initialGeometry={{ x: nodeX, y: 90, width: 180, height: 100 }}
              id="a"

              elementProps={{ id: "node-a" }}
            >
              Server node A
              <Connector id="a:out" name="out" rules={{ maxIncoming: 0 }} />
              <ResizeRegion handle="se" />
            </Node>
            <Node
              initialGeometry={{ x: 420, y: 170, width: 180, height: 100 }}
              id="b"
            >
              Server node B
              <Connector id="b:in" name="in" rules={{ maxOutgoing: 0 }} />
            </Node>
            <Group
              initialGeometry={{
                x: 40,
                y: 350,
                width: groupWidth,
                height: 100,
              }}
              id="group"

              title="Saved group"
            />

            <Container
              itemId="list"
              style={{ position: "absolute", top: 480 }}
              config={{
                mode: "swap",
                callbacks: {
                  onDragStart: ({ session }) => {
                    session.dragVisual = "none";
                    session.dropEffect = "none";
                  },
                  onItemSwap: () => {
                    throw new Error(
                      "The SSR gesture fixture preserves item order.",
                    );
                  },
                },
              }}
            >
              <AdoptedItems />
            </Container>
          </Camera>
          <GraphCamera
            config={{ zoomStep: 0.15, fitPadding: 32, maxFitZoom: 1 }}
          />
          <CameraControls
            actions={["zoomOut", "fit", "zoomIn"]}
            label="Saved graph view"
            style={{ position: "absolute", right: 12, bottom: 12 }}
          />
        </NodeGraph>
        {multipleGraphs && (
          <NodeGraph data-testid="ssr-second-graph">
            <Line
              id="saved"
              fromConnectorId="a:out"
              toConnectorId="b:in"
              initialGeometry={savedLineGeometry[0]}
            />
            <Node
              id="a"
              initialGeometry={{ x: 70, y: 290, width: 120, height: 60 }}
            >
              Second graph A
              <Connector id="a:out" name="out" rules={{ maxIncoming: 0 }} />
            </Node>
            <Node
              id="b"
              initialGeometry={{ x: 330, y: 290, width: 120, height: 60 }}
            >
              Second graph B
              <Connector id="b:in" name="in" rules={{ maxOutgoing: 0 }} />
            </Node>
          </NodeGraph>
        )}
      </Engine>
    </StrictMode>
  );
}
