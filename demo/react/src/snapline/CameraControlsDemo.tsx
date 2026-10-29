import { GraphController } from "@snap-engine/snapline";
import { NodeGraph } from "@snap-engine/snapline/react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Engine } from "@snap-engine/core/react";
import type { Engine as CoreEngine } from "@snap-engine/core";
import type { CameraConfig } from "@snap-engine/core";
import { Camera } from "@snap-engine/snapzap/react";
import { CameraControl } from "@snap-engine/snapzap";
import { CameraControls, GraphCamera, Node } from "@snap-engine/snapline/react";
import {
  GraphCameraController,
  NodeState,
  type CameraActionResult,
  type GraphCameraConfig,
  type GraphCameraSnapshot,
} from "@snap-engine/snapline";

const nodeStyle: CSSProperties = {
  display: "grid",
  placeItems: "center",
  boxSizing: "border-box",
  background: "white",
  border: "1px solid #64748b",
  font: "16px sans-serif",
  cursor: "grab",
  userSelect: "none",
};
const toolbarStyle: CSSProperties = {
  position: "absolute",
  right: 12,
  bottom: 12,
  zIndex: 5,
};
const cameraConfig: CameraConfig = {
  initialOrigin: "top-left",
  zoomBounds: { min: 0.2, max: 3 },
};

/** Demonstrates component-owned controls and optional application-owned camera commands. */
export function CameraControlsDemo() {
  const params = new URLSearchParams(globalThis.location?.search ?? "");
  const defaultActions = params.get("defaults") === "1";
  const customContent = params.get("custom") === "1";
  const inlineConfig = params.get("inline") === "1";
  const [engine, setEngine] = useState<CoreEngine | null>(null);
  const [camera, setCamera] = useState<CameraControl | null>(null);
  const [graphCamera, setGraphCamera] = useState<GraphCameraController | null>(
    null,
  );
  const [visible, setVisible] = useState(true);
  const [smooth, setSmooth] = useState(false);
  const [moved, setMoved] = useState(false);
  const [large, setLarge] = useState(false);
  const [extra, setExtra] = useState(false);
  const [controlState, setControlState] = useState<GraphCameraSnapshot | null>(
    null,
  );
  const [zoom, setZoom] = useState(1);
  const [result, setResult] = useState<CameraActionResult | null>(null);
  const config = useMemo<GraphCameraConfig>(
    () => ({
      zoomStep: 0.15,
      fitPadding: 32,
      maxFitZoom: 1,
      animation: smooth,
      callbacks: {
        onActionStart: () => setResult(null),
        onActionEnd: (event) =>
          setResult({
            action: event.action,
            status: event.status,
            reason: event.reason,
          }),
      },
    }),
    [smooth],
  );

  useEffect(
    () =>
      engine?.query.subscribe(CameraControl, () => {
        setCamera(engine.query.get(CameraControl));
      }),
    [engine],
  );
  useEffect(
    () =>
      engine?.query.subscribe(GraphCameraController, () => {
        setGraphCamera(engine.query.get(GraphCameraController));
      }),
    [engine],
  );
  useEffect(() => {
    if (!graphCamera) return;
    const stopState = graphCamera.subscribeSnapshot(setControlState);
    const stopView = graphCamera.subscribeView((view) => {
      if (view) setZoom(view.zoom);
    });

    return () => {
      stopState();
      stopView();
    };
  }, [graphCamera]);

  useEffect(() => {
    if (!engine) return;
    return engine.query.subscribe(GraphController, () => {
      const graph = engine.query.get(GraphController);
      if (!graph) return;
      const snapshot = graph.captureGeometry();
      graph.restoreGeometry({
        ...snapshot,
        nodes: snapshot.nodes.map((entry) =>
          entry.nodeId === "controls-a"
            ? {
                ...entry,
                geometry: {
                  x: moved ? 250 : 100,
                  y: moved ? 150 : 100,
                  width: large ? 240 : 120,
                  height: 80,
                },
              }
            : entry,
        ),
      });
    });
  }, [engine, moved, large]);

  /** Invokes the same headless action used by the example keyboard shortcut. */
  async function applicationFit(selection = false): Promise<void> {
    const pending = selection
      ? graphCamera?.fitSelection()
      : graphCamera?.fit();
    if (pending) setResult(await pending);
  }

  /** Applies selection through the public node API, leaving camera behavior independent. */
  function selectFirst(): void {
    if (!engine) return;
    for (const node of engine.query.all(NodeState)) node.setSelected(false);
    engine.query
      .all(NodeState)
      .find((node) => node.nodeId === "controls-a")
      ?.setSelected(true);
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "f" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, select")
      )
        return;
      event.preventDefault();
      void applicationFit(event.shiftKey);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [graphCamera]);

  const actions = defaultActions
    ? undefined
    : (["zoomOut", "fit", "zoomIn", "fitSelection"] as const);
  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <button onClick={() => void applicationFit()}>
          Fit from application
        </button>
        <button onClick={() => void applicationFit(true)}>
          Fit selection from application
        </button>
        <button onClick={selectFirst}>Select first node</button>
        <button
          onClick={() => {
            if (engine)
              for (const node of engine.query.all(NodeState))
                node.setSelected(false);
          }}
        >
          Clear selection
        </button>
        <button onClick={() => camera?.setCameraPosition(1000, 1000)}>
          Pan away
        </button>
        <button onClick={() => setMoved(!moved)}>Move node</button>
        <button onClick={() => setLarge(!large)}>Resize node</button>
        <button onClick={() => setExtra(!extra)}>Toggle extra node</button>
        <button onClick={() => setVisible(!visible)}>Toggle controls</button>
        <button aria-pressed={smooth} onClick={() => setSmooth(!smooth)}>
          Smooth camera
        </button>
      </div>
      <output
        data-testid="camera-state"
        data-ready={controlState?.ready ?? false}
        data-animating={controlState?.animating ?? false}
        data-zoom={zoom}
        data-status={result?.status ?? ""}
        data-action={result?.action ?? ""}
        data-reason={result?.reason ?? ""}
        style={{ display: "block", marginBottom: 8 }}
      >
        Zoom {zoom.toFixed(2)} · {controlState?.animating ? "Moving" : "Idle"}
      </output>
      <Engine
        id="camera-controls-demo"
        ref={setEngine}
        style={{
          position: "relative",
          width: 800,
          height: 500,
          overflow: "hidden",
          background: "#f1f5f9",
        }}
      >
        <NodeGraph>
          <Camera
            cameraConfig={
              inlineConfig
                ? {
                    initialOrigin: "top-left",
                    zoomBounds: { min: 0.2, max: 3 },
                  }
                : cameraConfig
            }
          >
            <Node
              initialGeometry={{
                x: moved ? 250 : 100,
                y: moved ? 150 : 100,
                width: large ? 240 : 120,
                height: 80,
              }}
              id="controls-a"

              style={nodeStyle}
            >
              Node A
            </Node>
            <Node
              initialGeometry={{ x: 500, y: 300, width: 160, height: 100 }}
              id="controls-b"

              style={nodeStyle}
            >
              Node B
            </Node>
            {extra && (
              <Node
                initialGeometry={{ x: 1000, y: 600, width: 100, height: 80 }}
                id="controls-extra"

                style={nodeStyle}
              >
                Extra
              </Node>
            )}
          </Camera>
          <GraphCamera config={inlineConfig ? { ...config } : config} />
          {visible && (
            <CameraControls
              actions={actions}
              label="Graph view"
              style={toolbarStyle}
            >
              {(button) =>
                customContent ? `Custom ${button.label}` : button.text
              }
            </CameraControls>
          )}
          {visible && params.get("shared") === "1" && (
            <CameraControls
              label="Second graph view"
              actions={["zoomOut", "zoomIn"]}
              style={{ position: "absolute", left: 12, bottom: 12 }}
            />
          )}
        </NodeGraph>
      </Engine>
      <p>
        Drag the nodes, use the view controls, or press F to fit and Shift+F to
        fit the selection.
      </p>
    </>
  );
}
