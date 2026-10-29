import { CustomLineDemo } from "./snapline/CustomLineDemo";
import { ScopesDemo } from "./snapline/ScopesDemo";
import { PlacementDemo } from "./snapline/PlacementDemo";
import { MinimapDemo } from "./snapline/MinimapDemo";
import { CameraControlsDemo } from "./snapline/CameraControlsDemo";
import {
  Connector,
  Line,
  NodeGraph,
  Group,
  Node,
  ResizeRegion,
  Select,
} from "@snap-engine/snapline/react";
import {
  applyLineConnect,
  applyLineRemove,
  NodeState,
  LineState,
  GraphController,
  RESIZE_HANDLES,
} from "@snap-engine/snapline";
import { useCallback, useEffect, useRef, useState } from "react";
import { Engine as SnapEngine } from "@snap-engine/core/react";
import {
  DropSnapNestedDemo,
  SnapSortComponentsDemo,
  SnapSortDuolingoDemo,
  SnapSortInsertionDemo,
  SnapSortWebsiteCoreDemo,
} from "./snapsort/SnapSortFixtures";
import "../demo.css";
import SnapZapReactDemo from "./SnapZapReactDemo";
import { AppLine } from "./snapline/AppLine";

// The demo's canonical line document: topology is always controlled, so
// even a sandbox owns its lines and accepts every atomic proposal.
function DemoGraph({ children }) {
  const [lines, setLines] = useState([]);
  const records = useRef(lines);
  const replace = (next) => {
    records.current = next;
    setLines(next);
  };
  const callbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: (event) =>
      replace([
        ...records.current,
        {
          id: event.lineId,
          fromConnectorId: event.fromConnectorId,
          toConnectorId: null,
        },
      ]),
    onLineConnect: (event) => replace(applyLineConnect(records.current, event)),
    onLineRemove: (event) => replace(applyLineRemove(records.current, event)),
  };
  return (
    <NodeGraph callbacks={callbacks}>
      {lines.map((line) => (
        <Line key={line.id} {...line} />
      ))}
      {children}
    </NodeGraph>
  );
}

function ResizableNode({ title, id = title, x, y }) {
  return (
    <Node
      id={id}
      initialGeometry={{ x: x, y: y }}
      className="card node"

      minWidth={140}
      minHeight={90}
      style={{ display: "flex", flexDirection: "column" }}
    >
      <div className="node-header">
        <h3>{title}</h3>
      </div>
      <div className="node-body" style={{ flex: 1 }}>
        <div className="input-row">
          <div className="connector-wrapper">
            <Connector
              id={`${id}:input`}
              name="input"
              rules={{
                maxOutgoing: 0,
                maxIncoming: 1,
                onFull: "replace-oldest",
              }}
            />
          </div>
          <span>Input</span>
        </div>
        <div className="output-row">
          <span>Output</span>
          <div className="connector-wrapper">
            <Connector
              id={`${id}:output`}
              name="output"
              rules={{ maxIncoming: 0 }}
            />
          </div>
        </div>
      </div>
      <ResizeRegions />
    </Node>
  );
}

function ResizeRegions({ handles = RESIZE_HANDLES }) {
  const thickness = 14;
  return handles.map((handle) => {
    const north = handle.startsWith("n");
    const south = handle.startsWith("s");
    const east = handle.endsWith("e");
    const west = handle.endsWith("w");
    const corner = handle.length === 2;
    return (
      <ResizeRegion
        key={handle}
        handle={handle}
        style={{
          position: "absolute",
          zIndex: 2,
          ...(handle === "n" || handle === "s"
            ? {
                left: thickness,
                right: thickness,
                height: thickness,
                cursor: "ns-resize",
              }
            : null),
          ...(handle === "e" || handle === "w"
            ? {
                top: thickness,
                bottom: thickness,
                width: thickness,
                cursor: "ew-resize",
              }
            : null),
          ...(corner ? { width: thickness, height: thickness } : null),
          ...(north ? { top: -thickness / 2 } : null),
          ...(south ? { bottom: -thickness / 2 } : null),
          ...(east ? { right: -thickness / 2 } : null),
          ...(west ? { left: -thickness / 2 } : null),
          ...(handle === "ne" || handle === "sw"
            ? { cursor: "nesw-resize" }
            : null),
          ...(handle === "nw" || handle === "se"
            ? { cursor: "nwse-resize" }
            : null),
        }}
      />
    );
  });
}

function SnapLineResizeDemo() {
  return (
    <main className="snapline-demo">
      <SnapEngine id="node-ui-resize-canvas" className="snapline-canvas">
        <div id="node-ui-demo">
          <DemoGraph>
            <div id="sl-background" />
            <Select />
            <ResizableNode title="Resizable A" x={120} y={140} />
            <SimpleNode title="Fixed B" x={560} y={200} />
          </DemoGraph>
        </div>
      </SnapEngine>
    </main>
  );
}

function SnapLineGroupDemo() {
  const updateMembers = ({ added, removed }) => {
    for (const node of added) {
      node.element?.setAttribute("data-member", "true");
    }
    for (const node of removed) {
      node.element?.removeAttribute("data-member");
    }
  };
  return (
    <main className="snapline-demo">
      <SnapEngine id="node-ui-group-canvas" className="snapline-canvas">
        <DemoGraph>
          <div id="node-ui-demo">
            <div id="sl-background" />
            <Group
              id="group-a"
              initialGeometry={{ x: 60, y: 60, width: 520, height: 460 }}
              title="Group A"

              style={{
                background: "rgba(120, 160, 255, 0.12)",
                border: "1px solid rgba(120, 160, 255, 0.6)",
                borderRadius: "8px",
              }}
              groupCallbacks={{ onMembershipChange: updateMembers }}
            >
              <ResizeRegions handles={["se"]} />
            </Group>
            <SimpleNode title="Node A" x={100} y={110} />
            <SimpleNode title="Node C" x={100} y={300} />
            <SimpleNode title="Node B" x={640} y={120} />
          </div>
        </DemoGraph>
      </SnapEngine>
    </main>
  );
}

function SimpleNode({ title, id = title, x, y }) {
  return (
    <Node id={id} initialGeometry={{ x: x, y: y }} className="card node">
      <div className="node-header">
        <h3>{title}</h3>
      </div>
      <div className="node-body">
        <div className="input-row">
          <div className="connector-wrapper">
            <Connector
              id={`${id}:input`}
              name="input"
              rules={{
                maxOutgoing: 0,
                maxIncoming: 1,
                onFull: "replace-oldest",
              }}
            />
          </div>
          <span>Input</span>
        </div>
        <div className="output-row">
          <span>Output</span>
          <div className="connector-wrapper">
            <Connector
              id={`${id}:output`}
              name="output"
              rules={{ maxIncoming: 0 }}
            />
          </div>
        </div>
      </div>
    </Node>
  );
}

export default function App() {
  const path = window.location.pathname;
  const demo = new URLSearchParams(window.location.search).get("demo");

  if (path === "/snapline-custom-line") return <CustomLineDemo />;
  if (path === "/snapline-scopes") return <ScopesDemo />;
  if (path === "/snapline-placement") return <PlacementDemo />;
  if (path === "/snapline-minimap" || demo === "snapline_minimap")
    return <MinimapDemo />;
  if (
    path === "/snapline-camera-controls" ||
    demo === "snapline_camera_controls"
  )
    return <CameraControlsDemo />;

  if (demo === "camera_control" || demo === "asset_base_react") {
    return <SnapZapReactDemo />;
  }

  if (path === "/snapsort-insertion" || demo === "snapsort_insertion") {
    return <SnapSortInsertionDemo />;
  }

  if (path === "/snapsort-website-core" || demo === "snapsort_website_core") {
    return <SnapSortWebsiteCoreDemo />;
  }

  if (path === "/snapsort-components" || demo === "snapsort_components") {
    return <SnapSortComponentsDemo />;
  }

  if (demo === "snapsort_duolingo") {
    return <SnapSortDuolingoDemo />;
  }

  if (
    path === "/snapsort" ||
    path === "/drop-snap-nested" ||
    demo === "snapsort" ||
    demo === "drop_snap_nested" ||
    demo === "drag_drop" ||
    demo === "nested_items"
  ) {
    return <DropSnapNestedDemo />;
  }

  if (path === "/snapline-resize" || demo === "snapline_resize") {
    return <SnapLineResizeDemo />;
  }

  if (path === "/snapline-group" || demo === "snapline_group") {
    return <SnapLineGroupDemo />;
  }

  if (path === "/snapline-edges" || demo === "snapline_edges") {
    return <SnapLineEdgesDemo />;
  }

  return <SnapLineDemo />;
}

function GraphNode({ nodeId, title, x, y, maxIncoming = 1 }) {
  return (
    <Node id={nodeId} initialGeometry={{ x: x, y: y }} className="card node">
      <div className="node-header">
        <h3>{title}</h3>
      </div>
      <div className="node-body">
        <div className="input-row">
          <div className="connector-wrapper">
            <Connector
              id={`${nodeId}:input`}
              name="input"
              rules={{
                maxOutgoing: 0,
                maxIncoming: maxIncoming === -1 ? "unlimited" : maxIncoming,
                onFull: "replace-oldest",
              }}
            />
          </div>
          <span>Input</span>
        </div>
        <div className="output-row">
          <span>Output</span>
          <div className="connector-wrapper">
            <Connector
              id={`${nodeId}:output`}
              name="output"
              rules={{ maxIncoming: 0 }}
            />
          </div>
        </div>
      </div>
    </Node>
  );
}

function SnapLineEdgesDemo() {
  const [lines, setLines] = useState([]);
  const [showNodeC, setShowNodeC] = useState(true);
  const nodeVisibility = useRef(true);
  const [historyVersion, setHistoryVersion] = useState(0);
  const history = useRef({ entries: [], index: -1, grouping: false });
  const [connectIntents, setConnectIntents] = useState(0);
  const [disconnectIntents, setDisconnectIntents] = useState(0);
  const [intentLog, setIntentLog] = useState([]);
  // The document also drives rendering (edge-count), so it is mirrored into a
  // ref the synchronous handler can read.
  const linesRef = useRef(lines);
  const engineRef = useRef(null);

  const commit = useCallback((next) => {
    linesRef.current = next;
    setLines(next);
    return next;
  }, []);

  /** Saves application data separately from committed engine geometry. */
  function checkpoint() {
    const graph = engineRef.current?.query.get(GraphController);
    if (!graph || history.current.grouping) return;
    const entry = {
      document: structuredClone({
        lines: linesRef.current.filter((line) => line.toConnectorId !== null),
        showNodeC: nodeVisibility.current,
      }),
      geometry: graph.captureGeometry(),
    };
    history.current.entries = [
      ...history.current.entries.slice(0, history.current.index + 1),
      entry,
    ];
    history.current.index = history.current.entries.length - 1;
    setHistoryVersion((version) => version + 1);
  }

  /** Groups an application action and any incident-line cleanup into one checkpoint. */
  function transact(change) {
    const graph = engineRef.current?.query.get(GraphController);
    history.current.grouping = true;
    try {
      if (graph) graph.commit(change);
      else change();
    } finally {
      history.current.grouping = false;
    }
    checkpoint();
  }

  /** Replays data and geometry together without remounting unchanged keyed objects. */
  function restoreHistory(delta) {
    const target = history.current.index + delta;
    const entry = history.current.entries[target];
    const graph = engineRef.current?.query.get(GraphController);
    if (!entry || !graph) return;
    history.current.grouping = true;
    try {
      graph.commit(() => {
        commit(structuredClone(entry.document.lines));
        nodeVisibility.current = entry.document.showNodeC;
        setShowNodeC(entry.document.showNodeC);
        graph.restoreGeometry(entry.geometry);
      });
      history.current.index = target;
      setHistoryVersion((version) => version + 1);
    } finally {
      history.current.grouping = false;
    }
  }

  // No originating request, so this one has to be pushed through the handle.
  const addDocLine = (record) => {
    const current = linesRef.current;
    if (current.some((existing) => existing.id === record.id)) return;
    transact(() =>
      commit([
        ...current.filter(
          (existing) => existing.toConnectorId !== record.toConnectorId,
        ),
        record,
      ]),
    );
  };

  /** Replaces only presentation data, retaining each connection's identity. */
  const setLineKind = (kind) => {
    transact(() =>
      commit(linesRef.current.map((line) => ({ ...line, payload: { kind } }))),
    );
  };

  const label = (record) =>
    `${record.fromConnectorId.split(":")[0]}->${record.toConnectorId?.split(":")[0] ?? "?"}`;
  const callbacks = {
    createLineId: () => crypto.randomUUID(),
    onGeometryCommit: checkpoint,
    onLineInsert: (event) =>
      commit([
        ...linesRef.current,
        {
          id: event.lineId,
          fromConnectorId: event.fromConnectorId,
          toConnectorId: null,
          payload: { kind: "execution" },
        },
      ]),
    onLineConnect: (event) => {
      const next = label(event.nextEndpoints);
      const entry = event.displacedLines.length
        ? `replace:-${event.displacedLines.map(label).join(",")}+${next}`
        : `${event.previousEndpoints ? "reconnect" : "connect"}:${next}`;
      setIntentLog((log) => [...log, entry]);
      if (!event.previousEndpoints) setConnectIntents((count) => count + 1);
      commit(applyLineConnect(linesRef.current, event));
      checkpoint();
    },
    onLineRemove: (event) => {
      const removed = event.lines.filter((line) => line.toConnectorId !== null);
      if (removed.length) setDisconnectIntents((count) => count + 1);
      if (removed.length)
        setIntentLog((log) => [
          ...log,
          `disconnect:${removed.map(label).join(",")}`,
        ]);
      commit(applyLineRemove(linesRef.current, event));
      if (removed.length) checkpoint();
    },
  };
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    window.__snaplineTest = {
      nodeRuntimeId: (element) =>
        engine.query.all(NodeState).find((node) => node.element === element)
          ?.id,
      lineRuntimeId: (id) =>
        engine.query.all(LineState).find((line) => line.lineId === id)?.id,
    };
    const stop = engine.query.subscribe(GraphController, () => {
      if (history.current.index < 0) checkpoint();
    });
    return () => {
      stop();
      delete window.__snaplineTest;
    };
  }, []);

  return (
    <main className="snapline-demo">
      <div style={{ position: "absolute", top: 4, left: 4, zIndex: 10 }}>
        <button
          data-testid="add-edge"
          onClick={() =>
            addDocLine({
              id: "doc-a-c",
              fromConnectorId: "a:output",
              toConnectorId: "c:input",
              payload: { kind: "execution" },
            })
          }
        >
          Add A→C
        </button>
        <button onClick={() => setLineKind("execution")}>
          Execution lines
        </button>
        <button onClick={() => setLineKind("data")}>Data lines</button>
        <button
          onClick={() => restoreHistory(-1)}
          disabled={history.current.index <= 0}
        >
          Undo
        </button>
        <button
          onClick={() => restoreHistory(1)}
          disabled={history.current.index + 1 >= history.current.entries.length}
        >
          Redo
        </button>
        <button onClick={checkpoint}>Save checkpoint</button>
        <output data-testid="history-position" data-version={historyVersion}>
          {history.current.index}
        </output>
        <button
          data-testid="show-node-c"
          onClick={() =>
            transact(() => {
              nodeVisibility.current = !nodeVisibility.current;
              setShowNodeC(nodeVisibility.current);
            })
          }
        >
          Node C: {showNodeC ? "on" : "off"}
        </button>
        <span data-testid="connect-intents">{connectIntents}</span>
        <span data-testid="disconnect-intents">{disconnectIntents}</span>
        <span data-testid="edge-count">{lines.length}</span>
        <span data-testid="intent-log">{intentLog.join("|")}</span>
      </div>
      <SnapEngine
        ref={engineRef}
        id="node-ui-edges-canvas"
        className="snapline-canvas"
      >
        <NodeGraph callbacks={callbacks}>
          <div id="node-ui-demo">
            <div id="sl-background" />
            <Select />
            {lines.map((line) => (
              <AppLine key={line.id} line={line} />
            ))}
            <GraphNode nodeId="a" title="Node A" x={120} y={120} />
            <GraphNode
              nodeId="b"
              title="Node B"
              x={440}
              y={170}
              maxIncoming={1}
            />
            {showNodeC && (
              <GraphNode nodeId="c" title="Node C" x={280} y={380} />
            )}
          </div>
        </NodeGraph>
      </SnapEngine>
    </main>
  );
}

function SnapLineDemo() {
  return (
    <main className="snapline-demo">
      <SnapEngine id="node-ui-demo-canvas" className="snapline-canvas">
        <div id="node-ui-demo">
          <DemoGraph>
            <div id="sl-background" />
            <Select />
            <SimpleNode title="Node A" x={120} y={120} />
            <SimpleNode title="Node B" x={440} y={170} />
            <SimpleNode title="Node C" x={280} y={360} />
          </DemoGraph>
        </div>
      </SnapEngine>
    </main>
  );
}
