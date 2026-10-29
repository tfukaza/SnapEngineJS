<script lang="ts">
  import { goto } from "$app/navigation";
  import SnapButton from "$lib/components/SnapButton.svelte";
  import Slider from "$lib/components/Slider.svelte";
  import Toggle from "$lib/components/Toggle.svelte";
  import Checkbox from "$lib/components/Checkbox.svelte";
  import Radio from "$lib/components/Radio.svelte";
  import MaterialSurface from "$lib/components/MaterialSurface.svelte";
  import {
    defaultInsetSlotMaterialSettings,
  } from "$lib/components/materialSurface";
  import SnapDesignCodeTabs, {
    type SnapDesignCodeTab,
  } from "./SnapDesignCodeTabs.svelte";

  let {
    codeExamples,
  }: {
    codeExamples: {
      standalone: string;
      tabs: SnapDesignCodeTab[];
    };
  } = $props();

  let sliderValue = $state(75);
  let firstToggle = $state(true);
  let secondToggle = $state(false);
  let radioValue = $state("selected");
  let materialSliderValue = $state(75);
  let materialFirstToggle = $state(true);
  let materialSecondToggle = $state(false);
  let materialCheckboxes = $state([true, false, false]);
  let materialRadioValue = $state("selected");
  let dropdownValue = $state("SnapEngine");
  let dropdownOpen = $state(false);
</script>

<svelte:head>
  <title>SnapEngine Design Guidelines</title>
  <meta
    name="description"
    content="Color, typography, and interface specimens for SnapEngine."
  />
</svelte:head>

<div class="design-sheet">
  <header class="title-panel">
    <h1>SnapEngine<br />Design Guidelines</h1>
  </header>

  <section class="palette" aria-label="Color palette">
    <div class="swatch black" aria-label="Black, #000000">#000000</div>
    <div class="swatch orange" aria-label="Orange, #ff5d0f">#FF5D0F</div>
    <div class="swatch gray" aria-label="Light gray, #efefef">#EFEFEF</div>
    <div class="swatch paper" aria-label="Paper gray, #f6f6f6">#F6F6F6</div>
  </section>

  <section class="foundations" aria-label="Typography and code">
    <div class="type-specimen">
      <div class="heading-stack" aria-label="Heading scale">
        <p class="heading-one">Heading 1</p>
        <h2>Heading 2</h2>
        <h3>Heading 3</h3>
        <h4>Heading 4</h4>
        <h5>Heading 5</h5>
        <h6>Heading 6</h6>
      </div>
      <p class="body-specimen">
        Body copy should remain calm and readable across documentation, product
        interfaces, and longer explanations. A second sentence demonstrates the
        rhythm of a typical paragraph.
      </p>
      <p class="inline-elements">
        <a href="#ui-elements">Link</a>, <strong>strong</strong>,
        <em>emphasis</em>, <mark>highlight</mark>,
        <abbr title="Snap Design System">abbreviation</abbr>,
        <code>inlineCode()</code>, <kbd>⌘ K</kbd>,
        <samp>sample output</samp>, <del>deleted</del>,
        <ins>inserted</ins>, H<sub>2</sub>O, x<sup>2</sup>, and
        <small>small print</small>.
      </p>
    </div>

    <div class="code-specimens">
      <div class="standalone-code" aria-label="Standalone code example">
        {@html codeExamples.standalone}
      </div>
      <SnapDesignCodeTabs tabs={codeExamples.tabs} />
    </div>
  </section>

  <section id="ui-elements" class="controls-grid" aria-label="Interface controls">
    <div class="control-cell control-stack">
      <button class="documentation-button" type="button">Button</button>
      <button class="documentation-button is-active" type="button" aria-pressed="true">
        Active
      </button>
      <button class="documentation-button" type="button" disabled>
        Disabled
      </button>
    </div>

    <div class="control-cell">
      <input
        class="range"
        type="range"
        min="0"
        max="100"
        bind:value={sliderValue}
        style={`--slider-progress: ${sliderValue / 100}`}
        aria-label="Example slider"
      />
    </div>

    <div class="control-cell control-stack">
      <button
        class="specimen-switch"
        class:is-on={firstToggle}
        type="button"
        role="switch"
        aria-checked={firstToggle}
        aria-label="First example toggle"
        onclick={() => (firstToggle = !firstToggle)}
        ><span aria-hidden="true"></span></button
      >
      <button
        class="specimen-switch"
        class:is-on={secondToggle}
        type="button"
        role="switch"
        aria-checked={secondToggle}
        aria-label="Second example toggle"
        onclick={() => (secondToggle = !secondToggle)}
        ><span aria-hidden="true"></span></button
      >
    </div>

    <div class="control-cell selection-controls">
      <fieldset class="selection-group" aria-label="Checkboxes">
        {#each [1, 2, 3] as option}
          <label>
            <input class="checkbox" type="checkbox" checked={option === 1} aria-label={`Checkbox option ${option}`} />
            <span class="selection-indicator" aria-hidden="true"></span>
          </label>
        {/each}
      </fieldset>
      <fieldset class="selection-group" aria-label="Radio buttons">
        {#each ["selected", "second", "third"] as option, index}
          <label>
            <input class="radio" type="radio" name="design-radio" value={option} bind:group={radioValue} aria-label={`Radio option ${index + 1}`} />
            <span class="selection-indicator" aria-hidden="true"></span>
          </label>
        {/each}
      </fieldset>
    </div>

    <div class="control-cell">
      <SnapButton
        aria-label="Skeuomorphic documentation button"
        onclick={() => goto("/docs/snapengine/learn")}
        >Documentation</SnapButton
      >
    </div>

    <div class="control-cell">
      <Slider
        id="material-slider"
        min={0}
        max={100}
        step={1}
        fluid
        bind:value={materialSliderValue}
        aria-label="Skeuomorphic slider"
      />
    </div>

    <div class="control-cell control-stack">
      <Toggle
        bind:checked={materialFirstToggle}
        aria-label="First skeuomorphic toggle"
      />
      <Toggle
        bind:checked={materialSecondToggle}
        aria-label="Second skeuomorphic toggle"
      />
    </div>

    <div class="control-cell selection-controls">
      <fieldset class="selection-group" aria-label="Skeuomorphic checkboxes">
        {#each materialCheckboxes as _, index}
          <label>
            <Checkbox bind:checked={materialCheckboxes[index]} aria-label={`Skeuomorphic checkbox option ${index + 1}`} />
          </label>
        {/each}
      </fieldset>
      <fieldset class="selection-group" aria-label="Skeuomorphic radio buttons">
        {#each ["selected", "second", "third"] as option, index}
          <label>
            <Radio name="material-design-radio" value={option} bind:group={materialRadioValue} aria-label={`Skeuomorphic radio option ${index + 1}`} />
          </label>
        {/each}
      </fieldset>
    </div>

    <div class="control-cell dropdown-cell">
      <details class="dropdown" bind:open={dropdownOpen}>
        <summary aria-label={`Selected option: ${dropdownValue}`}>{dropdownValue}</summary>
        <div class="dropdown-options" role="group" aria-label="Options">
          {#each ["SnapEngine", "SnapSort", "SnapLine"] as option}
            <button
              type="button"
              aria-pressed={dropdownValue === option}
              onclick={(event) => {
                dropdownValue = option;
                dropdownOpen = false;
                event.currentTarget.closest("details")?.querySelector("summary")?.focus();
              }}
            >{option}</button>
          {/each}
        </div>
      </details>
    </div>

    <div class="control-cell container-example">
      <MaterialSurface
        depth="recessed"
        shape="rounded"
        radius={0}
        material={defaultInsetSlotMaterialSettings}
        color="#e9e9e9"
        creviceOutline={false}
        className="design-container-sample"
      />
    </div>
  </section>
</div>

<style lang="scss">
  :global(body:has(.design-sheet)) {
    background: #f6f6f6;
  }

  .design-sheet {
    --sheet-paper: #f6f6f6;
    --sheet-rule: #999;
    --sheet-guide: #ddd;
    --sheet-ink: #000;
    display: flex;
    width: var(--content-width);
    flex-direction: column;
    margin: 32px auto;
    color: var(--sheet-ink);
    font-family: var(--font-body);
  }

  .title-panel {
    display: grid;
    min-height: 330px;
    place-items: center;
    padding: 32px;
    border: 1px solid var(--sheet-rule);
    background: var(--sheet-paper);
    text-align: center;
    box-sizing: border-box;

    h1 {
      margin: 0;
      color: inherit;
      font-family: var(--font-body);
      font-size: clamp(36px, 4.4vw, 56px);
      font-weight: 500;
      letter-spacing: -0.055em;
      line-height: 1.05;
    }
  }

  .palette {
    width: 100%;
    gap: 0;
    align-items: stretch;
    display: grid;
    height: 102px;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin-top: 44px;
    border: 1px solid var(--sheet-rule);
  }

  .swatch {
    display: flex;
    align-items: flex-end;
    padding: 12px;
    font-family: monospace;
    font-size: 12px;
  }

  .black {
    background: #000;
    color: #fff;
  }
  .orange {
    background: var(--color-primary);
  }
  .gray {
    background: #efefef;
  }
  .paper {
    background: var(--sheet-paper);
  }

  .foundations {
    width: 100%;
    gap: 0;
    align-items: stretch;
    display: grid;
    min-height: 590px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-top: 80px;
    border: 1px solid var(--sheet-rule);
    background: var(--sheet-paper);
  }

  .inline-elements {
    margin: 24px 0 0;
    font-size: 14px;
    line-height: 2;

    a {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    mark,
    code,
    kbd,
    samp {
      padding: 2px 5px;
      border-radius: 3px;
    }

    mark {
      color: #fff;
      background: #000;
    }

    code,
    samp {
      background: #ececeb;
      font-family: var(--font-code);
    }

    kbd {
      color: white;
      background: #000;
      font-family: var(--font-code);
    }
  }

  .type-specimen,
  .code-specimens {
    --padding-guide-inset: 40px;
    position: relative;
    isolation: isolate;
    padding: 40px var(--padding-guide-inset);

    &::before {
      content: "";
      position: absolute;
      z-index: -1;
      left: var(--padding-guide-inset);
      right: var(--padding-guide-inset);
      top: 0;
      bottom: 0;
      border-left: 1px solid var(--sheet-guide);
      border-right: 1px solid var(--sheet-guide);
      pointer-events: none;
    }
  }

  .type-specimen {
    min-width: 0;
    border-right: 1px solid var(--sheet-rule);
  }

  .heading-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0;

    > * {
      margin: 0 0 var(--heading-margin, 16px);
      color: inherit;
      font-family: var(--font-label);
      font-weight: 400;
      line-height: 1.15;
      text-wrap: nowrap;

      &:last-child {
        margin-bottom: 0;
      }
    }

    .heading-one {
      --heading-margin: 32px;
      font-family: var(--font-body);
      font-size: 56px;
      font-weight: 500;
      letter-spacing: -0.055em;
    }

    h2 {
      --heading-margin: 28px;
      font-size: 40px;
    }
    h3 {
      --heading-margin: 24px;
      font-size: 32px;
    }
    h4 {
      --heading-margin: 20px;
      font-size: 26px;
    }
    h5 {
      font-size: 22px;
    }
    h6 {
      font-size: 18px;
    }
  }

  .body-specimen {
    max-width: 60ch;
    margin: 40px 0 0;
    font-size: 14px;
    line-height: 1.5;
  }

  .code-specimens {
    --code-block-padding: 24px;
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--padding-guide-inset);
  }

  .standalone-code {
    min-width: 0;
    border: 1px solid var(--sheet-rule);
    background: #fff;
  }

  .standalone-code :global(pre.shiki.display) {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: #fff !important;
    box-shadow: none;
  }

  .standalone-code :global(pre.shiki.display::before),
  .standalone-code :global(pre.shiki.display::after) {
    display: none;
  }

  .standalone-code :global(code) {
    display: block;
    padding: var(--code-block-padding) 0;
    overflow-x: auto;
    background: transparent !important;
    font-family: var(--font-code);
    font-size: 10px;
    line-height: 1.65;
  }

  .standalone-code :global(.line::before) {
    content: attr(data-line);
    display: inline-block;
    width: 3ch;
    margin-right: 16px;
    padding: 0 12px;
    border-right: 1px solid #ddd;
    color: #000;
    text-align: right;
    user-select: none;
  }

  .controls-grid {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    margin-top: 48px;
  }

  .control-cell {
    display: flex;
    min-width: 0;
    min-height: 278px;
    align-items: center;
    justify-content: center;
    padding: 32px;
    outline: 1px solid var(--sheet-rule);
    background: var(--sheet-paper);
    box-sizing: border-box;
  }

  .control-stack {
    flex-direction: column;
    gap: 10px;
  }

  .container-example {
    grid-column: span 3;
  }

  .control-cell.container-example {
    align-items: stretch;
    padding: 0;
    margin: 0;
    outline: none;
  }

  .container-example :global(.design-container-sample) {
    width: 100%;
    margin: 0;
    padding: 0;
    box-sizing: border-box;
    --material-content-padding: 0;
  }

  .container-example :global(.material-rim-overlay) {
    display: none;
  }

  .container-example :global(.material-surface-inset-shadow) {
    box-shadow:
      inset 5px 6px 10px rgb(0 0 0 / 22%),
      inset 1px 1px 2px rgb(0 0 0 / 18%),
      inset -1px -1px 1px rgb(255 255 255 / 65%);
  }


  .selection-controls {
    gap: 32px;
    padding-inline: 16px;
  }

  .selection-group {
    font-family: var(--font-label);
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
    font-size: 12px;

    label {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
    }
  }

  .design-sheet .range {
    --slider-fill: calc(7.5px + (100% - 15px) * var(--slider-progress));
    box-shadow: none;
    width: 100%;
    max-width: 200px;
    height: 4px;
    margin: 0;
    appearance: none;
    border-radius: 2px;
    background: linear-gradient(to right, #e84f08 0 var(--slider-fill), #d8d8d8 var(--slider-fill) 100%);
    cursor: pointer;

    &::-webkit-slider-thumb {
      width: 15px;
      height: 15px;
      appearance: none;
      box-shadow: none;
      border-radius: 50%;
      background: var(--color-primary);
      transition: background-color 120ms ease, box-shadow 120ms ease;
    }

    &::-moz-range-thumb {
      width: 15px;
      height: 15px;
      border: 0;
      box-shadow: none;
      border-radius: 50%;
      background: var(--color-primary);
      transition: background-color 120ms ease, box-shadow 120ms ease;
    }

    &:hover::-webkit-slider-thumb {
      background: #e84f08;
    }

    &:hover::-moz-range-thumb {
      background: #e84f08;
    }

    &:active::-webkit-slider-thumb {
      box-shadow: 0 0 0 7px rgb(0 0 0 / 10%);
    }

    &:active::-moz-range-thumb {
      box-shadow: 0 0 0 7px rgb(0 0 0 / 10%);
    }
  }

  .documentation-button,
  .dropdown {
    width: 100%;
    max-width: 205px;
    font-family: var(--font-label);
    font-size: 13px;
    text-align: center;
  }

  .documentation-button {
    display: block;
    max-width: 175px;
    min-height: 42px;
    padding: 12px 11px;
    border: 1px solid #b8b8b8;
    background: #000;
    color: #fff;
    text-decoration: none;
    box-sizing: border-box;
    box-shadow: inset 0 0 0 0 var(--sheet-paper);
    transition: box-shadow 160ms ease, background-color 160ms ease;
    cursor: pointer;
  }

  .documentation-button:hover:not(:disabled),
  .documentation-button:focus-visible,
  .documentation-button.is-active {
    box-shadow: inset 0 0 0 2px var(--sheet-paper);
  }

  .documentation-button:active:not(:disabled) {
    box-shadow: inset 0 0 0 4px var(--sheet-paper);
  }

  .documentation-button:disabled {
    border-color: #b8b8b8;
    background: #ddd;
    color: #777;
    cursor: not-allowed;
  }

  .design-sheet .specimen-switch {
    transition: box-shadow 140ms ease;
    position: relative;
    display: block;
    width: 38px;
    height: 20px;
    padding: 0;
    border: 1px solid #000;
    border-radius: 20px;
    background: transparent;
    box-shadow: none;
    cursor: pointer;
    overflow: hidden;

    &::before {
      content: "";
      position: absolute;
      inset: 0;
      background: var(--color-primary);
      clip-path: inset(0 100% 0 0);
      transition: clip-path 180ms ease;
    }

    span {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #000;
      transition: transform 180ms ease, background-color 180ms ease;
    }

    &.is-on::before {
      clip-path: inset(0);
    }
    &.is-on span {
      transform: translateX(18px);
      background: #fff;
    }
  }

  .design-sheet .specimen-switch:hover {
    box-shadow: 0 0 0 3px rgb(0 0 0 / 5%);
  }

  .design-sheet .specimen-switch:active {
    box-shadow: 0 0 0 5px rgb(0 0 0 / 9%);
  }

  .design-sheet .checkbox,
  .design-sheet .radio {
    position: absolute;
    left: 0;
    top: 0;
    width: 15.2px;
    height: 15.2px;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .selection-group label input + .selection-indicator {
    position: relative;
    flex: 0 0 15.2px;
    height: 15.2px;
    overflow: hidden;
    box-sizing: border-box;
    border: 1px solid #000;
    background: var(--sheet-paper);
    box-shadow: none;
    transition: box-shadow 140ms ease, background-color 140ms ease;
    border-radius: 0;

    &::before {
      content: "";
      position: absolute;
      // Preserve the 1px outline while reducing the original 11px fill to 8.8px.
      inset: 2.2px;
      width: auto;
      height: auto;
      transform: translateX(-16px);
      border-radius: 0;
      box-shadow: none;
      background: var(--color-primary);
      transition: transform 180ms ease;
    }

    &::after {
      content: none;
      box-shadow: none;
    }
  }

  .selection-group label:hover input:not(:disabled) + .selection-indicator {
    background: #ececeb;
    box-shadow: 0 0 0 3px rgb(0 0 0 / 5%);
  }

  .selection-group label:active input:not(:disabled) + .selection-indicator {
    box-shadow: 0 0 0 5px rgb(0 0 0 / 9%);
  }

  .selection-group label .radio + .selection-indicator,
  .selection-group label .radio + .selection-indicator::before {
    border-radius: 50%;
  }

  :is(.checkbox, .radio):checked + .selection-indicator::before {
    transform: translateX(0);
  }

  :is(.checkbox, .radio):focus-visible + .selection-indicator {
    outline: 2px solid #000;
    outline-offset: 4px;
  }
  .dropdown-cell {
    flex-direction: column;
    justify-content: flex-start;
    padding-top: 36px;
  }
  .dropdown {
    border: 1px solid #aaa;
    interpolate-size: allow-keywords;
  }
  .dropdown::details-content {
    block-size: 0;
    overflow: hidden;
    transition:
      block-size 180ms ease,
      content-visibility 180ms allow-discrete;
  }
  .dropdown[open]::details-content {
    block-size: auto;
  }
  .dropdown summary {
    display: flex;
    height: 36px;
    align-items: center;
    justify-content: center;
    padding: 0 8px;
    box-sizing: border-box;
    list-style: none;
    cursor: pointer;
  }
  .dropdown summary::-webkit-details-marker {
    display: none;
  }
  .dropdown[open] summary {
    box-shadow: inset 0 -1px #ddd;
  }
  .dropdown-options {
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .dropdown-options button {
    display: flex;
    height: 36px;
    align-items: center;
    justify-content: center;
    padding: 0 8px;
    box-sizing: border-box;
    width: 100%;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-decoration: none;
    transition: background-color 120ms ease;
  }
  .dropdown-options button:hover,
  .dropdown-options button[aria-pressed="true"] {
    background: #e9e9e9;
  }

  :is(a, button, input, summary):focus-visible {
    outline: 2px solid #000;
    outline-offset: 4px;
  }

  @media (prefers-reduced-motion: reduce) {
    .dropdown::details-content,
    .dropdown-options button {
      transition: none;
    }
    .selection-group label input + .selection-indicator,
    .selection-group label input + .selection-indicator::before {
      transition: none;
    }
    .design-sheet .specimen-switch,
    .design-sheet .specimen-switch::before,
    .design-sheet .specimen-switch span {
      transition: none;
    }
    .design-sheet .range::-webkit-slider-thumb {
      transition: none;
    }
    .design-sheet .range::-moz-range-thumb {
      transition: none;
    }
    .documentation-button {
      transition: none;
    }
  }

  @media (max-width: 850px) {
    .design-sheet {
      margin: 16px auto;
    }
    .foundations {
      grid-template-columns: 1fr;
    }
    .type-specimen {
      border-right: 0;
      border-bottom: 1px solid var(--sheet-rule);
    }
    .type-specimen,
    .code-specimens {
      --padding-guide-inset: 32px;
      padding: 32px var(--padding-guide-inset);
    }
    .controls-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .container-example {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 480px) {
    .title-panel {
      min-height: 260px;
      padding: 24px 12px;
    }
    .palette {
      height: 72px;
      margin-top: 32px;
    }
    .swatch {
      padding: 8px;
      font-size: 10px;
    }
    .foundations {
      margin-top: 48px;
    }
    .type-specimen,
    .code-specimens {
      --padding-guide-inset: 24px;
      padding: 24px var(--padding-guide-inset);
    }
    .heading-stack .heading-one {
      font-size: 44px;
    }
    .heading-stack h2 {
      font-size: 32px;
    }
    .control-cell {
      min-height: 220px;
      padding: 24px 16px;
    }
    .documentation-button,
    .dropdown {
      font-size: 11px;
    }
    .dropdown-cell {
      grid-column: 1 / -1;
      padding: 32px;
    }
  }
</style>
