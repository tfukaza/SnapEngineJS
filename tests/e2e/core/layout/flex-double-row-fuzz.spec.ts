import { expect, test } from "@playwright/test";
import { contentRect } from "@snap-engine/core/geometry";
import { flowLayoutPositions } from "../../../shared/layout";
import { writeJson } from "../../shared/artifacts";
import {
  horizontalDoubleRowLayoutCases,
  layoutNodeFromBrowserCase,
  measureBrowserLayoutCases,
} from "../_support/layout-parity";

test.describe("Core layout parity", () => {
  test("matches browser flex ghost positions for horizontal double-row fuzz cases", async ({
    page,
  }, testInfo) => {
    const cases = horizontalDoubleRowLayoutCases();
    const measuredCases = await measureBrowserLayoutCases(page, cases);
    const failures: Array<{
      name: string;
      index: number;
      expected: { x: number; y: number };
      actual: { x: number; y: number };
      delta: { x: number; y: number };
    }> = [];

    for (const measuredCase of measuredCases) {
      const root = layoutNodeFromBrowserCase(measuredCase);
      const dragged = root.children.find(
        (item) => item.value === measuredCase.draggedId,
      );
      expect(
        dragged,
        `dragged item should exist for ${measuredCase.name}`,
      ).toBeTruthy();

      const origin = contentRect(measuredCase.container);
      for (const actual of measuredCase.actualGhosts) {
        const insertion = {
          container: root,
          index: actual.index,
          entry: { ...measuredCase.ghost, margin: dragged!.box.margin },
        };
        const simulated = flowLayoutPositions(root, origin.x, origin.y, {
          exclude: (node) => node === dragged,
          insertions: [insertion],
        }).virtualRects.get(insertion);
        expect(
          simulated,
          `simulated ghost should exist for ${measuredCase.name}[${actual.index}]`,
        ).toBeTruthy();

        const delta = {
          x: Math.abs(simulated!.x - actual.x),
          y: Math.abs(simulated!.y - actual.y),
        };
        if (delta.x > 1.25 || delta.y > 1.25) {
          failures.push({
            name: measuredCase.name,
            index: actual.index,
            expected: { x: actual.x, y: actual.y },
            actual: simulated!,
            delta,
          });
        }
      }
    }

    await writeJson(
      testInfo.outputPath("horizontal-double-row-layout-fuzz.json"),
      {
        caseCount: measuredCases.length,
        slotCount: measuredCases.reduce(
          (count, measuredCase) => count + measuredCase.actualGhosts.length,
          0,
        ),
        failures,
      },
    );

    expect(
      failures.slice(0, 8),
      "layout engine ghost positions should match browser flex positions within 1.25px",
    ).toHaveLength(0);
  });
});
