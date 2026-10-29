import { mount } from "svelte";
import Fixture from "./Fixture.svelte";
mount(Fixture, {
  target: document.getElementById("ssr-root")!,
  props: { url: location.href },
});
