/**
 * 상속인별 배부 — 채무·장례비 분담이 받은 재산보다 큰 상속인 (세액공제 리뷰 2026-12 N-06·N-18, 사용자 결정 2026-12-25 Q-5 (가))
 *
 * 법령(KoreanLaw MCP 2026-12-25, 상증령 2026.10.1. 시행본 §3①1호): 상속인별 과세표준 상당액 = 가산 증여재산의 과세표준 +
 *   가목(과세표준 − 가산 증여 과세표준) × 다목(상속인별 과세가액 상당액 − 가산 증여재산) ÷ 나목(과세가액 − 가산 증여재산).
 *   다목이 음수일 때를 정한 규정·직접 해석례는 찾지 못했다(확인 필요 — 결과 고지).
 * 결정: 다목을 0으로 보고 넘는 금액은 나머지 사람에게 받은 순재산 비율로 나눈다 → 분모 = 나목 + Σ넘는 금액.
 *
 * 수정 전: 넘는 금액 전부를 과세표준 상당액이 가장 큰 한 명(같으면 앞사람)에게서 뺐고, 사전증여가 있으면 간접배부가 음수였다.
 * 기대 금액은 엔진을 부르지 않는 유리수 손계산이다(각 describe 주석의 산식). 사람별 ±1원은 T10 잔차(최다 1명이 흡수) 몫이다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const kid = (id: string, name: string): Heir => ({ id, relation: "child", name, birthDate: "1975-01-01" }) as Heir;
const A = kid("a", "자녀a");
const B = kid("b", "자녀b");
const C = kid("c", "자녀c");
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: [] } as Heir;
const LEG: Heir = { id: "leg", relation: "legatee", name: "수유자", isHeir: false } as Heir;

/** 예금 1건을 사람별 금액으로 협의분할 */
const cash = (alloc: Record<string, number>): EstateItem =>
  ({
    id: "x", category: "cash", name: "예금", marketValue: Object.values(alloc).reduce((s, v) => s + v, 0),
    heirAllocations: Object.entries(alloc).map(([heirId, amount]) => ({ heirId, amount })),
  }) as EstateItem;
const debtOf = (heirId: string, amount: number): DebtItem[] =>
  [{ id: "d", category: "financial", name: "채무", amount, heirAllocations: [{ heirId, amount }] }] as DebtItem[];

/** 장례비 0원 입력 → 엔진이 최소 500만원을 법정상속분으로 공제한다(상증령 §9②1호) */
function calc(o: {
  heirs: Heir[]; item: EstateItem; deathDate?: string; debts?: number; debtItems?: DebtItem[]; gifts?: PriorGift[]; legatee?: number;
  extra?: Partial<InheritanceTaxInput>;
}): InheritanceTaxResult {
  const deathDate = o.deathDate ?? "2024-08-10";
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems: [o.item], funeralExpense: 0, funeralIncludesBongan: false,
    debts: o.debts ?? 0, ...(o.debtItems ? { debtItems: o.debtItems } : {}),
    preGiftsWithin10Years: o.gifts ?? [], heirs: o.heirs,
    deductionInput: { heirs: o.heirs, deathDate, ...(o.legatee ? { legateeAmountNonHeir: o.legatee } : {}) },
    creditInput: { priorGifts: o.gifts ?? [], isFiledOnTime: true }, ...o.extra,
  } as InheritanceTaxInput);
}
const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
const sum15 = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer).reduce((s, h) => s + h.finalTax, 0);
const keys = (r: InheritanceTaxResult, heirs: Heir[]) =>
  buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax).map((n) => n.key);
const near = (actual: number, expected: number, tol = 1) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);

describe("(1) N-06 재현 — 예금 16억을 a·b가 8억씩, c 0원, 채무 4.5억 합산 입력", () => {
  // 나목 16억 − 4.5억 − 500만 = 1,145,000,000 · 과세표준 645,000,000 · 산출 90,000,000 + 145,000,000 × 30% = 133,500,000
  // c 넘는 금액 1.5억 + 1,666,666 = 151,666,666 → a·b 다목 648,333,333 안팎 ÷ 1,296,666,666 = 1/2씩
  // ⑪ 66,750,000 · ⑮ 66,750,000 × 97% = 64,747,500
  const orders = [[A, B, C], [A, C, B], [B, A, C], [B, C, A], [C, A, B], [C, B, A]];

  it.each(orders.map((o) => [o.map((h) => h.id).join("·"), o] as const))("입력 순서 %s — a = b = 64,747,500 · c 0", (_n, heirs) => {
    const r = calc({ heirs, item: cash({ a: 800_000_000, b: 800_000_000 }), debts: 450_000_000 });
    expect(r.finalTax).toBe(129_495_000);
    expect(per(r, "a").finalTax).toBe(64_747_500);
    expect(per(r, "b").finalTax).toBe(64_747_500);
    expect(per(r, "c").finalTax).toBe(0);
    expect(per(r, "c").taxBaseShare).toBe(0);
    expect(per(r, "a").taxBaseShare + per(r, "b").taxBaseShare).toBe(645_000_000);
    near(per(r, "a").taxBaseShare, 322_500_000);
    expect(sum15(r)).toBe(129_495_000);
  });

  it("echo — 나목은 법정 금액 그대로, 넘는 금액과 그 사람은 따로", () => {
    const r = calc({ heirs: [A, C, B], item: cash({ a: 800_000_000, b: 800_000_000 }), debts: 450_000_000 });
    const al = r.heirAllocationResult!;
    expect(al.indirectDistributionBase).toBe(1_145_000_000);
    expect(r.summaryTable!.distributableTaxBase).toBe(1_145_000_000);
    expect(al.negativeNetShareTotal).toBe(151_666_666);
    expect(al.negativeNetShareByHeir).toEqual({ c: 151_666_666 });
    const step = (k: string) => al.breakdown.find((s) => s.label.startsWith(k))?.amount;
    expect(step("간접배부 분모 (")).toBe(1_145_000_000);
    expect(step("간접배부 분모에 더한 금액")).toBe(151_666_666);
    // 더하도록 정한 규정이 없다(사용자 결정) — 조문을 붙이지 않는다
    expect(al.breakdown.find((s) => s.label.startsWith("간접배부 분모에 더한 금액"))!.lawRef).toBeUndefined();
  });
});

describe("(2) 채무 없이 장례비 최소 500만원만 — 예금 20억을 a·b가 10억씩, c 0원", () => {
  // 과세표준 19.95억 − 5억 = 1,495,000,000 · 산출 438,000,000 · 각 219,000,000 × 97% = 212,430,000 (수정 전 212,252,532 / 212,607,468)
  it("a = b = 212,430,000 (±1) · Σ⑮ = 결정세액 424,860,000", () => {
    const r = calc({ heirs: [A, B, C], item: cash({ a: 1_000_000_000, b: 1_000_000_000 }) });
    near(per(r, "a").finalTax, 212_430_000);
    near(per(r, "b").finalTax, 212_430_000);
    expect(per(r, "c").finalTax).toBe(0);
    expect(r.finalTax).toBe(424_860_000);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("(3) N-18 — a는 사전증여만, b가 전부 상속, 채무 6억 합산 입력 (2025-09-09 개시)", () => {
  const gift = (giftAmount: number, giftTaxPaid: number) =>
    [{ isHeir: true, giftDate: "2023-03-01", doneeId: "a", doneeRelation: "lineal_descendant", giftAmount, giftTaxPaid }] as PriorGift[];
  const base = { deathDate: "2025-09-09", heirs: [A, B], item: cash({ b: 2_500_000_000 }), debts: 600_000_000 };

  it("증여 5천만(과세표준 0) — a ④ 5천만 · ⑪·⑮ 0, b ⑮ 405,460,000 = 결정세액 (수정 전 a ⑮ −10,698,152)", () => {
    // 나목 25억 − 6.05억 = 1,895,000,000 · 과세표준 1,445,000,000 · 산출 418,000,000 · 다목 a −302,500,000 → 0
    const r = calc({ ...base, gifts: gift(50_000_000, 0) });
    expect(per(r, "a").taxableValueShare).toBe(50_000_000);
    expect(per(r, "a").indirectTaxBaseShare).toBe(0);
    expect(per(r, "a").computedTaxShare).toBe(0);
    expect(per(r, "a").finalTax).toBe(0);
    expect(per(r, "b").computedTaxShare).toBe(418_000_000);
    expect(per(r, "b").finalTax).toBe(405_460_000);
    expect(r.finalTax).toBe(405_460_000);
    expect(r.heirAllocationResult!.negativeNetShareByHeir).toEqual({ a: 302_500_000 });
  });

  it("증여 5억(증여세 8천만) — a ⑥ = 증여 과세표준 4.5억, ⑪ 142,005,277 · ⑫c 80,000,000 · ⑮ 60,145,119 (수정 전 ⑮ −10,461,874)", () => {
    // 과세표준 1,895,000,000 · 산출 598,000,000 · a ⑪ = 598,000,000 × 450/1,895 · b ⑪ = 598,000,000 × 1,445/1,895 = 455,994,723
    const r = calc({ ...base, gifts: gift(500_000_000, 80_000_000) });
    expect(per(r, "a").taxBaseShare).toBe(450_000_000);
    expect(per(r, "a").computedTaxShare).toBe(142_005_277);
    expect(per(r, "a").priorGiftCredit).toBe(80_000_000);
    expect(per(r, "a").finalTax).toBe(60_145_119);
    expect(per(r, "b").computedTaxShare).toBe(455_994_723);
    expect(per(r, "b").finalTax).toBe(442_314_881);
    expect(sum15(r)).toBe(r.finalTax);
    expect(r.finalTax).toBe(502_460_000);
  });

  it("증여 1억(증여세 500만) — a ⑥이 음수라 빠지던 §28 공제 500만이 살아나 결정세액도 바뀐다 420,010,000 (수정 전 424,860,000)", () => {
    // 과세표준 1,495,000,000 · 산출 438,000,000 · a ⑥ = 증여 과세표준 5천만 · 한도 438,000,000 × 50/1,495 = 14,648,829 > 500만
    const r = calc({ ...base, gifts: gift(100_000_000, 5_000_000) });
    expect(per(r, "a").taxBaseShare).toBe(50_000_000);
    expect(per(r, "a").computedTaxShare).toBe(14_648_829);
    expect(per(r, "a").priorGiftCredit).toBe(5_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(5_000_000);
    expect(r.finalTax).toBe(420_010_000);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("(4) 더 받은 쪽의 세액이 더 크다 — a 11억 · b 9억 · c 0 · 채무 6억", () => {
  // 과세표준 895,000,000 · 산출 208,500,000 · 다목 898,333,333 : 698,333,333 (수정 전 a 101,001,685 < b 101,243,315)
  it("a 113,789,201 > b 88,455,799 (±1) · Σ⑮ = 202,245,000", () => {
    const r = calc({ heirs: [A, B, C], item: cash({ a: 1_100_000_000, b: 900_000_000 }), debts: 600_000_000 });
    near(per(r, "a").finalTax, 113_789_201);
    near(per(r, "b").finalTax, 88_455_799);
    expect(sum15(r)).toBe(202_245_000);
    expect(r.finalTax).toBe(202_245_000);
  });
});

describe("(5) 영리법인 유증 + 순재산이 음수인 상속인", () => {
  const warn = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("영리법인 유증"));

  it("양수가 영리법인뿐 — 면제 = 산출세액 전액 89,000,000 · 상속인 0 (종전 D-5와 같다)", () => {
    // 예금 5억 전부 법인 · 장례비 500만은 a → 과세표준 495,000,000 · 산출 89,000,000 · 다목 a −500만 → 0, 법인 5억/5억
    const r = calc({ heirs: [A, CORP], item: cash({ corp: 500_000_000 }), legatee: 500_000_000 });
    expect(per(r, "corp").corporateBequestExemption).toBe(89_000_000);
    expect(per(r, "a").computedTaxShare).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(warn(r)).toHaveLength(1);
    expect(warn(r)[0]).toContain("넘는 금액 5,000,000원");
  });

  it("양수인 상속인도 있으면 법인과 함께 비율로 — 면제 159,198,999 · a ⑮ 154,036,971 (수정 전 법인만 줄여 130,858,407 · 181,527,345)", () => {
    // a 10억 · 법인 10억 · b 채무 3억(명시 부담) · 장례비 250만씩. 과세표준 1,195,000,000 · 산출 318,000,000
    // 다목 a 997,500,000 · 법인 1,000,000,000 · b −302,500,000 → 0. 분모 1,695,000,000 + 302,500,000 = 1,997,500,000
    const r = calc({
      heirs: [A, B, CORP], item: cash({ a: 1_000_000_000, corp: 1_000_000_000 }), debtItems: debtOf("b", 300_000_000), legatee: 1_000_000_000,
    });
    expect(per(r, "a").taxBaseShare).toBe(596_752_190);
    expect(per(r, "corp").indirectTaxBaseShare).toBe(598_247_810);
    expect(per(r, "corp").corporateBequestExemption).toBe(159_198_999);
    expect(per(r, "a").computedTaxShare).toBe(158_801_001);
    expect(r.finalTax).toBe(154_036_971);
    expect(sum15(r)).toBe(154_036_971);
    expect(r.heirAllocationResult!.corporateBequestOverflowCapped).toBeUndefined();
    expect(warn(r)).toHaveLength(1);
    expect(warn(r)[0]).toContain("넘는 금액 302,500,000원");
    expect(warn(r)[0]).toContain("확인 필요");
    expect(warn(r)[0]).toContain("구 상속세법 §18① 회신");
  });

  it("음수가 없고 반올림만 1원 넘는 배부 — 경고 없음(수정 전 「1원 줄여」 경고)", () => {
    // a 7.09억 · b 6억 · 법인 5억 → 과세표준 1,304,000,000 · 산출 361,600,000. 사람별 반올림 합 361,600,001 → 법인 몫 1원 조정
    const r = calc({
      heirs: [A, B, CORP], item: cash({ a: 709_000_000, b: 600_000_000, corp: 500_000_000 }), legatee: 500_000_000,
    });
    expect(per(r, "corp").corporateBequestExemption).toBe(100_221_730 - 1);
    expect(r.heirAllocationResult!.corporateBequestOverflowCapped).toBeUndefined();
    expect(warn(r)).toEqual([]);
  });

  it("법정상속인이 없어 장례비를 나눌 사람이 없는 경우 — 종전처럼 법인 몫에서 빼되 사유를 사실대로 알린다", () => {
    const r = calc({ heirs: [CORP, LEG], item: cash({ corp: 900_000_000, leg: 500_000_000 }), legatee: 1_400_000_000 });
    expect(r.heirAllocationResult!.negativeNetShareTotal).toBeUndefined();
    expect(r.heirAllocationResult!.corporateBequestOverflowCapped).toBe(1_426_524);
    expect(warn(r)).toHaveLength(1);
    expect(warn(r)[0]).toContain("상속인별로 나누지 못한 채무·공과금·장례비 등이 있어");
    expect(warn(r)[0]).toContain("1,426,524원 줄여");
    expect(warn(r)[0]).not.toContain("음수");
  });
});

describe("다목 구성 — 추정상속재산은 더하고 비과세·불산입은 뺀다", () => {
  // a·b 예금 10억씩 · c 추정상속재산 4억(예금 인출 5억 미소명 − 1억) − 채무 3억 − 공익법인 출연 2억 − 장례비 1,666,668 = −101,666,668
  // 과세가액 24억 − 3억 − 2억 − 500만 = 1,895,000,000 · 과세표준 1,395,000,000 · 산출 398,000,000 → a·b 각 199,000,000 × 97%
  const heirs = [A, B, C];
  const presumedItems = [{
    id: "p", category: "deposit", amountWithin1Y: 500_000_000, amountWithin2Y: 0, verifiedUseAmount: 0,
    heirAllocations: [{ heirId: "c", amount: 400_000_000 }],
  }] as InheritanceTaxInput["presumedItems"];
  const exemptions = [{ ruleId: "inh_public_interest", claimedAmount: 200_000_000, heirAllocations: [{ heirId: "c", amount: 200_000_000 }] }];
  const base = { heirs, item: cash({ a: 1_000_000_000, b: 1_000_000_000 }), debtItems: debtOf("c", 300_000_000) };

  it("c 넘는 금액 101,666,668 · a·b ⑮ 193,030,000(±1)", () => {
    const r = calc({ ...base, extra: { presumedItems, exemptions } });
    expect(r.taxBase).toBe(1_395_000_000);
    expect(r.heirAllocationResult!.negativeNetShareByHeir).toEqual({ c: 101_666_668 });
    near(per(r, "a").finalTax, 193_030_000);
    near(per(r, "b").finalTax, 193_030_000);
    expect(sum15(r)).toBe(386_060_000);
  });

  it("출연재산이 없으면 c 다목 98,333,332 > 0 — echo 없음", () => {
    const r = calc({ ...base, extra: { presumedItems } });
    expect(per(r, "c").taxableValueShare).toBe(98_333_332);
    expect(r.heirAllocationResult!.negativeNetShareTotal).toBeUndefined();
  });
});

describe("(6) 순재산이 음수인 사람이 없으면 종전 값 그대로", () => {
  it("a·b 7억 · c 2억 · 채무 4.5억 — 62,014,345 · 62,014,345 · 5,466,310, echo·고지 없음", () => {
    // 다목 548,333,333 · 548,333,333 · 48,333,333 ÷ 나목 1,145,000,000
    const heirs = [A, B, C];
    const r = calc({ heirs, item: cash({ a: 700_000_000, b: 700_000_000, c: 200_000_000 }), debts: 450_000_000 });
    near(per(r, "a").finalTax, 62_014_345);
    near(per(r, "b").finalTax, 62_014_345);
    near(per(r, "c").finalTax, 5_466_310);
    expect(r.finalTax).toBe(129_495_000);
    expect(r.heirAllocationResult!.negativeNetShareTotal).toBeUndefined();
    expect(r.heirAllocationResult!.negativeNetShareByHeir).toBeUndefined();
    expect(r.heirAllocationResult!.breakdown.some((s) => s.label.includes("분모에 더한 금액"))).toBe(false);
    expect(keys(r, heirs)).not.toContain("negative-net-share-note");
  });
});

describe("(7) 나목 ≤ 0 — 분모를 건드리지 않고 종전 고지만", () => {
  it("상속재산 1억(b) · 채무 5억 · a 창업자금 특례 30억: 간접배부 0 · echo 없음 · nonpositive-indirect-base 고지", () => {
    // 넘는 채무는 없는 것으로 보아 나목 0(상증법 §13① 후단) · 과세표준 30억 − 일괄 5억 = 25억 · 가목 25억 − 23억 = 2억(≠ 0)
    const heirs = [A, B];
    const r = calc({
      heirs, item: cash({ b: 100_000_000 }), debts: 500_000_000,
      gifts: [{
        isHeir: true, giftDate: "2020-01-01", doneeId: "a", giftAmount: 3_000_000_000, giftTaxBase: 2_300_000_000,
        priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 230_000_000, specialTreatmentType: "startup",
      }] as PriorGift[],
    });
    const al = r.heirAllocationResult!;
    expect(al.indirectDistributionBase).toBe(0);
    expect(al.indirectNumerator).toBe(200_000_000);
    expect(al.negativeNetShareTotal).toBeUndefined();
    expect(per(r, "a").indirectTaxBaseShare).toBe(0);
    expect(per(r, "b").indirectTaxBaseShare).toBe(0);
    expect(per(r, "a").taxableValueShare).toBe(3_000_000_000);
    expect(keys(r, heirs)).toContain("nonpositive-indirect-base-note");
    expect(keys(r, heirs)).not.toContain("negative-net-share-note");
  });
});

describe("(8) 가목 음수 문언 계산(기존 사용자 결정)은 그대로 — 넘는 금액만 0으로 본다", () => {
  it("b 상속재산 1억 · a 창업자금 특례 30억: 가목 −405,000,000 전부 b, 두 고지가 함께 나온다", () => {
    // 나목 1억 − 500만 = 95,000,000 · 과세표준 3,095,000,000 − 일괄 5억 = 2,595,000,000, a 증여 과세표준 30억 직접 입력
    // 가목 2,595,000,000 − 3,000,000,000 = −405,000,000 · 다목 a −250만 → 0, b 97,500,000/97,500,000
    const heirs = [A, B];
    const r = calc({
      heirs, item: cash({ b: 100_000_000 }), deathDate: "2026-01-01",
      gifts: [{
        isHeir: true, giftDate: "2020-01-01", doneeId: "a", giftAmount: 3_000_000_000, giftTaxBase: 3_000_000_000,
        priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 250_000_000, specialTreatmentType: "startup",
      }] as PriorGift[],
    });
    expect(r.taxBase).toBe(2_595_000_000);
    expect(r.heirAllocationResult!.indirectNumerator).toBe(-405_000_000);
    expect(per(r, "b").indirectTaxBaseShare).toBe(-405_000_000);
    expect(per(r, "a").indirectTaxBaseShare).toBe(0);
    expect(keys(r, heirs)).toEqual(expect.arrayContaining(["negative-net-share-note", "negative-indirect-note"]));
  });
});

describe("(9) 고지 문구 · 옛 결과", () => {
  const heirs = [A, B, C];
  const r = calc({ heirs, item: cash({ a: 1_100_000_000, b: 900_000_000 }), debts: 600_000_000 });
  const textOf = (x: InheritanceTaxResult, hs: Heir[]) =>
    buildAllocationNotices(buildSummaryTable(x, hs), x.finalTax).find((n) => n.key === "negative-net-share-note")?.text;

  it("누구를 0원으로 봤는지·넘는 금액·비율 배분·합계 불일치·확인 필요를 모두 적는다", () => {
    // 채무 6억 ÷ 3 = 2억 + 장례비 500만 ÷ 3의 잔액(마지막 사람) 1,666,668
    expect(r.heirAllocationResult!.negativeNetShareTotal).toBe(201_666_668);
    const t = textOf(r, heirs)!;
    expect(t).toContain("상증령 §3①1호 다목");
    expect(t).toContain("0원으로 봤습니다");
    expect(t).toContain("넘는 금액: 자녀c 201,666,668원.");
    expect(t).toContain("나머지 사람에게 받은 순재산의 비율로 나눠");
    expect(t).toContain("상속인별 합이 합계와 다릅니다");
    expect(t).toContain("직접 해석례를 찾지 못했습니다(확인 필요)");
  });

  it("집계표 ④ 상속인별 합 − 합계 = 넘는 금액 (고지가 설명하는 차이)", () => {
    const row = buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-4-taxableEstate")!;
    const sum = Object.values(row.perHeir).reduce<number>((s, v) => s + (v ?? 0), 0);
    expect(sum - row.total!).toBe(r.heirAllocationResult!.negativeNetShareTotal);
  });

  it("두 사람이면 각각의 금액과 합계 · 영리법인이 있으면 유증 포함이라고 적는다", () => {
    const hs = [A, B, C, CORP];
    const x = calc({ heirs: hs, item: cash({ a: 1_000_000_000, corp: 500_000_000 }), debts: 300_000_000, legatee: 500_000_000 });
    const by = x.heirAllocationResult!.negativeNetShareByHeir!;
    expect(Object.keys(by).sort()).toEqual(["b", "c"]);
    const t = textOf(x, hs)!;
    expect(t).toContain(`자녀b ${by.b.toLocaleString("ko-KR")}원 · 자녀c ${by.c.toLocaleString("ko-KR")}원, 합계 ${(by.b + by.c).toLocaleString("ko-KR")}원.`);
    expect(t).toContain("(영리법인 유증 포함)");
  });

  it("영리법인이 넘는 쪽이면 「유증 포함」이라고 적지 않는다 — 법인 유증 1억 < 법인 부담 채무 3억", () => {
    const hs = [A, B, CORP];
    const x = calc({
      heirs: hs, item: cash({ a: 1_000_000_000, corp: 100_000_000 }), debtItems: debtOf("corp", 300_000_000), legatee: 100_000_000,
    });
    expect(x.heirAllocationResult!.negativeNetShareByHeir).toEqual({ b: 2_500_000, corp: 200_000_000 });
    expect(per(x, "corp").indirectTaxBaseShare).toBe(0);
    const t = textOf(x, hs)!;
    expect(t).toContain("자녀b 2,500,000원 · 법인 200,000,000원, 합계 202,500,000원.");
    expect(t).toContain("나머지 사람에게 받은 순재산의 비율로 나눠");
    expect(t).not.toContain("영리법인 유증 포함");
  });

  it("사전증여만 받은 영리법인(유증 0원)도 「유증 포함」이 아니다", () => {
    const hs = [A, B, C, CORP];
    const x = calc({
      heirs: hs, item: cash({ a: 1_000_000_000, b: 800_000_000 }), debts: 300_000_000,
      gifts: [{
        isHeir: false, beneficiaryType: "corporate", giftDate: "2022-01-01", doneeId: "corp",
        giftAmount: 200_000_000, corporateGiftComputedTax: 30_000_000,
      }] as PriorGift[],
    });
    expect(per(x, "corp").taxableValueShare).toBe(200_000_000);
    expect(per(x, "corp").indirectTaxBaseShare).toBe(0);
    const t = textOf(x, hs)!;
    expect(t).toContain("나머지 사람에게 받은 순재산의 비율로 나눠");
    expect(t).not.toContain("영리법인 유증 포함");
  });

  it("과세표준 0원 — 나눌 금액이 없어 「비율로 나눠」는 적지 않는다", () => {
    const x = calc({ heirs, item: cash({ a: 300_000_000 }) });
    expect(x.taxBase).toBe(0);
    const t = textOf(x, heirs)!;
    expect(t).toContain("0원으로 봤습니다");
    expect(t).not.toContain("비율로 나눠");
  });

  describe("상속인별 비율 조문은 상속개시일 시행본으로 적는다", () => {
    const at = (deathDate: string) => calc({ deathDate, heirs, item: cash({ a: 800_000_000, b: 800_000_000 }), debts: 450_000_000 });
    const withCorp = (deathDate: string) =>
      calc({
        deathDate, heirs: [A, B, CORP], item: cash({ a: 1_000_000_000, corp: 1_000_000_000 }),
        debtItems: debtOf("b", 300_000_000), legatee: 1_000_000_000,
      }).warnings.find((w) => w.includes("넘는 금액 302,500,000원"))!;

    it.each([
      ["2016-02-05", "큰 사람의 몫(상증령 §3①1호 다목"],
      ["2016-02-04", "큰 사람의 몫(구 상증령 §2의2①1호 다목"],
      ["2001-01-01", "큰 사람의 몫(구 상증령 §2의2①1호 다목"],
    ])("%s — 고지·결과 경고 모두 %s", (deathDate, expected) => {
      expect(textOf(at(deathDate), heirs)).toContain(`${expected} — 상속인별 과세가액 상당액에서`);
      expect(textOf(at(deathDate), heirs)).not.toContain("구 상증법 §3①");
      expect(withCorp(deathDate)).toContain(`${expected})을 0원으로 보고`);
    });

    it("2000-12-31 — 다목이 없던 때라 「다목」을 쓰지 않고 구 상증법 §3①만 적는다", () => {
      const t = textOf(at("2000-12-31"), heirs)!;
      expect(t).toContain("큰 사람의 몫(상속인별 과세가액 상당액에서 가산한 증여재산을 뺀 금액)은 0원으로 봤습니다");
      expect(t).toContain("구 상증법 §3①은 각자가 받았거나 받을 재산의 비율에 따라 납부한다고만 정하고");
      expect(t).not.toMatch(/다목|상증령/);
      const w = withCorp("2000-12-31");
      expect(w).toContain("큰 사람의 몫을 0원으로 보고");
      expect(w).not.toMatch(/다목|상증령/);
    });
  });

  it("옛 저장 결과(echo 없음) — 고지 없음", () => {
    const old = structuredClone(r);
    delete old.heirAllocationResult!.negativeNetShareTotal;
    delete old.heirAllocationResult!.negativeNetShareByHeir;
    expect(textOf(old, heirs)).toBeUndefined();
  });
});
