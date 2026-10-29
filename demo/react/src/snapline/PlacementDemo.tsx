import { NodeGraph } from "@snap-engine/snapline/react";
import { useEffect, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import {
  pointerPositionFromScreen,
  type Engine as CoreEngine,
} from "@snap-engine/core";
import { Node, Placement } from "@snap-engine/snapline/react";
import {
  PlacementController,
  type PlacementConfig,
} from "@snap-engine/snapline";
type Item = { label: string };

/** Exercises component-owned placement through engine discovery and application records. */
export function PlacementDemo() {
  const [engine, setEngine] = useState<CoreEngine | null>(null);
  const [visible, setVisible] = useState(true);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(false);
  const [reason, setReason] = useState("");
  const [nodes, setNodes] = useState<
    Array<{ id: string; x: number; y: number; label: string }>
  >([]);
  const config: PlacementConfig<Item> = {
    screenToWorld: (screen) =>
      engine?.camera
        ? pointerPositionFromScreen(engine.camera, screen.x, screen.y)
        : null,
    callbacks: {
      canPlace: ({ screen }) => {
        const rect = engine?.containerElement?.getBoundingClientRect();
        return (
          !!rect &&
          screen.x >= rect.left &&
          screen.x <= rect.right &&
          screen.y >= rect.top &&
          screen.y <= rect.bottom
        );
      },
      onCommit: ({ position, payload }) => {
        const id = crypto.randomUUID();
        setNodes((current) => [
          ...current,
          { id, ...position, label: payload.label },
        ]);
      },
      onCancel: (event) => {
        setReason(event.reason);
      },
      onChange: (snapshot) => {
        setActive(snapshot.active);
      },
    },
  };
  useEffect(() => {
    if (!engine) return;
    let live = true;
    const stop = engine.query.subscribe(PlacementController<Item>, (objects) => {
      setReady(false);
      const controller = objects.length === 1 ? objects[0] : null;
      if (!controller) return;
      // Font layout can move the canvas without resizing it.
      // Publish readiness only after refreshing its viewport origin.
      void document.fonts.ready.then(() => {
        if (!live || engine.query.get(PlacementController<Item>) !== controller) return;
        controller.schedule(() => {
          engine.camera?.updateViewportBounds();
          controller.schedule(() => {
            if (live && engine.query.get(PlacementController<Item>) === controller) setReady(true);
          }, { stage: "WRITE_3", taskId: "placement-layout-ready" });
        }, { stage: "READ_1", taskId: "placement-layout-measure" });
      });
    });
    return () => { live = false; stop(); };
  }, [engine]);
  return (
    <>
      <button
        onClick={() => {
          setReason("");
          engine?.query
            .get(PlacementController<Item>)
            ?.begin({ label: "Placed item" }, { width: 80, height: 40 });
        }}
      >
        Place item
      </button>
      <button onClick={() => setVisible(!visible)}>Toggle placement</button>
      <button onClick={() => setNodes((current) => current.slice(1))}>
        Remove first node
      </button>
      <output
        data-testid="placement-status"
        data-ready={ready}
        data-active={active}
        data-reason={reason}
      >
        {nodes.length}
      </output>
      <Engine
        ref={setEngine}
        id="placement-canvas"
        style={{
          width: 600,
          height: 400,
          background: "#eee",
          position: "relative",
        }}
      >
<NodeGraph>

        {visible && (
          <Placement config={config} cancelOnOutside={false}>
            {(snapshot) => (
              <div style={{ width: 80, height: 40, background: "#93c5fd" }}>
                {snapshot.payload?.label}
              </div>
            )}
          </Placement>
        )}
        {nodes.map((node) => (
          <Node initialGeometry={{ ...node, width: 80, height: 40 }}
            key={node.id}
            {...node}


            style={{ background: "#fff", border: "1px solid #333" }}
          >
            {node.label}
          </Node>
        ))}
      </NodeGraph>
</Engine>
    </>
  );
}
