/**
 * 상속 Step4 — §24 3호 §54 수동 칸 안내·⑧ 비차단 경고가 화면에 배선됐는가 (2026-12-19)
 * 결과 §24 한도 카드의 공제 행 라벨(§53·§53의2·§54가 섞인 합계)도 본다.
 * 판정 술어·수치는 `__tests__/calc/prior-gift-disaster-loss-24-3.anchor.test.ts`. 여기서는 칸 아래 경고 카드·안내 문구 렌더만 본다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import { PRIOR_GIFT_DISASTER_LOSS_HINT } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { PRIOR_GIFT_DEDUCTION_TOTAL_DISASTER_HINT } from "@/lib/calc/prior-gift-disaster-loss-rule";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { DeductionLimitDetailCard } from "@/components/calc/results/deduction-breakdown/DeductionLimitDetailCard";
import type { DeductionLimitCeilingDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

afterEach(cleanup);

const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = {
  spouse: SUGGEST,
  netFin: SUGGEST,
  cohabit: { ...SUGGEST, securedDebt: 0 },
  farming: SUGGEST,
  legatee: SUGGEST,
};
const WARN = "prior-gift-disaster-loss-double-warning";

/** 이력에서 불러온 행과 같은 모양 — 과세표준 220,000,000(§53 5천만 + §54 3천만 반영) */
const imported = {
  giftDate: "2025-03-10", giftAmount: 300_000_000, giftTaxBase: 220_000_000, giftTaxPaid: 0,
  isHeir: true, beneficiaryType: "heir", doneeId: "a", sourceCalculationId: "G54",
} as unknown as PriorGift;
const blank = { ...imported, giftTaxBase: undefined, sourceCalculationId: undefined, doneeRelation: "lineal_descendant" } as unknown as PriorGift;

function renderStep4(overrides: Partial<FormState>) {
  render(<Step4 form={{ ...INITIAL_FORM, deathDate: "2025-06-01", ...overrides } as FormState} set={vi.fn()} autos={AUTOS} />);
}

describe("Step4 §54 수동 칸 — 경고 카드", () => {
  it("이력 행만 · §54 3천만 · 직접 입력 없음 → 경고 카드", () => {
    renderStep4({ priorGifts: [imported], disasterLossDeduction: "30,000,000" });
    expect(screen.getByTestId(WARN).textContent).toContain("이중 차감");
  });

  it("직접 입력 5천만이 켜져 있으면 → 경고 없음", () => {
    renderStep4({ priorGifts: [imported], disasterLossDeduction: "30,000,000", priorGiftDeductionTotal: "50,000,000" });
    expect(screen.queryByTestId(WARN)).toBeNull();
  });

  it("과세표준 빈 행 → 경고 없음", () => {
    renderStep4({ priorGifts: [blank], disasterLossDeduction: "30,000,000" });
    expect(screen.queryByTestId(WARN)).toBeNull();
  });
});

describe("Step4 §54·직접 입력 칸 안내 문구", () => {
  it("§54 칸 안내 = 직접 입력 꺼짐/켜짐 두 경우 · 직접 입력 칸 안내 = 행 과세표준의 §54가 빠진다는 문장", () => {
    renderStep4({ priorGifts: [imported], disasterLossDeduction: "30,000,000", priorGiftDeductionTotal: "50,000,000" });
    expect(screen.getByText(PRIOR_GIFT_DISASTER_LOSS_HINT)).toBeTruthy();
    expect(PRIOR_GIFT_DISASTER_LOSS_HINT).toContain("직접 입력하지 않았으면");
    expect(PRIOR_GIFT_DISASTER_LOSS_HINT).toContain("직접 입력했으면: 모든 사전증여 행의 §54 합계");
    // N-17(사용자 결정 2026-12-28) — 이 칸이 닿지 않는 곳과 대신 할 일
    expect(PRIOR_GIFT_DISASTER_LOSS_HINT).toContain("상속인별 배분·§28 한도에는 반영되지 않습니다");
    expect(PRIOR_GIFT_DISASTER_LOSS_HINT).toContain("이 칸 대신 증여 행의 과세표준(§54를 뺀 금액)과 기납부 증여세를 직접 입력하세요");
    expect(document.body.textContent).toContain(PRIOR_GIFT_DEDUCTION_TOTAL_DISASTER_HINT);
  });
});

describe("결과 §24 한도 카드 — 사전증여 공제 행 라벨", () => {
  it("공제 80,000,000(§53 5천만 + §54 3천만 — 이력 행) → 「(−) 증여재산공제 등(상증법 §53·상증법 §53의2·상증법 §54)」", () => {
    const detail = {
      taxableEstateValue: 995_000_000, legateeAmountNonHeir: 0, heirWaiverAmount: 0, totalPriorGiftAmount: 300_000_000,
      priorGiftDeductionTotal: 80_000_000, disasterLossDeduction: 0, netPriorGiftDeducted: 220_000_000, ceiling: 775_000_000,
      rawTotalDeduction: 1_000_000_000, wasCapped: true, limitedDeduction: 775_000_000,
    } as DeductionLimitCeilingDetail;
    render(<DeductionLimitDetailCard detail={detail} standalone />);
    expect(screen.getByText("(−) 증여재산공제 등(상증법 §53·상증법 §53의2·상증법 §54)")).toBeTruthy();
  });
});
