/**
 * anchor: 증여세 가산세·분납 — 서식(신고)별 산정 (RO2612 서식 대조, 사용자 결정 2026-12-08)
 *
 * ## 결정
 *
 * 1) 한 계산에 일반분(별지 제10호)과 합산배제분(§55①3호 general·§55①1호 nominee_trust·§55①2호 deemed_profit)
 *    또는 조특법 특례분(2스트림, 별지 제10호의2)이 함께 있으면 가산세(신고불성실 §47의2·§47의3)는
 *    **스트림별 결정세액·스트림별로 각각 floor** 해서 합한다. 결정세액(finalTax)은 그대로다.
 * 2) 분납은 합계 기준(payableTax = 결정세액 합계 — **가산세 제외**, 가산세는 전액 신고납부).
 *    단 2019.1.1. 이후 명의신탁 의제분(상증법 §4의2② 실제소유자 납부)은 납세의무자가 달라
 *    가산세·분납 모두 수증자 몫과 분리한다.
 * 4) 별지10호(일반분): 병존이면 ㊼·㊽ = 일반분 가산세, ㊿ = ㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾(일반분),
 *    (52) = 「—」, (53) = ㊿ − (51). 병존이 아니면 현행.
 *
 * 기대값은 전부 **손계산**이다(엔진 출력 복사 아님):
 *   2025년 증여세 세율 — 1억~5억 20%(누진공제 1천만원) · 5억~10억 30%(6천만원) · 10억~30억 40%(1.6억).
 *   직계존속→성년 직계비속 증여재산공제 5천만원, §55①3호 합산배제 3천만원 · §55①1호 명의신탁 0.
 *   §69 신고세액공제 3%(기한 내 신고만). 무신고 20% · 기한후신고 20% × 감면(1개월 이내 50%).
 *
 * ## 케이스 매트릭스 (스트림 조합 × 신고 유형 × 분납 × 명의신탁)
 *
 * | 케이스 | 스트림                         | 신고   | 분납 | 비고                          |
 * |--------|--------------------------------|--------|------|-------------------------------|
 * | A1     | 일반 + 합산배제                | 기한 내 | ON   | probe G                       |
 * | A2     | 일반 + 합산배제                | 기한후  | OFF  | probe H                       |
 * | A3     | 일반 + 합산배제                | 기한후  | ON   | probe H2                      |
 * | A4     | 일반 + 합산배제                | 무신고  | OFF  |                               |
 * | A5     | 일반 + 합산배제                | 무신고  | OFF  | Σ 절사 −1원 실측              |
 * | B1     | 특례 + 일반                    | 기한 내 | ON   | probe I                       |
 * | B2     | 특례 + 일반                    | 기한후  | OFF  | probe J                       |
 * | B3     | 특례 + 일반(한도 초과분)       | 무신고  | OFF  | 별지10호 작성방법 8           |
 * | C1     | 특례 + 일반 + 합산배제         | 무신고  | OFF  |                               |
 * | D1     | 일반 + 명의신탁(2019+)         | 기한 내 | ON   | 분납 분리                     |
 * | D2     | 일반 + 명의신탁(2019+)         | 무신고  | ON   | 가산세·분납 분리              |
 * | E1     | 일반 + 합산배제 + 명의신탁     | 무신고  | ON   | 3스트림                       |
 * | K1~K5  | 병존 아님(대조군)              | —      | —    | 현행 값 불변                  |
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { InheritanceGiftPenaltyInput } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const LATE: InheritanceGiftPenaltyInput = {
  filingStatus: "late",
  statutoryDeadline: "2025-04-30",
  actualFilingDate: "2025-05-20",
};
const NONE: InheritanceGiftPenaltyInput = { filingStatus: "none" };

function other(id: string, marketValue: number): EstateItem {
  return { id, category: "other", name: id, marketValue } as EstateItem;
}
function aggExcl(id: string, marketValue: number): EstateItem {
  return { ...other(id, marketValue), isAggregationExcludedGift: true } as EstateItem;
}
function nominee(id: string, marketValue: number): EstateItem {
  return {
    ...other(id, marketValue),
    isAggregationExcludedGift: true,
    aggregationExcludedClass: "nominee_trust",
  } as EstateItem;
}

interface Opts {
  items: EstateItem[];
  pen?: InheritanceGiftPenaltyInput;
  onTime?: boolean;
  split?: boolean;
}
function gi({ items, pen, onTime = true, split = false }: Opts): GiftTaxInput {
  return {
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "father",
    giftItems: items,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: onTime },
    ...(pen ? { filingPenalty: pen } : {}),
    ...(split ? { applyInstallmentSplit: true } : {}),
  } as GiftTaxInput;
}

/** 2스트림: 창업자금 특례(startup) — 특례 귀속 자산 + 일반 귀속 자산 */
function giTwo(opts: {
  special: number;
  ordinary: number;
  extra?: EstateItem[];
  pen?: InheritanceGiftPenaltyInput;
  onTime?: boolean;
  split?: boolean;
}): GiftTaxInput {
  return {
    giftDate: "2025-01-15",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [
      { id: "s", category: "financial", name: "s", marketValue: opts.special, isSpecialTreatmentAsset: true },
      { id: "l", category: "financial", name: "l", marketValue: opts.ordinary, isSpecialTreatmentAsset: false },
      ...(opts.extra ?? []),
    ],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: {
      isFiledOnTime: opts.onTime ?? true,
      specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65,
      startupInvestmentCompleted: true,
    },
    ...(opts.pen ? { filingPenalty: opts.pen } : {}),
    ...(opts.split ? { applyInstallmentSplit: true } : {}),
  } as GiftTaxInput;
}

function row(r: GiftTaxResult, n: string) {
  const found = r.besshi10Rows.find((x) => x.number === n);
  if (!found) throw new Error(`별지10호 ${n} 행 없음`);
  return found;
}
const amt = (r: GiftTaxResult, n: string) => row(r, n).amount;

/** 별지10호 일반분 자기정합 — ㊿ = 서식 산식 값, (51)+(52 또는 0)+(53) = ㊿ (모든 케이스 공통) */
function expectFormSelfConsistent(r: GiftTaxResult) {
  const formula =
    amt(r, "㊳") + amt(r, "㊴") - amt(r, "㊵") - amt(r, "㊶") - amt(r, "㊻") + amt(r, "㊼") + amt(r, "㊽") + amt(r, "㊾");
  expect(amt(r, "㊿")).toBe(formula);
  const f52 = row(r, "(52)");
  const pay52 = f52.display === "dash" ? 0 : f52.amount;
  expect(amt(r, "(51)") + pay52 + amt(r, "(53)")).toBe(amt(r, "㊿"));
}

const share = (r: GiftTaxResult, key: string) => r.penaltyStreams?.find((s) => s.key === key);

describe("A 일반 500M + 합산배제(general) 650M", () => {
  const items = [other("n", 500_000_000), aggExcl("x", 650_000_000)];

  it("A1 🔴 기한 내 + 분납: 분납은 합계 기준 99,910,000 · 별지10호 (52) 「—」 · (53)=㊿ 77,600,000", () => {
    const r = calcGiftTax(gi({ items, split: true }));
    expect(r.finalTax).toBe(199_820_000); // 일반 77,600,000 + 합산배제 122,220,000
    expect(r.cashDeferred).toBe(99_910_000);
    expect(r.totalPayableWithPenalty).toBeUndefined();
    expect(amt(r, "㊿")).toBe(77_600_000);
    expect(row(r, "(52)").display).toBe("dash");
    expect(row(r, "(52)").note).toContain("분납은 합계 기준"); // 서식 밖 설명은 `formula`가 아니라 `note`(결과 「신고서 항목 주석」) — 2026-12-18 신고서 양식은 항목명·금액만
    expect(amt(r, "(53)")).toBe(77_600_000);
    expectFormSelfConsistent(r);
  });

  it("A2 🔴 기한후신고: 가산세 일반분 8,000,000 + 합산배제분 12,600,000 = 20,600,000 · ㊿ 88,000,000", () => {
    const r = calcGiftTax(gi({ items, pen: LATE, onTime: false }));
    expect(r.finalTax).toBe(206_000_000);
    expect(share(r, "ordinary")?.finalTax).toBe(80_000_000);
    expect(share(r, "ordinary")?.filingPenalty).toBe(8_000_000);
    expect(share(r, "aggregation_excluded")?.finalTax).toBe(126_000_000);
    expect(share(r, "aggregation_excluded")?.filingPenalty).toBe(12_600_000);
    expect(r.underreportPenalty).toBe(20_600_000);
    expect(r.latePaymentPenalty).toBe(0);
    expect(r.totalPayableWithPenalty).toBe(226_600_000);
    expect(amt(r, "㊼")).toBe(8_000_000);
    expect(amt(r, "㊿")).toBe(88_000_000);
    expect(amt(r, "(53)")).toBe(88_000_000);
    expectFormSelfConsistent(r);
  });

  it("A3 기한후신고 + 분납: 분납 103,000,000(결정세액 합계 206,000,000의 50%, 가산세 제외) · (52) 「—」", () => {
    const r = calcGiftTax(gi({ items, pen: LATE, onTime: false, split: true }));
    expect(r.cashDeferred).toBe(103_000_000);
    expect(row(r, "(52)").display).toBe("dash");
    expect(amt(r, "(53)")).toBe(88_000_000);
    expect(r.totalPayableWithPenalty).toBe(226_600_000);
    expectFormSelfConsistent(r);
  });

  it("A4 무신고: 일반분 16,000,000 + 합산배제분 25,200,000", () => {
    const r = calcGiftTax(gi({ items, pen: NONE, onTime: false }));
    expect(share(r, "ordinary")?.filingPenalty).toBe(16_000_000);
    expect(share(r, "aggregation_excluded")?.filingPenalty).toBe(25_200_000);
    expect(r.underreportPenalty).toBe(41_200_000);
    expect(amt(r, "㊿")).toBe(96_000_000);
    expectFormSelfConsistent(r);
  });

  /**
   * Σ 절사 차이 실측 — 스트림별로 각각 floor 하므로 합계 기준(41,200,001)보다 1원 적다.
   *   일반분 80,000,003 × 20% = 16,000,000.6 → 16,000,000
   *   합산배제분 126,000,004 × 20% = 25,200,000.8 → 25,200,000
   *   (합계 기준이면 206,000,007 × 20% = 41,200,001.4 → 41,200,001)
   */
  it("A5 🔴 Σ 절사 −1원: 서식별 합 41,200,000 (합계 기준이면 41,200,001)", () => {
    const r = calcGiftTax(
      gi({ items: [other("n", 500_000_015), aggExcl("x", 650_000_014)], pen: NONE, onTime: false }),
    );
    expect(share(r, "ordinary")?.finalTax).toBe(80_000_003);
    expect(share(r, "aggregation_excluded")?.finalTax).toBe(126_000_004);
    expect(r.finalTax).toBe(206_000_007); // 결정세액은 그대로
    expect(r.underreportPenalty).toBe(41_200_000);
    expect(r.totalPayableWithPenalty).toBe(247_200_007);
    expect(amt(r, "㊼")).toBe(16_000_000);
    expectFormSelfConsistent(r);
  });
});

describe("B 조특법 특례(창업자금) + 일반 — 2스트림", () => {
  it("B1 🔴 기한 내 + 분납: 합계 결정세액 327,600,000의 50% = 163,800,000 · 별지10호 ㊿ 77,600,000 · (52) 「—」", () => {
    const r = calcGiftTax(giTwo({ special: 3_000_000_000, ordinary: 500_000_000, split: true }));
    expect(r.specialStreamTax).toBe(250_000_000);
    expect(r.finalTax).toBe(327_600_000);
    expect(r.cashDeferred).toBe(163_800_000);
    expect(amt(r, "㊿")).toBe(77_600_000);
    expect(row(r, "(52)").display).toBe("dash");
    expect(amt(r, "(53)")).toBe(77_600_000);
    expectFormSelfConsistent(r);
  });

  it("B2 🔴 기한후신고: 특례분 25,000,000 + 일반분 8,000,000 = 33,000,000 · 별지10호 ㊼ 8,000,000 ㊿ 88,000,000", () => {
    const r = calcGiftTax(
      giTwo({ special: 3_000_000_000, ordinary: 500_000_000, pen: LATE, onTime: false }),
    );
    expect(r.finalTax).toBe(330_000_000);
    expect(share(r, "special")?.filingPenalty).toBe(25_000_000);
    expect(share(r, "ordinary")?.filingPenalty).toBe(8_000_000);
    expect(r.totalPayableWithPenalty).toBe(363_000_000);
    expect(amt(r, "㊼")).toBe(8_000_000);
    expect(amt(r, "㊿")).toBe(88_000_000);
    expect(amt(r, "(53)")).toBe(88_000_000);
    expectFormSelfConsistent(r);
  });

  /**
   * 특례 한도(창업자금 50억) 초과분 — 별지10호 작성방법 8: 「한도를 넘는 금액은 별지 제10호서식을 이용」.
   * 특례 60억 중 50억만 특례(과세표준 45억 × 10% = 450,000,000), 초과 10억은 일반분(별지10호)에 합산:
   *   일반분 = 5억 + 10억 = 15억 − 공제 5천만 = 14.5억 × 40% − 1.6억 = 420,000,000.
   * 무신고 20% — 특례분 90,000,000 · 일반분 84,000,000.
   */
  it("B3 🔴 한도 초과분 포함: 일반분(별지10호)에 초과분이 들어가고 ㊼ 84,000,000 · ㊿ 504,000,000", () => {
    const r = calcGiftTax(
      giTwo({ special: 6_000_000_000, ordinary: 500_000_000, pen: NONE, onTime: false }),
    );
    expect(r.specialStreamTax).toBe(450_000_000);
    expect(r.ordinaryStreamTax).toBe(420_000_000);
    expect(share(r, "special")?.filingPenalty).toBe(90_000_000);
    expect(share(r, "ordinary")?.filingPenalty).toBe(84_000_000);
    expect(r.underreportPenalty).toBe(174_000_000);
    expect(amt(r, "㊼")).toBe(84_000_000);
    expect(amt(r, "㊿")).toBe(504_000_000);
    expectFormSelfConsistent(r);
  });

  it("C1 특례 + 일반 + 합산배제 — 무신고: 특례 50,000,000 · 일반 16,000,000 · 합산배제 25,200,000", () => {
    const r = calcGiftTax(
      giTwo({
        special: 3_000_000_000,
        ordinary: 500_000_000,
        extra: [aggExcl("x", 650_000_000)],
        pen: NONE,
        onTime: false,
      }),
    );
    expect(share(r, "special")?.filingPenalty).toBe(50_000_000);
    // 일반 스트림은 금융재산 5억(특례 귀속 아님): 공제 5천만 → 450,000,000 → 80,000,000 → 16,000,000
    expect(share(r, "ordinary")?.filingPenalty).toBe(16_000_000);
    expect(share(r, "aggregation_excluded")?.filingPenalty).toBe(25_200_000);
    expect(r.underreportPenalty).toBe(91_200_000);
    expect(r.finalTax).toBe(456_000_000);
    expect(r.totalPayableWithPenalty).toBe(547_200_000);
    expectFormSelfConsistent(r);
  });
});

describe("D 명의신탁 의제(2019.1.1. 이후, 실제소유자 납부) — 가산세·분납 분리", () => {
  const items = [other("n", 500_000_000), nominee("t", 300_000_000)];

  it("D1 🔴 기한 내 + 분납: 수증자 몫 77,600,000→38,800,000 · 명의신탁 몫 48,500,000→24,250,000 따로", () => {
    const r = calcGiftTax(gi({ items, split: true }));
    // 명의신탁 3억 − 공제 0 = 3억 × 20% − 1천만 = 50,000,000 − 신고세액공제 3% 1,500,000 = 48,500,000
    expect(share(r, "nominee_trust")?.finalTax).toBe(48_500_000);
    expect(share(r, "ordinary")?.finalTax).toBe(77_600_000);
    expect(r.finalTax).toBe(126_100_000);
    expect(share(r, "nominee_trust")?.installment?.splitAmount).toBe(24_250_000);
    // 합계 기준이면 126,100,000 × 50% = 63,050,000 — 같은 값이지만 몫별 합이어야 한다(아래 D2에서 갈림).
    expect(r.cashDeferred).toBe(38_800_000 + 24_250_000);
    expect(row(r, "(52)").display).toBe("dash");
    expect(amt(r, "(53)")).toBe(77_600_000);
    expectFormSelfConsistent(r);
  });

  // D2·E1의 무신고 + 분납 기대값은 현행 엔진 동작(기존 K1과 같은 계산)을 고정한 것이다 — §70①은 분납 전제를
  // 「§67·§68에 따라 신고하는 자」로 정하므로 무신고·기한후신고자에게 분납이 허용되는지는 해석을 확보하지 못했다(확인 필요).
  it("D2 🔴 무신고 + 분납: 가산세 수증자 16,000,000 / 명의신탁 10,000,000 · 분납 40,000,000 + 25,000,000", () => {
    const r = calcGiftTax(gi({ items, pen: NONE, onTime: false, split: true }));
    expect(share(r, "ordinary")?.filingPenalty).toBe(16_000_000);
    expect(share(r, "nominee_trust")?.filingPenalty).toBe(10_000_000);
    expect(r.underreportPenalty).toBe(26_000_000);
    expect(r.finalTax).toBe(130_000_000);
    expect(r.totalPayableWithPenalty).toBe(156_000_000);
    expect(share(r, "ordinary")?.installment).toBeUndefined();
    expect(share(r, "nominee_trust")?.installment?.splitAmount).toBe(25_000_000);
    expect(r.cashDeferred).toBe(40_000_000 + 25_000_000);
    expect(amt(r, "㊼")).toBe(16_000_000);
    expect(amt(r, "㊿")).toBe(96_000_000);
    expectFormSelfConsistent(r);
  });

  /**
   * D3 몫별 분납과 합계 기준 분납이 갈리는 구간 (calcInstallmentSplit — 2천만원 이하는 1천만원 초과분만, 초과는 최대 50%).
   *   일반 180,000,000 − 공제 5천만 = 130,000,000 × 20% − 1천만 = 16,000,000 − §69 3% 480,000 = 15,520,000
   *   명의신탁 110,000,000 × 20% − 1천만 = 12,000,000 − §69 3% 360,000 = 11,640,000
   *   수증자 몫 15,520,000 → 분납 5,520,000 · 명의신탁 몫 11,640,000 → 분납 1,640,000 = 7,160,000
   *   합계 27,160,000 기준이면 50% = 13,580,000 — 명의신탁 몫을 합치지 않는다는 차이가 값으로 보인다.
   */
  it("D3 🔴 몫별 분납 ≠ 합계 기준: 수증자 5,520,000 + 명의신탁 1,640,000 = 7,160,000 (합계 기준 13,580,000 아님)", () => {
    const r = calcGiftTax(gi({ items: [other("n", 180_000_000), nominee("t", 110_000_000)], split: true }));
    expect(share(r, "ordinary")?.finalTax).toBe(15_520_000);
    expect(share(r, "nominee_trust")?.finalTax).toBe(11_640_000);
    expect(share(r, "nominee_trust")?.installment?.splitAmount).toBe(1_640_000);
    expect(r.cashDeferred).toBe(5_520_000 + 1_640_000);
    expect(r.cashDeferred).not.toBe(13_580_000);
    expectFormSelfConsistent(r);
  });

  it("E1 일반 + 합산배제 + 명의신탁 3스트림 — 무신고 + 분납: 합산배제는 수증자 몫과 합계, 명의신탁은 분리", () => {
    const r = calcGiftTax(
      gi({
        items: [other("n", 500_000_000), aggExcl("x", 650_000_000), nominee("t", 300_000_000)],
        pen: NONE,
        onTime: false,
        split: true,
      }),
    );
    expect(share(r, "ordinary")?.filingPenalty).toBe(16_000_000);
    expect(share(r, "aggregation_excluded")?.filingPenalty).toBe(25_200_000);
    expect(share(r, "nominee_trust")?.filingPenalty).toBe(10_000_000);
    expect(r.underreportPenalty).toBe(51_200_000);
    expect(r.finalTax).toBe(256_000_000);
    // 수증자 몫(일반 80,000,000 + 합산배제 126,000,000 = 206,000,000)의 50% + 명의신탁 50,000,000의 50%
    expect(r.cashDeferred).toBe(103_000_000 + 25_000_000);
    expect(r.totalPayableWithPenalty).toBe(307_200_000);
    expectFormSelfConsistent(r);
  });
});

describe("K 대조군 — 병존이 아니면 현행 값 불변", () => {
  it("K1 일반 단독 + 무신고 + 분납: 가산세 16,000,000 · (52) 40,000,000 · (53) = ㊿ − (52) 56,000,000", () => {
    const r = calcGiftTax(gi({ items: [other("n", 500_000_000)], pen: NONE, onTime: false, split: true }));
    expect(r.penaltyStreams).toBeUndefined();
    expect(r.underreportPenalty).toBe(16_000_000);
    expect(amt(r, "㊿")).toBe(96_000_000);
    expect(row(r, "(52)").display).toBe("amount");
    expect(amt(r, "(52)")).toBe(40_000_000);
    expect(amt(r, "(53)")).toBe(56_000_000);
    expectFormSelfConsistent(r);
  });

  it("K2 합산배제 단독 + 무신고: 합계 기준 가산세 25,200,000 (스트림 하나)", () => {
    const r = calcGiftTax(gi({ items: [aggExcl("x", 650_000_000)], pen: NONE, onTime: false }));
    expect(r.penaltyStreams).toBeUndefined();
    expect(r.finalTax).toBe(126_000_000);
    expect(r.underreportPenalty).toBe(25_200_000);
    expect(r.totalPayableWithPenalty).toBe(151_200_000);
  });

  it("K3 명의신탁 단독 + 무신고 + 분납: 한 몫 — 분납 50,000,000의 50% 25,000,000", () => {
    const r = calcGiftTax(gi({ items: [nominee("t", 300_000_000)], pen: NONE, onTime: false, split: true }));
    expect(r.penaltyStreams).toBeUndefined();
    expect(r.underreportPenalty).toBe(10_000_000);
    expect(r.cashDeferred).toBe(25_000_000);
  });

  it("K4 특례 단독(자산 1건) + 무신고: 합계 기준 가산세 50,000,000", () => {
    const r = calcGiftTax({
      ...giTwo({ special: 3_000_000_000, ordinary: 0, pen: NONE, onTime: false }),
      giftItems: [{ id: "s", category: "financial", name: "s", marketValue: 3_000_000_000 } as EstateItem],
    });
    expect(r.penaltyStreams).toBeUndefined();
    expect(r.underreportPenalty).toBe(50_000_000);
  });

  it("K5 일반 단독 + 기한 내 신고 + 분납(가산세 0): 현행 — (52) 금액 · (53) = ㊿ − (52)", () => {
    const r = calcGiftTax(gi({ items: [other("n", 500_000_000)], split: true }));
    expect(r.penaltyStreams).toBeUndefined();
    expect(amt(r, "㊿")).toBe(77_600_000);
    expect(amt(r, "(52)")).toBe(38_800_000);
    expect(amt(r, "(53)")).toBe(38_800_000);
    expectFormSelfConsistent(r);
  });
});

describe("F 서식별로 나눌 수 없는 입력 — 병존이면 엔진도 거부 (3중 패턴의 마지막 층)", () => {
  const items = [other("n", 500_000_000), aggExcl("x", 650_000_000)];

  it("F1 과소신고 당초 신고세액 + 병존 → 거부", () => {
    expect(() =>
      calcGiftTax(
        gi({
          items,
          pen: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 50_000_000 },
        }),
      ),
    ).toThrow(/서식\(신고\)별로 나눠/);
  });

  it("F2 납부지연 미납세액 + 병존 → 거부", () => {
    expect(() =>
      calcGiftTax(
        gi({
          items,
          pen: {
            filingStatus: "on_time",
            unpaidTax: 10_000_000,
            paymentDeadline: "2025-04-30",
            actualPaymentDate: "2025-05-20",
          },
        }),
      ),
    ).toThrow(/서식\(신고\)별로 나눠/);
  });

  it("F3 분납 희망액 + 병존 → 거부", () => {
    expect(() =>
      calcGiftTax({ ...gi({ items, split: true }), requestedSplitAmount: 10_000_000 }),
    ).toThrow(/서식\(신고\)별로 나눠/);
  });

  it("F4 양성 대조군 — 같은 입력이 병존이 아니면 통과한다", () => {
    expect(() =>
      calcGiftTax(
        gi({
          items: [other("n", 500_000_000)],
          pen: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 50_000_000 },
        }),
      ),
    ).not.toThrow();
  });
});
