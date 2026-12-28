/**
 * 수유자 = 유증을 받은 자(상증법 §2 5호) — 배부 분모·납부의무자 (세액공제 리뷰 Q-3 · N-13·N-15, 사용자 결정 2026-12-28)
 *
 * N-13 유증도 받은 영리법인: 상증령 §3①2호는 「수유자가 아닌 자」에게 증여한 재산의 과세표준만 분모에서 뺀다 → 그 법인의 사전증여는 남긴다.
 *   상속인 ⑪은 같은 재산을 비영리법인(자연인 수유자와 같은 계산)이 받았을 때와 같다.
 *   법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액은 §3의2①(영리법인 제외)에 따라 납부의무자가 없다 — 직접 해석례 없음(확인 필요).
 * N-15 유증 없이 사전증여만 받은 비영리법인·「수유자」 카드: 납부의무자가 아니다 → 비상속인 카드와 같은 계산.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-08-01";
const GAP = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01" };
const GRAND = { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true };
const corp = (isForProfit: boolean) => ({ id: "z", relation: "corporate", name: "법인z", isHeir: false, isForProfit });
const LEGATEE = { id: "z", relation: "legatee", name: "사위", birthDate: "1975-01-01", isHeir: false };
const OTHER = { id: "z", relation: "other", name: "며느리", birthDate: "1975-01-01", isHeir: false };
const land = (to: string, v: number) => ({ id: `e-${to}`, category: "real_estate_land", name: `토지-${to}`, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });
const gift = (amount: number, tax: number, corporate: boolean, over: object = {}) => ({
  giftDate: "2024-02-01", giftAmount: amount, giftTaxBase: amount, isHeir: false, doneeId: "z",
  ...(corporate
    ? { beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: tax }
    : { beneficiaryType: "legatee", giftTaxPaid: tax }),
  ...over,
});
function run(heirs: object[], items: object[], gifts: object[], over: object = {}, credit: object = {}) {
  const hs = heirs as Heir[];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true, ...credit }, ...over,
  } as unknown as InheritanceTaxInput);
  const per = r.heirAllocationResult!.perHeir;
  const table = buildSummaryTable(r, hs);
  return {
    r, per, hs, z: per.z,
    sum15: Object.values(per).filter((p) => p.isTaxPayer !== false).reduce((s, p) => s + p.finalTax, 0),
    row: (id: string) => table.rows.find((x) => x.rowId === id),
    form: buildFilingForm9Data(r, hs, DEATH),
  };
}

describe("N-13 — 유증과 사전증여를 함께 받은 영리법인", () => {
  const items = [land("gap", 15e8), land("z", 5e8)];
  const forProfit = run([GAP, corp(true)], items, [gift(3e8, 5e7, true)]);
  const nonProfit = run([GAP, corp(false)], items, [gift(3e8, 5e7, false)]);

  it("상속인 ⑪ 348,264,519 — 비영리법인이 받았을 때와 같다 (종전 380,681,704)", () => {
    expect(forProfit.per.gap.computedTaxShare).toBe(348_264_519);
    expect(nonProfit.per.gap.computedTaxShare).toBe(348_264_519);
    expect(forProfit.r.heirAllocationResult!.computedTaxShareDenominator).toBe(forProfit.r.taxBase);
  });

  it("영리법인 ⑪ = 유증분 면제 + 사전증여분(공제 5천만 + 넘는 금액) · 결정세액 = Σ⑮", () => {
    const { r, z, sum15 } = forProfit;
    const giftTax = z.corporateLegateeGiftTaxShare!;
    expect(giftTax).toBe(Math.round((r.computedTax * 3e8) / r.taxBase));
    expect(z.corporateLegateeGiftCredit).toBe(5e7);
    expect(z.corporateLegateeGiftExcess).toBe(giftTax - 5e7);
    expect(z.computedTaxShare).toBe(giftTax + z.corporateBequestExemption!);
    expect(z.computedTaxShare + forProfit.per.gap.computedTaxShare).toBe(r.computedTax);
    expect(r.corporateExemption).toMatchObject({ amount: z.computedTaxShare, priorGiftCreditAmount: 5e7, legateeGiftExcess: giftTax - 5e7 });
    expect(r.finalTax).toBe(337_816_583); // 348,264,519 − 3% (종전 369,261,253)
    expect(sum15).toBe(r.finalTax);
  });

  it("부표 5 ⑤는 유증분만 · 넘는 금액은 경고로 알린다", () => {
    const { r, z } = forProfit;
    expect(r.corporateExemption!.perCorporateBreakdown).toMatchObject([{ inheritedAmount: 5e8, exemptionAmount: z.corporateBequestExemption }]);
    const w = r.warnings.filter((x) => x.includes("서일46014-11596"));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain(z.corporateLegateeGiftExcess!.toLocaleString("ko-KR"));
    expect(w[0]).toContain("확인 필요");
  });

  it("집계표 — ⑩b 합계 = 열 합 · ⑩c 5천만 · ⑩e · *3 = 상속인 열", () => {
    const { row, z, per } = forProfit;
    expect(row("row-10b-corpLimit")).toMatchObject({ total: z.corporateLegateeGiftTaxShare, perHeir: { z: z.corporateLegateeGiftTaxShare } });
    expect(row("row-10c-corpCredit")).toMatchObject({ total: 5e7, perHeir: { z: 5e7 } });
    expect(row("row-10e-corpLegateeGiftExcess")).toMatchObject({ total: z.corporateLegateeGiftExcess, perHeir: { z: z.corporateLegateeGiftExcess, gap: null } });
    expect(row("row-s3-afterCorpGifts")!.total).toBe(per.gap.taxBaseShare);
  });

  it("별지 제9호 — ㉕ − ㉘ = 결정세액, ㉟에 넘는 금액을 넣고 주석을 단다", () => {
    const { r, z, form } = forProfit;
    expect(form.values["㉚"]).toBe(5e7);
    expect(form.values["㉟"]).toBe(z.corporateBequestExemption! + z.corporateLegateeGiftExcess!);
    expect(form.values["㉕"] - form.values["㉘"]).toBe(r.finalTax);
    expect(form.leftRows.find((x) => x.number === "㉟")!.note).toContain("확인 필요");
    const rows = buildInheritanceSummaryRows(r);
    const amount = (t: string) => rows.find((x) => x.label.includes(t))?.amount;
    expect(amount("영리법인 면제")).toBe(z.corporateBequestExemption);
    expect(amount("증여세액공제를 넘는 금액")).toBe(z.corporateLegateeGiftExcess);
  });

  it("유증이 없으면 종전대로 — 분모에서 빼고 §28② 전단 한도", () => {
    const { r, z, sum15 } = run([GAP, corp(true)], [land("gap", 20e8)], [gift(3e8, 5e7, true)]);
    expect(z.corporateLegateeGiftTaxShare).toBeUndefined();
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(r.taxBase - 3e8);
    expect(r.corporateExemption).toMatchObject({ amount: 5e7, priorGiftCreditAmount: 5e7 });
    expect(sum15).toBe(r.finalTax);
  });

  it("§28① 단서 — 과세가액 5억 이하면 공제 0, 제척기간 만료분도 공제에서만 빠진다 (상속인 몫은 그대로)", () => {
    const small = run([GAP, corp(true)], [land("gap", 1e8), land("z", 2.5e8)], [gift(1e8, 1e7, true)], { deductionInput: { heirs: [], legateeAmountNonHeir: 4.45e8 } });
    expect(small.r.taxableEstateValue).toBeLessThanOrEqual(5e8);
    expect(small.r.taxBase).toBeGreaterThan(0);
    expect(small.z.corporateLegateeGiftCredit).toBe(0);
    expect(small.sum15).toBe(small.r.finalTax);
    const barred = run([GAP, corp(true)], items, [gift(3e8, 5e7, true, { giftTaxTimeBarred: true })]);
    expect(barred.z.corporateLegateeGiftCredit).toBe(0);
    expect(barred.per.gap.computedTaxShare).toBe(348_264_519);
  });

  it("세대생략 할증 분모에 남긴다(§27 「수유자가 받은 증여재산을 포함」) — 비영리법인이 받았을 때와 같다", () => {
    const withGrand = [land("gap", 15e8), land("z", 5e8), land("g", 5e8)];
    const a = run([GAP, GRAND, corp(true)], withGrand, [gift(3e8, 5e7, true)]);
    const b = run([GAP, GRAND, corp(false)], withGrand, [gift(3e8, 5e7, false)]);
    expect(a.r.generationSkipDetail!.excludedGifts).toBeUndefined();
    expect(a.r.generationSkipSurcharge).toBe(b.r.generationSkipSurcharge);
    expect(a.per.gap.finalTax).toBe(b.per.gap.finalTax);
    expect(a.sum15).toBe(a.r.finalTax);
  });

  it("과소신고 — 신고 때 빠뜨린 법인 사전증여의 몫은 신고분 기준에서 빼지 않는다", () => {
    const o = (filedGiftTaxBase: number) =>
      run([GAP, corp(true)], items, [gift(3e8, 5e7, true, { filedGiftTaxBase })],
        { filingPenalty: { filingStatus: "on_time", isUnderReported: true, reportedTaxAmount: 1 } }, { reportedTaxBase: 1_495_000_000 });
    const omitted = o(0);
    const filed = o(3e8);
    const diff = omitted.r.creditDetail.filingCreditReported!.base - filed.r.creditDetail.filingCreditReported!.base;
    expect(diff).toBe(omitted.z.corporateLegateeGiftTaxShare);
  });
});

describe("N-15 — 유증 없이 사전증여만 받은 비영리법인·수유자 카드", () => {
  const items = [land("gap", 12e8)];
  const g = gift(4e8, 7e7, false);
  it.each([["비영리법인", corp(false)], ["수유자", LEGATEE]])("%s — 비상속인 카드와 같다: 갑 201,760,000 · 본인 0 (종전 171,154,064 · 30,605,936)", (_, card) => {
    const x = run([GAP, card], items, [g]);
    const other = run([GAP, OTHER], items, [g]);
    expect(x.per.gap.finalTax).toBe(201_760_000);
    expect(x.per.gap.finalTax).toBe(other.per.gap.finalTax);
    expect(x.z).toMatchObject({ isTaxPayer: false, computedTaxShare: 0, finalTax: 0, nonHeirGiftCredit: 7e7 });
    expect(x.r.finalTax).toBe(other.r.finalTax);
    expect(x.sum15).toBe(x.r.finalTax);
    expect(x.row("row-10c-corpCredit")).toMatchObject({ total: 7e7, perHeir: { z: 7e7 } });
    expect(x.form.declarant?.name).toBe("갑");
    expect(x.r.warnings.filter((w) => w.includes("수유자로 보지 않았습니다"))).toHaveLength(1);
    expect(other.r.warnings.some((w) => w.includes("수유자로 보지 않았습니다"))).toBe(false);
  });

  it("세대생략 할증 47,919,732 · 결정세액 364,642,140 (종전 37,804,749 · 354,830,607)", () => {
    const x = run([GAP, GRAND, corp(false)], [land("gap", 9e8), land("g", 6e8)], [g]);
    expect(x.r.generationSkipSurcharge).toBe(47_919_732);
    expect(x.r.finalTax).toBe(364_642_140);
    expect(x.sum15).toBe(x.r.finalTax);
  });

  it("유증을 받았으면 납부의무자 — 비과세 재산만 받거나 채무만 맡아도 배부에서 빼지 않는다", () => {
    const bequest = run([GAP, corp(false)], [land("gap", 12e8), land("z", 1e8)], [g]);
    expect(bequest.z.isTaxPayer).toBe(true);
    const debt = run([GAP, LEGATEE], items, [g], {
      debtItems: [{ id: "d", category: "personal", name: "채무", amount: 1e8, heirAllocations: [{ heirId: "z", amount: 1e8 }] }],
    });
    expect(debt.z.isTaxPayer).toBe(true);
  });
});
