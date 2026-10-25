import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Engine as CoreEngine } from "@snap-engine/core";
import { Engine, useSnapEngine } from "@snap-engine/core/react";
import { Camera, Background } from "@snap-engine/snapzap/react";
import { ControlledGraph, Node, Connector } from "@snap-engine/snapline/react";
import { Container, Item } from "@snap-engine/snapsort/react";
import {
  armFailure,
  armPendingStageFailure,
  mountFailureProbe,
} from "../../../shared/failure-fixture";

/** Exercises frame notifications and real pointer ownership inside a framework scene. */
function Probe() {
  const engine = useSnapEngine();
  const element = useRef<HTMLButtonElement>(null);
  const [frames, setFrames] = useState(0);
  const [pointers, setPointers] = useState(0);
  useEffect(
    () =>
      mountFailureProbe(
        engine,
        element.current!,
        () => setFrames((value) => value + 1),
        () => setPointers((value) => value + 1),
      ),
    [engine],
  );
  return (
    <button
      type="button"
      ref={element}
      data-testid="drag-target"
      style={{
        position: "relative",
        zIndex: 1,
        width: 120,
        height: 80,
        background: "#ddd",
        touchAction: "none",
      }}
    >
      Drag here <output data-testid="frames">{frames}</output>{" "}
      <output data-testid="pointers">{pointers}</output>
    </button>
  );
}

/** Includes graph and sortable mirrors so retirement exercises all asset lifetimes. */
function Scene() {
  return (
    <Camera>
      <Background />

        <Probe />

      <ControlledGraph
        initialGraph={{ lines: [] }}
        onLineChangeRequest={() => []}
      >
        <Node id="saved-node" x={170} y={90} width={100} height={60}>
          Node
          <Connector id="saved-connector" name="out" />
        </Node>
      </ControlledGraph>
      <Container itemId="list" style={{ position: "absolute", top: 170 }}>
        <Item itemId="first">Sortable content</Item>
      </Container>
    </Camera>
  );
}

/** Keeps a healthy neighbor mounted while the other engine fails, rerenders, or is replaced. */
function FailureFixture() {
  const left = useRef<CoreEngine>(null);
  const [version, setVersion] = useState(0);
  const [generation, setGeneration] = useState(0);
  const [mounted, setMounted] = useState(true);
  const [debug, setDebug] = useState(false);
  const [pending, setPending] = useState(false);
  const parameters = new URLSearchParams(location.search);
  const intrinsic = parameters.has("intrinsic");
  const boxSizing =
    parameters.get("boxSizing") === "border-box" ? "border-box" : "content-box";
  return (
    <>
      <button
        id="block-stage"
        onClick={() =>
          armPendingStageFailure(left.current!, () => setPending(true))
        }
      >
        Block stage
      </button>
      <output id="pending-stage">{pending ? "pending" : "idle"}</output>
      <button
        id="fail-stage"
        onClick={() => armFailure(left.current!, "stage")}
      >
        Fail stage
      </button>
      <button
        id="fail-animation"
        onClick={() => armFailure(left.current!, "animation")}
      >
        Fail animation
      </button>
      <button
        id="fail-frame"
        onClick={() => armFailure(left.current!, "frame")}
      >
        Fail frame
      </button>
      <button id="fail-drag" onClick={() => armFailure(left.current!, "drag")}>
        Fail drag
      </button>
      <button
        id="rerender"
        onClick={() => {
          setVersion((value) => value + 1);
          setDebug((value) => !value);
        }}
      >
        Rerender {version}
      </button>
      <button id="replace" onClick={() => setGeneration((value) => value + 1)}>
        Replace
      </button>
      <button id="unmount" onClick={() => setMounted(false)}>
        Unmount
      </button>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 20 }}>
        {mounted && (
          <Engine
            key={generation}
            ref={left}
            id="failed-canvas"
            debug={debug}
            style={{
              width: 320,
              height: intrinsic ? "auto" : 240,
              padding: intrinsic ? 20 : 0,
              border: intrinsic ? "3px solid" : "none",
              boxSizing,
            }}
          >
            {intrinsic ? (

                <div data-testid="intrinsic-content" style={{ height: 100 }}>
                  <Probe />
                </div>

            ) : (
              <Scene />
            )}
          </Engine>
        )}
        <Engine id="healthy-canvas" style={{ width: 320, height: 240 }}>
          <Scene />
        </Engine>
      </div>
    </>
  );
}
createRoot(document.getElementById("failure-root")!).render(
  <StrictMode>
    <FailureFixture />
  </StrictMode>,
);
