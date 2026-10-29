import { StrictMode, useEffect, useRef, useState } from "react";
import { Engine, useSnapEngine } from "@snap-engine/core/react";
import { Background, Camera } from "@snap-engine/snapzap/react";
import { CameraControl, Background as BackgroundObject } from "@snap-engine/snapzap";

function ContextStatus() {
  const engine = useSnapEngine();
  const [cameraControl, setCameraControl] = useState(null);
  useEffect(() => engine.query.subscribe(CameraControl, () => setCameraControl(engine.query.get(CameraControl))), [engine]);

  return (
    <output
      data-testid="snapzap-context-ready"
      data-engine-ready={String(Boolean(engine.containerElement))}
      data-camera-ready={String(Boolean(cameraControl?.camera))}
    >
      ready
    </output>
  );
}

function MountedScene({ debug, onEngine }) {
  const tiles = Array.from({ length: 36 }, (_, index) => {
    const column = index % 6;
    const row = Math.floor(index / 6);
    return {
      id: `tile-${index}`,
      label: `${column},${row}`,
      x: column * 240 - 600,
      y: row * 180 - 450,
    };
  });

  return (
    <Engine
      ref={onEngine}
      debug={debug}
      className="snapzap-react-canvas"
      data-testid="camera-engine"
      style={{ width: "100%" }}
    >
      <Camera className="snapzap-react-camera">
        <Background />
        <ContextStatus />
        <div className="snapzap-react-world">
          {tiles.map((tile) => (
            <div
              className="snapzap-react-tile"
              key={tile.id}
              style={{ transform: `translate(${tile.x}px, ${tile.y}px)` }}
            >
              {tile.label}
            </div>
          ))}
        </div>
      </Camera>
    </Engine>
  );
}

export default function SnapZapReactDemo() {
  const initializedCameras = useRef(new WeakSet());
  const [background, setBackground] = useState(null);
  const [cameraControl, setCameraControl] = useState(null);
  const [debug, setDebug] = useState(false);
  const [engine, setEngine] = useState(null);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (!engine) { setCameraControl(null); setBackground(null); return; }
    const stopCamera = engine.query.subscribe(CameraControl, () => setCameraControl(engine.query.get(CameraControl)));
    const stopBackground = engine.query.subscribe(BackgroundObject, () => setBackground(engine.query.get(BackgroundObject)));
    return () => { stopCamera(); stopBackground(); };
  }, [engine]);

  useEffect(() => {
    if (!cameraControl || initializedCameras.current.has(cameraControl)) {
      return;
    }
    initializedCameras.current.add(cameraControl);
    cameraControl.zoomBy(-0.35);
    cameraControl.setCameraPosition(-200, -120);
  }, [cameraControl]);

  return (
    <main className="snapzap-react-demo">
      <div className="snapzap-react-toolbar">
        <button
          data-testid="toggle-engine"
          onClick={() => setMounted((value) => !value)}
          type="button"
        >
          {mounted ? "Unmount" : "Mount"}
        </button>
        <button
          data-testid="toggle-debug"
          onClick={() => setDebug((value) => !value)}
          type="button"
        >
          Debug
        </button>
        <output
          data-testid="snapzap-query-status"
          data-background-ready={String(Boolean(background))}
          data-camera-ready={String(Boolean(cameraControl))}
          data-engine-ready={String(Boolean(engine))}
        >
          query
        </output>
      </div>
      {mounted ? (
        <StrictMode>
          <MountedScene
            debug={debug}
            onEngine={setEngine}
          />
        </StrictMode>
      ) : null}
    </main>
  );
}
