/**
 * 2004~2018 명의신탁 §47② 합산 — [UA-5] ⑧ 격자(step 2·3) · [UA-6] ⑧↔⑫ 문구·path 일치
 *   + 이력 조회의 §47② 합산기간(부칙 ④ 5년 창)
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.ui.design.md §6.2
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import type { NomineeGateCode } from "@/lib/tax-engine/gift-nominee-trust-era";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const nominee: EstateItem = {
  id: "nt",
  category: "other",
  name: "명의신탁 주식",
  marketValue: 275_625_000,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "nominee_trust",
};
const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };

const prior = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2012-05-01",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor: "other",
  sameDonorAsCurrent: true,
  giftTaxBase: 100_000_000,
  computedTax: 10_000_000,
  ...over,
});

const form = (over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2015-12-01",
  donor: "other",
  giftItems: [nominee],
  filingStatus: "none",
  ...over,
});

const wireIssues = (f: FormState) => {
  const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};

/** [이름, 폼, 차단 code, step 2에서도 막는가] */
const GRID: [string, FormState, NomineeGateCode | undefined, boolean][] = [
  ["C1 사전증여 없음", form(), undefined, false],
  ["C2 공제 없던 명의신탁 회차", form({ priorGifts: [prior()] }), undefined, false],
  ["C3 공제 0 일반증여(부)", form({ donor: "father", priorGifts: [prior({ donor: "father" })] }), undefined, false],
  ["C4 공제받은 회차", form({ priorGifts: [prior({ giftTaxBase: 50_000_000 })] }), "C4", true],
  // ⑤ ≠ 가액 — 5년 창이 없으면 이 회차가 합산돼 C4가 된다
  ["C6 부칙 ④ 제외 회차만", form({ giftDate: "2004-06-01", priorGifts: [prior({ giftDate: "1998-12-31", giftTaxBase: 50_000_000 })] }), undefined, false],
  ["C7 주식 칸 혼합", form({ stockItems: [cash] }), "C7", true],
  ["C8 조특법 특례", form({ specialTreatment: "startup" }), "C8", false],
  ["C10 2004 전 의제분", form({ giftDate: "2003-12-31" }), "C10", true],
  ["C12 누락 회차", form({ priorGifts: [prior({ giftTaxBase: 300_000_000, computedTax: 50_000_000 })] }), "C12", true],
  ["대납(연대 OFF)", form({ donorPaysGiftTax: true, donorHasJointLiability: false }), "GROSSUP", false],
];

describe("[UA-5] ⑧ 격자 · [UA-6] ⑫와 같은 문구", () => {
  it.each(GRID)("%s", (_name, f, code, atStep2) => {
    const gate = nomineeAggregationGate({
      giftItems: [...f.giftItems, ...f.stockItems],
      priorGifts: f.priorGifts,
      giftDate: f.giftDate,
      donor: "father" === f.donor ? "father" : "other",
      specialTreatment: f.specialTreatment || undefined,
      grossUp: f.donorPaysGiftTax === true && f.donorHasJointLiability !== true,
    });
    expect(gate?.code).toBe(code);

    if (!gate) {
      expect([validateStep(2, f), validateStep(3, f)]).toEqual([null, null]);
      expect(wireIssues(f)).toEqual([]);
      return;
    }
    expect(validateStep(3, f)).toBe(gate.message);
    expect(validateStep(2, f) === gate.message).toBe(atStep2);
    expect(wireIssues(f)).toContainEqual({ path: gate.path.join("."), message: gate.message });
  });
});

const record = (giftDate: string): CalculationRecord =>
  ({
    id: `r-${giftDate}`,
    taxType: "gift",
    title: "증여세",
    clientId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    inputData: { giftDate, donor: "other", priorGifts: [] },
    resultData: { grossGiftValue: 100_000_000, exemptAmount: 0, taxBase: 100_000_000, computedTax: 10_000_000, finalTax: 9_000_000 },
  }) as unknown as CalculationRecord;

describe("이력 조회 — 증여세 합산기간은 엔진 isWithinSec47Window", () => {
  it.each([
    ["2003-12-31", "1998-12-31", undefined],
    ["2004-01-01", "1998-12-31", "exceed_5y_pre1999"],
    ["2008-12-31", "1999-01-01", undefined],
    ["2015-01-01", "1999-01-01", "exceed_10y"],
    ["2008-12-31", "1998-01-01", "exceed_10y"],
  ])("금번 %s · 이력 %s → %s", (current, priorDate, reason) => {
    const r = filterPriorGiftCandidates([record(priorDate)], current, null, []);
    expect(r.candidates).toHaveLength(reason ? 0 : 1);
    expect(r.warnings.map((w) => w.reason)).toEqual(reason ? [reason] : []);
  });

  it("상속세(§13) 조회는 그대로 10년", () => {
    expect(filterInheritancePriorGiftCandidates([record("1998-12-31")], "2004-01-01", []).candidates).toHaveLength(1);
  });
});
