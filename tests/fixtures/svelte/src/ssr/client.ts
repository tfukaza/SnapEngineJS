import { hydrate } from "svelte";
import Fixture from "../Fixture.svelte";
import { captureHydrationTargets } from "../../../shared/hydration";
captureHydrationTargets();
hydrate(Fixture, {
  target: document.getElementById("ssr-root")!,
  props: { url: location.href },
});
