import { NodeGraph } from "@snap-engine/snapline/react";
import { useRef, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import { Camera } from "@snap-engine/snapzap/react";
import { CameraControl } from "@snap-engine/snapzap";
import {
  Group,
  Minimap,
  Node,
  ResizeRegion,
} from "@snap-engine/snapline/react";
import { minimapTheme } from "../../../shared/minimap";

/** Demonstrates a visual minimap as an untransformed camera sibling. */
export function MinimapDemo() {
  const engine = useRef<import("@snap-engine/core").Engine>(null);
  const camera = () => engine.current?.query.get(CameraControl);
  const [visible, setVisible] = useState(true);
  const [wide, setWide] = useState(false);
  const [large, setLarge] = useState(false);
  const [extra, setExtra] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const nodeStyle = {
    width: 100,
    height: 60,
    background: "white",
    border: "1px solid #64748b",
    boxSizing: "border-box" as const,
    padding: 12,
  };
  return (
    <>
      <div
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
      >
        <button onClick={() => camera()?.setCameraPosition(1000, 1000)}>
          Pan away
        </button>
        <button onClick={() => camera()?.setCameraPosition(0, 0)}>
          Reset view
        </button>
        <button onClick={() => camera()?.zoomBy(-0.25)}>Zoom out</button>
        <button onClick={() => setVisible(!visible)}>Toggle minimap</button>
        <button onClick={() => setWide(!wide)}>Resize minimap</button>
        <button onClick={() => setLarge(!large)}>Resize node</button>
        <button onClick={() => setExtra(!extra)}>Toggle node</button>
        <button onClick={() => setAlternate(!alternate)}>Change theme</button>
      </div>
      <Engine
        ref={engine}
        id="minimap-demo"
        style={{
          position: "relative",
          width: 800,
          height: 550,
          overflow: "hidden",
          background: "#f1f5f9",
        }}
      >
        <NodeGraph>
          <Camera cameraConfig={{ initialOrigin: "top-left" }}>
            <Group
              initialGeometry={{ x: 50, y: 50, width: 600, height: 350 }}
              id="map-group"

              title="Workspace"
            />
            <Node
              initialGeometry={{ x: 100, y: 100 }}
              id="map-a"

              style={{ ...nodeStyle, width: large ? 180 : 100 }}
            >
              Node A
              <ResizeRegion
                handle="se"
                style={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  width: 14,
                  height: 14,
                  background: "#94a3b8",
                }}
              />
            </Node>
            <Node
              initialGeometry={{ x: 400, y: 250 }}
              id="map-b"
              style={nodeStyle}
            >
              Node B
            </Node>
            {extra && (
              <Node
                initialGeometry={{ x: 800, y: 100 }}
                id="map-extra"
                style={nodeStyle}
              >
                Extra
              </Node>
            )}
          </Camera>
          {visible && (
            <Minimap
              padding={10}
              theme={{
                ...minimapTheme,
                nodeFill: alternate ? "#9333ea" : minimapTheme.nodeFill,
              }}
              style={{
                position: "absolute",
                right: 12,
                bottom: 12,
                width: wide ? 320 : 220,
                height: 140,
              }}
            />
          )}
        </NodeGraph>
      </Engine>
    </>
  );
}
