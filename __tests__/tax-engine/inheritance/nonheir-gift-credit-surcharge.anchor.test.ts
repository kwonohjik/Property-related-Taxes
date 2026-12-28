/**
 * 상증법 §28② 전단 한도의 「상속세산출세액」 = §26 정의(§27 세대생략 할증 제외) (RO2612 별건)
 *
 * 법령(KoreanLaw MCP 2026-12-09 재확인, 시행 2026.1.2.):
 *  - §26: 「…세율을 적용하여 계산한 금액(이하 "상속세산출세액"이라 한다)으로 한다.」
 *  - §28② 전단: 「…공제할 증여세액은 상속세산출세액에 상속재산(…)의 과세표준에 대하여 가산한 증여재산의
 *    과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」 — 후단만 「각자가 납부할 상속세액」.
 *  - §69①: 「상속세산출세액(제27조에 따라 산출세액에 가산하는 금액을 포함한다)에서 …」 — 할증을 넣을 조문은
 *    괄호로 따로 적는다(§28② 전단에는 괄호 없음).
 *  - 교재 종합사례(책 1866) 영리법인 한도도 §26 산출세액만 곱한다(272,874,251 — 기존 anchor).
 *
 * 종전 요약 경로는 전단 한도에 할증 포함 산출세액을 넘겨, 배부 엔진 ⑩b(할증 제외)보다 공제가 커지고
 * 결정세액 < Σ⑮가 됐다.
 *
 * 입력: 배우자 현금 30억 · 장남 20억 · 손자(수유자, 세대생략) 10억, 기한 내 신고.
 *   며느리(상속인 외) 2018-06-01 증여 10억 · 과세표준 990,000,000(직접 입력).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" } as Heir;
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" } as Heir;
const GC: Heir = {
  id: "gc", relation: "legatee", name: "손자", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "2000-01-01",
} as Heir;
const DL: Heir = { id: "dl", relation: "other", name: "며느리", isHeir: false } as Heir;
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;

function mk(
  deathDate: string,
  heirs: Heir[],
  items: EstateItem[],
  gifts: PriorGift[],
  extra: Partial<InheritanceTaxInput> = {},
): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs,
    deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true }, ...extra,
  } as InheritanceTaxInput;
}
const giftDL = (tax: number, giftDate = "2018-06-01"): PriorGift => ({
  giftDate, isHeir: false, doneeId: "dl", giftAmount: 1_000_000_000, giftTaxPaid: tax,
  giftTaxBase: 990_000_000, priorGiftTaxBaseInputMode: "manual",
}) as PriorGift;
const giftCH = (tax: number, withDonee = true): PriorGift => ({
  giftDate: "2018-06-01", isHeir: true, ...(withDonee ? { doneeId: "ch" } : {}), giftAmount: 500_000_000,
  giftTaxPaid: tax, giftTaxBase: 450_000_000, priorGiftTaxBaseInputMode: "manual",
}) as PriorGift;
const ITEMS = [cash("a", "sp", 3_000_000_000), cash("b", "ch", 2_000_000_000), cash("c", "gc", 1_000_000_000)];
const ITEMS_NO_GC = [cash("a", "sp", 3_000_000_000), cash("b", "ch", 2_000_000_000), cash("c", "ch", 1_000_000_000)];
const LEGACY_SKIP = { isGenerationSkip: true, generationSkipAssetAmount: 1_000_000_000 };

const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
const payers = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
const s13 = (r: InheritanceTaxResult) => payers(r).reduce((s, h) => s + h.preFilingCreditTax, 0);
const s15 = (r: InheritanceTaxResult) => payers(r).reduce((s, h) => s + h.finalTax, 0);
const gapWarnings = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("배부표 ⑮"));

describe("S1 세대생략 수유자 + 며느리 증여세 4억(전단 한도 걸림) — 2020-06-01", () => {
  const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, GC, DL], ITEMS, [giftDL(400_000_000)]));

  it("전제: 산출세액 1,287,500,000 · 할증 64,428,690 · 과세표준 3,495,000,000", () => {
    expect(r.computedTax).toBe(1_287_500_000);
    // §27 분모에서 며느리(상속인·수유자 아님) 증여 10억을 뺀다(2026-12-17 — 종전 55,218,012)
    expect(r.generationSkipSurcharge).toBe(64_428_690);
    expect(r.taxBase).toBe(3_495_000_000);
  });

  it("요약 §28 = floor(1,287,500,000 × 990,000,000 / 3,495,000,000) = 364,699,570 = 배부 ⑩c (종전 할증 포함 380,340,724)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(364_699_570);
    expect(per(r, "dl").nonHeirGiftCredit).toBe(364_699_570);
  });

  it("§69 기준 987,229,120 = Σ⑬ · 결정세액 957,612,246 = Σ⑮ (종전 933,505,970)", () => {
    expect(r.creditDetail!.filingCreditBase).toBe(987_229_120);
    expect(s13(r)).toBe(987_229_120);
    // §69 = round(987,229,120 × 3%) = round(29,616,873.6) = 29,616,874 — 총액 반올림(RO2612 별건 1, 종전 상속인별 합 기준 948,677,888)
    expect(r.finalTax).toBe(957_612_246);
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
  });

  it("별지 제9호 ㉚ = 요약 §28 · ㊲ = 결정세액", () => {
    const v = buildFilingForm9Data(r, [SP, CH, GC, DL], "2020-06-01").values;
    expect(v["㉚"]).toBe(364_699_570);
    expect(v["㊲"]).toBe(957_612_246);
  });

  it("요약 breakdown 전단 한도 라벨에 「세대생략 할증 제외」", () => {
    const row = r.breakdown.find((b) => b.amount === 364_699_570 && b.label.includes("한도"));
    expect(row?.label).toContain("세대생략 할증 제외");
  });
});

describe("S4 세대생략 + 며느리 4억 + 장남 증여(후단) 혼합", () => {
  const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, GC, DL], ITEMS, [giftDL(400_000_000), giftCH(80_000_000)]));

  it("요약 §28 461,007,509 · 결정세액 1,113,083,397 = Σ⑮ (종전 1,089,099,560)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(461_007_509);
    expect(r.finalTax).toBe(1_113_083_397);
    expect(s15(r)).toBe(r.finalTax);
  });

  it("상속인 후단(⑪ + 할증)은 그대로 — 장남 ⑫b 173,185,232 · ⑫c 80,000,000", () => {
    expect(per(r, "ch").priorGiftCreditLimit).toBe(173_185_232);
    expect(per(r, "ch").priorGiftCredit).toBe(80_000_000);
  });
});

describe("S5 1999-06-01 개시 — 구 §28② 재산가액 비율 전단도 §26 산출세액", () => {
  const r = calcInheritanceTax(mk("1999-06-01", [SP, CH, GC, DL], ITEMS, [giftDL(400_000_000, "1996-06-01")]));

  it("요약 §28 176,983,559 = ⑩c · 결정세액 1,010,671,260 = Σ⑮ (종전 995,868,970)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(176_983_559);
    expect(per(r, "dl").nonHeirGiftCredit).toBe(176_983_559);
    expect(r.finalTax).toBe(1_010_671_260);
    expect(s15(r)).toBe(r.finalTax);
  });
});

describe("레거시 전역 세대생략(배부표 없음) — 전단도 §26 산출세액", () => {
  it("L1 장남 증여세 3억(한도 걸림): 요약 §28 155,959,933 · 결정세액 902,085,100 (종전 895,097,519, +6,987,581)", () => {
    const r = calcInheritanceTax(mk("2020-06-01", [SP, CH], ITEMS_NO_GC, [giftCH(300_000_000)], LEGACY_SKIP));
    expect(r.computedTax).toBe(1_038_000_000);
    expect(r.generationSkipSurcharge).toBe(47_944_572);
    expect(r.creditDetail!.giftTaxCredit).toBe(155_959_933); // floor(1,038,000,000 × 450,000,000 / 2,995,000,000)
    expect(r.finalTax).toBe(902_085_100);
  });

  it("S6 며느리 증여세 4억: 결정세액 957,612,246 (S1과 같음)", () => {
    const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, DL], ITEMS_NO_GC, [giftDL(400_000_000)], LEGACY_SKIP));
    expect(r.creditDetail!.giftTaxCredit).toBe(364_699_570);
    expect(r.finalTax).toBe(957_612_246);
  });
});

describe("N1 수증자 미지정 상속인 증여(전단 경로) + 세대생략 수유자", () => {
  const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, GC], ITEMS, [giftCH(300_000_000, false)]));

  it("요약 §28 155,959,933 · 결정세액 902,085,100 (종전 895,097,519)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(155_959_933);
    expect(r.finalTax).toBe(902_085_100);
  });

  it("배부표 ⑮ 합계 1,053,366,235 ≠ 결정세액 → 차이 151,281,135원 경고 1줄", () => {
    // 가드 불일치 경로 — 요약은 그대로, 상속인별 ⑭는 배부표 기준 총액 반올림의 최대잔여법 배분이라
    //   종전 상속인별 반올림 합보다 Σ⑭가 1원 적어 Σ⑮·차이가 1원 커졌다(RO2612 별건 1)
    expect(s15(r)).toBe(1_053_366_235);
    const w = gapWarnings(r);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("151,281,135원 많습니다");
    expect(w[0]).toContain("확인 필요");
  });
});

describe("§29 잔액 클램프 — §28이 줄면 외국납부세액공제 여유가 그만큼 커진다", () => {
  // S1 + 외국납부세액 10억(국외 과세표준 = 전체 → §29 한도 = 할증 포함 산출세액). 종전: §28 380,340,724 ·
  //   §29 = 잔액 962,377,288 · 결정 0 인데 배부표 Σ⑮ 15,171,919(불일치). 수정 후 §29 = 잔액 978,018,442 → 2026-12-17 §27 분모에서 며느리 증여를 빼 할증이 64,428,690이 되어 잔액 987,229,120.
  const inp = mk("2020-06-01", [SP, CH, GC, DL], ITEMS, [giftDL(400_000_000)]);
  const r = calcInheritanceTax({
    ...inp,
    creditInput: { ...inp.creditInput, foreignTaxPaid: 1_000_000_000, foreignInheritanceTaxBase: 3_495_000_000 },
  } as InheritanceTaxInput);

  //   2026-12-28(Q-2) §29는 할증에서 빼지 않는다 → 987,229,120 − 64,428,690 = 922,800,430 · 할증 64,428,690 − 3% 1,932,861이 남는다.
  it("§28 364,699,570 · §29 922,800,430 · 결정세액 62,495,829 = Σ⑮ · 경고 없음", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(364_699_570);
    expect(r.creditDetail!.foreignTaxCredit).toBe(922_800_430);
    expect(r.computedTax - r.creditDetail!.giftTaxCredit).toBe(922_800_430);
    expect(r.finalTax).toBe(62_495_829);
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
  });
});

describe("불변 — 할증 없음·한도 미달·상속인 증여만", () => {
  it("S2 며느리 증여세 1억(한도 미달): 결정세액 1,214,370,829 = Σ⑮", () => {
    const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, GC, DL], ITEMS, [giftDL(100_000_000)]));
    expect(r.finalTax).toBe(1_214_370_829);
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
  });

  it("S3 세대생략 없음: 결정세액 895,116,417 = Σ⑮", () => {
    const r = calcInheritanceTax(mk("2020-06-01", [SP, CH, DL], ITEMS_NO_GC, [giftDL(400_000_000)]));
    expect(r.finalTax).toBe(895_116_417);
    expect(s15(r)).toBe(r.finalTax);
  });

  it("S7 레거시 전역 + 장남 증여세 8천만(한도 미달): 결정세액 975,766,235", () => {
    const r = calcInheritanceTax(mk("2020-06-01", [SP, CH], ITEMS_NO_GC, [giftCH(80_000_000)], LEGACY_SKIP));
    expect(r.creditDetail!.giftTaxCredit).toBe(80_000_000);
    expect(r.finalTax).toBe(975_766_235);
  });
});
