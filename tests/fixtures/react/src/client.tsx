import { createRoot } from "react-dom/client";
import { Fixture } from "./Fixture";
createRoot(document.getElementById("ssr-root")!).render(
  <Fixture url={location.href} />,
);
