/**
 * Anchor — 별지 제10호서식 화면 표의 판본 표기·현행 칸 testid (RO2612 pdf-besshi-gift-stock-03)
 *
 * 현행 행 배열(㊿ 있음)은 〈개정 2026. 3. 20.〉, 이력에 저장된 옛 결과(구 번호)는 〈개정 2020. 3. 13.〉로 적는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { GiftTaxFilingFormTable } from "@/components/calc/results/GiftTaxFilingFormTable";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const rows = calcGiftTax({
  giftDate: "2025-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 300_000_000 }],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult", marriageExemption: 100_000_000 },
  creditInput: { isFiledOnTime: true },
}).besshi10Rows;

describe("GiftTaxFilingFormTable — 현행 서식", () => {
  it("[Q1-UI-1] 헤더 판본 = 〈개정 2026. 3. 20.〉", () => {
    const { container } = render(<GiftTaxFilingFormTable rows={rows} testIdPrefix="besshi10-0-" />);
    expect(container.textContent).toContain("증여세 신고서 양식 (별지 제10호서식 〈개정 2026. 3. 20.〉)");
    expect(container.textContent).not.toContain("2020.03.13");
  });

  it("[Q1-UI-2] 현행 칸 testid — ㉙ 혼인 · ㊿ 자진납부 · (52) 분납", () => {
    const { getByTestId } = render(<GiftTaxFilingFormTable rows={rows} testIdPrefix="besshi10-0-" />);
    expect(getByTestId("besshi10-0-㉙").textContent).toContain("100,000,000");
    expect(getByTestId("besshi10-0-㊿").textContent).toContain("자진납부할 세액(합계액)");
    expect(getByTestId("besshi10-0-(52)").textContent).toContain("분납");
  });

  it("[Q1-UI-3] 저장된 옛 결과(구 번호)는 구 판본으로 표기", () => {
    const legacy: FilingFormRow[] = [
      { number: "㊺", column: "right", label: "자진납부할 세액(합계액)", amount: 1, display: "amount" },
    ];
    const { container } = render(<GiftTaxFilingFormTable rows={legacy} />);
    expect(container.textContent).toContain("별지 제10호서식 〈개정 2020. 3. 13.〉");
  });
});
