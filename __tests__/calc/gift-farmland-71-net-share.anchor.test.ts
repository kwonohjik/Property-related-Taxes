/**
 * 조특법 §71 감면 농지와 다른 재산을 함께 증여 — 농지분 산출세액 ㉣의 안분은 과세가액(§47①) 기준이다.
 *   ㉣ = (㉡ − ㉠) × (감면농지 가액 − 농지 인수채무) / (증여재산가액 − 비과세·불산입 − 인수채무)
 * 근거: §71① 「해당 농지등의 가액에 대한 증여세」 + §47① 과세가액 + 재삼46014-240 「전체과세가액에서 면제대상농지 가액이 차지하는
 * 비율」(구법). 현행법에서 인수 채무를 직접 다룬 해석은 찾지 못했다(도출).
 * 기대값: 과세표준 3.5억 → 산출 60,000,000. 순액 농지 3억/4억 = 45,000,000 · 1억/4억 = 15,000,000.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const debtOf = (debt: number) => (debt ? { assumedDebtForGift: debt } : {});
const cash = (v: number): EstateItem => ({ id: "c" + v, category: "cash", name: "현금", marketValue: v }) as EstateItem;
const building = (v: number, debt = 0) =>
  ({ id: "b" + v, category: "real_estate_building", name: "건물", appraisedValue: v, ...debtOf(debt) }) as EstateItem;
const farm = (v: number, debt = 0) =>
  ({ id: "f" + v, category: "real_estate_land", name: "농지", appraisedValue: v, isFarmlandGiftReduction: true, ...debtOf(debt) }) as EstateItem;

function gift(giftDate: string, items: EstateItem[], o: Partial<FormState> = {}): FormState {
  return { ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, ...o } as FormState;
}
const exempt = (amount: number) =>
  ({ exemptionItems: [{ ruleId: "gift_living_cost", claimedAmount: amount }] }) as unknown as Partial<FormState>;
const calc = (form: FormState): GiftTaxResult => calcGiftTax(buildGiftTaxInput(form));
const detail = (r: GiftTaxResult) => r.farmlandReductionDetail!;
const pick = (r: GiftTaxResult) => [detail(r).farmlandComputedTax, detail(r).reductionAmount, r.finalTax];
function rec(id: string, form: FormState, result: GiftTaxResult = calc(form)): CalculationRecord {
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-02-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
  } as unknown as CalculationRecord;
}
const lookup = (records: CalculationRecord[], date = "2026-03-01") => filterPriorGiftCandidates(records, date, null, [], "father");

describe("감면 농지 + 인수 채무·비과세 — ㉣ 안분", () => {
  it.each([
    ["농지 3억 + 건물 5억(채무 4억)", gift("2024-03-01", [farm(3 * EOK), building(5 * EOK, 4 * EOK)]), 45_000_000, 14_550_000],
    ["농지 3억(채무 2억) + 현금 3억", gift("2024-03-01", [farm(3 * EOK, 2 * EOK), cash(3 * EOK)]), 15_000_000, 43_650_000],
    ["농지 3억 + 현금 3억(비과세 2억)", gift("2024-03-01", [farm(3 * EOK), cash(3 * EOK)], exempt(2 * EOK)), 45_000_000, 14_550_000],
  ])("%s", (_name, form, base, finalTax) => {
    expect(pick(calc(form))).toEqual([base, base, finalTax]);
  });

  it("감면받은 농지가액 ㉮는 채무를 뺀 농지가액에서 나눈다 (한도에 걸린 단독 농지)", () => {
    const d = detail(calc(gift("2024-03-01", [farm(10 * EOK, 2 * EOK)])));
    expect([d.farmlandValue, d.farmlandNetValue, d.farmlandComputedTax, d.reducedFarmlandValue, d.excessFarmlandValue]).toEqual(
      [10 * EOK, 8 * EOK, 165_000_000, 484_848_484, 315_151_516],
    );
  });

  it("[대조군] 채무·비과세가 없으면 종전과 같고 순액 칸을 만들지 않는다", () => {
    const d = detail(calc(gift("2024-03-01", [farm(3 * EOK), cash(3 * EOK)])));
    expect([d.farmlandComputedTax, d.currentTotalGiftValue, d.farmlandNetValue]).toEqual([52_500_000, 6 * EOK, undefined]);
  });

  describe("예전 안분으로 저장한 이력", () => {
    const form = gift("2024-03-01", [farm(3 * EOK), building(5 * EOK, 4 * EOK)]);
    // 고치기 전 저장분 — 분모가 채무를 빼기 전 합계였다
    const old = (id = "OLD") => {
      const r = calc(form);
      return rec(id, form, {
        ...r,
        farmlandReductionDetail: { ...detail(r), farmlandComputedTax: 22_500_000, reductionAmount: 22_500_000, currentTotalGiftValue: 8 * EOK },
      } as GiftTaxResult);
    };

    it("두 모드 — 후보에서 빼고 다시 계산하라고 알린다 · 다시 저장한 이력은 남는다", () => {
      const gifted = lookup([old(), rec("NEW", form)]);
      expect(gifted.candidates.map((c) => c.calculationId)).toEqual(["NEW"]);
      expect(gifted.warnings.map((w) => [w.calculationId, w.reason])).toContainEqual(["OLD", "legacy_farmland_share"]);
      const inherited = filterInheritancePriorGiftCandidates([old()], "2026-03-01", []);
      expect(inherited.warnings.map((w) => w.reason)).toEqual(["legacy_farmland_share"]);
    });

    it("예전 값 행으로 계산해 저장한 뒤 회차 이력도 뺀다", () => {
      const row = { ...candidateToPriorGifts(lookup([rec("S", form)]).candidates[0])[0], sourceCalculationId: "OLD" };
      const later = rec("R2", gift("2026-03-01", [cash(EOK)], { priorGifts: [row] }));
      const found = lookup([old(), later], "2027-03-01");
      expect(found.candidates.map((c) => c.calculationId)).not.toContain("R2");
    });

    it("안분 분모 칸이 없던 옛 저장분도 채무가 있으면 뺀다", () => {
      const r = calc(form);
      const { currentTotalGiftValue: _t, ...rest } = detail(r);
      const older = rec("OLDER", form, {
        ...r,
        farmlandReductionDetail: { ...rest, farmlandComputedTax: 22_500_000, reductionAmount: 22_500_000 },
      } as GiftTaxResult);
      expect(lookup([older]).candidates).toEqual([]);
      const plain = gift("2024-03-01", [farm(3 * EOK), cash(3 * EOK)]);
      const pr = calc(plain);
      const { currentTotalGiftValue: _p, ...plainRest } = detail(pr);
      const kept = rec("K", plain, { ...pr, farmlandReductionDetail: plainRest } as GiftTaxResult);
      expect(lookup([kept]).candidates.map((c) => c.calculationId)).toEqual(["K"]);
    });

    it("예전 감면세액을 5년 한도에 넣어 계산한 뒤 감면 농지 회차도 뺀다", () => {
      const row = { ...candidateToPriorGifts(lookup([rec("S", form)]).candidates[0])[0], sourceCalculationId: "OLD" };
      const later = rec("R2", gift("2025-03-01", [farm(10 * EOK)], { priorGifts: [row] }));
      const found = lookup([old(), later]);
      expect(found.candidates.map((c) => c.calculationId)).not.toContain("R2");
      expect(found.warnings.map((w) => [w.calculationId, w.reason])).toContainEqual(["R2", "legacy_farmland_share"]);
      const fixed = rec("R3", gift("2025-03-01", [farm(10 * EOK)], { priorGifts: [{ ...row, sourceCalculationId: "S" }] }));
      expect(lookup([rec("S", form), fixed]).candidates.map((c) => c.calculationId)).toContain("R3");
    });

    it("옛 단독 농지 + 비과세 저장분 — 불러온 ㉯는 새 계산과 같다", () => {
      const over = gift("2024-03-01", [farm(600_000_001)], exempt(10_000_000));
      const r = calc(over);
      const { farmlandNetValue: _n, ...rest } = detail(r);
      const legacy = rec("E", over, { ...r, farmlandReductionDetail: { ...rest, currentTotalGiftValue: 600_000_001 } } as GiftTaxResult);
      const [row] = lookup([legacy]).candidates.flatMap((c) => candidateToPriorGifts(c));
      expect(row.farmlandTaxablePortion).toBe(detail(r).excessFarmlandValue);
    });

    it.each([
      ["비농지 채무가 비농지 가액을 넘음", gift("2024-03-01", [farm(10 * EOK), building(EOK, 3 * EOK)])],
      ["비과세가 비농지 가액을 넘음", gift("2024-03-01", [farm(10 * EOK), cash(EOK)], exempt(3 * EOK))],
    ])("%s — 불러온 ㉯는 계산 결과의 ㉯와 같다", (_name, over) => {
      const r = calc(over);
      expect([detail(r).farmlandNetValue, detail(r).excessFarmlandValue]).toEqual([8 * EOK, 315_151_516]);
      const [row] = lookup([rec("C", over, r)]).candidates.flatMap((c) => candidateToPriorGifts(c));
      expect(row.farmlandTaxablePortion).toBe(315_151_516);
    });

    it("농지분 산출세액이 0인 옛 저장분은 값이 같아 남긴다", () => {
      const zero = gift("2024-03-01", [farm(30_000_000), building(50_000_000, 40_000_000)]);
      const r = calc(zero);
      expect(detail(r).farmlandComputedTax).toBe(0);
      const legacy = rec("Z", zero, { ...r, farmlandReductionDetail: { ...detail(r), currentTotalGiftValue: 80_000_000 } } as GiftTaxResult);
      expect(lookup([legacy]).candidates.map((c) => c.calculationId)).toEqual(["Z"]);
    });

    it("예전 한도 누계로 계산한 감면 농지 회차를 합산한 다음 회차도 뺀다", () => {
      const a0 = gift("2015-03-01", [farm(3 * EOK), building(5 * EOK, 4 * EOK)]);
      const ar = calc(a0);
      const oldA = rec("A", a0, {
        ...ar,
        farmlandReductionDetail: { ...detail(ar), farmlandComputedTax: 22_500_000, reductionAmount: 22_500_000, currentTotalGiftValue: 8 * EOK },
      } as GiftTaxResult);
      const [rowA] = candidateToPriorGifts(lookup([rec("A", a0)], "2019-03-01").candidates[0]);
      const b = gift("2019-03-01", [farm(10 * EOK)], { priorGifts: [rowA] });
      const [rowB] = candidateToPriorGifts(lookup([rec("B", b)], "2026-03-01").candidates[0]);
      const c = rec("C", gift("2026-03-01", [cash(20 * EOK)], { priorGifts: [rowB] }));
      const found = lookup([oldA, rec("B", b), c], "2028-01-01");
      expect(found.candidates.map((x) => x.calculationId)).not.toContain("C");
    });

    it("[대조군] 채무·비과세가 없는 옛 혼합 이력은 남는다", () => {
      const plain = gift("2024-03-01", [farm(3 * EOK), cash(3 * EOK)]);
      expect(lookup([rec("P", plain)]).candidates.map((c) => c.calculationId)).toEqual(["P"]);
    });
  });
});

describe("§58 — 감면분 가액이 그 회차 과세표준보다 큰 회차 (㉯ 1천만원 이상)", () => {
  // 농지 5.9억: ⑤ 5.4억 · ⑦ 1.02억 · 감면 1억 · ㉮ 578,431,372 > ⑤ → ⑤′ 0
  it.each([
    // ⑤′ 0 → 납부세액공제 0. 결정 = (㉯ + 1억 − 5천만) × 10% × 0.97
    [590_000_000, 5_972_157], // ㉯ 11,568,628
    [600_000_000, 7_621_428], // ㉯ 28,571,429
    [612_000_000, 9_551_016], // ㉯ 48,464,089
  ])("농지 %i 회차를 불러와 2년 뒤 현금 1억 — 결정세액 %i", (value, finalTax) => {
    const source = rec("F", gift("2024-03-01", [farm(value)]));
    const [row] = lookup([source]).candidates.flatMap((c) => candidateToPriorGifts(c));
    const r = calc(gift("2026-03-01", [cash(EOK)], { priorGifts: [row] }));
    expect([r.creditDetail.giftTaxCredit, r.finalTax]).toEqual([0, finalTax]);
  });
});
