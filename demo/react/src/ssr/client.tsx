import {
  fixtureOptions,
  type SsrFixtureControls,
} from "../../../shared/ssr-fixture";
import { hydrateRoot } from "react-dom/client";
import { Fixture } from "./Fixture";
const controls = window as unknown as SsrFixtureControls;
controls.startHydration = () => {
  const root = hydrateRoot(
    document.getElementById("ssr-root")!,
    <Fixture {...fixtureOptions(location.href)} />,
  );
  controls.unmountFixture = () => root.unmount();
};
