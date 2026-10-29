import {
  createRenderEffect,
  createSignal,
  onCleanup,
  Show,
  useContext,
  type JSX,
} from "solid-js";
import { useSnapEngine } from "@snap-engine/core/solid";
import { createAttachment } from "@snap-engine/core/internal/solid";
import {
  ConnectorState,
  type ConnectorRules,
  type ConnectorCallbacks,
  type ConnectorSurfaceStrategy,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { NodeStateContext } from "./Node";
export interface ConnectorProps {
  id: string;
  name: string;
  class?: string;
  style?: JSX.CSSProperties;
  metadata?: SnapLineMetadata;
  callbacks?: ConnectorCallbacks;
  edgePan?: boolean;
  rules?: Partial<ConnectorRules>;
  surfaceStrategies?: readonly ConnectorSurfaceStrategy[];
  children?: (bind: {
    ref: (element: HTMLElement | SVGElement | null) => void;
  }) => JSX.Element;
  colliderRadius?: number;
  data?: Record<string, string>;
}

/** Binds a connector to a stock or application-rendered HTML/SVG surface. */
export function Connector(props: ConnectorProps): JSX.Element {
  const parent = useContext(NodeStateContext);
  if (!parent) throw new Error("Connector must be rendered inside Node.");
  const identity = props.id;
  const callbacks = { ...props.callbacks };
  const config = () => ({
    rules: props.rules,
    metadata: props.metadata ?? {},
    callbacks,
    edgePan: props.edgePan ?? true,
    surfaceStrategies: props.surfaceStrategies ?? [],
    colliderRadius: props.colliderRadius,
  });
  const connector = new ConnectorState(useSnapEngine(), parent, {
    id: identity,
    name: props.name,
    ...config(),
  });
  createRenderEffect(() => {
    if (props.id !== identity)
      throw new Error("Changing Connector identity requires remounting.");
    replaceCallbacks(callbacks, props.callbacks ?? {});
    connector.updateConfig(config());
  });
  const [host, setHost] = createSignal<HTMLElement | SVGElement | null>(null);
  /** Releases the matching input host when its native Solid owner is removed. */
  function bind(element: HTMLElement | SVGElement | null): void {
    setHost(element);
    if (element)
      onCleanup(() =>
        setHost((current) => (current === element ? null : current)),
      );
  }
  const element = (
    <Show
      keyed
      when={props.children}
      fallback={
        <div
          ref={bind}
          data-snapline-name={props.name}
          data-snapline-type="connector"
          data-snapline-part="connector-surface"
          {...Object.fromEntries(
            Object.entries(props.data ?? {}).map(([key, value]) => [
              `data-${key}`,
              value,
            ]),
          )}
          class={`connector ${(props.rules?.maxOutgoing ?? "unlimited") !== 0 ? "right" : "left"} ${props.class ?? ""}`.trim()}
          style={{ "pointer-events": "auto", ...props.style }}
        />
      }
    >
      {(render) => render({ ref: bind })}
    </Show>
  );
  createAttachment(connector, parent, host, () => {
    parent.addConnectorObject(connector);
    connector.bindElement(host());
    connector.hydrate();
    return () => connector.bindElement(null);
  });
  return element;
}
