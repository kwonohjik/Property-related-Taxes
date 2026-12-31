/**
 * 상속세 세액공제 리뷰 — 증여세 이력을 상속세 사전증여로 불러올 때 (보고서 docs/review/inheritance-tax-credit-2026-12/report.md)
 *
 *   N-30  증여자가 대신 낸 증여세도 가산한다 — 상증법 §36①·§13①1호, 재산01254-1492(대납은 동일인의 재차증여)
 *   N-37  부·모가 같은 날 한 증여 — 다른 부모 증여를 「같은 날 사전증여 행」으로 넣은 이력은 피상속인 몫만 옮긴다
 *   N-38  특례 이력의 그 회차 과세표준 — 상증령 §3①1호 「상속인별 증여재산의 과세표준」
 *
 * 이력은 화면이 저장하는 모양(inputData = 증여세 폼, resultData = 엔진 결과) 그대로 만든다.
 */
import { describe, it, expect } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { familyBusinessMultiDoneeAutoTaxBase } from "@/lib/calc/inheritance-required-inputs";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const EOK = 100_000_000;
const cash = (v: number, id = "cash", o: object = {}): EstateItem => ({ id, category: "cash", name: id, marketValue: v, ...o }) as EstateItem;

function gift(giftDate: string, items: EstateItem[], o: Partial<FormState> = {}): FormState {
  return { ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, ...o } as FormState;
}
const startup = (giftDate: string, items: EstateItem[], o: Partial<FormState> = {}) =>
  gift(giftDate, items, {
    specialTreatment: "startup",
    startupInvestmentCompleted: true,
    specialTreatmentDoneeAge: "35",
    specialTreatmentDonorAge: "65",
    ...o,
  } as Partial<FormState>);

function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTaxWithDonorPaidTax(buildGiftTaxInput(form));
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
  } as unknown as CalculationRecord;
}
const S1 = { id: "s1", relation: "child", name: "장남", birthDate: "1980-01-01" } as Heir;
const D1 = { id: "d1", relation: "child", name: "차녀", birthDate: "1982-01-01" } as Heir;

const lookup = (records: CalculationRecord[], death: string, exclude: string[] = []) =>
  filterInheritancePriorGiftCandidates(records, death, exclude);
const rowsOf = (records: CalculationRecord[], death: string, doneeId = "s1"): PriorGift[] =>
  lookup(records, death)
    .candidates.flatMap((c) => candidateToPriorGifts(c, { forInheritance: true }))
    .map((g) => ({ ...g, doneeId, beneficiaryType: "heir" as const, isHeir: true }));

function inheritance(rows: PriorGift[], estate: number, death: string, heirs: Heir[] = [S1]) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: death, estateItems: [cash(estate, "estate")], heirs,
    preGiftsWithin10Years: rows, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs, deathDate: death }, creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}
const perHeir = (r: ReturnType<typeof inheritance>) => heirsOf(r).map((h) => h.finalTax);
const heirsOf = (r: ReturnType<typeof inheritance>) => ["s1", "d1"].map((id) => r.heirAllocationResult!.perHeir[id]);

describe("N-30 — 증여자가 대신 낸 증여세", () => {
  const DEATH = "2026-03-01";
  const paid = rec("DP", gift("2019-09-02", [cash(3 * EOK)], { donorPaysGiftTax: true }));

  it("가액에 대납 세액을 더한다 — 과세표준·기납부 증여세는 이미 대납분까지 과세한 값", () => {
    const [row] = rowsOf([paid], DEATH);
    expect(row.giftAmount).toBe(348_138_958); // 3억 + 48,138,958
    expect(row.giftTaxBase).toBe(298_138_958); // − §53 5천만
    expect(row.giftTaxPaid).toBe(49_627_791); // 298,138,958 × 20% − 1천만
    // (30억 + 348,138,958 − 5백만 − 5억) × 40% − 1.6억 = 977,255,583 → −49,627,791 → × 97%
    expect(inheritance([row], 30 * EOK, DEATH).finalTax).toBe(899_798_958);
  });

  it("보고서 시료 2 — 5억 증여·대납 102,609,309 → 결정세액 1,923,531,206", () => {
    const [row] = rowsOf([rec("DP5", gift("2020-03-01", [cash(5 * EOK)], { donorPaysGiftTax: true }))], "2025-06-01");
    expect([row.giftAmount, row.giftTaxBase]).toEqual([602_609_309, 552_609_309]);
    expect(inheritance([row], 50 * EOK, "2025-06-01").finalTax).toBe(1_923_531_206);
  });

  it("[대조군] 연대납세의무로 낸 세금은 증여가 아니다 · 대납이 없는 이력은 그대로", () => {
    const joint = rec("J", gift("2019-09-02", [cash(3 * EOK)], { donorPaysGiftTax: true, donorHasJointLiability: true } as Partial<FormState>));
    expect(rowsOf([joint], DEATH)[0]).toMatchObject({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000 });
    expect(lookup([joint], DEATH).candidates[0].donorPaidTax).toBeUndefined();
  });

  // 앞 행 가액에 대납액이 없으면(직접 입력) 뒤 회차 합산 과세표준에도 없다 — 앞 회차 몫에서 뺀다(합계 공제 = §53 5천만원)
  it("대납한 1회차를 합산한 2회차 — 그 회차 과세표준 2억, 두 행의 공제 합계 5천만원", () => {
    const first = rec("R1", gift("2019-09-02", [cash(3 * EOK)], { donorPaysGiftTax: true }));
    const prior = candidateToPriorGifts(filterPriorGiftCandidates([first], "2021-09-02", null, []).candidates[0]);
    const typed = prior.map((p) => ({ ...p, giftAmount: 3 * EOK, sourceCalculationId: undefined }));
    // 2회차 ⑦ 89,627,791(대납액까지 합산) ↔ 80,000,000(행에 대납액 없음) — 그 회차분 산출세액만큼 결정세액이 다르다
    for (const [priorGifts, finalTax] of [[prior, 0], [typed, 9_338_957]] as const) {
      const second = rec("R2", gift("2021-09-02", [cash(2 * EOK)], { priorGifts: [...priorGifts] }));
      const rows = rowsOf([first, second], DEATH);
      expect(rows.map((g) => [g.giftAmount, g.giftTaxBase])).toEqual([[2 * EOK, 2 * EOK], [348_138_958, 298_138_958]]);
      expect(inheritance(rows, 2 * EOK, DEATH, [S1, D1]).finalTax).toBe(finalTax);
    }
  });

  it("증여 모드도 대납 세액을 더하고, 영리법인 변환만 순액을 옮긴다", () => {
    const c = filterPriorGiftCandidates([paid], "2024-01-01", null, []).candidates[0];
    expect(candidateToPriorGifts(c)[0].giftAmount).toBe(348_138_958);
    expect(candidateToPriorGifts(lookup([paid], DEATH).candidates[0], { asCorporate: true })[0].giftAmount).toBe(3 * EOK);
  });

  it("이미 추가한 이력은 가산할 금액을 알려 준다", () => {
    expect(lookup([paid], DEATH, ["DP"]).warnings[0].message).toBe(
      "DP(증여일 2019-09-02): 이미 사전증여 목록에 추가된 회차 — 증여자가 대신 낸 증여세 48,138,958원도 가산합니다(상증법 §36①). " +
        "가산할 금액은 348,138,958원입니다. 행의 증여재산가액이 이보다 작으면 행을 삭제하고 다시 불러오세요(영리법인으로 불러온 행은 제외)",
    );
  });
});

describe("N-37 — 부 2억 + 모 3억(같은 날)", () => {
  const DEATH = "2026-06-01";
  it("모 증여를 같은 날 사전증여 행으로 넣은 이력 → 부 몫 2억 · 세액 32,000,000만 옮긴다", () => {
    const mother: PriorGift = {
      giftDate: "2019-04-10", isHeir: true, donor: "mother", giftAmount: 3 * EOK, giftTaxPaid: 40_000_000, giftTaxBase: 2.5 * EOK, computedTax: 40_000_000,
    } as PriorGift;
    const [row] = rowsOf([rec("F", gift("2019-04-10", [cash(2 * EOK)], { priorGifts: [mother] }))], DEATH);
    // 합산 5억 · 산출 80,000,000 × 2억/5억 (재산세과-81)
    expect([row.giftAmount, row.giftTaxPaid]).toEqual([2 * EOK, 32_000_000]);
  });
});

describe("N-38 — 특례 이력의 그 회차 과세표준", () => {
  const DEATH = "2026-06-01";
  const priorSpecial = (donor: "father" | "mother", v: number): PriorGift =>
    ({ giftDate: "2018-06-01", isHeir: true, donor, giftAmount: v, giftTaxPaid: 0, specialTreatmentType: "startup", priorSpecialTaxPaid: 0 }) as PriorGift;

  it("모 창업자금 3억 → 부 6억: 특례 공제 5억 중 3억은 모 회차가 썼다 → 과세표준 4억", () => {
    const rows = rowsOf([rec("F6", startup("2021-06-01", [cash(6 * EOK)], { priorGifts: [priorSpecial("mother", 3 * EOK)] }))], DEATH);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ giftAmount: 6 * EOK, giftTaxBase: 4 * EOK, giftTaxPaid: 40_000_000 });
    const r = inheritance(rows, 40 * EOK, DEATH, [S1, D1]);
    expect(perHeir(r)).toEqual([806_345_071, 694_729_929]); // 종전 749,939,392 / 751,135,608
    expect(r.finalTax).toBe(1_501_075_000); // 합계는 종전과 같다
  });

  it("창업자금 8억 · 재해손실공제 1억 → 과세표준 2억", () => {
    const loss = { giftDisasterLoss: { lossValue: EOK, disasterType: "fire", disasterDate: "2021-07-01" } };
    const rows = rowsOf([rec("L8", startup("2021-06-01", [cash(8 * EOK, "cash", loss)]))], DEATH);
    expect(rows[0]).toMatchObject({ giftAmount: 8 * EOK, giftTaxBase: 2 * EOK, giftTaxPaid: 20_000_000 });
    expect(perHeir(inheritance(rows, 40 * EOK, DEATH, [S1, D1]))).toEqual([837_148_676, 780_326_324]); // 종전 856,204,264 / 761,270,736
  });

  it("재해손실로 0원이 된 회차도 옮긴다 — 앞 회차와 함께 불러오면 자동 도출은 2억을 만든다", () => {
    const loss = { giftDisasterLoss: { lossValue: 2 * EOK, disasterType: "fire", disasterDate: "2021-07-01" } };
    const first = rec("A3", startup("2018-06-01", [cash(3 * EOK)]));
    const second = rec("B4", startup("2021-06-01", [cash(4 * EOK, "cash", loss)], { priorGifts: [priorSpecial("father", 3 * EOK)] }));
    const rows = rowsOf([first, second], DEATH);
    expect(rows.map((g) => g.giftTaxBase)).toEqual([0, undefined]);
    expect(perHeir(inheritance(rows, 40 * EOK, DEATH, [S1, D1]))).toEqual([794_187_500, 794_187_500]);
  });

  it("엔진 자동 도출(가액 − 특례 공제)과 같으면 비운다 — 자동 도출 표시·가업승계 2인 검사를 그대로 둔다", () => {
    const rows = rowsOf([rec("P8", startup("2021-06-01", [cash(8 * EOK)]))], DEATH);
    expect(rows[0].giftTaxBase).toBeUndefined();
    const fb = { ...rows[0], specialTreatmentType: "family_business" as const };
    expect(familyBusinessMultiDoneeAutoTaxBase([fb, { ...fb, doneeId: "d1" }])).toBe(true);
  });

  it("같은 부가 준 두 회차를 모두 불러오면 옮긴 값과 자동 도출 값이 같다", () => {
    const first = rec("A3", startup("2018-06-01", [cash(3 * EOK)]));
    const second = rec("A6", startup("2021-06-01", [cash(6 * EOK)], { priorGifts: [priorSpecial("father", 3 * EOK)] }));
    const rows = rowsOf([first, second], DEATH);
    const auto = rows.map((g) => ({ ...g, giftTaxBase: undefined }));
    expect(rows.map((g) => g.giftTaxBase)).toEqual([4 * EOK, undefined]);
    expect(perHeir(inheritance(rows, 40 * EOK, DEATH, [S1, D1]))).toEqual(perHeir(inheritance(auto, 40 * EOK, DEATH, [S1, D1])));
  });

  it("증여 모드 특례 행은 과세표준을 비운다", () => {
    const r = filterPriorGiftCandidates([rec("G6", startup("2021-06-01", [cash(6 * EOK)], { priorGifts: [priorSpecial("mother", 3 * EOK)] }))], "2024-01-01", null, []);
    expect(candidateToPriorGifts(r.candidates[0])[0].giftTaxBase).toBeUndefined();
  });
});
