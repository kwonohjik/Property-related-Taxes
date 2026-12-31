/**
 * 조특법 §71 감면 농지의 증여세를 증여자가 대신 낸 회차 — 농지분 산출세액 ㉣.
 * 감면은 「해당 농지등의 가액에 대한 증여세」(§71①)이고 대신 낸 세금은 §36① 별개 증여라, ㉣이 5년 한도 잔여 이상이면
 * 대신 낸 증여세를 더하지 않은 산출세액으로 ㉣·㉮를 정한다(감면세액·결정세액은 같다). 한도 미달이면 종전대로다.
 * 기대값: 10억 → (10억 − 5천만) × 30% − 6천만 = 225,000,000 · ㉮ = 10억 × 1억 / 225,000,000.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax-grossup";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const cash = (v: number): EstateItem => ({ id: "c" + v, category: "cash", name: "현금", marketValue: v }) as EstateItem;
const farm = (v: number) =>
  ({ id: "f" + v, category: "real_estate_land", name: "농지", appraisedValue: v, isFarmlandGiftReduction: true }) as EstateItem;

function gift(giftDate: string, items: EstateItem[], o: Partial<FormState> = {}): FormState {
  return { ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, ...o } as FormState;
}
const paid = (items: EstateItem[]) =>
  gift("2024-03-01", items, { donorPaysGiftTax: true, donorHasJointLiability: false } as Partial<FormState>);
function calc(form: FormState): GiftTaxResult {
  const input = buildGiftTaxInput(form);
  return form.donorPaysGiftTax ? calcGiftTaxWithDonorPaidTax(input) : calcGiftTax(input);
}
function rec(id: string, form: FormState, result: GiftTaxResult = calc(form)): CalculationRecord {
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-02-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
  } as unknown as CalculationRecord;
}
const detail = (r: GiftTaxResult) => r.farmlandReductionDetail!;
const pick = (r: GiftTaxResult) => [detail(r).farmlandComputedTax, detail(r).reductionAmount, detail(r).reducedFarmlandValue];
const lookup = (records: CalculationRecord[], date = "2026-03-01") => filterPriorGiftCandidates(records, date, null, [], "father");

describe("감면 농지 + 대납 — 농지분 산출세액 ㉣", () => {
  it.each([
    // 농지, 대납액(= 결정세액, 고치기 전과 같음), ㉣, ㉮
    [7 * EOK, 47_884_343, 135_000_000, 518_518_518],
    [10 * EOK, 190_196_079, 225_000_000, 444_444_444],
  ])("농지 %i — 대납액 %i, ㉣ %i, ㉮ %i", (value, donorPaid, base, reduced) => {
    const r = calc(paid([farm(value)]));
    expect([r.finalTax, r.donorPaidTaxGrossUp!.donorPaidTax]).toEqual([donorPaid, donorPaid]);
    expect(pick(r)).toEqual([base, EOK, reduced]);
    expect(detail(r).donorPaidExcludedBase).toEqual({ aggregatedComputedTax: base, priorComputedTax: 0 });
  });

  it("농지 7억 + 현금 3억 — 대납액 없는 산출세액 225,000,000 × 7/10", () => {
    const r = calc(paid([farm(7 * EOK), cash(3 * EOK)]));
    expect(pick(r)).toEqual([157_500_000, EOK, 444_444_444]);
    expect(r.finalTax).toBe(190_196_079);
  });

  it("[대조군] 농지분이 한도 잔여에 못 미치면 종전대로 — 대신 낸 증여세를 더한 산출세액", () => {
    const r = calc(paid([farm(3 * EOK), cash(3 * EOK)]));
    expect([r.finalTax, ...pick(r).slice(0, 2)]).toEqual([59_596_255, 61_439_438, 61_439_438]);
    expect(detail(r).donorPaidExcludedBase).toBeNull();
  });

  it("[대조군] 대납이 없으면 표시 칸을 만들지 않는다", () => {
    expect(detail(calc(gift("2024-03-01", [farm(10 * EOK)]))).donorPaidExcludedBase).toBeUndefined();
  });

  it("2년 뒤 현금 1억 — 불러온 ㉯로 38,800,000 (고치기 전 48,500,000)", () => {
    const [row] = lookup([rec("F", paid([farm(22.4 * EOK)]))]).candidates.flatMap((c) => candidateToPriorGifts(c));
    expect(row.farmlandTaxablePortion).toBe(2_934_820_741);
    expect(calc(gift("2026-03-01", [cash(EOK)], { priorGifts: [row] })).finalTax).toBe(38_800_000);
  });

  describe("예전 방식으로 저장한 이력", () => {
    const form = paid([farm(10 * EOK)]);
    const old = () => {
      const r = calc(form);
      const { donorPaidExcludedBase: _drop, ...rest } = detail(r);
      return rec("OLD", form, {
        ...r,
        farmlandReductionDetail: { ...rest, farmlandComputedTax: 296_078_431, reducedFarmlandValue: 337_748_344 },
      } as GiftTaxResult);
    };

    it("증여 모드 — 후보에서 빼고 다시 계산하라고 알린다 · 다시 저장한 이력은 남는다", () => {
      const found = lookup([old(), rec("NEW", form)]);
      expect(found.candidates.map((c) => c.calculationId)).toEqual(["NEW"]);
      expect(found.warnings.map((w) => [w.calculationId, w.reason])).toContainEqual(["OLD", "legacy_donor_paid_farmland"]);
    });

    it("상속 모드 — 옛 감면 농지가액을 안내하지 않는다", () => {
      const found = filterInheritancePriorGiftCandidates([old()], "2026-03-01", []);
      expect(found.warnings.map((w) => w.reason)).toEqual(["legacy_donor_paid_farmland"]);
      expect(found.warnings[0].message).not.toContain("337,748,344");
    });

    it("예전 ㉯ 행으로 계산해 저장한 뒤 회차 이력도 두 모드에서 뺀다", () => {
      const source = old();
      const row = { ...candidateToPriorGifts(lookup([rec("S", form)]).candidates[0])[0], sourceCalculationId: "OLD" };
      const later = rec("R2", gift("2026-03-01", [cash(EOK)], { priorGifts: [row] }));
      for (const found of [lookup([source, later], "2027-03-01"), filterInheritancePriorGiftCandidates([source, later], "2027-03-01", [])]) {
        expect(found.candidates.map((c) => c.calculationId)).not.toContain("R2");
        expect(found.warnings.map((w) => [w.calculationId, w.reason])).toContainEqual(["R2", "legacy_donor_paid_farmland"]);
      }
      // 다시 계산해 저장한 앞 회차에서 불러온 뒤 회차는 남는다
      const fixed = rec("R3", gift("2026-03-01", [cash(EOK)], { priorGifts: [{ ...row, sourceCalculationId: "S" }] }));
      expect(lookup([rec("S", form), fixed], "2027-03-01").candidates.map((c) => c.calculationId)).toContain("R3");
    });

    it("이미 목록에 넣어 둔 예전 행은 삭제하고 다시 불러오라고 알린다", () => {
      const added = filterPriorGiftCandidates([old()], "2026-03-01", null, ["OLD"], "father").warnings[0];
      const inherited = filterInheritancePriorGiftCandidates([old()], "2026-03-01", ["OLD"]).warnings[0];
      for (const w of [added, inherited]) expect(w.message).toContain("추가해 둔 행을 삭제하고");
    });

    it("[대조군] 농지분이 한도 미달이던 예전 이력은 값이 같아 남긴다", () => {
      const mixed = paid([farm(3 * EOK), cash(3 * EOK)]);
      const r = calc(mixed);
      const { donorPaidExcludedBase: _drop, ...rest } = detail(r);
      const found = lookup([rec("M", mixed, { ...r, farmlandReductionDetail: rest } as GiftTaxResult)]);
      expect(found.candidates.map((c) => c.calculationId)).toEqual(["M"]);
    });
  });
});
