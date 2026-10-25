import { expect, test } from "bun:test";
import { CameraControl } from "@snap-engine/snapzap";
import { createEngineEnvironment } from "../../_support/engine";

test("camera configuration is inert and competing controllers leave the active camera intact", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const first = new CameraControl(engine);
  const second = new CameraControl(engine);
  try {
    first.setCameraConfig({ initialOrigin: "center" });
    first.assignDom(environment.document.createElement("div"));
    second.assignDom(environment.document.createElement("div"));
    first.hydrate();
    const camera = engine.camera;
    expect(() => second.hydrate()).toThrow("active camera");
    expect(engine.camera).toBe(camera);
    expect(engine.edgePanController).toBe(first);
    expect(second.hydrated).toBe(false);
    first.dehydrate();
    second.hydrate();
    expect(engine.edgePanController).toBe(second);
  } finally {
    first.destroy(false);
    second.destroy(false);
    environment.cleanup();
  }
});

test("edge panning runs only during the controller's current hydration lifetime", async () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const control = new CameraControl(engine, { edgePan: { enabled: true } });
  control.assignDom(environment.document.createElement("div"));
  const position = {
    x: -10,
    y: -10,
    screen: { x: -10, y: -10 },
    camera: { x: -10, y: -10 },
  };
  let frames = 0;
  const onFrame = () => {
    frames++;
  };
  try {
    control.startEdgePan(1, position, onFrame);
    await environment.runFrame();
    await environment.runFrame();
    expect(frames).toBe(0);
    control.hydrate();
    control.startEdgePan(1, position, onFrame);
    await environment.runFrame();
    await environment.runFrame();
    expect(frames).toBe(1);
    control.dehydrate();
    control.startEdgePan(2, position, onFrame);
    await environment.runFrame();
    await environment.runFrame();
    expect(frames).toBe(1);
    control.hydrate();
    control.startEdgePan(3, position, onFrame);
    await environment.runFrame();
    await environment.runFrame();
    expect(frames).toBe(2);
  } finally {
    control.destroy(false);
    environment.cleanup();
  }
});
