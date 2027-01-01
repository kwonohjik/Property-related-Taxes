/**
 * anchor — 상속세 사전증여 이력 불러오기: 조특법 §71로 증여세를 감면받은 농지가 든 이력은 후보에서 뺀다 (상속세액공제 리뷰 N-04, 2026-12-25)
 *
 * 조특법 §71⑥(2022.12.31.까지 ⑤): 「제1항에 따라 증여세를 감면받은 농지등은 … 같은 법 제13조제1항에 따라 상속세 과세가액에
 * 가산하는 증여재산가액에 포함시키지 아니한다.」 법률 제8146호 부칙 §2④ — 2007.1.1. 이후 증여하는 분부터.
 * 일부만 감면받은 농지 = 농지가액 × 감면세액 ÷ 농지분 산출세액(사전-2024-법규재산-0291 — 회신에 인수 채무는 없다).
 *
 * 수정 전 실측(보고서 N-04): 농지 4억 전액 감면 이력을 그대로 불러와 결정세액 909,860,000(가산하지 않으면 812,860,000).
 * 일부 감면·다른 재산과 섞인 이력은 앞 회차와 합산되지 않은 한 회차면 남은 가액 비율로 나눠 불러오고(사용자 결정 2027-01-01 #6),
 * 합산된 이력·인수 채무·대납이 있는 이력은 제외하고 문구에 직접 입력할 증여재산가액을 적는다.
 * 이력은 화면이 저장하는 모양(inputData = 증여세 폼, resultData = 엔진 결과) 그대로 만든다.
 */
import { describe, it, expect } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { farmlandInheritanceExclusionLawRef } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";

const cash = (v: number, id = "cash"): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const farm = (v: number, debt?: number): EstateItem =>
  ({ id: "farm", category: "real_estate_land", name: "농지", marketValue: v, isFarmlandGiftReduction: true, ...(debt ? { assumedDebtForGift: debt } : {}) }) as unknown as EstateItem;

const gift = (date: string, items: EstateItem[], donor: GiftDonorRelation = "father", priors: PriorGift[] = []): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor, donorRelation: "lineal_ascendant_adult", giftItems: items, priorGifts: priors }) as FormState;

function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  const extra = form.simultaneousGiftForms ? [result] : undefined;
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(withGiftSimultaneousResults(result, extra, undefined))),
  } as unknown as CalculationRecord;
}

const lookup = (records: CalculationRecord[], opts: { death?: string; exclude?: string[]; gender?: "male" | "female" } = {}) =>
  filterInheritancePriorGiftCandidates(records, opts.death ?? DEATH, opts.exclude ?? [], opts.gender);

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1985-01-01", residentNumber: "8501011000000" } as Heir;
/** 현금 상속 · 성년 자녀 1명 · 기한 내 신고 — 장례비 최소 500만원·일괄공제 5억 */
function finalTax(rows: PriorGift[], cashEstate = 50 * EOK, death = DEATH): number {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: death, estateItems: [cash(cashEstate, "estate")], heirs: [CHILD],
    preGiftsWithin10Years: rows, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [CHILD], deathDate: death }, creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput).finalTax;
}
const rowsOf = (r: ReturnType<typeof lookup>): PriorGift[] =>
  r.candidates.flatMap((c) => candidateToPriorGifts(c, { forInheritance: true })).map((g) => ({ ...g, doneeId: "c1", beneficiaryType: "heir" as const, isHeir: true }));

const FULL_TAIL = "감면세액이 추징된 농지면 「직접 입력하기」로 넣으세요.";

describe("전액 감면 — 후보에서 빼고 이유를 적는다 (조특법 §71 ⑥)", () => {
  it("보고서 시료: 2021 모 → 자녀 농지 4억, 2026-03-01 사망·현금 30억 → 후보 0건 · 결정세액 812,860,000", () => {
    const r = lookup([rec("F4", gift("2021-05-10", [farm(4 * EOK)], "mother"))], { death: "2026-03-01", gender: "female" });
    expect(r.candidates).toEqual([]);
    expect(r.warnings).toEqual([
      {
        calculationId: "F4",
        reason: "farmland_reduced",
        message: `F4(증여일 2021-05-10): 조특법 §71로 증여세를 감면받은 농지 이력 — 상속세 과세가액에 가산하지 않습니다(조특법 §71 ⑥). ${FULL_TAIL}`,
      },
    ]);
    // (30억 − 장례비 500만 − 일괄 5억) × 40% − 1.6억 = 838,000,000 × 97% = 812,860,000
    expect(finalTax(rowsOf(r), 30 * EOK, "2026-03-01")).toBe(812_860_000);
  });

  it("농지 5억(산출세액 80,000,000 전액 감면) → 제외 · 결정세액 1,733,875,000(사전증여 없는 값)", () => {
    const f5 = rec("F5", gift("2020-03-01", [farm(5 * EOK)]));
    // (5억 − 5천만) × 20% − 1천만 = 80,000,000 ≤ 한도 1억 → 전액 감면
    expect((f5.resultData as { farmlandReductionDetail: { reductionAmount: number } }).farmlandReductionDetail.reductionAmount).toBe(80_000_000);
    const r = lookup([f5]);
    expect(r.candidates).toEqual([]);
    expect(r.warnings.map((w) => w.reason)).toEqual(["farmland_reduced"]);
    // (50억 − 500만 − 5억) × 50% − 4.6억 = 1,787,500,000 × 97% = 1,733,875,000
    expect(finalTax(rowsOf(r))).toBe(1_733_875_000);
  });

  it("부담부증여 농지 5억·인수 채무 2억(전액 감면) → 순액 3억이 모두 감면받은 농지라 전액 문구", () => {
    const r = lookup([rec("FD", gift("2020-03-01", [farm(5 * EOK, 2 * EOK)]))]);
    expect(r.candidates).toEqual([]);
    expect(r.warnings[0].reason).toBe("farmland_reduced");
    expect(r.warnings[0].message).toContain("상속세 과세가액에 가산하지 않습니다(조특법 §71 ⑥)");
    expect(r.warnings[0].message).not.toContain("증여재산가액");
  });
});

describe("일부 감면·다른 재산과 섞인 한 회차 이력 — 감면받은 농지를 빼고 남은 가액 비율로 나눠 불러온다 (사용자 결정 2027-01-01)", () => {
  // 나눈 세액 = 산출세액 − 감면세액. 과세표준 안분은 상증령 §46①2호와 같은 가액 비율
  const values = (g: PriorGift) => [g.giftAmount, g.giftTaxBase, g.giftTaxPaid];
  // 농지 10억 단독: 과세표준 9.5억 · 산출 9.5억 × 30% − 6천만 = 225,000,000, 한도 1억
  it.each([
    // 10억 × 1억 ÷ 2.25억 = 444,444,444
    ["농지 10억(감면 1억)", [farm(10 * EOK)], 444_444_444, [555_555_556, 527_777_778, 125_000_000], ["real_estate_land", "농지"]],
    // 농지분 산출세액 225,000,000 × 2억/10억 = 45,000,000 전액 감면 → 농지 2억 전부 빠지고 남은 재산은 현금
    ["농지 2억(전액 감면) + 현금 8억", [farm(2 * EOK), cash(8 * EOK)], 200_000_000, [800_000_000, 760_000_000, 180_000_000], ["cash", "cash"]],
    // 농지분 산출세액 180,000,000 · 8억 × 1억 ÷ 1.8억 = 444,444,444 → 종류가 섞여 자산 종류는 비운다
    ["농지 8억 + 현금 2억(감면 1억)", [farm(8 * EOK), cash(2 * EOK)], 444_444_444, [555_555_556, 527_777_778, 125_000_000], [undefined, "농지"]],
    // (6억 − 5천만) × 30% − 6천만 = 105,000,000 · 농지분 52,500,000 전액 감면
    ["농지 3억(전액 감면) + 현금 3억", [farm(3 * EOK), cash(3 * EOK)], 300_000_000, [300_000_000, 275_000_000, 52_500_000], ["cash", "cash"]],
  ] as const)("%s", (_l, items, excluded, row, property) => {
    const r = lookup([rec("P", gift("2020-03-01", [...items]))]);
    expect(r.warnings).toEqual([]);
    expect(r.candidates.map((c) => c.farmlandApportioned?.excludedValue)).toEqual([excluded]);
    expect(rowsOf(r).map(values)).toEqual([row]);
    expect(rowsOf(r).map((g) => [g.propertyCategory, g.propertyName])).toEqual([property]);
    expect(rowsOf(r)[0].farmlandReductionApplied).toBeUndefined();
  });

  it.each([
    // (30억 − 500만 + 555,555,556 − 5억) × 50% − 4.6억 − 1.25억 = 940,277,778 × 97%
    ["농지 10억", [farm(10 * EOK)], 912_069_445],
    // (30억 − 500만 + 3억 − 5억) × 40% − 1.6억 − 5,250만 = 905,500,000 × 97%
    ["농지 3억 + 현금 3억", [farm(3 * EOK), cash(3 * EOK)], 878_335_000],
  ] as const)("결정세액 — 현금 30억·자녀 1명에 %s", (_l, items, expected) => {
    const r = lookup([rec("P", gift("2022-03-01", [...items]))], { death: "2026-03-01" });
    expect(finalTax(rowsOf(r), 30 * EOK, "2026-03-01")).toBe(expected);
  });

  it("감정평가수수료·혼인 공제도 같은 비율로 나눠 「과세표준 + 수수료 ≤ 가액」을 지킨다", () => {
    const form = { ...gift("2024-06-01", [farm(3 * EOK), cash(3 * EOK)]), marriageExemption: "40,000,000" } as unknown as FormState;
    const [c] = lookup([rec("M", form)], { death: "2026-03-01" }).candidates;
    const row = candidateToPriorGifts(c, { forInheritance: true })[0];
    expect([row.giftAmount, row.giftTaxBase, row.marriageBirthDeduction]).toEqual([300_000_000, 255_000_000, 20_000_000]);
    expect(row.giftTaxBase! + (row.marriageBirthDeduction ?? 0) + (row.giftAppraisalFee ?? 0)).toBeLessThanOrEqual(row.giftAmount);
  });
});

describe("일부 감면·혼합이어도 나누지 않는 이력 — 후보에서 빼고 직접 입력할 금액을 적는다", () => {
  const message = (id: string, date: string, reduced: string, remain: string, reductionTax: string, farmTax: string, paid = "") =>
    `${id}(증여일 ${date}): 조특법 §71로 증여세를 감면받은 농지가 들어 있는 이력 — 감면받은 농지가액 ${reduced}원은 상속세 과세가액에 가산하지 않습니다(조특법 §71 ⑥). ` +
    `「직접 입력하기」로 증여재산가액 ${remain}원${paid}을 넣고, 과세표준과 기납부 증여세도 그 부분에 해당하는 금액을 넣으세요. ` +
    `감면받은 농지가액 = 농지가액 × 감면세액 ${reductionTax}원 ÷ 농지분 산출세액 ${farmTax}원(사전-2024-법규재산-0291). 농지가액은 인수 채무를 뺀 금액입니다. ` +
    "과세표준·기납부 증여세를 나누는 방법은 상속세에 대해 직접 답한 회신을 찾지 못했습니다 — 확인 필요. " +
    "감면세액이 추징된 농지면 그 농지가액도 넣으세요.";

  it("부담부증여 농지 15억·인수 채무 5억(감면 1억)", () => {
    // 과세가액 15억 − 채무 5억 = 10억 → 산출 225,000,000. 순 농지가액 10억 × 1억 ÷ 2.25억 = 444,444,444
    // (채무를 빼지 않은 15억으로 나누면 666,666,666이 빠져 틀린다)
    const r = lookup([rec("P", gift("2020-03-01", [farm(15 * EOK, 5 * EOK)]))]);
    expect(r.candidates).toEqual([]);
    expect(r.warnings).toEqual([
      { calculationId: "P", reason: "farmland_reduced", message: message("P", "2020-03-01", "444,444,444", "555,555,556", "100,000,000", "225,000,000") },
    ]);
  });

  it("앞 회차와 합산된 이력 — 2017 현금 1억 → 2020 농지 10억", () => {
    const src = rec("S", gift("2017-03-01", [cash(1 * EOK)]));
    const row = candidateToPriorGifts(filterPriorGiftCandidates([src], "2020-03-01", null, [], "father").candidates[0])[0];
    const r = lookup([rec("P", gift("2020-03-01", [farm(10 * EOK)], "father", [row]))]);
    expect(r.candidates).toEqual([]);
    expect(r.warnings.map((w) => w.reason)).toEqual(["farmland_reduced"]);
    expect(r.warnings[0].message).toContain("「직접 입력하기」로 증여재산가액");
  });

  it("상속개시일과 같은 날 증여한 이력", () => {
    const r = lookup([rec("P", gift(DEATH, [farm(10 * EOK)]))]);
    expect([r.candidates.length, r.warnings[0].reason]).toEqual([0, "farmland_reduced"]);
  });

  it("다른 재산에 딸린 인수 채무는 농지가액에서 빼지 않는다 — 농지 5억 + 토지 3억(채무 1억)", () => {
    const land = { id: "land", category: "real_estate_land", name: "토지", marketValue: 3 * EOK, assumedDebtForGift: 1 * EOK } as unknown as EstateItem;
    const r = lookup([rec("P2", gift("2020-03-01", [farm(5 * EOK), land]))]);
    // 과세가액 8억 − 1억 = 7억 → 산출 (7억 − 5천만) × 30% − 6천만 = 135,000,000 · 농지분 × 5/8 = 84,375,000 전액 감면 → 농지 5억
    expect(r.warnings[0].message).toContain("감면받은 농지가액 500,000,000원은");
    expect(r.warnings[0].message).toContain("증여재산가액 200,000,000원을 넣고");
  });
});

describe("제외 순서·동시증여 안내", () => {
  const full = (donor: GiftDonorRelation = "father", extra: Partial<FormState> = {}) =>
    rec("F", { ...gift("2020-03-01", [farm(5 * EOK)], donor), ...extra } as FormState);

  it("반대편 부모 이력이면 그 사유가 먼저다", () => {
    expect(lookup([full("mother")], { gender: "male" }).warnings.map((w) => w.reason)).toEqual(["not_decedent_parent"]);
  });

  it("앞 회차를 총액으로 합산한 옛 이력이어도 농지 사유가 먼저다(「다시 계산한 뒤 불러오세요」로 되돌리지 않는다)", () => {
    const apt = { id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 3 * EOK, standardPrice: 2 * EOK, assumedDebtForGift: 2 * EOK } as unknown as EstateItem;
    const src = rec("SRC", gift("2018-03-01", [apt]));
    const srcRow = candidateToPriorGifts(filterPriorGiftCandidates([src], "2020-03-01", null, [], "father").candidates[0])[0];
    const legacyRow = { ...srcRow, giftAmount: 3 * EOK };
    const cashRound = rec("C", gift("2020-03-01", [cash(5 * EOK)], "father", [legacyRow]));
    const farmRound = rec("F", gift("2020-03-01", [farm(5 * EOK)], "father", [legacyRow]));
    expect(lookup([src, cashRound]).warnings.map((w) => w.reason)).toEqual(["legacy_gross_prior_round"]); // 시료가 실제로 그 제외에 걸린다
    expect(lookup([src, farmRound]).warnings.map((w) => w.reason)).toEqual(["farmland_reduced"]);
  });

  it("동시증여 추가 건이 있으면 안내를 붙인다 — 제외 문구·후보 카드", () => {
    const sub = { simultaneousGiftForms: [{ ...gift("2020-03-01", [cash(1 * EOK)]), donor: "father" }] } as unknown as Partial<FormState>;
    const note = " 이 이력의 동시증여 추가 건은 옮기지 않습니다 — 피상속인이 증여한 추가 건이 있으면 「직접 입력하기」로 넣으세요.";
    const partial = rec("P", { ...gift("2020-03-01", [farm(10 * EOK)]), ...sub } as FormState);
    const { warnings, candidates } = lookup([full("father", sub), partial]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].reason).toBe("farmland_reduced");
    expect(warnings[0].message.endsWith(note)).toBe(true);
    // 나눠 불러오는 이력은 카드의 동시증여 안내가 대신한다
    expect(candidates.map((c) => [c.calculationId, c.hasSimultaneousGifts])).toEqual([["P", true]]);
  });
});

describe("제외하지 않는 이력 — 종전대로 불러온다", () => {
  const values = (g: PriorGift) => [g.giftAmount, g.giftTaxBase, g.giftTaxPaid];

  it("농지 4천만(증여재산공제 안 — 산출세액 0): 감면받은 세액이 없어 전액 가산 · 결정세액 1,753,275,000", () => {
    const r = lookup([rec("Z", gift("2020-03-01", [farm(40_000_000)]))]);
    expect(r.warnings).toEqual([]);
    expect(rowsOf(r).map(values)).toEqual([[40_000_000, 0, 0]]);
    // (50억 − 500만 + 4천만 − 5억) × 50% − 4.6억 = 1,807,500,000 × 97% = 1,753,275,000
    expect(finalTax(rowsOf(r))).toBe(1_753_275_000);
  });

  it("농지 3억·인수 채무 3억 + 현금 5억: 농지의 순액이 0이라 뺄 가액이 없다 → 현금 5억을 그대로 불러온다", () => {
    const record = rec("N0", gift("2020-03-01", [farm(3 * EOK, 3 * EOK), cash(5 * EOK)]));
    // 감면세액도 0 — 농지 전액이 채무 인수(양도)라 증여받은 농지 가액이 없다(안분 = 농지 순액 ÷ 과세가액, 2027-01-01)
    expect((record.resultData as { farmlandReductionDetail: { reductionAmount: number } }).farmlandReductionDetail.reductionAmount).toBe(0);
    const r = lookup([record]);
    expect(r.warnings).toEqual([]);
    // 과세표준 5억 − 5천만 = 4.5억 → × 20% − 1천만 = 80,000,000
    expect(rowsOf(r).map((g) => g.giftAmount)).toEqual([500_000_000]);
    expect(r.candidates.map((c) => [c.taxBase, c.computedTax])).toEqual([[450_000_000, 80_000_000]]);
  });

  it("2006-03-01 증여 농지 3억·2015-06-01 사망: §71⑤ 시행 전 증여라 전액 가산 · 결정세액 1,704,150,000", () => {
    const r = lookup([rec("O", gift("2006-03-01", [farm(3 * EOK)]))], { death: "2015-06-01" });
    expect(r.warnings).toEqual([]);
    // 2006년 직계존속 공제 3천만 → 과세표준 2.7억 × 20% − 1천만 = 44,000,000
    expect(rowsOf(r).map(values)).toEqual([[300_000_000, 270_000_000, 44_000_000]]);
    // (50억 − 500만 + 3억 − 5억) × 50% − 4.6억 = 1,937,500,000 − 44,000,000 = 1,893,500,000 × 90%(2015년 신고세액공제 10%)
    expect(finalTax(rowsOf(r), 50 * EOK, "2015-06-01")).toBe(1_704_150_000);
  });

  it("증여일 경계 — 2006-12-31은 후보, 2007-01-01은 제외", () => {
    const at = (date: string) => lookup([rec("B", gift(date, [farm(3 * EOK)]))], { death: "2015-06-01" });
    expect(at("2006-12-31").candidates).toHaveLength(1);
    expect(at("2007-01-01").candidates).toHaveLength(0);
    expect(at("2007-01-01").warnings[0].reason).toBe("farmland_reduced");
  });
});

describe("인용 — 상속개시일 시행본의 항", () => {
  it.each([["2022-12-31", "조특법 §71 ⑤"], ["2023-01-01", "조특법 §71 ⑥"]])("%s → %s", (death, ref) => {
    expect(farmlandInheritanceExclusionLawRef(death)).toBe(ref);
    expect(lookup([rec("F", gift("2020-03-01", [farm(5 * EOK)]))], { death }).warnings[0].message).toContain(`(${ref})`);
  });
});

describe("이미 추가된 회차 — 예전에 불러온 행을 고칠 수 있게 가산할 금액을 적는다", () => {
  const LEGACY = "이미 사전증여 목록에 추가된 회차";
  const excluded = (r: CalculationRecord) => lookup([r], { exclude: [r.id] }).warnings;

  it("일부 감면 → 가산할 금액 555,555,556원", () => {
    expect(excluded(rec("P", gift("2020-03-01", [farm(10 * EOK)])))).toEqual([
      {
        calculationId: "P",
        reason: "excluded",
        message: `P(증여일 2020-03-01): ${LEGACY} — 조특법 §71로 증여세를 감면받은 농지가 들어 있습니다(조특법 §71 ⑥). 가산할 금액은 555,555,556원입니다. 행의 증여재산가액·과세표준·기납부 증여세를 확인하세요`,
      },
    ]);
  });

  it("전액 감면 → 행 삭제 안내", () => {
    expect(excluded(rec("F", gift("2020-03-01", [farm(5 * EOK)])))[0]).toEqual({
      calculationId: "F",
      reason: "excluded",
      message: `F(증여일 2020-03-01): ${LEGACY} — 조특법 §71로 증여세를 감면받은 농지입니다(조특법 §71 ⑥). 감면세액이 추징되지 않았으면 가산하지 않는 이력이니 행을 삭제하세요`,
    });
  });

  it("농지가 없거나 결과를 읽을 수 없으면 종전 문구 그대로", () => {
    expect(excluded(rec("C", gift("2020-03-01", [cash(5 * EOK)])))[0].message).toBe(LEGACY);
    const broken = { ...rec("X", gift("2020-03-01", [farm(5 * EOK)])), resultData: undefined } as unknown as CalculationRecord;
    expect(excluded(broken)[0].message).toBe(LEGACY);
  });
});

describe("증여 모드 후보는 빼지 않는다", () => {
  it("전액·일부 감면 이력 모두 후보로 남고 가액·⑤·⑦은 그대로 · 행에는 감면 표시와 과세부분 ㉯를 옮긴다", () => {
    const records = [rec("F", gift("2020-03-01", [farm(5 * EOK)])), rec("P", gift("2021-03-01", [farm(10 * EOK)]))];
    const { candidates, warnings } = filterPriorGiftCandidates(records, "2025-06-01", null, [], "father");
    expect(warnings).toEqual([]);
    expect(candidates.map((c) => [c.calculationId, c.aggregationValue, c.taxBase, c.computedTax])).toEqual([
      ["P", 1_000_000_000, 950_000_000, 225_000_000],
      ["F", 500_000_000, 450_000_000, 80_000_000],
    ]);
    // 일부 감면 ㉯ = 10억 − 10억×1억÷2.25억 = 555,555,556 · 전액 감면은 0
    expect(
      candidates.flatMap((c) => candidateToPriorGifts(c)).map((g) => [g.giftAmount, g.farmlandReductionApplied, g.farmlandTaxablePortion]),
    ).toEqual([
      [1_000_000_000, true, 555_555_556],
      [500_000_000, true, 0],
    ]);
  });

  it("이미 추가된 회차 문구도 그대로", () => {
    const { warnings } = filterPriorGiftCandidates([rec("F", gift("2020-03-01", [farm(5 * EOK)]))], "2025-06-01", null, ["F"], "father");
    expect(warnings[0].message).toBe("이미 사전증여 목록에 추가된 회차");
  });
});
