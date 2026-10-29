<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import {
    createSortEntries,
    createSortTree,
    applySortChange,
  } from "@snap-engine/snapsort";
  import { Container } from "@snap-engine/snapsort/svelte";
  import { sortTreeCallbacks } from "../snapsort-tree";
  import ItemApiEntries from "./ItemApiEntries.svelte";

  let fixture = $state.raw(
    createSortTree(
      createSortEntries(["generated", "adopted"] as const, (kind) =>
        `item-api-${kind}`,
      ),
    ),
  );
  const callbacks = sortTreeCallbacks(
    (event) => (fixture = applySortChange(fixture, event)),
  );

  function unmountItems() {
    fixture = { ...fixture, entries: [] };
  }
</script>

<section data-testid="item-api-fixture">
  <Engine id="item-api-engine">
    <Container itemId="item-api-root" config={{ direction: "column", callbacks }}>
      <ItemApiEntries entries={fixture.entries} onUnmount={unmountItems} />
    </Container>
  </Engine>
</section>
