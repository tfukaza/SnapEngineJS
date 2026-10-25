import { fixtureOptions } from "../../../shared/ssr-fixture";
import { renderToString } from "react-dom/server";
import { Fixture } from "./Fixture";
/** Renders a fresh request without any browser globals. */
export function renderFixture(url = "/ssr"): string {
  return renderToString(<Fixture {...fixtureOptions(url)} />);
}
