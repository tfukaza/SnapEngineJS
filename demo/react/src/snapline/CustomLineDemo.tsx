import { useCallback, useEffect, useRef, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import type { Engine as CoreEngine } from "@snap-engine/core";
import {
  GraphController,
  LineState,
  NodeState,
  applyLineConnect,
  applyLineRemove,
  type LineRecord,
  type LineGeometrySnapshot,
  type NodeGraphCallbacks,
} from "@snap-engine/snapline";
import { NodeGraph, Node, Connector, Line } from "@snap-engine/snapline/react";
import "@snap-engine/snapline/styles.css";

type Presentation = {
  color: string;
  pathVersion: number;
  labelVersion: number;
};
const initialPresentation: Presentation = {
  color: "#d33",
  pathVersion: 0,
  labelVersion: 0,
};
const nodes = [
  { id: "custom-source", port: "custom-out", x: 60, y: 80, source: true },
  { id: "custom-target", port: "custom-in", x: 400, y: 140, source: false },
  { id: "other-source", port: "other-out", x: 60, y: 260, source: true },
  { id: "other-target", port: "other-in", x: 400, y: 260, source: false },
];

/** Exercises retained custom geometry targets independently of line and node identity. */
export function CustomLineDemo() {
  const [engine, setEngine] = useState<CoreEngine | null>(null);
  const [version, setVersion] = useState(0);
  const [lines, setLines] = useState<readonly LineRecord[]>([
    {
      id: "custom-line",
      fromConnectorId: "custom-out",
      toConnectorId: "custom-in",
      payload: initialPresentation,
    },
    {
      id: "other-line",
      fromConnectorId: "other-out",
      toConnectorId: "other-in",
    },
  ]);
  const presentation = (lines.find((line) => line.id === "custom-line")
    ?.payload ?? initialPresentation) as Presentation;
  const currentPresentation = useRef(presentation);
  currentPresentation.current = presentation;
  const svg = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const writerCalls = useRef(0);
  const readiness = useRef(false);
  const geometryWriter = useCallback(
    (geometry: LineGeometrySnapshot) => {
      if (!svg.current || !path.current || !label.current) return;
      writerCalls.current++;
      svg.current.style.transform = `translate3d(${geometry.start.x}px,${geometry.start.y}px,0)`;
      path.current.setAttribute(
        "d",
        `M0 0 L${geometry.delta.x} ${geometry.delta.y}`,
      );
      path.current.setAttribute(
        "data-painted-version",
        String(presentation.pathVersion),
      );
      label.current.style.transform = `translate3d(${geometry.start.x + geometry.delta.x / 2}px,${geometry.start.y + geometry.delta.y / 2}px,0)`;
      label.current.setAttribute(
        "data-painted-version",
        String(presentation.labelVersion),
      );
    },
    [presentation.pathVersion, presentation.labelVersion],
  );
  const callbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: (event) =>
      setLines((current) => [
        ...current,
        {
          id: event.lineId,
          fromConnectorId: event.fromConnectorId,
          toConnectorId: null,
        },
      ]),
    onLineConnect: (event) =>
      setLines((current) => applyLineConnect(current, event)),
    onLineRemove: (event) =>
      setLines((current) => applyLineRemove(current, event)),
  };

  /** Changes application presentation without replacing the connection's stable ID. */
  function updatePresentation(change: Partial<Presentation>): void {
    setLines((current) =>
      current.map((line) =>
        line.id === "custom-line"
          ? {
              ...line,
              payload: { ...(line.payload as Presentation), ...change },
            }
          : line,
      ),
    );
  }
  // Webfonts can move ports without changing the fixed node size.
  // The application explicitly refreshes geometry after font layout settles.
  useEffect(() => {
    if (!engine) return;
    let live = true;
    const stop = engine.query.subscribe(GraphController, () => {
      const graph = engine.query.get(GraphController);
      if (!graph) return;
      void document.fonts.ready.then(() => {
        if (!live || !graph.hydrated) return;
        graph.schedule(
          () => {
            engine.camera?.updateViewportBounds();
            for (const node of graph.query.all(NodeState))
              node.scheduleGeometryUpdate();
            graph.schedule(
              () => {
                graph.schedule(
                  () => {
                    if (live) readiness.current = true;
                  },
                  { stage: "WRITE_3", taskId: "custom-fonts-ready" },
                );
              },
              { stage: "READ_1", taskId: "custom-fonts-measured" },
            );
          },
          { stage: "READ_1", taskId: "custom-fonts-invalidate" },
        );
      });
    });
    return () => {
      live = false;
      readiness.current = false;
      stop();
    };
  }, [engine]);

  useEffect(() => {
    const target = window as Window & { __snaplineCustomLine?: () => unknown };
    target.__snaplineCustomLine = () => {
      const graph = engine?.query.get(GraphController);
      return {
        geometryReady: readiness.current,
        lineRuntimeId: graph?.query
          .all(LineState)
          .find((line) => line.lineId === "custom-line")?.id,
        otherLineRuntimeId: graph?.query
          .all(LineState)
          .find((line) => line.lineId === "other-line")?.id,
        sourceRuntimeId: graph?.query
          .all(NodeState)
          .find((node) => node.nodeId === "custom-source")?.id,
        otherNodeRuntimeId: graph?.query
          .all(NodeState)
          .find((node) => node.nodeId === "other-source")?.id,
        writerCalls: writerCalls.current,
        presentation: currentPresentation.current,
      };
    };
    return () => {
      delete target.__snaplineCustomLine;
    };
  }, [engine]);
  return (
    <>
      <button
        onClick={() =>
          updatePresentation({
            color: presentation.color === "#d33" ? "#36c" : "#d33",
          })
        }
      >
        Change line style
      </button>
      <button
        onClick={() =>
          updatePresentation({ pathVersion: presentation.pathVersion + 1 })
        }
      >
        Replace custom path
      </button>
      <button
        onClick={() =>
          updatePresentation({ labelVersion: presentation.labelVersion + 1 })
        }
      >
        Replace custom label
      </button>
      <button onClick={() => setVersion((current) => current + 1)}>
        Unrelated rerender {version}
      </button>
      <Engine
        ref={setEngine}
        style={{
          width: 620,
          height: 380,
          position: "relative",
          background: "#eee",
        }}
      >
        <NodeGraph callbacks={callbacks}>
          {lines.map((line) =>
            line.id === "custom-line" ? (
              <Line key={line.id} {...line} geometryWriter={geometryWriter}>
                <svg
                  ref={svg}
                  data-testid="custom-svg"
                  data-line-id={line.id}
                  width="4"
                  height="4"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    overflow: "visible",
                    pointerEvents: "none",
                  }}
                >
                  <path
                    key={presentation.pathVersion}
                    ref={path}
                    data-testid="custom-path"
                    fill="none"
                    stroke={presentation.color}
                    strokeWidth={3}
                  />
                </svg>
                <div
                  key={presentation.labelVersion}
                  ref={label}
                  data-testid="custom-label"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    pointerEvents: "none",
                  }}
                >
                  Connection {presentation.labelVersion}
                </div>
              </Line>
            ) : (
              <Line key={line.id} {...line} />
            ),
          )}
          {nodes.map((node) => (
            <Node
              key={node.id}
              id={node.id}
              initialGeometry={{ x: node.x, y: node.y, width: 100, height: 60 }}
              elementProps={{ "data-testid": node.id }}
              style={{ background: version % 2 ? "#fff8cc" : "white", border: "1px solid black" }}
            >
              <strong>{node.id}</strong>
              <Connector
                id={node.port}
                name={node.port}
                rules={{
                  maxIncoming: node.source ? 0 : "unlimited",
                  maxOutgoing: node.source ? "unlimited" : 0,
                  allowParallel: true,
                }}
                data={{ testid: node.port }}
                style={{ width: 16, height: 16 }}
              />
            </Node>
          ))}
        </NodeGraph>
      </Engine>
    </>
  );
}
