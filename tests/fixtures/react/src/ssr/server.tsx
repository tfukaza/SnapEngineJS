import { renderToString } from "react-dom/server";
import { Fixture } from "../Fixture";
/** Uses the same source component for server markup and client hydration. */
export function renderFixture(url: string): string {
  return renderToString(<Fixture url={url} />);
}
