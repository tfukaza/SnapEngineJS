import { render } from "solid-js/web";
import { Fixture } from "./Fixture";
render(
  () => <Fixture url={location.href} />,
  document.getElementById("ssr-root")!,
);
