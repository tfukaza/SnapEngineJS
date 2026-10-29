import { useNodeGraph } from "@snap-engine/snapline/react";
import { NodeState } from "@snap-engine/snapline";
import { Suspense, useContext, useRef, useState } from "react";
import { useSnapEngine } from "@snap-engine/core/react";
import { Item as ItemObject } from "@snap-engine/snapsort";
import {
  ContainerObjectContext,
  Item,
  Handle,
} from "@snap-engine/snapsort/react";

/** Retains an application-owned item while its framework binding unmounts and remounts. */
export function AdoptedItems() {
  const engine = useSnapEngine();
  const container = useContext(ContainerObjectContext)!;
  const [adopted] = useState(() => {
    const item = new ItemObject(engine, container, { itemId: "first" });
    item.metadata = { saved: true };
    return item;
  });
  const [visible, setVisible] = useState(true);
  const [selected, setSelected] = useState(false);
  const attempted = useRef(false);
  const [suspended, setSuspended] = useState(false);
  const [abandonedReport, setAbandonedReport] = useState("");
  const [report, setReport] = useState("");
  return (
    <>
      <button id="suspend-assets" onClick={() => setSuspended(true)}>
        Suspend assets
      </button>
      <button
        id="inspect-abandoned"
        onClick={() =>
          setAbandonedReport(
            JSON.stringify({
              attempted: attempted.current,
              nodes: engine.query
                .all(NodeState)
                .filter((node) => node.nodeId === "abandoned").length,
              items: container.itemOrderedList.filter(
                (item) => item.itemId === "abandoned",
              ).length,
            }),
          )
        }
      >
        Inspect abandoned
      </button>
      <output id="abandoned-report">{abandonedReport}</output>
      {suspended && (
        <Suspense fallback={<output id="suspended-assets">Pending</output>}>
          <AbandonedAssets
            onAttempt={() => {
              attempted.current = true;
            }}
          />
        </Suspense>
      )}
      <button id="toggle-item" onClick={() => setVisible((value) => !value)}>
        Toggle item
      </button>
      <button id="select-item" onClick={() => setSelected(true)}>
        Select item
      </button>
      <button
        id="inspect-item"
        onClick={() =>
          setReport(
            JSON.stringify({
              active: adopted.hydrated,
              destroyed: adopted.destroyed,
              selected: adopted.selected,
              saved: adopted.metadata.saved,
              members: container.itemOrderedList.filter(
                (item) => item === adopted,
              ).length,
            }),
          )
        }
      >
        Inspect item
      </button>
      <output id="item-report">{report}</output>
      {visible && (
        <Item item={adopted} itemId="first" selected={selected}>
          <Handle>First saved item</Handle>
        </Item>
      )}
      <Item itemId="second">Second saved item</Item>
    </>
  );
}

const neverReady = new Promise<void>(() => {});

/** Exercises React abandoning a subtree after constructors run under an active Engine. */
function AbandonedAssets({ onAttempt }: { onAttempt(): void }): never {
  const engine = useSnapEngine();
  const container = useContext(ContainerObjectContext)!;
  new NodeState(engine, useNodeGraph(), {
    id: "abandoned",
    initialGeometry: { x: 0, y: 0 },
  });
  new ItemObject(engine, container, { itemId: "abandoned" });
  onAttempt();
  throw neverReady;
}
