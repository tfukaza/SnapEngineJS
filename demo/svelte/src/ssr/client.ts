import {
  fixtureOptions,
  type SsrFixtureControls,
} from "../../../shared/ssr-fixture";
import { hydrate, unmount } from "svelte";
import Fixture from "./Fixture.svelte";
const controls = window as unknown as SsrFixtureControls;
controls.startHydration = () => {
  const instance = hydrate(Fixture, {
    props: fixtureOptions(location.href),
    target: document.getElementById("ssr-root")!,
  });
  controls.unmountFixture = () => {
    void unmount(instance);
  };
};
