import type { JSX } from "solid-js";
import { Engine, type EngineProps } from "@snap-engine/core/solid";
import {
  Camera,
  type CameraProps,
  type BackgroundProps,
} from "@snap-engine/snapzap/solid";
import {
  Container,
  Item,
  type ContainerProps,
  type ItemProps,
  type GhostProps,
  type HandleProps,
} from "@snap-engine/snapsort/solid";
import {
  NodeGraph,
  Node,
  Connector,
  Line,
  type NodeGraphProps,
  type NodeProps,
  type ConnectorProps,
  type LineProps,
  type GroupProps,
  type ResizeRegionProps,
  type SelectProps,
  type PlacementProps,
  type GraphCameraProps,
  type CameraControlsProps,
  type MinimapProps,
} from "@snap-engine/snapline/solid";

export type SolidPublicProps =
  | EngineProps
  | CameraProps
  | BackgroundProps
  | ContainerProps
  | ItemProps
  | GhostProps
  | HandleProps
  | NodeGraphProps
  | NodeProps
  | ConnectorProps
  | LineProps
  | GroupProps
  | ResizeRegionProps
  | SelectProps
  | PlacementProps<string>
  | GraphCameraProps
  | CameraControlsProps
  | MinimapProps;

/** Compiles native Solid events, object refs, CSS properties, and graph topology. */
export function SolidApi(): JSX.Element {
  return (
    <Engine
      ref={(engine) => {
        engine.hydrate();
      }}
    >
      <Camera panLock={false}>
        <Container
          itemId="root"
          ref={(container) => {
            container.selected = false;
          }}
        >
          <Item
            itemId="a"
            onPointerDown={(event) => {
              event.currentTarget.focus();
            }}
            style={{ "background-color": "red" }}
          />
        </Container>
        <NodeGraph>
          <Node id="n" initialGeometry={{ x: 0, y: 0 }}>
            <Connector id="c" name="port">
              {(bind) => <svg ref={bind.ref} />}
            </Connector>
          </Node>
          <Line id="l" fromConnectorId="c" toConnectorId="d" />
        </NodeGraph>
      </Camera>
    </Engine>
  );
}

// @ts-expect-error Domain identity is mandatory for sortable items.
export const missingItemIdentity = <Item />;
// @ts-expect-error Connectors require a stable domain ID.
export const missingConnectorIdentity = <Connector name="port" />;
// @ts-expect-error Resize directions are constrained by the shared domain API.
export const invalidResize: ResizeRegionProps = { handle: "sideways" };
