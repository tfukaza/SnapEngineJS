import { render } from "svelte/server";
import Fixture from "../Fixture.svelte";
/** Uses the same source component for server markup and client hydration. */
export function renderFixture(url: string): string {
  return render(Fixture, { props: { url } }).body;
}
