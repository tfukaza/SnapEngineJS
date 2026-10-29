import { isServer } from "solid-js/web";
import {
  children as resolveChildren,
  createRenderEffect,
  createSignal,
  createUniqueId,
  onCleanup,
  untrack,
  Show,
  type JSX,
} from "solid-js";
import { linePath, savedLineSnapshot } from "../line-presentation";
import type {
  GeometryWriter,
  LineGeometrySnapshot,
  LineRecord,
  LineState,
  SavedLineGeometry,
} from "@snap-engine/snapline";
import { useNodeGraph } from "./NodeGraph";
export interface LineProps extends LineRecord {
  initialGeometry?: SavedLineGeometry | null;
  class?: string;
  pathClassName?: string;
  pathStyle?: JSX.CSSProperties;
  showArrow?: boolean;
  data?: Record<string, string>;
  children?: JSX.Element;
  geometryWriter?: GeometryWriter<LineGeometrySnapshot>;
}

/** Declares a connection and paints retained stock or custom geometry targets. */
export function Line(props: LineProps): JSX.Element {
  const graph = useNodeGraph();
  const content = resolveChildren(() => props.children);
  const identity = props.id;
  const markerId = `snapline-arrow-${createUniqueId()}`;
  const initial = props.initialGeometry;
  const seed =
    initial &&
    initial.lineId === identity &&
    initial.fromConnectorId === props.fromConnectorId &&
    initial.toConnectorId === props.toConnectorId
      ? savedLineSnapshot(initial)
      : null;
  const [state, setState] = createSignal<LineState | null>(null);
  let declaration: ReturnType<typeof graph.declareLine> | undefined;
  const [svg, setSvg] = createSignal<SVGSVGElement>();
  const [path, setPath] = createSignal<SVGPathElement>();
  const record = () => ({
    id: props.id,
    fromConnectorId: props.fromConnectorId,
    toConnectorId: props.toConnectorId,
    payload: props.payload,
  });
  const element = (
    <Show when={seed || state()}>
      <Show
        when={content() !== undefined}
        fallback={
          <svg
            ref={setSvg}
            data-snapline-type="connector-line"
            data-snapline-part="line"
            data-line-id={identity}
            class={props.class}
            {...Object.fromEntries(
              Object.entries(props.data ?? {}).map(([key, value]) => [
                `data-${key}`,
                value,
              ]),
            )}
            width="4"
            height="4"
            style={{
              overflow: "visible",
              "pointer-events": "none",
              position: "absolute",
              left: 0,
              top: 0,
              visibility: seed ? "visible" : "hidden",
              transform: seed
                ? `translate3d(${seed.start.x}px, ${seed.start.y}px, 0)`
                : undefined,
              "will-change": "transform",
            }}
          >
            <path
              ref={setPath}
              data-snapline-part="line-path"
              class={props.pathClassName ?? "sl-connector-line"}
              d={seed ? linePath(seed) : undefined}
              marker-end={
                props.showArrow !== false ? `url(#${markerId})` : undefined
              }
              style={props.pathStyle}
            />
            <Show when={props.showArrow !== false}>
              <marker
                id={markerId}
                viewBox="0 0 24 24"
                refX="0"
                refY="12"
                orient="auto"
              >
                <polygon
                  data-snapline-part="line-arrow"
                  points="4,4 20,12 4,22"
                />
              </marker>
            </Show>
          </svg>
        }
      >
        {content()}
      </Show>
    </Show>
  );
  createRenderEffect(() =>
    untrack(() => {
      if (isServer) return;
      declaration = graph.declareLine(record());
      const stop = declaration.subscribe(setState);
      onCleanup(() => {
        stop();
        declaration?.destroy();
        declaration = undefined;
      });
    }),
  );
  createRenderEffect(() => {
    if (props.id !== identity)
      throw new Error("Changing Line identity requires remounting.");
    if (content() !== undefined && !props.geometryWriter)
      throw new Error("Custom Line children require geometryWriter.");
    declaration?.update(record());
  });
  createRenderEffect(() => {
    const line = state();
    const writer = props.geometryWriter;
    const svgElement = svg();
    const pathElement = path();
    void content();
    if (!line) return;
    const paint = (geometry: LineGeometrySnapshot) => {
      if (!line.geometryReady) return;
      if (writer) {
        writer(geometry);
        return;
      }
      if (!svgElement || !pathElement) return;
      svgElement.style.visibility = "visible";
      svgElement.style.transform = `translate3d(${geometry.start.x}px, ${geometry.start.y}px, 0)`;
      pathElement.setAttribute("d", linePath(geometry));
    };
    void props.payload;
    untrack(() => {
      onCleanup(line.bindGeometryWriter(paint));
      if (line.geometryReady) paint(line.geometrySnapshot);
    });
  });
  return element;
}
