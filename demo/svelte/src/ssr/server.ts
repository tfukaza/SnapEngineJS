import { fixtureOptions } from "../../../shared/ssr-fixture";
import { render } from "svelte/server";
import Fixture from "./Fixture.svelte";
/** Renders a fresh request without any browser globals. */
export function renderFixture(url = "/ssr"): string {
  return render(Fixture, { props: fixtureOptions(url) }).body;
}
