import { Fragment, useRef, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/react";
import {
  Container as ContainerObject,
  applySortChange,
  createSortEntries,
  createSortEntry,
  createSortTree,
  type SortTree,
  type SortMode,
  type SortChange,
} from "@snap-engine/snapsort";
import type { Engine as CoreEngine } from "@snap-engine/core";

/** React keys preserve enclosing containers across immutable tree updates. */
function Entries({ tree }: { tree: SortTree<string> }) {
  return (
    <>
      {tree.entries.map((entry) => (
        <Fragment key={entry.itemId}>
          {entry.isGhost ? (
            <Ghost ghost={entry.ghost} />
          ) : entry.childTree ? (
            <Container
              itemId={entry.itemId}
              data-list={entry.itemId}
              style={{
                width: "180px",
                minHeight: "230px",
                border: "2px solid navy",
                padding: "10px",
              }}
            >
              <Entries tree={entry.childTree} />
            </Container>
          ) : (
            <Item
              itemId={entry.itemId}
              style={{
                width: "150px",
                height: "50px",
                background: "#cef",
                margin: "4px",
              }}
            >
              <Handle tabIndex={0} style={{ width: "100%", height: "100%" }}>
                {entry.value}
              </Handle>
            </Item>
          )}
        </Fragment>
      ))}
    </>
  );
}

/** Exercises the same collection contract as the other framework fixtures. */
export function SortFixture({ mode }: { mode: SortMode }) {
  const [tree, setTree] = useState(() =>
    createSortTree([
      createSortEntry(
        "Left",
        "left",
        createSortTree(createSortEntries(["a", "b"], (value) => value)),
      ),
      createSortEntry(
        "Right",
        "right",
        createSortTree(createSortEntries(["c", "d"], (value) => value)),
      ),
    ]),
  );
  const engine = useRef<CoreEngine>(null);
  const root = useRef<ContainerObject>(null);
  const [immediate, setImmediate] = useState("");
  const apply = (event: SortChange) =>
    setTree((current) => applySortChange(current, event));
  const move = (id: string) => {
    const target = engine
      .current!.query.all(ContainerObject)
      .find((container) => container.itemId === id)!;
    root.current!.moveItem("a", target, 0);
    const item = target.itemOrderedList.find((item) => item.itemId === "a");
    setImmediate(
      `${item?.hydrated}:${item?.element?.isConnected}:${item?.element?.closest("[data-list]")?.getAttribute("data-list")}`,
    );
  };
  return (
    <>
      <button id="right" onClick={() => move("right")}>
        Right
      </button>
      <button id="left" onClick={() => move("left")}>
        Left
      </button>
      <output id="immediate">{immediate}</output>
      <Engine ref={engine} style={{ height: "500px" }}>
        <Container
          itemId="root"
          ref={root}
          config={{
            mode,
            direction: "row",
            callbacks: {
              onItemMove: apply,
              onItemSwap: apply,
              onItemRemove: apply,
              onGhostChange: apply,
            },
          }}
          style={{ gap: "30px" }}
        >
          <Entries tree={tree} />
        </Container>
      </Engine>
    </>
  );
}
