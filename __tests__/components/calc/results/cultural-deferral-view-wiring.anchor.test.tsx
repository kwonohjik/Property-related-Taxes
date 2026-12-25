/**
 * @vitest-environment jsdom
 *
 * 결과 화면 배선 anchor — 카드를 직접 렌더하는 테스트(cultural-deferral-69-1-display)가 못 잡는 prop 한 줄 (RO2612 리뷰 반영)
 * | # | 주장 |
 * |---|---|
 * | W-1 | InheritanceTaxResultView → TaxCreditBreakdownCard: §69 산식에 「− 문화유산 등 징수유예(상증법 §74)」 항 (culturalDeferral prop) |
 * | W-2 | DeductionLimitDetailCard: 특례 증여 제외 행은 specialPriorGiftExcluded > 0 일 때만 |
 * | W-3 | CulturalHeritageDeferralCard: 「신고세액공제는 … 뺀 금액을 기준」 문장은 엔진이 실제로 뺐을 때만
 *         (echo 있음 + 기한 내 신고) — 기한 후 신고·옛 이력(echo 없음)은 없음 |
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { DeductionLimitDetailCard } from "@/components/calc/results/deduction-breakdown/DeductionLimitDetailCard";
import { CulturalHeritageDeferralCard } from "@/components/calc/results/inheritance/CulturalHeritageDeferralCard";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { DeductionLimitCeilingDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DEATH = "2026-06-01";
const HEIRS = [
  { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true },
  { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true },
] as Heir[];
const ITEMS = [
  {
    id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
    heirAllocations: [{ heirId: "s1", amount: 1_500_000_000 }, { heirId: "c1", amount: 1_500_000_000 }],
  },
  {
    id: "e2", category: "other", name: "국가지정문화유산", marketValue: 1_000_000_000, culturalHeritageType: "designated",
    heirAllocations: [{ heirId: "c1", amount: 1_000_000_000 }],
  },
] as EstateItem[];
const calc = (isFiledOnTime: boolean) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: ITEMS, funeralExpense: 0, funeralIncludesBongan: false,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 자동 계산이 아니다
    debts: 0, preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, spouseActualAmount: 3_000_000_000, deathDate: DEATH },
    creditInput: { isFiledOnTime },
  } as unknown as InheritanceTaxInput);

describe("W-1 결과 화면 → 세액공제 카드 §69 산식", () => {
  it("「− 문화유산 등 징수유예(상증법 §74)」 항과 금액 69,586,983", () => {
    const r = calc(true);
    expect(r.creditDetail.filingCreditCulturalDeferral).toBe(69_586_983);
    const { container } = render(
      <InheritanceTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={ITEMS} deathDate={DEATH} />,
    );
    for (const b of screen.queryAllByRole("button", { name: /펼치기/ })) fireEvent.click(b);
    const t = container.textContent ?? "";
    expect(t).toContain("− 문화유산 등 징수유예(상증법 §74)");
    expect(t).toContain("278,000,000 − 0 − 69,586,983 = 208,413,017");
  });
});

describe("W-2 §24 종합한도 카드 — 특례 증여 제외 행", () => {
  const detail: DeductionLimitCeilingDetail = {
    taxableEstateValue: 5_000_000_000, legateeAmountNonHeir: 0, heirWaiverAmount: 0, totalPriorGiftAmount: 0,
    priorGiftDeductionTotal: 0, disasterLossDeduction: 0, netPriorGiftDeducted: 0,
    ceiling: 5_000_000_000, rawTotalDeduction: 1_000_000_000, limitedDeduction: 1_000_000_000, wasCapped: false,
  };
  const label = "창업자금·가업승계 특례 증여 — 과세가액에는 가산, §24 3호에서는 제외";

  it("specialPriorGiftExcluded 30억 → 행과 금액", () => {
    const { container } = render(<DeductionLimitDetailCard detail={{ ...detail, specialPriorGiftExcluded: 3_000_000_000 }} standalone />);
    expect(container.textContent).toContain(label);
    expect(container.textContent).toContain("3,000,000,000");
  });

  it("없으면 행 없음", () => {
    const { container } = render(<DeductionLimitDetailCard detail={detail} standalone />);
    expect(container.textContent).not.toContain(label);
  });
});

describe("W-3 징수유예 카드 — §69 기준 차감 문장", () => {
  const id = "cultural-deferral-filing-base-note";

  it("기한 내 신고 + echo → 문장 있음", () => {
    render(<CulturalHeritageDeferralCard result={wire(calc(true))} />);
    expect(screen.getByTestId(id).textContent).toContain("신고세액공제는 이 징수유예세액을 뺀 금액을 기준으로 계산합니다");
  });

  it("기한 후 신고(§69 없음) → 카드는 있고 문장은 없음", () => {
    const r = calc(false);
    expect(r.culturalHeritageDeferredTax).toBe(69_586_983);
    const { container } = render(<CulturalHeritageDeferralCard result={wire(r)} />);
    expect(container.textContent).toContain("징수유예세액");
    expect(screen.queryByTestId(id)).toBeNull();
  });

  it("옛 이력(echo 없음) → 문장 없음", () => {
    const r = calc(true);
    const old = { ...r, creditDetail: { ...r.creditDetail, filingCreditCulturalDeferral: undefined } };
    render(<CulturalHeritageDeferralCard result={wire(old)} />);
    expect(screen.queryByTestId(id)).toBeNull();
  });
});
