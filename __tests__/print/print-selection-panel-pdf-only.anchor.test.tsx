/**
 * RO2612 print-wiring-05 — PDF 전용 leaf만 고르면 화면 인쇄 버튼을 켜지 않는다.
 *
 * 증여세 「증여세 과세 요약」(channel ["pdf"])은 화면 카드가 없어 window.print에 아무것도 나오지 않는데,
 * 패널이 채널을 구분하지 않고 선택 수를 세어 「선택 항목 인쇄」를 켰다.
 * 패널은 세목 공용이다 — 다른 세목(전 leaf에 screen 채널)의 동작은 그대로여야 한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { PrintSelectionPanel } from "@/components/calc/results/PrintSelectionPanel";
import { GIFT_PRINT_SECTIONS } from "@/lib/print/gift-print-sections";
import { TRANSFER_PRINT_SECTIONS } from "@/lib/print/transfer-print-sections";
import { INHERITANCE_PRINT_SECTIONS } from "@/lib/print/inheritance-print-sections";
import { ACQUISITION_PRINT_SECTIONS } from "@/lib/print/acquisition-print-sections";
import { PROPERTY_PRINT_SECTIONS } from "@/lib/print/property-print-sections";
import { COMPREHENSIVE_PRINT_SECTIONS } from "@/lib/print/comprehensive-print-sections";
import { STOCK_TRANSFER_PRINT_SECTIONS } from "@/lib/print/stock-transfer-print-sections";
import { MULTI_TRANSFER_PRINT_SECTIONS } from "@/lib/print/multi-transfer-print-sections";
import { MIXED_USE_PRINT_SECTIONS } from "@/lib/print/mixed-use-print-sections";
import { TRANSFER_FOREIGN_PRINT_SECTIONS } from "@/lib/print/transfer-foreign-print-sections";
import type { PrintSectionGroup } from "@/lib/print/print-sections.types";

afterEach(cleanup);

const allIds = (groups: PrintSectionGroup[]) => new Set(groups.flatMap((g) => g.children.map((c) => c.id)));

function panel(groups: PrintSectionGroup[], selected: string[]) {
  render(
    <PrintSelectionPanel
      allGroups={groups}
      selectedIds={new Set(selected)}
      availableIds={allIds(groups)}
      onChange={() => {}}
      onPrintPdf={() => {}}
    />,
  );
  return {
    print: screen.getByTestId("print-selected-button") as HTMLButtonElement,
    panelText: screen.getByTestId("print-selection-panel").textContent ?? "",
  };
}

describe("증여세 — PDF 전용 leaf", () => {
  it("「증여세 과세 요약」만 고르면 화면 인쇄 버튼이 꺼지고 PDF 버튼은 켜진다", () => {
    const { print } = panel(GIFT_PRINT_SECTIONS, ["tax-summary"]);
    expect(print.disabled).toBe(true);
    expect((screen.getByRole("button", { name: /선택 항목 PDF/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("화면 leaf를 함께 고르면 인쇄 버튼이 켜진다", () => {
    const { print } = panel(GIFT_PRINT_SECTIONS, ["tax-summary", "core-result"]);
    expect(print.disabled).toBe(false);
  });

  it("PDF 전용 leaf에 「PDF 전용」 표지를 붙인다", () => {
    const label = screen.queryByText("PDF 전용");
    expect(label).toBeNull();
    const { panelText } = panel(GIFT_PRINT_SECTIONS, []);
    expect(panelText).toContain("증여세 과세 요약PDF 전용");
    expect(panelText.match(/PDF 전용/g)?.length).toBe(1);
  });
});

describe("다른 세목 회귀 — 모든 leaf가 screen 채널이라 종전과 같다", () => {
  const registries: Array<[string, PrintSectionGroup[]]> = [
    ["양도", TRANSFER_PRINT_SECTIONS],
    ["상속", INHERITANCE_PRINT_SECTIONS],
    ["취득", ACQUISITION_PRINT_SECTIONS],
    ["재산", PROPERTY_PRINT_SECTIONS],
    ["종부", COMPREHENSIVE_PRINT_SECTIONS],
    ["주식", STOCK_TRANSFER_PRINT_SECTIONS],
    ["다건 양도", MULTI_TRANSFER_PRINT_SECTIONS],
    ["겸용", MIXED_USE_PRINT_SECTIONS],
    ["국외 양도", TRANSFER_FOREIGN_PRINT_SECTIONS],
  ];
  it.each(registries)("%s: leaf 하나를 고르면 인쇄 버튼이 켜지고, 0건이면 꺼진다 · 「PDF 전용」 표지 없음", (_n, groups) => {
    const first = groups[0].children[0].id;
    const on = panel(groups, [first]);
    expect(on.print.disabled).toBe(false);
    expect(on.panelText).not.toContain("PDF 전용");
    cleanup();
    const off = panel(groups, []);
    expect(off.print.disabled).toBe(true);
  });
});
