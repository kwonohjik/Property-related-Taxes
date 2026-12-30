/**
 * 증여세 재차증여 합산 — 사례 3·4 (교재 PDF 이미지 32~35) Pre-Do anchor
 *
 * 사례4: 동일인(부·모 그룹A) 3차 증여 중 1차분 10년 경과 합산제외 (cutoff 뺄셈 marginal).
 *   → 기존 R-6 drop-out 메커니즘으로 재현되어야 함 (신규코드 0, 즉시 GREEN).
 *   부(1차)·모(2차/3차) 혼합 그룹 A 합산 경로 + finalTax 원 단위 정합(92,264 vs A주장 92,265 판정).
 *
 * 사례3: 부 사망 후 모 재차증여 (사망 합산제외 + 곱셈 안분 marginal) — 신규 기능.
 *   현행 코드는 donorDeceasedDate 미감지 → 1차도 합산(RED). 타입 추가는 Do 1단계.
 *   ⑧=90,588천원(서일46014-11750 분모 gross 1,020,000), ⑩=78,620·⑫=34,319(PDF 일치).
 *
 * 단위: 천원(PDF) → 원(엔진) ×1,000. PDF round 1천원 tolerance.
 */

import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type {
  GiftTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function parentGift(
  date: string,
  donor: "father" | "mother",
  value: number,
  priors: PriorGift[],
  priorUsedDeduction?: number, // §53 10년 내 기사용 증여공제 (사례3 3차=5천만 소진)
): GiftTaxInput {
  return {
    giftDate: date,
    donorRelation: "lineal_ascendant_adult",
    donor,
    giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: value }],
    priorGiftsWithin10Years: priors,
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction },
    creditInput: { isFiledOnTime: true }, // 신고세액공제 3% (PDF ⑪)
  };
}

// ════════════════════════════════════════════════════════
// 사례4 — 1차 10년 경과 cutoff (기존 R-6, 즉시 GREEN 기대)
// ════════════════════════════════════════════════════════
describe("사례4 — 동일인 3차증여 1차분 cutoff (R-6 뺄셈 marginal, 무회귀)", () => {
  const prior1: PriorGift = {
    giftDate: "2012-05-02",
    donor: "father",
    isHeir: false,
    giftAmount: 820_000_000,
    giftTaxPaid: 0,
    computedTax: 171_000_000, // 1차 단독 ⑦ (770M×30%−60M)
    giftTaxBase: 770_000_000, // 1차 ⑤
  };
  const prior2: PriorGift = {
    giftDate: "2021-05-02",
    donor: "mother",
    isHeir: false,
    giftAmount: 600_000_000,
    giftTaxPaid: 0,
    computedTax: 388_000_000, // 2차 ⑦ (1·2차 합산 1,370M×40%−160M)
    giftTaxBase: 1_370_000_000, // 2차 ⑤ (1·2차 합산과표)
  };

  const r3 = calcGiftTax(parentGift("2023-05-02", "mother", 420_000_000, [prior1, prior2]));

  it("[probe] taxBase·computedTax 출력", () => {
    // 3차 합산과표 970M = (420M+600M)−50M 증여공제
    expect(r3.taxBase).toBe(970_000_000);
    expect(r3.computedTax).toBe(231_000_000); // 970M×30%−60M
  });

  it("§58 ⑧ 가산재산 산출세액 = 직전(2차)⑦ − 1차⑦ = 388M − 171M = 217M (marginal)", () => {
    expect(r3.priorGiftCreditDetail?.priorComputedTax).toBe(217_000_000);
  });

  // ⑤_prior·⑨·⑫ 기대값 교체(2026-12-11): 교재 PDF(⑤_prior = 970M × 600M/1,020M 안분 = 570,588,235 · ⑫ 92,264천원)는
  // 421·366·교재와 다름 — 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11).
  // 직전(2차) 공제 = (820M + 600M) − 1,370M = 50M을 탈락 1차가 먼저 다 받아(상증령 §46①1호) 2차 600M에 적용된 공제 0 → 가액 그대로.
  it("§58 ⑤_prior 가산재산 과표 = 2차 가액 600M (공제 미적용 — 법규과-2208 을설 · 교재 안분 570,588,235와 다름)", () => {
    expect(r3.priorGiftCreditDetail?.priorAddedTaxBase).toBe(600_000_000);
  });

  it("§58 ⑨ 한도 = 231M × 600M/970M = 142,886,597 / ⑩ = min(⑧,⑨)", () => {
    expect(r3.priorGiftCreditDetail?.creditLimit).toBe(142_886_597);
    expect(r3.priorGiftCreditDetail?.priorPaidCredit).toBe(142_886_597);
  });

  it("⑫ 결정세액 85,470,001 — 교재 PDF 92,264천원과 다름(2208 을설)", () => {
    // 231,000,000 − 142,886,597 − floor(88,113,403×0.03=2,643,402) = 85,470,001
    expect(r3.finalTax).toBe(85_470_001);
  });

  it("[가드] 사망 분기 미발동 — deceasedExclusion 없음(R-6 경로 유지)", () => {
    expect(r3.priorGiftCreditDetail?.deceasedExclusion).toBeUndefined();
  });
});

// ════════════════════════════════════════════════════════
// 사례3 — 부 사망 후 모 재차증여 (사망 합산제외 + 곱셈 안분, 신규)
// ════════════════════════════════════════════════════════
describe("사례3 — 부 사망 후 모 재차증여 (사망 합산제외 + 곱셈 안분)", () => {
  const prior1: PriorGift = {
    giftDate: "2018-05-02",
    donor: "father",
    isHeir: false,
    giftAmount: 620_000_000,
    giftTaxPaid: 0,
    computedTax: 111_000_000, // 1차 단독 ⑦ (570M×30%−60M)
    giftTaxBase: 570_000_000,
    donorDeceasedDate: "2022-05-02", // 부친 사망 → 3차(2023) 합산 제외
  };
  const prior2: PriorGift = {
    giftDate: "2020-05-02",
    donor: "mother",
    isHeir: false,
    giftAmount: 400_000_000,
    giftTaxPaid: 0,
    computedTax: 231_000_000, // 2차 ⑦ (1·2차 합산 970M×30%−60M)
    giftTaxBase: 970_000_000, // 2차 ⑤ (1·2차 합산과표)
  };

  // 3차 증여공제 0 (PDF) — 직전 10년 내 동일인 §53 공제 5천만 소진 → priorUsedDeduction
  const r3 = calcGiftTax(
    parentGift("2023-05-02", "mother", 180_000_000, [prior1, prior2], 50_000_000),
  );

  it("③ 합산 = 400M (1차 부친 620M 사망제외) — deceasedExclusion + 분자/분모 echo", () => {
    expect(r3.priorGiftCreditDetail?.deceasedExclusion).toBe(true);
    expect(r3.priorGiftCreditDetail?.deceasedMarginalNumerator).toBe(400_000_000);
    expect(r3.priorGiftCreditDetail?.deceasedMarginalDenominator).toBe(1_020_000_000);
  });

  it("taxBase·computedTax — 3차 합산과표 580M(공제 0)·산출세액 114M (PDF ⑤⑦)", () => {
    expect(r3.taxBase).toBe(580_000_000);
    expect(r3.computedTax).toBe(114_000_000);
  });

  it("⑧ 가산재산 산출세액 = 231M × 400M/1,020M = 90,588,235 (서일46014-11750 곱셈 안분)", () => {
    expect(r3.priorGiftCreditDetail?.priorComputedTax).toBe(90_588_235);
  });

  it("⑤_prior 가산재산 과표 = 580M × 400M/580M = 400M (과표 안분, 증여공제 0이라 가액=과표)", () => {
    expect(r3.priorGiftCreditDetail?.priorAddedTaxBase).toBe(400_000_000);
  });

  it("⑨ 한도 = 114M × 400M/580M = 78,620,689 / ⑩ = min(⑧,⑨) = 78,620,689 (PDF 78,620)", () => {
    expect(r3.priorGiftCreditDetail?.creditLimit).toBe(78_620_689);
    expect(r3.priorGiftCreditDetail?.priorPaidCredit).toBe(78_620_689);
  });

  it("⑫ 결정세액 = 114M − 78,620,689 − floor(35,379,311×3%) = 34,317,932 (PDF 34,319천원, 1천원 tolerance)", () => {
    expect(r3.finalTax).toBe(34_317_932);
  });
});

// ════════════════════════════════════════════════════════
// 사례3·4 1·2차 회차 — 교재 표의 앞 열. 교재 오류 2건은 엔진(법령) 값으로 고정.
//   ① 사례3 1차(2018.5.2.) 신고세액공제: 교재 3%(3,330천) → 2018년 증여는 5%
//      (법률 제14388호 §69②, filing-credit.ts). 교재 사례2는 같은 날짜에 5%.
//   ② 사례4 1차(2012.5.2.) 증여재산공제: 교재 5천만 → 2014.1.1. 전 직계존속→성년 3천만
//      (gift-deductions.ts LINEAL_SPLIT_FROM). 여파로 2차 ⑧·한도·결정세액도 교재와 다르다.
// ════════════════════════════════════════════════════════
describe("사례3 1·2차 — 부친 2018 · 모친 2020 (부친 사망 2022는 2차 뒤)", () => {
  const r1 = calcGiftTax(parentGift("2018-05-02", "father", 620_000_000, []));

  it("1차 ⑤ 570M · ⑦ 111M (교재 일치)", () => {
    expect(r1.totalDeduction).toBe(50_000_000);
    expect(r1.taxBase).toBe(570_000_000);
    expect(r1.computedTax).toBe(111_000_000);
  });

  it("1차 신고세액공제 2018년 5% = 5,550,000 · 결정세액 105,450,000 (교재 3% 3,330천은 오류)", () => {
    expect(r1.creditDetail.filingCreditRate).toBe(0.05);
    expect(r1.creditDetail.filingCredit).toBe(5_550_000);
    expect(r1.finalTax).toBe(105_450_000);
  });

  // 부친 사망일(2022)은 2차 증여일(2020) 뒤 → 2차에서는 합산 제외 아님
  const prior1: PriorGift = {
    giftDate: "2018-05-02",
    donor: "father",
    isHeir: false,
    giftAmount: 620_000_000,
    giftTaxPaid: 0,
    computedTax: r1.computedTax,
    giftTaxBase: r1.taxBase,
    donorDeceasedDate: "2022-05-02",
  };
  const r2 = calcGiftTax(parentGift("2020-05-02", "mother", 400_000_000, [prior1]));

  it("2차 ⑤ 970M · ⑦ 231M · 사망 분기 미발동 (교재 일치)", () => {
    expect(r2.taxBase).toBe(970_000_000);
    expect(r2.computedTax).toBe(231_000_000);
    expect(r2.priorGiftCreditDetail?.deceasedExclusion).toBeUndefined();
  });

  it("2차 §58 ⑧ 111M · ⑨ 231M×570/970 = 135,742,268 · ⑩ 111M (교재 111,000·135,742천)", () => {
    expect(r2.priorGiftCreditDetail?.priorComputedTax).toBe(111_000_000);
    expect(r2.priorGiftCreditDetail?.priorAddedTaxBase).toBe(570_000_000);
    expect(r2.priorGiftCreditDetail?.creditLimit).toBe(135_742_268);
    expect(r2.priorGiftCreditDetail?.priorPaidCredit).toBe(111_000_000);
  });

  it("2차 ⑪ 신고세액공제 3,600,000 · ⑫ 116,400,000 (교재 일치)", () => {
    expect(r2.creditDetail.filingCredit).toBe(3_600_000);
    expect(r2.finalTax).toBe(116_400_000);
  });
});

describe("사례4 1·2차 — 부친 2012 · 모친 2021 (1차 공제는 2012년 한도 3천만)", () => {
  const r1 = calcGiftTax(parentGift("2012-05-02", "father", 820_000_000, []));

  it("1차 증여재산공제 3천만(2014.1.1. 전) → ⑤ 790M · ⑦ 177M (교재 5천만·770M·171M은 오류)", () => {
    expect(r1.totalDeduction).toBe(30_000_000);
    expect(r1.taxBase).toBe(790_000_000);
    expect(r1.computedTax).toBe(177_000_000);
  });

  it("1차 신고세액공제 2012년 10% = 17,700,000 · 결정세액 159,300,000", () => {
    expect(r1.creditDetail.filingCreditRate).toBe(0.1);
    expect(r1.creditDetail.filingCredit).toBe(17_700_000);
    expect(r1.finalTax).toBe(159_300_000);
  });

  const q1: PriorGift = {
    giftDate: "2012-05-02",
    donor: "father",
    isHeir: false,
    giftAmount: 820_000_000,
    giftTaxPaid: 0,
    computedTax: r1.computedTax,
    giftTaxBase: r1.taxBase,
  };
  const r2 = calcGiftTax(parentGift("2021-05-02", "mother", 600_000_000, [q1]));

  it("2차 합산 1,420M − 공제 5천만 → ⑤ 1,370M · ⑦ 388M (교재 일치)", () => {
    expect(r2.totalDeduction).toBe(50_000_000);
    expect(r2.taxBase).toBe(1_370_000_000);
    expect(r2.computedTax).toBe(388_000_000);
  });

  it("2차 §58 ⑧ 177M · ⑨ 388M×790/1,370 = 223,737,226 · ⑩ 177M (1차 공제 차이의 여파)", () => {
    expect(r2.priorGiftCreditDetail?.priorComputedTax).toBe(177_000_000);
    expect(r2.priorGiftCreditDetail?.priorAddedTaxBase).toBe(790_000_000);
    expect(r2.priorGiftCreditDetail?.creditLimit).toBe(223_737_226);
    expect(r2.priorGiftCreditDetail?.priorPaidCredit).toBe(177_000_000);
  });

  it("2차 ⑪ 신고세액공제 6,330,000 · ⑫ 204,670,000", () => {
    expect(r2.creditDetail.filingCredit).toBe(6_330_000);
    expect(r2.finalTax).toBe(204_670_000);
  });

  const q2: PriorGift = {
    giftDate: "2021-05-02",
    donor: "mother",
    isHeir: false,
    giftAmount: 600_000_000,
    giftTaxPaid: 0,
    computedTax: r2.computedTax,
    giftTaxBase: r2.taxBase,
  };
  const r3 = calcGiftTax(parentGift("2023-05-02", "mother", 420_000_000, [q1, q2]));

  // 한도·⑫ 기대값 교체(2026-12-11): 421·366·교재와 다름 — 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11).
  //   직전(2차) 공제 = (820M + 600M) − 1,370M = 50M → 탈락 1차가 다 받아 ⑤_prior = 600M (종전 안분 135,882,352 · 92,264,119)
  it("3차(엔진 1·2차 값으로 연결) ⑧ 388M − 177M = 211M — 한도 142,886,597에 걸려 ⑫ 85,470,001 (사례4와 같은 값)", () => {
    expect(r3.priorGiftCreditDetail?.priorComputedTax).toBe(211_000_000);
    expect(r3.priorGiftCreditDetail?.creditLimit).toBe(142_886_597);
    expect(r3.priorGiftCreditDetail?.priorPaidCredit).toBe(142_886_597);
    expect(r3.finalTax).toBe(85_470_001);
  });
});

// ════════════════════════════════════════════════════════
// 생존 증여자의 앞 증여가 가장 최근 회차 외에도 있는 경우 —
// 「모의 증여재산에 상당하는 세액」(서일46014-11750)은 가장 최근 날짜로 한정하지 않는다
// ════════════════════════════════════════════════════════
describe("증여자 사망 안분 — 분자는 가장 최근 회차에 합산된 생존분 전부", () => {
  const EOK = 100_000_000;
  const round = (
    giftDate: string,
    donor: "father" | "mother",
    giftAmount: number,
    giftTaxBase: number,
    computedTax: number,
    extra: Partial<PriorGift> = {},
  ): PriorGift => ({
    giftDate, donor, isHeir: true, giftAmount, giftTaxBase, computedTax, giftTaxPaid: 0,
    ...(donor === "mother" ? { donorDeceasedDate: "2022-12-01" } : {}),
    ...extra,
  });
  const run = (priors: PriorGift[]) => calcGiftTax(parentGift("2023-05-10", "father", EOK, priors));
  const mother = round("2019-05-10", "mother", 5 * EOK, 450_000_000, 80_000_000);

  it("모 5억(사망) · 부 10억 · 부 1억 → ⑭ 4.6억 × 11억/16억", () => {
    const r = run([mother, round("2021-05-10", "father", 10 * EOK, 1_450_000_000, 420_000_000), round("2022-05-10", "father", EOK, 1_550_000_000, 460_000_000)]);
    const d = r.priorGiftCreditDetail!;
    expect([d.deceasedMarginalBaseTax, d.deceasedMarginalNumerator, d.deceasedMarginalDenominator, d.priorComputedTax]).toEqual([
      460_000_000, 11 * EOK, 16 * EOK, 316_250_000,
    ]);
    expect(r.finalTax).toBe(24_250_001);
    expect(r.warnings.join()).toContain("확인 필요");
  });

  it("생존분이 1건이면 종전 값 · 확인 필요 안내 없음", () => {
    const r = run([mother, round("2021-05-10", "father", 10 * EOK, 1_450_000_000, 420_000_000)]);
    expect(r.finalTax).toBe(22_927_274);
    expect(r.warnings.join()).not.toContain("비율로 나눠");
  });

  it("합산기간이 지난 생존분은 분모에만 넣는다 → 11억/19억", () => {
    const r = run([
      round("2012-05-10", "father", 3 * EOK, 250_000_000, 40_000_000),
      mother,
      round("2020-05-10", "father", 10 * EOK, 1_750_000_000, 540_000_000),
      round("2022-05-10", "father", EOK, 1_850_000_000, 580_000_000),
    ]);
    const d = r.priorGiftCreditDetail!;
    expect([d.deceasedMarginalNumerator, d.deceasedMarginalDenominator]).toEqual([11 * EOK, 19 * EOK]);
    expect(r.finalTax).toBe(24_250_001);
  });

  it("앞 날짜의 감면 농지는 그 회차가 합산한 과세부분 ㉯로 센다 → 5억/10억", () => {
    const farm = { farmlandReductionApplied: true, farmlandReductionAmount: EOK, farmlandTaxablePortion: 4 * EOK };
    const r = run([mother, round("2021-05-10", "father", 10 * EOK, 950_000_000, 225_000_000, farm), round("2022-05-10", "father", EOK, 950_000_000, 225_000_000)]);
    const d = r.priorGiftCreditDetail!;
    expect([d.deceasedMarginalNumerator, d.deceasedMarginalDenominator, d.priorComputedTax]).toEqual([5 * EOK, 10 * EOK, 112_500_000]);
  });

  it("이번 증여가 감면 농지여도 지난 회차 금액은 과세부분 ㉯로 센다 → 3억/5억", () => {
    const farm = { farmlandReductionApplied: true, farmlandReductionAmount: 30_000_000, farmlandTaxablePortion: 2 * EOK };
    const input = parentGift("2023-05-10", "father", EOK, [
      round("2019-05-10", "mother", 2 * EOK, 150_000_000, 20_000_000),
      round("2021-05-10", "father", 5 * EOK, 350_000_000, 60_000_000, farm),
      round("2022-05-10", "father", EOK, 450_000_000, 80_000_000),
    ]);
    const r = calcGiftTax({
      ...input,
      giftItems: [{ id: "f", category: "real_estate_land", name: "농지", marketValue: EOK, isFarmlandGiftReduction: true }],
    });
    const d = r.priorGiftCreditDetail!;
    expect([d.deceasedMarginalNumerator, d.deceasedMarginalDenominator]).toEqual([3 * EOK, 5 * EOK]);
  });

  it("같은 날 사망분만 있고 앞 증여가 1천만원 미만이면 넣지 않는다 → 5억/7억", () => {
    const sameDay = (donor: "father" | "mother", amount: number) => round("2021-05-10", donor, amount, 650_000_000, 135_000_000);
    const r = run([round("2019-05-10", "father", 5_000_000, 0, 0), sameDay("father", 5 * EOK), sameDay("mother", 2 * EOK)]);
    const d = r.priorGiftCreditDetail!;
    expect([d.deceasedMarginalNumerator, d.deceasedMarginalDenominator]).toEqual([5 * EOK, 7 * EOK]);
  });
});
