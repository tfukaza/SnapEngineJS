export interface HeadlineWord {
  readonly id: string;
  readonly text: string;
  readonly slots: readonly { readonly slot: number; readonly at: number }[];
}

export interface HeadlineLine {
  readonly id: string;
  readonly label: string;
  readonly words: readonly string[];
}

export const headlineWords: readonly HeadlineWord[] = [
  { id: "add", text: "Add", slots: [{ slot: 0, at: 0 }, { slot: 1, at: 3 }] },
  { id: "interactions", text: "Interactions", slots: [{ slot: 2, at: 5 }, { slot: 3, at: 12 }] },
  { id: "to", text: "to", slots: [{ slot: 4, at: 2 }] },
  { id: "your", text: "your", slots: [{ slot: 5, at: 4 }] },
  { id: "genui", text: "GenUI", slots: [{ slot: 6, at: 3 }, { slot: 7, at: 5 }] },
];

export const pixelIconNames = ["Sparkle", "Plus", "Cursor", "Hand", "Toggle", "Heart", "Robot", "Interface"];
export const initialIconOrder = pixelIconNames.map((_, index) => index);

/** Assigns grid-ordered icon identities to the headline's slots in current reading order. */
export function assignIconSlots(words: readonly HeadlineWord[], iconOrder: readonly number[]): ReadonlyMap<number, number> {
  const slots = words.flatMap((word) => word.slots);
  return new Map(slots.map((anchor, index) => [anchor.slot, iconOrder[index]]));
}

/** Builds a sortable line identity from its stable word membership. */
export function createHeadlineLine(words: readonly HeadlineWord[]): HeadlineLine {
  return { id: words.map((word) => word.id).join("-"), label: words.map((word) => word.text).join(" "), words: words.map((word) => word.id) };
}

export const initialHeadlineLines = [
  createHeadlineLine(headlineWords.slice(0, 1)),
  createHeadlineLine(headlineWords.slice(1, 2)),
  createHeadlineLine(headlineWords.slice(2, 4)),
  createHeadlineLine(headlineWords.slice(4)),
];

/** Returns stable glyph/icon identities in their word's reading order. */
export function wordParts(word: HeadlineWord, selected: readonly boolean[], assignments: ReadonlyMap<number, number>) {
  const parts: { id: string; character?: string; icon?: number }[] = [];
  for (let at = 0; at <= word.text.length; at++) {
    for (const anchor of word.slots) {
      const icon = assignments.get(anchor.slot)!;
      if (anchor.at === at && selected[icon]) parts.push({ id: `icon-${icon}`, icon });
    }
    if (at < word.text.length) parts.push({ id: `${word.id}-${at}`, character: word.text[at] });
  }
  return parts;
}
