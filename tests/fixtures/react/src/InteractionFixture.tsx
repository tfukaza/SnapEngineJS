import { Fragment, useRef, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import { Camera } from "@snap-engine/snapzap/react";
import { NodeGraph, Node } from "@snap-engine/snapline/react";
import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/react";
import {
  applySortChange,
  createSortEntry,
  defaultAnimations,
  type Container as ContainerObject,
  type SortChange,
} from "@snap-engine/snapsort";
import { cardSizes, createScenarioTree } from "../../shared/sort-scenarios";

/** Native keyed React fixture for imperative, animated, and composed sorting. */
export function InteractionFixture({ url }: { url: string }) {
  const params = new URL(url, "http://localhost").searchParams;
  const wrapped = params.has("wrapped");
  const [tree, setTree] = useState(() => createScenarioTree(wrapped));
  const [visible, setVisible] = useState(true);
  const [report, setReport] = useState("");
  const root = useRef<ContainerObject>(null);
  const apply = (event: SortChange) =>
    setTree((current) => applySortChange(current, event));
  const list = (
    <Container
      ref={root}
      itemId="scenario"
      data-testid="scenario-list"
      config={{
        mode:
          params.get("mode") === "progressive" ? "progressive" : "euclidean",
        direction: wrapped ? "row" : "column",
        wrap: wrapped ? "auto" : "nowrap",
        animation: params.has("animated") ? defaultAnimations : null,
        callbacks: {
          onItemMove: apply,
          onItemRemove: apply,
          onItemSwap: apply,
          onGhostChange: apply,
        },
      }}
      style={{
        width: wrapped ? "360px" : "180px",
        gap: "8px",
        alignItems: "flex-start",
        padding: "10px",
        border: "1px solid navy",
      }}
    >
      {tree.entries.map((entry) => (
        <Fragment key={entry.itemId}>
          {entry.isGhost ? (
            <Ghost ghost={entry.ghost} />
          ) : (
            <Item
              itemId={entry.itemId}
              style={{
                width: `${wrapped ? cardSizes[entry.itemId].width : 160}px`,
                height: `${wrapped ? cardSizes[entry.itemId].height : 50}px`,
                background: "#cef",
                border: "1px solid black",
                padding: 0,
              }}
            >
              <Handle
                role="button"
                aria-label={`Card ${entry.itemId}`}
                style={{ width: "100%", height: "100%" }}
              >
                {entry.value}
              </Handle>
            </Item>
          )}
        </Fragment>
      ))}
    </Container>
  );
  return (
    <>
      <button
        id="move-end"
        onClick={() =>
          setReport(
            String(
              root.current!.moveItem(
                "a",
                root.current!,
                root.current!.itemOrderedList.length,
              ),
            ),
          )
        }
      >
        Move a to end
      </button>
      <button
        id="move-start"
        onClick={() =>
          setReport(String(root.current!.moveItem("a", root.current!, 0)))
        }
      >
        Move a to start
      </button>
      <button
        id="remove-a"
        onClick={() => setReport(String(root.current!.removeItem("a")))}
      >
        Remove a
      </button>
      <button
        id="restore-a"
        onClick={() =>
          setTree((current) => ({
            entries: [createSortEntry("a", "a"), ...current.entries],
          }))
        }
      >
        Restore a
      </button>
      <button id="toggle-list" onClick={() => setVisible((value) => !value)}>
        Toggle list
      </button>
      <output id="command-result">{report}</output>
      <output id="scenario-order">
        {tree.entries
          .filter((entry) => !entry.isGhost)
          .map((entry) => entry.itemId)
          .join(",")}
      </output>
      <Engine
        ref={(engine) => {
          if (engine) Object.assign(window, { fixtureEngine: engine });
        }}
        style={{ height: "650px", width: "1000px" }}
      >
        <Camera panLock cameraConfig={{ initialOrigin: "top-left" }}>
          {visible &&
            (params.has("nested") ? (
              <NodeGraph>
                <Node
                  id="sort-node"
                  initialGeometry={{ x: 180, y: 100, width: 230, height: 330 }}
                  style={{ background: "#fed" }}
                >
                  <header data-testid="node-handle" style={{ height: "40px" }}>
                    Drag node
                  </header>
                  {list}
                </Node>
              </NodeGraph>
            ) : (
              list
            ))}
        </Camera>
      </Engine>
    </>
  );
}
