import type { Framework } from "$lib/frameworks";

/**
 * Landing-page quick start. Mirrors docs/snapsort/01_learn/02_setup.mdx —
 * keep these in step when that page changes.
 */
export const installCommands: Record<Framework, string> = {
  svelte: "npm install @snap-engine/snapsort @snap-engine/core",
  react:
    "npm install @snap-engine/snapsort @snap-engine/core react react-dom",
  vanilla: "npm install @snap-engine/snapsort @snap-engine/core",
};

export const sampleLanguages: Record<Framework, string> = {
  svelte: "svelte",
  react: "tsx",
  vanilla: "javascript",
};

const svelteSample = [
  '<script lang="ts">',
  '  import { Engine } from "@snap-engine/core/svelte";',
  '  import { Container, Ghost, Item } from "@snap-engine/snapsort/svelte";',
  "  import {",
  "    createSortEntries,",
  "    createSortTree,",
  "    applySortChange,",
  "    type ContainerCallbacks,",
  "    type GhostChangeEvent,",
  "    type ItemMoveEvent,",
  '  } from "@snap-engine/snapsort";',
  "",
  "  let tasks = $state.raw(",
  "    createSortTree(createSortEntries([",
  '      { id: "design", label: "Design" },',
  '      { id: "build", label: "Build" },',
  '      { id: "ship", label: "Ship" },',
  "    ], (task) => task.id)),",
  "  );",
  "",
  "  function onItemMove(event: ItemMoveEvent) {",
  "    tasks = applySortChange(tasks, event);",
  "  }",
  "  function onGhostChange(event: GhostChangeEvent) {",
  "    tasks = applySortChange(tasks, event);",
  "  }",
  "  const callbacks = {",
  "    onItemMove,",
  "    onGhostChange,",
  "  } satisfies ContainerCallbacks;",
  "</" + "script>",
  "",
  '<Engine id="quick-start">',
  "  <Container",
  '    itemId="quick-start-root"',
  "    config={{ callbacks }}",
  "  >",
  "    {#each tasks.entries as entry (entry.itemId)}",
  "      {#if entry.isGhost}",
  "        <Ghost ghost={entry.ghost} />",
  "      {:else}",
  "        <Item itemId={entry.itemId}>{entry.value.label}</Item>",
  "      {/if}",
  "    {/each}",
  "  </Container>",
  "</Engine>",
].join("\n");

const reactSample = `import { useState } from "react";
import { Engine } from "@snap-engine/core/react";
import { Container, Ghost, Item } from "@snap-engine/snapsort/react";
import {
  applySortChange,
  createSortEntries,
  createSortTree,
  type GhostChangeEvent,
  type ItemMoveEvent,
} from "@snap-engine/snapsort";

function createInitialTasks() {
  return createSortTree(createSortEntries([
    { id: "design", label: "Design" },
    { id: "build", label: "Build" },
    { id: "ship", label: "Ship" },
  ], (task) => task.id));
}

export function QuickStart() {
  const [tasks, setTasks] = useState(createInitialTasks);

  function onItemMove(event: ItemMoveEvent) {
    setTasks((current) => applySortChange(current, event));
  }

  function onGhostChange(event: GhostChangeEvent) {
    setTasks((current) => applySortChange(current, event));
  }

  return (
    <Engine id="quick-start">
      <Container itemId="quick-start-root" config={{ callbacks: { onItemMove, onGhostChange } }}>
        {tasks.entries.map((entry) => entry.isGhost ? (
          <Ghost key={entry.itemId} ghost={entry.ghost} />
        ) : (
          <Item key={entry.itemId} itemId={entry.itemId}>{entry.value.label}</Item>
        ))}
      </Container>
    </Engine>
  );
}`;

const vanillaSample = `import { Engine } from "@snap-engine/core";
import { CollisionEngine } from "@snap-engine/core/collision";
import { Container, Item } from "@snap-engine/snapsort";

const root = document.querySelector("#quick-start");
const list = root.querySelector("[data-snapsort-container]");
const engine = new Engine();

engine.setCollisionEngine(new CollisionEngine());
engine.assignDom(root);

const container = new Container(engine, null, { itemId: "quick-start-root" });
container.element = list;

for (const element of list.querySelectorAll("[data-item-id]")) {
  const itemId = element.dataset.itemId;
  if (!itemId) throw new Error("Missing data-item-id");
  const item = new Item(engine, container, { itemId });
  item.element = element;
}`;

export const samples: Record<Framework, string> = {
  svelte: svelteSample,
  react: reactSample,
  vanilla: vanillaSample,
};
