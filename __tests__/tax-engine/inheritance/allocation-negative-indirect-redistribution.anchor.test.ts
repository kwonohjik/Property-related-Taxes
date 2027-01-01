/**
 * 상속인별 배부 — 가목(과세표준 − 가산 증여 과세표준)이 음수이고 조특법 특례 증여가 없을 때 (사용자 결정 2026-12-26, 18번 b)
 *
 * 법령: 상증령 §3①1호 — 상속인별 과세표준 상당액 = 직접(증여 과세표준) + 가목 × 비율. 가목이 음수일 때를 정한 규정은
 *   없고 직접 해석례도 찾지 못했다(확인 필요 — 결과 고지).
 * 결정: 특례 증여가 있으면 문언대로. 그 밖에는 과세표준 상당액이 음수인 사람을 0으로 보고 넘는 금액을 나머지 사람에게
 *   비율로 나눈다. 0 처리가 일어난 계산에만 §28② 후단 한도의 비율을 100%로 묶는다(부분 ÷ 전체).
 *   다만 0 처리로 결정세액이 늘어나는 입력은 문언대로 계산한다.
 *
 * 기대 금액은 엔진을 부르지 않는 손계산이다(각 it 주석의 산식).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const kid = (id: string, name: string): Heir => ({ id, relation: "child", name, birthDate: "1975-01-01" }) as Heir;
const A = kid("a", "자녀a");
const B = kid("b", "자녀b");
const SP = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-01-01" } as Heir;
const L = {
  id: "l", relation: "legatee", name: "손자", isHeir: false, birthDate: "1995-01-01", isGenerationSkipBeneficiary: true,
} as Heir;
const M = { id: "m", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: [] } as Heir;
const D = { id: "d", relation: "other", name: "타인", isHeir: false } as Heir;

const cash = (alloc: Record<string, number>): EstateItem =>
  ({
    id: "x", category: "cash", name: "예금", marketValue: Object.values(alloc).reduce((s, v) => s + v, 0),
    heirAllocations: Object.entries(alloc).map(([heirId, amount]) => ({ heirId, amount })),
  }) as EstateItem;

/** 감정가 토지 5억 — 배우자 전부 */
const LAND = {
  id: "land", category: "real_estate_land", name: "토지", appraisedValue: 500_000_000, valuationMethod: "appraisal",
  heirAllocations: [{ heirId: "s", amount: 500_000_000 }],
} as EstateItem;

const gift = (doneeId: string, giftAmount: number, giftTaxPaid: number, extra: Partial<PriorGift> = {}) =>
  ({
    isHeir: true, giftDate: "2021-06-01", doneeId, doneeRelation: "lineal_descendant", giftAmount, giftTaxPaid,
    ...extra,
  }) as PriorGift;

function calc(o: {
  heirs: Heir[]; items: EstateItem[]; gifts: PriorGift[]; extra?: Partial<InheritanceTaxInput>;
  deduction?: Record<string, unknown>;
}): InheritanceTaxResult {
  const deathDate = "2026-06-01";
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems: o.items, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, preGiftsWithin10Years: o.gifts, heirs: o.heirs,
    deductionInput: { heirs: o.heirs, deathDate, ...o.deduction },
    creditInput: { priorGifts: o.gifts, isFiledOnTime: true },
    ...o.extra,
  } as InheritanceTaxInput);
}

const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
const sum15 = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer).reduce((s, h) => s + h.finalTax, 0);
const notices = (r: InheritanceTaxResult, heirs: Heir[]) =>
  buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax);
const keys = (r: InheritanceTaxResult, heirs: Heir[]) => notices(r, heirs).map((n) => n.key);
const textOf = (r: InheritanceTaxResult, heirs: Heir[]) =>
  notices(r, heirs).find((n) => n.key === "negative-indirect-redistributed-note")?.text ?? "";
const gapWarning = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("⑮ 차감자진납부세액 합계"));

/** 0 처리 계산의 공통 불변식 — ⑥ ≥ 0 · ⑮ ≥ 0 · Σ⑮ = 결정세액 · Σ⑥(납세의무자+법인) = 배부 분모 */
function expectInvariants(r: InheritanceTaxResult) {
  for (const h of Object.values(r.heirAllocationResult!.perHeir)) {
    expect(h.taxBaseShare).toBeGreaterThanOrEqual(0);
    expect(h.finalTax).toBeGreaterThanOrEqual(0);
  }
  expect(sum15(r)).toBe(r.finalTax);
  expect(gapWarning(r)).toEqual([]);
}

const FEES_ALL = {
  realEstateAppraisalFee: 5_000_000, unlistedStockAppraisalFees: [20_000_000], tangibleAppraisalFee: 5_000_000,
};

/** A1 — 비거주자 · 현금 1억 → b · a 증여 4억 */
const a1 = () =>
  calc({
    heirs: [A, B], items: [cash({ b: 100_000_000 })], gifts: [gift("a", 400_000_000, 60_000_000)],
    extra: { decedentType: "non_resident" },
  });

/** A2·A4 — 배우자 감정가 토지 5억 · a 증여 10억 · 감정평가수수료 500만 (A4는 b 증여 3억 추가) */
const appraisalCase = (withB: boolean) =>
  calc({
    heirs: [SP, A, B], items: [LAND],
    gifts: [gift("a", 1_000_000_000, 225_000_000), ...(withB ? [gift("b", 300_000_000, 40_000_000)] : [])],
    deduction: { spouseActualAmount: 500_000_000 },
    extra: { appraisalFee: { realEstateAppraisalFee: 5_000_000 } },
  });

describe("18번 — 특례 증여가 없으면 음수 과세표준 상당액을 0으로 하고 넘는 금액을 비율로 나눈다", () => {
  it("A1 비거주자: a ⑥ 3억(직접 3.5억 · 간접 −5천만) · b 0 · ⑮ 48,500,000 · 0", () => {
    // 과세표준 5억 − 기초 2억 = 3억 · 산출 5,000만 · 가목 3억 − 3.5억 = −5,000만 · b = −5,000만 → 0
    // 5억 이하라 §28① 단서 — ⑫ 0 · ⑭ 150만 · ⑮ 4,850만
    const r = a1();
    expect(r.finalTax).toBe(48_500_000);
    expect(r.heirAllocationResult!.indirectNumerator).toBe(-50_000_000);
    expect(per(r, "a").directTaxBaseShare).toBe(350_000_000);
    expect(per(r, "a").indirectTaxBaseShare).toBe(-50_000_000);
    expect(per(r, "a").taxBaseShare).toBe(300_000_000);
    expect(per(r, "a").computedTaxShare).toBe(50_000_000);
    expect(per(r, "a").filingCredit).toBe(1_500_000);
    expect(per(r, "a").finalTax).toBe(48_500_000);
    expect(per(r, "b").taxBaseShare).toBe(0);
    expect(per(r, "b").finalTax).toBe(0);
    expect(r.heirAllocationResult!.clampedTaxBaseShareByHeir).toEqual({ b: 50_000_000 });
    expectInvariants(r);
    expect(keys(r, [A, B])).toContain("negative-indirect-redistributed-note");
    expect(keys(r, [A, B])).not.toContain("negative-indirect-note");
    const t = textOf(r, [A, B]);
    expect(t).toContain("가목 -50,000,000원");
    expect(t).toContain("(자녀b)은 0원으로 보고, 넘는 금액 50,000,000원은 나머지 사람의 과세표준상당액 비율로 나눠 뺐습니다.");
    expect(t).toContain("증여세액공제 한도의 비율은 100%를 넘지 않게 했습니다.");
    expect(t).toContain("직접 해석례를 찾지 못했습니다(확인 필요)");
  });

  it("A2 감정평가수수료(과세가액 5억 초과): 100% 상한 — a ⑫ = ⑪ 223,500,000 · ⑮ 0 · 합 경고 없음", () => {
    // 과세표준 9.45억 · 산출 223,500,000 · a 증여 과세표준 9.5억 > ⑥ 9.45억 → 상한이 없으면 ⑫ = 224,682,539(⑮ 음수)
    const r = appraisalCase(false);
    expect(r.taxBase).toBe(945_000_000);
    expect(r.computedTax).toBe(223_500_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(223_500_000);
    expect(r.finalTax).toBe(0);
    expect(per(r, "s").taxBaseShare).toBe(0);
    expect(per(r, "a").taxBaseShare).toBe(945_000_000);
    expect(per(r, "a").priorGiftCreditLimit).toBe(223_500_000);
    expect(per(r, "a").priorGiftCredit).toBe(223_500_000);
    expect(per(r, "a").finalTax).toBe(0);
    expect(per(r, "b").finalTax).toBe(0);
    expectInvariants(r);
  });

  it("A3 과세가액 5억 이하 + 손자 유증: a ⑮ 9,700,000 · 손자 할증 674,157 → ⑮ 653,932 · Σ = 결정", () => {
    const heirs = [A, B, L];
    const r = calc({
      heirs, items: [cash({ l: 100_000_000, b: 50_000_000 })], gifts: [gift("a", 300_000_000, 40_000_000)],
    });
    expect(r.finalTax).toBe(10_353_932);
    expect(per(r, "a").taxBaseShare).toBe(100_000_000);
    expect(per(r, "a").computedTaxShare).toBe(10_000_000);
    expect(per(r, "a").filingCredit).toBe(300_000);
    expect(per(r, "a").finalTax).toBe(9_700_000);
    expect(per(r, "b").taxBaseShare).toBe(0);
    expect(per(r, "b").finalTax).toBe(0);
    expect(per(r, "l").taxBaseShare).toBe(0);
    expect(per(r, "l").computedTaxShare).toBe(0);
    expect(per(r, "l").generationSkipSurcharge).toBe(674_157);
    expect(per(r, "l").preFilingCreditTax).toBe(674_157);
    expect(per(r, "l").filingCredit).toBe(20_225);
    expect(per(r, "l").finalTax).toBe(653_932);
    expectInvariants(r);
  });

  it("A4 감정평가수수료 + 수증자 2명: a ⑮ 25,947,500 · b ⑮ 25,462,500 · 결정 51,410,000", () => {
    // 직접 a 9.5억 + b 2.5억 = 12억 · 가목 = 과세표준 − 12억 · 배우자 음수 → 0, a·b를 비율(19/24 · 5/24)로 축소
    const r = appraisalCase(true);
    expect(r.finalTax).toBe(51_410_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(265_000_000);
    expect(per(r, "s").finalTax).toBe(0);
    expect(per(r, "a").taxBaseShare).toBe(946_041_667);
    expect(per(r, "a").computedTaxShare).toBe(251_750_000);
    expect(per(r, "a").finalTax).toBe(25_947_500);
    expect(per(r, "b").taxBaseShare).toBe(248_958_333);
    expect(per(r, "b").computedTaxShare).toBe(66_250_000);
    expect(per(r, "b").finalTax).toBe(25_462_500);
    expectInvariants(r);
  });

  it("A5 영리법인 유증: 법인 유증 간접분도 0 — a ⑮ 9,700,000 · 법인 ⑥ 0", () => {
    const heirs = [A, B, M];
    const r = calc({
      heirs, items: [cash({ m: 100_000_000, b: 50_000_000 })], gifts: [gift("a", 300_000_000, 40_000_000)],
      deduction: { legateeAmountNonHeir: 100_000_000 },
    });
    expect(r.finalTax).toBe(9_700_000);
    expect(per(r, "a").taxBaseShare).toBe(100_000_000);
    expect(per(r, "a").finalTax).toBe(9_700_000);
    expect(per(r, "b").finalTax).toBe(0);
    expect(per(r, "m").taxBaseShare).toBe(0);
    expect(per(r, "m").corporateBequestExemption).toBeUndefined();
    expectInvariants(r);
  });

  it("A6 산출세액 배부 분모 ≤ 0: 음수만 0으로 — 비납부 수증자 ⑥ 직접분은 그대로, 기존 고지 병행", () => {
    const heirs = [A, D];
    const r = calc({
      heirs, items: [cash({ a: 100_000_000 })],
      gifts: [gift("d", 400_000_000, 68_000_000, { isHeir: false, doneeRelation: "other_relative" })],
      extra: { decedentType: "non_resident" },
    });
    expect(r.finalTax).toBe(48_500_000);
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBeLessThanOrEqual(0);
    expect(per(r, "a").taxBaseShare).toBe(0);
    // 비율로 나눌 수 없는 산출세액은 받은 순재산 비율로 배부한다(사용자 결정 2027-01-01) — 받는 사람이 자녀a뿐
    expect(per(r, "a").finalTax).toBe(48_500_000);
    expect(keys(r, heirs)).toEqual(
      expect.arrayContaining(["negative-indirect-redistributed-note", "unrated-tax-by-received-note"]),
    );
    const t = textOf(r, heirs);
    expect(t).toContain("(자녀a)은 0원으로 보았습니다.");
    expect(t).not.toContain("비율로 나눠");
    expect(t).not.toContain("100%");
    expect(gapWarning(r)).toHaveLength(0);
  });
});

/** 배우자 현금 5천만 · a 증여 4.2억 · b 9천만 · 감정평가수수료 → 과세표준 3.95억 · 산출 6,900만 */
const dropResident = () =>
  calc({
    heirs: [SP, A, B, kid("c", "자녀c")], items: [cash({ s: 50_000_000 })],
    gifts: [gift("a", 420_000_000, 64_000_000), gift("b", 90_000_000, 4_000_000)],
    deduction: { spouseActualAmount: 50_000_000 },
    extra: { appraisalFee: FEES_ALL },
  });
const dropNonResident = () =>
  calc({
    heirs: [A, B, kid("c", "자녀c")], items: [cash({ a: 50_000_000 })],
    gifts: [gift("b", 73_859_786, 2_385_978), gift("c", 850_000_000, 180_000_000)],
    extra: { decedentType: "non_resident", appraisalFee: FEES_ALL },
  });

/**
 * 0 처리를 하면 증여세를 낸 사람의 ⑪(= 공제 상한)이 줄어 다 공제하지 못하고, 상속인별 ⑫ 합이 총 공제라 결정세액도
 * 늘어난다. 그런 입력은 0 처리 없이 문언대로 계산한다(사용자 결정 2026-12-26).
 */
describe("18번 — 0 처리로 결정세액이 늘어나는 입력은 문언대로", () => {
  it("거주자: 증여세액공제 68,000,000(증여세 전액) · 결정 970,000 · 0 처리·상한 없음", () => {
    // 산출 6,900만 − 증여세 6,400만 − 400만 = 100만 · 신고세액공제 3만 → 970,000 (0 처리하면 2,649,756)
    const r = dropResident();
    expect([r.taxBase, r.computedTax]).toEqual([395_000_000, 69_000_000]);
    expect(r.creditDetail!.giftTaxCredit).toBe(68_000_000);
    expect(r.finalTax).toBe(970_000);
    expect(sum15(r)).toBe(970_000);
    expect(r.heirAllocationResult!.clampedTaxBaseShareByHeir).toBeUndefined();
    expect(r.heirAllocationResult!.negativeShareKeptLiteral).toBe(true);
    expect(keys(r, [SP, A, B])).toContain("negative-indirect-note");
    expect(keys(r, [SP, A, B])).not.toContain("negative-indirect-redistributed-note");
    const t = notices(r, [SP, A, B]).find((n) => n.key === "negative-indirect-note")!.text;
    expect(t).toContain("0원으로 보고 나누면 결정세액이 커지므로");
    expect(t).toContain("확인 필요");
  });

  it("비거주자: 결정 263,798", () => {
    const r = dropNonResident();
    expect(r.finalTax).toBe(263_798);
    expect(sum15(r)).toBe(263_798);
    expect(r.heirAllocationResult!.negativeShareKeptLiteral).toBe(true);
  });

  it("0 처리를 유지하는 입력에는 표시가 없다", () => {
    expect(a1().heirAllocationResult!.negativeShareKeptLiteral).toBeUndefined();
  });
});

/**
 * 문언 계산은 상속인별 ⑫ 합이 산출세액을 넘을 수 있다(음수 ⑪이 있으면). 요약 §28 공제는 산출세액(75,000,000)까지만
 *   빼므로(§28① · 별지9호 N-18) 남은 세액은 0이고 §29·§30 공제도 0이다.
 * 배우자 증여 10억(증여세 7,000만) · c 9,000만(520만) · 현금 3억 → b · 감정평가수수료 3종
 */
describe("18번 — 문언 계산에서 증여세액공제가 산출세액을 넘어도 §29·§30은 음수가 아니다", () => {
  const over = (creditInput: Record<string, unknown> = {}) => {
    const gifts = [
      gift("s", 1_000_000_000, 70_000_000, { doneeRelation: "spouse" }),
      gift("c", 90_000_000, 5_200_000),
    ];
    return calc({
      heirs: [SP, A, B, kid("c", "자녀c")], items: [cash({ b: 300_000_000 })], gifts,
      extra: {
        appraisalFee: FEES_ALL,
        creditInput: { priorGifts: gifts, isFiledOnTime: true, ...creditInput },
      },
    });
  };

  it("§29: 외국납부세액 입력이 없으면 0 (음수 아님) · 결정 0", () => {
    const r = over();
    expect(r.heirAllocationResult!.negativeShareKeptLiteral).toBe(true);
    expect([r.computedTax, r.creditDetail!.giftTaxCredit]).toEqual([75_000_000, 75_000_000]);
    expect(r.creditDetail!.foreignTaxCredit).toBe(0);
    expect(r.creditDetail!.totalCredit).toBe(75_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("§30: 단기재상속 입력이 있어도 공제·한도가 음수가 아니다", () => {
    const r = over({ shortTermReinheritPriorDeathDate: "2025-01-01", shortTermReinheritTaxPaid: 100_000 });
    expect(r.heirAllocationResult!.negativeShareKeptLiteral).toBe(true);
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(0);
    expect(r.creditDetail!.shortTermReinheritDetail?.limit ?? 0).toBeGreaterThanOrEqual(0);
    expect(r.creditDetail!.totalCredit).toBe(75_000_000);
    expect(r.finalTax).toBe(0);
  });
});

describe("18번 — 100% 상한의 ⑫는 확정 ⑪(+할증)을 넘지 않는다", () => {
  it("잔액 흡수로 ⑪이 1원 내려간 사람: ⑫ = ⑪ 5,339,558 · ⑮ 0 · 증여세액공제 8,500,000", () => {
    // a ⑪ = 850만 × 53,395,585 / 8,500만 = 5,339,558.5 → 반올림 559, 잔액 조정 뒤 558
    const r = calc({
      heirs: [SP, A, B], items: [cash({ s: 280_000_000, b: 120_000_000 })],
      gifts: [gift("a", 110_000_000, 6_000_000), gift("b", 90_000_000, 4_000_000)],
      deduction: { spouseActualAmount: 280_000_000 },
      extra: { appraisalFee: { ...FEES_ALL, unlistedStockAppraisalFees: [10_000_000] } },
    });
    expect([r.taxBase, r.computedTax, r.finalTax]).toEqual([85_000_000, 8_500_000, 0]);
    expect(per(r, "a").computedTaxShare).toBe(5_339_558);
    expect(per(r, "a").priorGiftCreditLimit).toBe(5_339_558);
    expect(per(r, "a").priorGiftCredit).toBe(5_339_558);
    expect(per(r, "a").finalTax).toBe(0);
    expect(r.creditDetail!.giftTaxCredit).toBe(8_500_000);
    expectInvariants(r);
  });
});

describe("18번 — 불변식 격자: 0 처리한 계산은 Σ⑮ = 결정세액 · ⑥ ≥ 0 · ⑮ ≥ 0", () => {
  it("거주·비거주 × 상속현금 × 증여액 × 동반자(없음·손자·영리법인·배우자)", () => {
    let clamped = 0;
    for (const decedentType of ["resident", "non_resident"] as const) {
      for (const cashB of [30_000_000, 80_000_000, 150_000_000, 700_000_000]) {
        for (const giftA of [200_000_000, 300_000_000, 420_000_000, 1_000_000_000]) {
          for (const extra of [undefined, L, M, SP]) {
            const heirs = [A, B, ...(extra ? [extra] : [])];
            const toExtra = extra && extra !== SP ? { [extra.id]: 100_000_000 } : {};
            const r = calc({
              heirs, items: [cash({ b: cashB, ...toExtra })],
              gifts: [gift("a", giftA, Math.floor(giftA / 6))],
              deduction: extra && extra !== SP ? { legateeAmountNonHeir: 100_000_000 } : {},
              extra: { decedentType },
            });
            const al = r.heirAllocationResult!;
            if (!al.clampedTaxBaseShareByHeir || al.computedTaxShareDenominator <= 0) continue;
            clamped++;
            expectInvariants(r);
          }
        }
      }
    }
    expect(clamped).toBeGreaterThanOrEqual(20);
  });
});

describe("18번 — 바꾸지 않는 범위", () => {
  it("조특법 특례와 일반 증여가 섞이면 문언대로(0 처리·상한 없음) + 그 처리를 고지에 적는다", () => {
    const heirs = [A, B];
    const r = calc({
      heirs, items: [cash({ b: 100_000_000 })],
      gifts: [
        gift("a", 3_000_000_000, 250_000_000, {
          giftDate: "2020-01-01", giftTaxBase: 3_000_000_000, priorGiftTaxBaseInputMode: "manual",
          specialTreatmentType: "startup",
        }),
        gift("b", 200_000_000, 20_000_000),
      ],
    });
    expect(r.heirAllocationResult!.indirectNumerator).toBeLessThan(0);
    expect(r.heirAllocationResult!.clampedTaxBaseShareByHeir).toBeUndefined();
    expect(per(r, "b").indirectTaxBaseShare).toBeLessThan(0);
    expect(keys(r, heirs)).not.toContain("negative-indirect-redistributed-note");
    const t = notices(r, heirs).find((n) => n.key === "negative-indirect-note")!.text;
    expect(t).toContain("조특법 특례 증여가 있으면 일반 증여가 함께 있어도 문언대로");
  });

  it("가목이 음수여도 과세표준 상당액이 음수인 사람이 없으면 0 처리·상한이 없다(종전 고지)", () => {
    // 상속인 a 1명 · 감정가 토지 4억 — 공제 한도(과세가액 − 증여 과세표준) 4.45억 → 과세표준 9.45억 · 가목 −500만
    // ⑥ = 9.5억 − 500만 = 9.45억 > 0. 증여 과세표준이 ⑥을 넘는 문제는 별건(N-102) — 종전 계산 그대로
    const sole = calc({
      heirs: [A],
      items: [{ ...LAND, appraisedValue: 400_000_000, heirAllocations: [{ heirId: "a", amount: 400_000_000 }] } as EstateItem],
      gifts: [gift("a", 1_000_000_000, 225_000_000)],
      extra: { appraisalFee: { realEstateAppraisalFee: 5_000_000 } },
    });
    expect(sole.heirAllocationResult!.indirectNumerator).toBeLessThan(0);
    expect(sole.heirAllocationResult!.clampedTaxBaseShareByHeir).toBeUndefined();
    expect(per(sole, "a").priorGiftCreditLimit!).toBeGreaterThan(per(sole, "a").computedTaxShare);
    expect(keys(sole, [A])).toContain("negative-indirect-note");
    const t = notices(sole, [A]).find((n) => n.key === "negative-indirect-note")!.text;
    expect(t).not.toContain("조특법 특례");
  });

  it("옛 결과(echo 없음)는 종전 고지 문구", () => {
    const r = a1();
    const old = {
      ...r,
      heirAllocationResult: { ...r.heirAllocationResult!, clampedTaxBaseShareByHeir: undefined },
    };
    expect(keys(old, [A, B])).toContain("negative-indirect-note");
    expect(keys(old, [A, B])).not.toContain("negative-indirect-redistributed-note");
  });
});
