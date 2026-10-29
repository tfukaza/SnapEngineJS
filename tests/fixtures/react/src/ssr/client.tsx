import { hydrateRoot } from "react-dom/client";
import { Fixture } from "../Fixture";
import { captureHydrationTargets } from "../../../shared/hydration";
captureHydrationTargets();
hydrateRoot(
  document.getElementById("ssr-root")!,
  <Fixture url={location.href} />,
);
