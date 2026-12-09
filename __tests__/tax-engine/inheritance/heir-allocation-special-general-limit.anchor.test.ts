/**
 * 상속인별 배부 ⑫b(§28② 후단 한도) 분자 = 일반 증여 과세표준 — 특례(창업자금·가업승계) 과세표준 제외
 * (RO2612 법령 근거 inh-28-limit-special-numerator, 사용자 결정 2026-12-08)
 *
 * 법령(KoreanLaw MCP 재확인 2026-12-08):
 *  - 상증법 §28②(시행 2026.1.2.) 후단: 「…각자가 납부할 상속세액에 … 과세표준에 대하여 가산한 증여재산의
 *    과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 각자가 납부할 상속세액에서 공제한다」.
 *    분모 = 상증령 §20의4 → §3①1호 상속인별 과세표준 상당액(특례 과세표준 포함 — 조특법 §30의5⑨ 가산).
 *  - 조특법 §30의5⑩(§30의6⑤ 준용): 「…같은 조 제2항에도 불구하고 상속세 산출세액에서 창업자금에 대한
 *    증여세액을 공제한다」 — 특례 증여세는 §28② 한도 밖이므로, 그 한도의 분자에 특례 과세표준을 넣으면
 *    특례 몫의 산출세액이 일반분 한도로 한 번 더 쓰인다.
 *
 * 공제 지점은 두 곳이다 — 상속인별 루프(inheritance-allocation.ts)와 잔차 흡수자 재계산
 * (inheritance-allocation-corporate.ts balanceAllocationTotals). 흡수자 재계산이 ⑫b·⑫c를 덮어쓰므로
 *  · 흡수자 = 특례 수증 장남(배우자 60억·장남 40억)  → 흡수자 재계산 지점만 지킨다
 *  · 흡수자 = 배우자(배우자 200억·장남 40억)          → 상속인별 루프 지점만 지킨다
 * 두 경우를 따로 둔다.
 *
 * 과세표준은 사용자가 직접 넣은 값(일반 9.5억·창업 25억)이라 §53 자동 도출과 무관하다.
 * 기대값은 엔진 출력을 옮긴 것이 아니라 엔진의 ⑪·과세표준상당액(수정과 무관한 값)으로 python에서 따로 계산한
 * round-half-up 정수 산술이다:  ⑫b = round(⑪ × 950,000,000 / 과세표준상당액).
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

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const HEIRS = [SP, CH];
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;

function mk(items: EstateItem[], gifts: PriorGift[]): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: "2026-01-01", estateItems: items, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs: HEIRS,
    deductionInput: { heirs: HEIRS }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const GEN: PriorGift = {
  giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 600_000_000,
  giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual",
} as PriorGift;
const SPEC: PriorGift = {
  giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxPaid: 250_000_000,
  giftTaxBase: 2_500_000_000, priorGiftTaxBaseInputMode: "manual", specialTreatmentType: "startup",
} as PriorGift;

const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
function sums(r: InheritanceTaxResult) {
  const ph = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
  return {
    s13: ph.reduce((s, h) => s + h.preFilingCreditTax, 0),
    s15: ph.reduce((s, h) => s + h.finalTax, 0),
  };
}

describe("흡수자 = 특례 수증 장남 (balanceAllocationTotals 재계산 지점)", () => {
  const r = calcInheritanceTax(mk([cash("a", "sp", 6e9), cash("b", "ch", 4e9)], [GEN, SPEC]));

  it("전제: 장남이 최다 과세표준상당액(잔차 흡수자) · ⑪·과세표준상당액은 수정과 무관", () => {
    expect(per(r, "ch").taxBaseShare).toBe(6_268_000_000);
    expect(per(r, "sp").taxBaseShare).toBe(4_227_000_000);
    expect(per(r, "ch").computedTaxShare).toBe(2_859_271_081);
    expect(per(r, "ch").directTaxBaseShare).toBe(3_450_000_000); // 직접배부·분모는 특례 포함 그대로(상증령 §3①1호)
  });

  it("⑫b = round(2,859,271,081 × 950,000,000 / 6,268,000,000) = 433,361,124 · ⑫c = 일반 한도 + 특례 2.5억", () => {
    expect(per(r, "ch").priorGiftCreditLimit).toBe(433_361_124);
    expect(per(r, "ch").priorGiftCredit).toBe(683_361_124);
    expect(per(r, "ch").priorGiftSpecialCredit).toBe(250_000_000);
    expect(per(r, "ch").priorGiftSpecialTaxBase).toBe(2_500_000_000);
    expect(per(r, "sp").priorGiftSpecialTaxBase).toBeUndefined();
  });

  it("⑫b 일반분 = 요약 §28 공제 · Σ⑬ = 요약 §69 기준(가드 통과 → Σ⑭ = 요약 §69 총액) · Σ⑮ = 결정세액", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(433_361_124);
    const s = sums(r);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    // §69 = round((1,928,228,919 + 2,175,909,957) × 3%) = round(123,124,166.28) = 123,124,166 — 총액 반올림(RO2612 별건 1).
    //   종전 상속인별 반올림 합 57,846,868 + 65,277,299 = 123,124,167 · 결정세액 3,981,014,709
    expect(r.creditDetail!.filingCredit).toBe(123_124_166);
    expect(r.finalTax).toBe(3_981_014_710);
    expect(s.s15).toBe(r.finalTax);
  });

  it("별지 제9호 ㉚(§28) = 요약 §28 · ㉛ 특례 · ㉕ − ㉘ = ㊲", () => {
    const v = buildFilingForm9Data(r, HEIRS, "2026-01-01").values;
    expect(v["㉚"]).toBe(433_361_124);
    expect(v["㉛"]).toBe(250_000_000);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
    expect(v["㊲"]).toBe(r.finalTax);
  });
});

describe("흡수자 = 배우자 (상속인별 루프 지점)", () => {
  const r = calcInheritanceTax(mk([cash("a", "sp", 20e9), cash("b", "ch", 4e9)], [GEN, SPEC]));

  it("전제: 배우자가 잔차 흡수자", () => {
    expect(per(r, "sp").taxBaseShare).toBe(17_538_523_234);
    expect(per(r, "ch").taxBaseShare).toBe(6_956_476_766);
    expect(per(r, "ch").computedTaxShare).toBe(3_347_600_322);
  });

  it("⑫b = round(3,347,600,322 × 950,000,000 / 6,956,476,766) = 457,159,624 · ⑫c 707,159,624", () => {
    expect(per(r, "ch").priorGiftCreditLimit).toBe(457_159_624);
    expect(per(r, "ch").priorGiftCredit).toBe(707_159_624);
    expect(r.creditDetail!.giftTaxCredit).toBe(457_159_624);
    const s = sums(r);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s15).toBe(r.finalTax);
    expect(r.finalTax).toBe(10_747_930_165);
    const v = buildFilingForm9Data(r, HEIRS, "2026-01-01").values;
    expect(v["㉚"]).toBe(457_159_624);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
  });
});

describe("회귀 가드 — 특례 없는 일반 증여만", () => {
  it("⑫b 분자 = 직접배부 그대로 · priorGiftSpecialTaxBase 없음", () => {
    const r = calcInheritanceTax(mk([cash("a", "sp", 6e9), cash("b", "ch", 4e9)], [GEN]));
    // round(⑪ × 950,000,000 / 과세표준상당액) — 특례 과세표준이 없으면 직접배부와 같다
    expect(per(r, "ch").directTaxBaseShare).toBe(950_000_000);
    expect(per(r, "ch").priorGiftCreditLimit).toBe(416_694_463);
    expect(per(r, "ch").priorGiftSpecialTaxBase).toBeUndefined();
  });
});
