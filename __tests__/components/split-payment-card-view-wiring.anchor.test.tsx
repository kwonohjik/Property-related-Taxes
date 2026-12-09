/**
 * Anchor — 결과 화면이 분납 카드에 가산세 포함 합계(totalPayableWithPenalty)를 넘긴다 (RO2612 서식 대조)
 *
 * `split-payment-card-penalty.anchor.test.tsx`는 카드를 직접 렌더하므로, 결과 화면
 * (GiftTaxResultView·InheritanceTaxResultView)에서 prop 한 줄이 빠져도 잡지 못한다.
 * 여기서는 결과 화면 전체를 렌더해 「1차 납부」가 가산세를 포함하는지 확인한다.
 *
 * - 증여: 1차 납부 = 별지 제10호서식 (53) 신고납부.
 * - 상속: 1차 납부 = 결정세액 + 가산세(㊴ + ㊵) − 2차 분납액(별지 제9호서식 ㊹).
 *   ㉗ 징수유예·㊱ 면제분 납부세액이 없는 사례만 다룬다. ㉗ 징수유예가 있으면 분납 기준이 «결정세액 − 징수유예»
 *   (상증법 §70①1호 → §70②)로 바뀐다 — `__tests__/components/calc/results/inheritance-installment-base-deferral-view.anchor.test.tsx`.
 *   ㊱ 면제분 납부세액을 분납 기준에 넣을지는 여전히 확인 필요(기준은 결정세액 축 유지).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const amountOf = (testId: string) => parseAmount(screen.getByTestId(testId).textContent ?? "");

describe("GiftTaxResultView — 분납 카드 1차 납부 = 별지10호 (53)", () => {
  it("[VIEW-GIFT] 정기신고 + 납부지연 + 분납: 1차 납부 109,581,142 = (53)", () => {
    const r: GiftTaxResult = calcGiftTax({
      giftDate: "2025-01-01",
      donorRelation: "lineal_descendant",
      donor: "mother",
      giftItems: [{ id: "g1", category: "real_estate_apartment", name: "재산", marketValue: 1_000_000_000 }],
      priorGiftsWithin10Years: [],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" },
      creditInput: { isFiledOnTime: true },
      filingPenalty: {
        filingStatus: "on_time",
        unpaidTax: 109_125_000,
        paymentDeadline: "2025-04-30",
        actualPaymentDate: "2025-05-20",
      },
      applyInstallmentSplit: true,
    } as GiftTaxInput);
    const row53 = r.besshi10Rows.find((x) => x.number === "(53)")!.amount;
    expect(row53).toBe(109_581_142);
    expect(r.totalPayableWithPenalty).toBe(218_706_142);

    render(
      <GiftTaxResultView
        result={wire(r)}
        onReset={() => {}}
        onBack={() => {}}
        giftDate="2025-01-01"
        splitPaymentEnabled
        splitPaymentAmount=""
      />,
    );
    expect(screen.getByTestId("split-payment-first").textContent).toBe(formatKRW(row53));
    expect(screen.getByTestId("split-payment-penalty").textContent).toBe(formatKRW(456_142));
  });
});

const DEATH = "2026-05-03";
const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1965-01-01" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01" },
] as Heir[];
const ESTATE = [
  {
    id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
    heirAllocations: [{ heirId: "sp", amount: 1_800_000_000 }, { heirId: "c1", amount: 1_200_000_000 }],
  },
] as EstateItem[];

describe("InheritanceTaxResultView — 분납 카드 1차 납부 = 결정세액 + 가산세 − ㊹", () => {
  it("[VIEW-INHERIT] 정기신고 + 납부지연 + 분납: 1차 + 2차 = 결정세액 + 가산세", () => {
    const r: InheritanceTaxResult = calcInheritanceTax({
      decedentType: "resident", deathDate: DEATH, estateItems: ESTATE, funeralExpense: 0, funeralIncludesBongan: false,
      debts: 0, exemptions: [], preGiftsWithin10Years: [], heirs: HEIRS,
      deductionInput: { heirs: HEIRS, spouseActualAmount: 1_800_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
      creditInput: { priorGifts: [], isFiledOnTime: true },
      filingPenalty: {
        filingStatus: "on_time",
        unpaidTax: 10_000_000,
        paymentDeadline: "2026-11-30",
        actualPaymentDate: "2026-12-20",
      },
    } as unknown as InheritanceTaxInput);
    const penalty = (r.underreportPenalty ?? 0) + (r.latePaymentPenalty ?? 0);
    expect(r.underreportPenalty).toBe(0);
    expect(r.latePaymentPenalty).toBeGreaterThan(0);
    expect(r.totalPayableWithPenalty).toBe(r.finalTax + penalty);
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);

    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={ESTATE} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    const second = amountOf("split-payment-second");
    expect(second).toBeGreaterThan(0);
    // 별지9호 ㊹ 분납 = 카드 2차 분납액
    expect(screen.getByTestId("ff9-㊹").textContent).toContain(formatKRW(second));
    expect(amountOf("split-payment-penalty")).toBe(penalty);
    expect(amountOf("split-payment-first")).toBe(r.finalTax + penalty - second);
  });
});
