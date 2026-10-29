import { AdoptedItems } from "./AdoptedItems";
import type { SsrFixtureOptions } from "../../../shared/ssr-fixture";
import { CameraControl } from "@snap-engine/snapzap";
import { StrictMode, useEffect, useRef, useState } from "react";
import type { ControlledGraphHandle } from "@snap-engine/snapline";
import type { Engine as CoreEngine } from "@snap-engine/core";
import { Engine } from "@snap-engine/core/react";
import { Camera, Background } from "@snap-engine/snapzap/react";
import {
  Node,
  Connector,
  ControlledGraph,
  Group,
  ResizeRegion,
} from "@snap-engine/snapline/react";
import { Container } from "@snap-engine/snapsort/react";

/** Exercises ordinary adapter markup before explicit Engine activation, including Strict Mode replay. */
export function Fixture({
  cameraConfig,
  autoHydrate = false,
  ssr = true,
  initiallyHidden = false,
}: SsrFixtureOptions) {
  const [cameraControl, setCameraControl] = useState<CameraControl | null>(
    null,
  );
  const [currentCameraConfig, setCameraConfig] = useState(cameraConfig);
  const [hidden, setHidden] = useState(initiallyHidden);
  const [nodeX, setNodeX] = useState(80);
  const [groupWidth, setGroupWidth] = useState(180);
  const [height, setHeight] = useState(600);
  const engine = useRef<CoreEngine>(null);
  const graph = useRef<ControlledGraphHandle>(null);
  const [activeEngine, setActiveEngine] = useState<CoreEngine | null>(null);
  useEffect(() => activeEngine?.query.subscribe(CameraControl, objects => {
    setCameraControl(objects[0] ?? null);
  }), [activeEngine]);
  const [version, setVersion] = useState(0);
  return (
    <StrictMode>
      <button id="activate" onClick={() => engine.current?.hydrate()}>
        Activate
      </button>
      <button id="rerender" onClick={() => setVersion((value) => value + 1)}>
        Rerender {version}
      </button>
      <button
        id="replace-graph"
        onClick={() =>
          graph.current?.setCanonicalGraph({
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
        }}
      >
        Change saved geometry
      </button>
      <Engine
        ssr={ssr}
        ref={value => { engine.current = value; setActiveEngine(value); }}
        autoHydrate={autoHydrate}
        style={{ height, display: hidden ? "none" : "block" }}
      >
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
          <ControlledGraph
            ref={graph}
            initialGraph={{
              lines: [
                {
                  id: "saved",
                  fromConnectorId: "a:out",
                  toConnectorId: "b:in",
                },
              ],
            }}
            initialLineGeometry={[
              {
                lineId: "saved",
                fromConnectorId: "a:out",
                toConnectorId: "b:in",
                start: { x: 180, y: 130 },
                end: { x: 420, y: 170 },
              },
            ]}
            onLineChangeRequest={() => []}
          >
            <Node
              id="a"
              x={nodeX}
              y={90}
              width={180}
              height={100}
              elementProps={{ id: "node-a" }}
            >
              Server node A
              <Connector id="a:out" name="out" rules={{ maxIncoming: 0 }} />
              <ResizeRegion handle="se" />
            </Node>
            <Node id="b" x={420} y={170} width={180} height={100}>
              Server node B
              <Connector id="b:in" name="in" rules={{ maxOutgoing: 0 }} />
            </Node>
            <Group
              id="group"
              x={40}
              y={350}
              width={groupWidth}
              height={100}
              title="Saved group"
            />
          </ControlledGraph>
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
                  throw new Error("The SSR gesture fixture preserves item order.");
                },
              },
            }}
          >
            <AdoptedItems />
          </Container>
        </Camera>
      </Engine>
    </StrictMode>
  );
}
