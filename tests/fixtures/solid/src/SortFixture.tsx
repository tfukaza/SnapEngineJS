import { createStore, reconcile, unwrap } from "solid-js/store";
import { createSignal, For, type JSX } from "solid-js";
import { Engine } from "@snap-engine/core/solid";
import { Container, Item, Ghost, Handle } from "@snap-engine/snapsort/solid";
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

/** Renders nested keyed collections entirely through Solid state. */
function Entries(props: { tree: SortTree<string> }): JSX.Element {
  return (
    <For each={props.tree.entries}>
      {(entry) =>
        entry.isGhost ? (
          <Ghost ghost={entry.ghost} />
        ) : entry.childTree ? (
          <Container
            itemId={entry.itemId}
            data-list={entry.itemId}
            style={{
              width: "180px",
              "min-height": "230px",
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
        )
      }
    </For>
  );
}

/** Exercises cross-container identity retirement and root-owned commits. */
export function SortFixture(props: { mode: SortMode }): JSX.Element {
  const [tree, setTree] = createStore(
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
  let engine!: CoreEngine;
  let root!: ContainerObject;
  const [immediate, setImmediate] = createSignal("");
  const apply = (event: SortChange) =>
    setTree(reconcile(applySortChange(unwrap(tree), event), { key: "itemId" }));
  const move = (id: string) => {
    const target = engine.query
      .all(ContainerObject)
      .find((container) => container.itemId === id)!;
    root.moveItem("a", target, 0);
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
      <output id="immediate">{immediate()}</output>
      <Engine
        ref={(value) => {
          engine = value;
        }}
        style={{ height: "500px" }}
      >
        <Container
          itemId="root"
          ref={(value) => {
            root = value;
          }}
          config={{
            mode: props.mode,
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
