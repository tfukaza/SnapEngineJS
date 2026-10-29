import { hydrate } from "solid-js/web";
import { Fixture } from "../Fixture";
import { captureHydrationTargets } from "../../../shared/hydration";
captureHydrationTargets();
hydrate(
  () => <Fixture url={location.href} />,
  document.getElementById("ssr-root")!,
);
