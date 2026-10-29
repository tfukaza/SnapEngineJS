import { renderToString, generateHydrationScript } from "solid-js/web";
import { Fixture } from "../Fixture";
/** Renders the same component tree used by the browser hydration fixture. */
export function renderFixture(url: string) {
  return (
    generateHydrationScript() + renderToString(() => <Fixture url={url} />)
  );
}
