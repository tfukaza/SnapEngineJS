import { highlightDocsCode } from "$lib/server/highlight";

const standaloneExample = `import { Engine } from "@snap-engine/core";

const host = document.querySelector<HTMLElement>("#demo");
const engine = new Engine();

if (host) {
  engine.element = host;
  engine.hydrate();
}`;

const frameworkExamples = [
  {
    id: "svelte",
    label: "Svelte",
    language: "svelte",
    code: `<script>
  import { Engine } from "@snap-engine/core/svelte";
</script>

<Engine>
  <div>Interactive content</div>
</Engine>`,
  },
  {
    id: "react",
    label: "React",
    language: "tsx",
    code: `import { Engine } from "@snap-engine/core/react";

export function EngineSurface() {
  return (
    <Engine>
      <div>Interactive content</div>
    </Engine>
  );
}`,
  },
  {
    id: "vanilla",
    label: "Vanilla",
    language: "typescript",
    code: standaloneExample,
  },
] as const;

/** Prepares the design specimens' highlighted code on the server. */
export async function load() {
  const [standalone, tabs] = await Promise.all([
    highlightDocsCode(standaloneExample, "typescript"),
    Promise.all(
      frameworkExamples.map(async ({ id, label, language, code }) => ({
        id,
        label,
        html: await highlightDocsCode(code, language),
      })),
    ),
  ]);

  return { codeExamples: { standalone, tabs } };
}
