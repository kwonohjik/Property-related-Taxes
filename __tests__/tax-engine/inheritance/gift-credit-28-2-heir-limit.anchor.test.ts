/**
 * 요약 경로 §28 증여세액공제 — 상속인·수유자 수증분은 §28② 후단 상속인별 한도의 합
 * (RO2612 법령 근거 inh-28 별건 A, 사용자 결정 2026-12-08)
 *
 * 법령(KoreanLaw MCP 재확인 2026-12-08):
 *  - 상증법 §28②(시행 2026.1.2.) 후단: 「이 경우 그 증여재산의 수증자가 상속인이거나 수유자이면 그 상속인이나
 *    수유자 각자가 납부할 상속세액에 그 상속인 또는 수유자가 받았거나 받을 상속재산에 대하여 대통령령으로 정하는
 *    바에 따라 계산한 과세표준에 대하여 가산한 증여재산의 과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로
 *    각자가 납부할 상속세액에서 공제한다.」
 *  - 상증령 §20의4: 그 과세표준 = §3①1호 상속인별 상속세 과세표준 상당액.
 *
 * 종전 요약 경로는 상속인 수증분까지 전단(산출세액 × 증여 과세표준 합 / 과세표준) 한 번으로 공제해,
 * 한 상속인의 한도 여유가 다른 상속인의 초과 증여세를 흡수했다(과다공제).
 *
 * 입력: 배우자 현금 60억 · 장남 현금 40억 · 차남 현금 20억, 2026-01-01 개시, 기한 내 신고.
 *       장남 2022 증여 10억(증여세 6억) · 차남 2022 증여 5억(증여세 9천만). 과세표준은 §53 자동(9.5억·4.5억).
 * 기대값은 배부 엔진의 ⑪·과세표준 상당액(이 수정과 무관 — 수정 전 실측과 같음)으로 python에서 따로 계산했다.
 *   장남 한도 round(1,731,999,663 × 950,000,000 / 3,815,170,607) = 431,278,139 → Min(6억, ·) = 431,278,139
 *   차남 한도 round(854,418,052 × 450,000,000 / 1,882,073,483) = 204,289,645 → Min(9천만, ·) = 90,000,000
 *   합 521,278,139 (종전 전단 4,537,500,000 × 14억 / 9,995,000,000 = 635,567,783 — 114,289,644 과다)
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
const CH2: Heir = { id: "ch2", relation: "child", name: "차남", birthDate: "1977-01-01" };
const INLAW: Heir = { id: "inlaw", relation: "other", name: "며느리", isHeir: false };
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;

function mk(heirs: Heir[], items: EstateItem[], gifts: PriorGift[]): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: "2026-01-01", estateItems: items, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs,
    deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const G_CH: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 600_000_000 } as PriorGift;
const G_CH2: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "ch2", giftAmount: 500_000_000, giftTaxPaid: 90_000_000 } as PriorGift;
const ITEMS = [cash("a", "sp", 6e9), cash("b", "ch", 4e9), cash("c", "ch2", 2e9)];

const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
function sums(r: InheritanceTaxResult) {
  const ph = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
  return {
    s13: ph.reduce((s, h) => s + h.preFilingCreditTax, 0),
    s15: ph.reduce((s, h) => s + h.finalTax, 0),
  };
}

describe("상속인 2명 수증 — 요약 §28 = 상속인별 후단 한도 합", () => {
  const r = calcInheritanceTax(mk([SP, CH, CH2], ITEMS, [G_CH, G_CH2]));

  it("전제: ⑪·과세표준 상당액(수정과 무관)", () => {
    expect(r.taxBase).toBe(9_995_000_000);
    expect(r.computedTax).toBe(4_537_500_000);
    expect(per(r, "ch").computedTaxShare).toBe(1_731_999_663);
    expect(per(r, "ch").taxBaseShare).toBe(3_815_170_607);
    expect(per(r, "ch2").computedTaxShare).toBe(854_418_052);
    expect(per(r, "ch2").taxBaseShare).toBe(1_882_073_483);
  });

  it("요약 §28 = 431,278,139 + 90,000,000 = 521,278,139 (종전 전단 합산 635,567,783)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(521_278_139);
    expect(per(r, "ch").priorGiftCredit).toBe(431_278_139);
    expect(per(r, "ch2").priorGiftCredit).toBe(90_000_000);
  });

  it("Σ⑬ = 요약 §69 기준 → §69 총액 반올림 = Σ⑭ · 결정세액 3,895,735,205 · Σ⑮ = 결정세액", () => {
    const s = sums(r);
    expect(r.creditDetail!.filingCreditBase).toBe(4_016_221_861); // 4,537,500,000 − 521,278,139
    expect(s.s13).toBe(4_016_221_861);
    // §69 = round-half-up(4,016,221,861 × 3%) = round(120,486,655.83) = 120,486,656 (RO2612 별건 1 — 총액 반올림).
    //   종전 상속인별 반올림 합 58,532,469 + 39,021,646 + 22,932,542 = 120,486,657 · 결정세액 3,895,735,204
    expect(r.creditDetail!.filingCredit).toBe(120_486_656);
    expect(r.finalTax).toBe(3_895_735_205);
    expect(s.s15).toBe(r.finalTax);
  });

  it("별지 제9호 ㉚ = 요약 §28 · ㉕ − ㉘ = ㊲", () => {
    const v = buildFilingForm9Data(r, [SP, CH, CH2], "2026-01-01").values;
    expect(v["㉚"]).toBe(521_278_139);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
    expect(v["㊲"]).toBe(r.finalTax);
  });
});

describe("상속인 외 수증자(며느리)는 전단 그대로 — 상속인 수증분만 후단", () => {
  // 며느리 2022 증여 2억(증여세 3천만 · 과세표준 1.9억 — §53 4촌 이내 인척 1천만은 자동 도출이 아니라 직접 입력)
  const G_INLAW: PriorGift = {
    giftDate: "2022-01-01", isHeir: false, doneeId: "inlaw", giftAmount: 200_000_000, giftTaxPaid: 30_000_000,
    giftTaxBase: 190_000_000, priorGiftTaxBaseInputMode: "manual",
  } as PriorGift;
  const heirs = [SP, CH, CH2, INLAW];
  const r = calcInheritanceTax(mk(heirs, ITEMS, [G_CH, G_CH2, G_INLAW]));

  it("며느리 공제 = Min(3천만, floor(산출세액 × 1.9억 / 과세표준)) · 상속인분 = 각자 ⑫c · 합이 요약 §28", () => {
    const inlaw = per(r, "inlaw");
    expect(inlaw.isTaxPayer).toBe(false);
    // 전단 한도 = floor(computedTax × 190,000,000 / taxBase) ≥ 3천만 → 3천만 전액
    expect(Math.floor((r.computedTax * 190_000_000) / r.taxBase)).toBeGreaterThan(30_000_000);
    expect(inlaw.nonHeirGiftCredit).toBe(30_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(
      30_000_000 + per(r, "ch").priorGiftCredit + per(r, "ch2").priorGiftCredit,
    );
    const s = sums(r);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s15).toBe(r.finalTax);
  });
});

describe("회귀 가드 — 상속인 수증 증여가 없으면 종전 전단", () => {
  it("증여 없음: 요약 §28 = 0", () => {
    const r = calcInheritanceTax(mk([SP, CH, CH2], ITEMS, []));
    expect(r.creditDetail!.giftTaxCredit).toBe(0);
  });
});

describe("STEP 13.1 배부 재실행 — §28 재계산으로 §29 클램프가 바뀌면 ⑬ 안분을 다시 돌린다", () => {
  // 위 입력 + 외국납부세액 40억(국외 과세표준 = 전체 과세표준 → §29 한도 = 산출세액).
  //   1차(전단 §28 635,567,783) §29 클램프 = 4,537,500,000 − 635,567,783 = 3,901,932,217
  //   재계산(후단 §28 521,278,139) §29 클램프 = min(40억, 4,016,221,861) = 4,000,000,000 → 배부 재실행 필요.
  //   재실행을 빼면(mutation 실측) Σ⑬ 114,289,644 ≠ §69 기준 16,221,861, Σ⑮ − 결정세액 = 95,125,749.
  const heirs = [SP, CH, CH2];
  const gifts = [G_CH, G_CH2];
  const r = calcInheritanceTax({
    ...mk(heirs, ITEMS, gifts),
    creditInput: { priorGifts: gifts, isFiledOnTime: true, foreignTaxPaid: 4_000_000_000, foreignInheritanceTaxBase: 9_995_000_000 },
  } as InheritanceTaxInput);
  const ph = () => Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);

  it("요약: §28 521,278,139 · §29 4,000,000,000 · §69 기준 16,221,861 · 결정세액 15,735,205", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(521_278_139);
    expect(r.creditDetail!.foreignTaxCredit).toBe(4_000_000_000);
    expect(r.creditDetail!.filingCreditBase).toBe(16_221_861);
    expect(r.finalTax).toBe(15_735_205);
  });

  it("배부: Σ §29·§30 안분 = §29 · Σ⑬ = §69 기준 · Σ⑮ = 결정세액", () => {
    expect(ph().reduce((s, h) => s + (h.otherCreditShare ?? 0), 0)).toBe(r.creditDetail!.foreignTaxCredit);
    expect(sums(r).s13).toBe(r.creditDetail!.filingCreditBase);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("세대생략 수유자(손자) 수증 — 후단 「각자가 납부할 상속세액」 = ⑪ + 그 상속인 §27 할증(*4)", () => {
  // 상증법 §3의2①: 상속인·수유자는 상속세(§27 할증 포함) 중 각자 몫을 납부할 의무 — 할증은 그 손자에게만 귀속된다.
  // §28② 후단 「각자가 납부할 상속세액」에서 그 손자의 할증을 빼면 전단(산출세액 + 할증 기준)보다 공제가 줄어
  //   근거 없이 불리해진다(리뷰 probe: 349,964,235 — master 전단 379,982,610 대비 30,018,375 감소).
  // 입력: 배우자 현금 30억 · 자녀 현금 20억 · 손자 수유자 현금 10억, 2026-01-01 개시, 기한 내 신고.
  //       손자 2022 증여 10억(과세표준 9.5억 직접 입력 · 증여세 4억).
  // 기대값(python 별도 계산): 손자 ⑪ 506,350,517 + 할증 110,436,025 = 616,786,542
  //   ⑫b = round((1,287,500,000 × 1,374,520,433 / 3,495,000,000 + 110,436,025) × 950,000,000 / 1,374,520,433)
  //      = round(426,292,109.588…) = 426,292,110 → ⑫c = Min(4억, ·) = 400,000,000
  //      (⑪은 반올림 전 유리수 — 반올림한 ⑪ 506,350,517로 다시 반올림하면 426,292,109)
  // master(4d355bc25) 실측: 요약 §28 379,982,610(전단) · 결정세액 987,414,813(Σ⑮ 1,016,532,636 ≠ 결정세액).
  const GS: Heir = {
    id: "gs", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false,
    isGenerationSkipBeneficiary: true,
  } as Heir;
  const G_GS: PriorGift = {
    giftDate: "2022-01-01", isHeir: true, doneeId: "gs", giftAmount: 1_000_000_000, giftTaxPaid: 400_000_000,
    giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual",
  } as PriorGift;
  const heirs = [SP, CH, GS];
  const r = calcInheritanceTax(
    mk(heirs, [cash("a", "sp", 3e9), cash("b", "ch", 2e9), cash("c", "gs", 1e9)], [G_GS]),
  );
  const MASTER_FRONT_CREDIT = 379_982_610;
  const MASTER_FINAL_TAX = 987_414_813;

  it("전제: 과세표준 3,495,000,000 · 산출 1,287,500,000 · 할증 110,436,025 · 손자 ⑪·*4·⑥", () => {
    expect(r.taxBase).toBe(3_495_000_000);
    expect(r.computedTax).toBe(1_287_500_000);
    expect(r.generationSkipSurcharge).toBe(110_436_025);
    expect(per(r, "gs").computedTaxShare).toBe(506_350_517);
    expect(per(r, "gs").generationSkipSurcharge).toBe(110_436_025);
    expect(per(r, "gs").taxBaseShare).toBe(1_374_520_433);
  });

  it("⑫b = round((⑪ + *4) × 9.5억 / ⑥) = 426,292,110 · ⑫c = 증여세 전액 400,000,000", () => {
    expect(per(r, "gs").priorGiftCreditLimit).toBe(426_292_110);
    expect(per(r, "gs").priorGiftCredit).toBe(400_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(400_000_000);
  });

  it("master 전단 대비 불리하지 않음: 공제 ≥ 379,982,610 · 결정세액 ≤ 987,414,813", () => {
    expect(r.creditDetail!.giftTaxCredit).toBeGreaterThanOrEqual(MASTER_FRONT_CREDIT);
    expect(r.finalTax).toBeLessThanOrEqual(MASTER_FINAL_TAX);
    // 결정세액 실측 967,997,944 = 1,397,936,025 − 400,000,000 − §69 상속인별 round 합 29,938,081
    expect(r.creditDetail!.filingCredit).toBe(29_938_081);
    expect(r.finalTax).toBe(967_997_944);
  });

  it("잔차 흡수자(최다 과세표준 상당액)가 손자여도 ⑫b 재계산 = round((⑪ + *4) × 9.5억 / ⑥) — corporate.ts 흡수자 경로", () => {
    // 손자 현금 30억 → 손자가 흡수자. 흡수자 재계산 분자에서 *4를 빼면 이 단언이 깨진다.
    const r2 = calcInheritanceTax(
      mk(heirs, [cash("a", "sp", 5e8), cash("b", "ch", 5e8), cash("c", "gs", 3e9)], [G_GS]),
    );
    const g = per(r2, "gs");
    const ids = Object.values(r2.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
    expect(ids.reduce((a, h) => (h.taxBaseShare > a.taxBaseShare ? h : a)).heirId).toBe("gs");
    expect(g.generationSkipSurcharge).toBeGreaterThan(0);
    const num = BigInt(g.computedTaxShare + g.generationSkipSurcharge) * 950_000_000n;
    const den = BigInt(g.taxBaseShare);
    const q = num / den;
    expect(g.priorGiftCreditLimit).toBe(Number(2n * (num % den) >= den ? q + 1n : q));
    expect(sums(r2).s13).toBe(r2.creditDetail!.filingCreditBase);
    expect(sums(r2).s15).toBe(r2.finalTax);
  });

  it("Σ⑬ = §69 기준 · reconcile 가드 통과(§69 = 상속인별 round 합) · Σ⑮ = 결정세액", () => {
    const ph = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
    expect(r.creditDetail!.filingCreditBase).toBe(1_397_936_025 - 400_000_000);
    expect(sums(r).s13).toBe(r.creditDetail!.filingCreditBase);
    expect(r.creditDetail!.filingCredit).toBe(ph.reduce((s, h) => s + h.filingCredit, 0));
    expect(sums(r).s15).toBe(r.finalTax);
  });

  it("손자가 잔차 흡수자가 아닐 때(배우자 흡수) ⑫b = round((⑪ + *4) × 9.5억 / ⑥) = 490,934,080 — inheritance-allocation.ts 일반 경로", () => {
    // 입력: 배우자 30억 · 자녀 20억 · 손자 수유자 10억 · 영리법인 유증 20억, 손자 2022 증여 10억(과세표준 9.5억 · 증여세 6억).
    // 실측: 손자 ⑪ 632,124,420 · *4 152,584,769 · ⑥ 1,518,480,300 → ⑫b 490,934,080 < 증여세 6억(한도가 공제를 제한).
    //   일반 경로 분자에서 *4를 빼면 ⑫b = round(632,124,420 × 9.5억 / ⑥) = 395,473,158 → 이 단언이 깨진다.
    const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true };
    const G_GS6: PriorGift = { ...G_GS, giftTaxPaid: 600_000_000 } as PriorGift;
    const heirs4 = [SP, CH, GS, CORP];
    const r3 = calcInheritanceTax(
      mk(heirs4, [cash("a", "sp", 3e9), cash("b", "ch", 2e9), cash("c", "gs", 1e9), cash("d", "corp", 2e9)], [G_GS6]),
    );
    const g = per(r3, "gs");
    const ph = Object.values(r3.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
    const absorber = ph.reduce((a, h) => (h.taxBaseShare > a.taxBaseShare ? h : a));
    expect(absorber.heirId).toBe("sp");
    expect(absorber.heirId).not.toBe("gs");
    expect(r3.heirAllocationResult!.perHeir.corp.isTaxPayer).toBe(false);

    expect(g.computedTaxShare).toBe(632_124_420);
    expect(g.generationSkipSurcharge).toBe(152_584_769);
    expect(g.taxBaseShare).toBe(1_518_480_300);
    expect(g.priorGiftCreditLimit).toBe(490_934_080);
    const num = BigInt(g.computedTaxShare + g.generationSkipSurcharge) * 950_000_000n;
    const den = BigInt(g.taxBaseShare);
    const q = num / den;
    expect(g.priorGiftCreditLimit).toBe(Number(2n * (num % den) >= den ? q + 1n : q));
    expect(g.priorGiftCredit).toBe(490_934_080); // Min(6억, ⑫b)

    expect(r3.creditDetail!.giftTaxCredit).toBe(ph.reduce((s, h) => s + h.priorGiftCredit, 0));
    expect(r3.creditDetail!.giftTaxCredit).toBe(490_934_080);
    expect(sums(r3).s13).toBe(r3.creditDetail!.filingCreditBase);
    expect(sums(r3).s15).toBe(r3.finalTax);
    expect(r3.finalTax).toBe(1_431_572_719);
  });
});
