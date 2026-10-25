<script lang="ts">
  import {
    getContext,
    onMount,
    untrack,
    type Component,
    type Snippet,
  } from "svelte";
  import type { Engine } from "@snap-engine/core";
  import { observeActivation } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  import type {
    CanonicalGraphSnapshot,
    ControlledGraphCallbacks,
    LineRenderEntry,
    SavedLineGeometry,
  } from "@snap-engine/snapline";
  import { LinePresentation } from "../internal/line-presentation";
  import Line from "./Line.svelte";

  let {
    children,
    initialGraph = { lines: [] },
    initialLineGeometry = [],
    lineComponent = Line,
    resolveLineComponent,
    onLineChangeRequest,
    onDiagnosticsChanged,
  }: ControlledGraphCallbacks & {
    children?: Snippet;
    initialGraph?: CanonicalGraphSnapshot;
    initialLineGeometry?: readonly SavedLineGeometry[];
    lineComponent?: Component<{ line: LineRenderEntry }>;
    resolveLineComponent?: (
      line: LineRenderEntry,
    ) => Component<{ line: LineRenderEntry }> | null | undefined;
  } = $props();

  const engine = getContext<Engine>("engine");
  const presentation = untrack(
    () => new LinePresentation(initialGraph, initialLineGeometry),
  );
  let entries = $state.raw(presentation.entries);
  const parent = getRuntimeParent();
  onMount(() => {
    const unsubscribe = presentation.subscribe(() => {
      entries = presentation.entries;
    });
    const release = observeActivation(parent, () =>
      presentation.attach(engine, {
        onLineChangeRequest: (request) => onLineChangeRequest(request),
        onDiagnosticsChanged: (diagnostics) =>
          onDiagnosticsChanged?.(diagnostics),
      }),
    );
    return () => {
      unsubscribe();
      release();
    };
  });

  /** Replaces the canonical document, including calls made before runtime attachment. */
  export function setCanonicalGraph(snapshot: CanonicalGraphSnapshot): void {
    presentation.setCanonicalGraph(snapshot);
    entries = presentation.entries;
  }

  /** Runs pending topology reconciliation after attachment. */
  export function flush(): void {
    presentation.flush();
  }
</script>

{#each entries as line (line.id)}
  {@const Renderer = resolveLineComponent?.(line) ?? lineComponent}
  <Renderer {line} />
{/each}
{@render children?.()}
