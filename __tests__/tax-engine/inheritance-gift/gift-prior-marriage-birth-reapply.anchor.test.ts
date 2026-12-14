/**
 * Anchor — 증여세 합산 신고 시 앞 회차 §53의2 혼인·출산 공제 재차감 (별지 제10호서식 부표 3 ⑨)
 *
 * 근거: 부표 3 증여재산공제액 ⑯ = ⑨(10년 이내 이미 공제받은 금액) + ⑭(이번 공제받을 금액), 한도 ⑬ = 1억 − (⑨ + …).
 *   본표 ㉙ 혼인 = ⑯ · ㉚ 출산 = ⑰ · ㉞ 과세표준 = ㉔ − ㉕ … ㉚ − ….  상증법 §53의2①③ · §55①4호 · 상증령 §46①.
 * 설계: 앞 회차 합산분(③)은 가액 전체가 합산 과세가액에 들어 있으므로 그 회차 공제를 다시 넣어야 과세표준이 이중으로 부풀지 않는다.
 *   게이트 = 이번 증여일 2024.1.1. 이후 + 이번 증여자 직계존속 + 비명의신탁. 이번 혼인·출산 요청 유무와 무관.
 *   합산 항등식 검증: 과세표준 = (이번 + 합산 사전증여) − (관계공제 + 앞 회차 재차감 + 이번 몫).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { computePriorMarriageBirthReapply } from "@/lib/tax-engine/deductions/gift-prior-marriage-birth";
import { roundMarriageBirthDeduction } from "@/lib/calc/prior-gift-lookup-inheritance";
import type {
  FilingFormRow,
  GiftTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = (amount: number) => [{ id: "c", category: "cash" as const, name: "현금", marketValue: amount }];

function prior(over: Partial<PriorGift> & Pick<PriorGift, "giftDate" | "giftAmount">): PriorGift {
  return {
    isHeir: true,
    giftTaxPaid: 0,
    donor: "father",
    giftTaxBase: 0,
    computedTax: 0,
    ...over,
  };
}

function run(over: Partial<GiftTaxInput> & { amount: number }) {
  const { amount, ...rest } = over;
  return calcGiftTax({
    giftDate: "2025-06-01",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: cash(amount),
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
    ...rest,
  });
}

const amt = (rows: FilingFormRow[], n: string) => rows.find((r) => r.number === n)?.amount ?? 0;

/** 별지10 ㉞ 자기정합 — ㉔ − ㉕~㉘ − ㉙ − ㉚ − ㉛ − ㉜ − ㉝ = ㉞ */
function expectBesshi10Consistent(rows: FilingFormRow[]) {
  const deductions = ["㉕", "㉖", "㉗", "㉘", "㉙", "㉚", "㉛", "㉜", "㉝"].reduce((s, n) => s + amt(rows, n), 0);
  expect(Math.max(0, amt(rows, "㉔") - deductions)).toBe(amt(rows, "㉞"));
}

describe("앞 회차 혼인·출산 공제 재차감 — 케이스 매트릭스 (원 단위)", () => {
  it("[C1] 부 2024-03-01 1.5억(혼인 1억) → 2025-06-01 부 1억, 행 칸 1억 · 요청 0 → 과세표준 1억 · 산출 1천만 (현행 2억 · 3천만)", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 100_000_000 })],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.aggregatedGiftValue).toBe(250_000_000);
    expect(r.deductionDetail.relationDeduction).toBe(50_000_000);
    expect(r.deductionDetail.marriageBirthDeduction).toBe(0);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.deductionDetail.priorMarriageBirthCrossDonor).toBe(false);
    expect(r.deductionDetail.totalDeduction).toBe(150_000_000);
    expect(r.taxBase).toBe(100_000_000);
    expect(r.computedTax).toBe(10_000_000);
    // 합산 항등식: 2.5억 − (관계 5천만 + 앞 회차 1억 + 이번 0)
    expect(r.aggregatedGiftValue - 50_000_000 - 100_000_000 - 0).toBe(r.taxBase);
    // breakdown — 부표 3 ⑨ 행 + 합계 행
    const labels = r.deductionDetail.breakdown.map((s) => s.label);
    expect(labels).toContain("앞 회차 혼인·출산 공제 다시 빼기 (부표 3 ⑨)");
    expect(labels).toContain("혼인·출산 공제 합계 (앞 회차 + 이번)");
    // 별지10 ㉙ = 앞 회차 1억 · ㉚ = 0 · ㉞ 자기정합
    expect(amt(r.besshi10Rows, "㉙")).toBe(100_000_000);
    expect(amt(r.besshi10Rows, "㉚")).toBe(0);
    expect(r.besshi10Rows.find((x) => x.number === "㉙")?.formula).toContain("앞 회차 몫은 혼인·출산 구분 입력이 없어 혼인 칸에 싣음");
    expect(amt(r.besshi10Rows, "㉞")).toBe(100_000_000);
    expectBesshi10Consistent(r.besshi10Rows);
  });

  it("[C2] C1에서 행 칸 0 → 재차감 없음 · 과세표준 2억 · 산출 3천만 (echo 생략)", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 0 })],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.taxBase).toBe(200_000_000);
    expect(r.computedTax).toBe(30_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
    expect(r.deductionDetail.priorMarriageBirthCrossDonor).toBeUndefined();
  });

  it("[C4] 1회차 미성년(§53 2천 + 출산 1억) 1.4억 → 이번 성년 1천만, 행 칸 1억 · 미공제분 유지 → 과세표준 2천만 · 산출 200만", () => {
    const r = run({
      amount: 10_000_000,
      priorGiftsWithin10Years: [
        prior({
          giftDate: "2024-03-01",
          giftAmount: 140_000_000,
          giftTaxBase: 20_000_000,
          computedTax: 2_000_000,
          doneeWasMinorAtGift: true,
          roundMarriageBirthDeduction: 100_000_000,
        }),
      ],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.priorUndeductedAmount).toBe(120_000_000); // 당시 미공제분 N — 재차감이 줄이지 않는다
    expect(r.deductionDetail.relationDeduction).toBe(30_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.taxBase).toBe(20_000_000);
    expect(r.computedTax).toBe(2_000_000);
  });

  // 2026-12-15 반박 검토 반례 — 당시 미성년 표지(doneeWasMinorAtGift)는 증여세 화면에 칸이 없다.
  //   ⑤(3천만)는 출산 1억까지 뺀 값이라 N 하한을 ⑤만으로 잡으면 N = 1억 → 관계공제 5천만 + R 1억 이중 공제(과세표준 1천만).
  //   하한 = ⑤ + R = 1.3억 → 관계공제 3천만(성년 5천 − 당시 2천) → 과세표준 3천만.
  it("[P1] 1회차 당시 미성년(표지 없음) 1.5억 ⑤ 3천만 · 칸 1억 → 이번 성년 1천만 → 과세표준 3천만 · 산출 300만", () => {
    const r = run({
      amount: 10_000_000,
      priorGiftsWithin10Years: [
        prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, giftTaxBase: 30_000_000, computedTax: 3_000_000, roundMarriageBirthDeduction: 100_000_000 }),
      ],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.aggregatedGiftValue).toBe(160_000_000);
    expect(r.deductionDetail.relationDeduction).toBe(30_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.taxBase).toBe(30_000_000);
    expect(r.computedTax).toBe(3_000_000);
    // 합산 항등식: 직전 ⑤ 3천만 + 이번 1천만 − 이번 추가 §53 1천만 = 3천만
    expect(30_000_000 + 10_000_000 - 10_000_000).toBe(r.taxBase);
  });

  it("[C6] 모 2024-03-01 1.5억(혼인 1억) → 이번 증여자 부 1억 — 부·모는 같은 합산 그룹 → 재차감 1억 + crossDonor", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, donor: "mother", roundMarriageBirthDeduction: 100_000_000 })],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.taxBase).toBe(100_000_000);
    expect(r.computedTax).toBe(10_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.deductionDetail.priorMarriageBirthCrossDonor).toBe(true);
  });

  it("[C7] 부 2024-03-01 1억(혼인 5천) → 이번 부 1억 + 혼인 5천 요청(누계 5천) → 과세표준 5천만 · 산출 500만 · ㉙ = 1억", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 100_000_000, roundMarriageBirthDeduction: 50_000_000 })],
      deductionInput: {
        donorRelation: "lineal_ascendant_adult",
        marriageExemption: 50_000_000,
        priorUsedMarriageBirthDeduction: 50_000_000,
      },
    });
    expect(r.deductionDetail.relationDeduction).toBe(50_000_000);
    expect(r.deductionDetail.marriageBirthDeduction).toBe(50_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(50_000_000);
    expect(r.deductionDetail.totalDeduction).toBe(150_000_000);
    expect(r.taxBase).toBe(50_000_000);
    expect(r.computedTax).toBe(5_000_000);
    expect(amt(r.besshi10Rows, "㉖")).toBe(50_000_000);
    expect(amt(r.besshi10Rows, "㉙")).toBe(100_000_000);
    expect(amt(r.besshi10Rows, "㉚")).toBe(0);
    expectBesshi10Consistent(r.besshi10Rows);
    // 이번 회차 라벨 교체 + 합계 행
    const labels = r.deductionDetail.breakdown.map((s) => s.label);
    expect(labels).toContain("이번 회차 혼인·출산 공제");
    expect(labels).not.toContain("혼인·출산 공제 합계 (최대 1억, 직계존속 한정)");
  });

  it("[C10] 2023-06-01 부 1.5억(과세표준 1억) + 이번 2025-06-01 부 1억 → 혼인 공제 없던 시기 — 재차감 없음 · 과세표준 2억 · 산출 3천만", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2023-06-01", giftAmount: 150_000_000, giftTaxBase: 100_000_000, computedTax: 10_000_000 })],
    });
    expect(r.taxBase).toBe(200_000_000);
    expect(r.computedTax).toBe(30_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
  });

  it("[C11] 다른 그룹(조부 2024-03-01 혼인 1억) — 합산 대상이 아니라 재차감 0 · 이번 1억만 과세표준 5천만", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, donor: "grandparent", roundMarriageBirthDeduction: 100_000_000 })],
    });
    expect(r.aggregatedGiftValue).toBe(100_000_000); // 합산 사전증여 없음
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
    expect(r.taxBase).toBe(50_000_000);
    expect(r.computedTax).toBe(5_000_000);
  });

  it("[M5b] 이번 2034-03-02 — 2024-03-01 회차는 10년 밖 · 재차감 0 · 누계 1억이라 이번 혼인 요청도 잔여 0 → 과세표준 5천만", () => {
    const r = run({
      giftDate: "2034-03-02",
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 100_000_000 })],
      deductionInput: {
        donorRelation: "lineal_ascendant_adult",
        marriageExemption: 100_000_000,
        priorUsedMarriageBirthDeduction: 100_000_000,
      },
    });
    expect(r.aggregatedGiftValue).toBe(100_000_000); // 합산 사전증여 없음
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
    expect(r.deductionDetail.marriageBirthDeduction).toBe(0);
    expect(r.taxBase).toBe(50_000_000);
    expect(r.computedTax).toBe(5_000_000);
  });

  it("[M7a] 3회차 체인: 1차 2024-03-01 1.5억(칸 7천만) · 2차 2024-09-01 1억(칸 3천만 = 그 회차 실제 몫) · 3차 2025-06-01 1억 요청 0 · 누계 1억 → 과세표준 2억 · 산출 3천만", () => {
    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: [
        prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, giftTaxBase: 30_000_000, computedTax: 3_000_000, giftTaxPaid: 3_000_000, roundMarriageBirthDeduction: 70_000_000 }),
        prior({ giftDate: "2024-09-01", giftAmount: 100_000_000, giftTaxBase: 100_000_000, computedTax: 10_000_000, giftTaxPaid: 10_000_000, roundMarriageBirthDeduction: 30_000_000 }),
      ],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    expect(r.aggregatedGiftValue).toBe(350_000_000);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.deductionDetail.relationDeduction).toBe(50_000_000);
    expect(r.taxBase).toBe(200_000_000);
    expect(r.computedTax).toBe(30_000_000);
  });

  it("[R 상한] 행 칸 7천만 + 7천만 = 1.4억 → 재차감은 합계 1억 상한 · 행 칸 2억도 행당 1억 상한", () => {
    const rows = [
      prior({ giftDate: "2024-09-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 70_000_000 }),
      prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 70_000_000 }),
    ];
    expect(computePriorMarriageBirthReapply(rows, "father").amount).toBe(100_000_000);
    expect(
      computePriorMarriageBirthReapply([prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 200_000_000 })], "father").amount,
    ).toBe(100_000_000);

    const r = run({
      amount: 100_000_000,
      priorGiftsWithin10Years: rows,
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
    });
    // V 4억 − (관계 5천만 + R 1억) = 2.5억 → 2.5억 × 20% − 1천만 = 4천만 (상한 없으면 R 1.4억 → 2.1억 · 3천2백만)
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.taxBase).toBe(250_000_000);
    expect(r.computedTax).toBe(40_000_000);
  });

  it("[반례 R1] 1차 부 1억(혼인 5천) → 2차 부 1천만 + 출산 5천 요청: ⑭ 5천만이나 합계가 가액 1.1억으로 잘려 이번 실제 몫 1천만 · 이력 자동값 1천만 · ㉙+㉚ 6천만", () => {
    const r = run({
      amount: 10_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 100_000_000, roundMarriageBirthDeduction: 50_000_000 })],
      deductionInput: {
        donorRelation: "lineal_ascendant_adult",
        birthExemption: 50_000_000,
        priorUsedMarriageBirthDeduction: 50_000_000,
      },
    });
    const d = r.deductionDetail;
    expect(d.relationDeduction).toBe(50_000_000);
    expect(d.marriageBirthDeduction).toBe(50_000_000);
    expect(d.priorMarriageBirthReapplied).toBe(50_000_000);
    expect(d.totalDeduction).toBe(110_000_000);
    expect(r.taxBase).toBe(0);
    // 이력 자동값 = Min(⑭, 합계 − 관계 − 재차감) = Min(5천만, 1.1억 − 5천만 − 5천만) = 1천만
    expect(roundMarriageBirthDeduction({ deductionDetail: d })).toBe(10_000_000);
    // 재차감 echo가 없는 옛 결과는 R = 0 — 종전 공식(Min(5천만, 1.1억 − 5천만) = 5천만)
    const { priorMarriageBirthReapplied: _omit, ...oldDetail } = d;
    void _omit;
    expect(roundMarriageBirthDeduction({ deductionDetail: oldDetail })).toBe(50_000_000);
    // 별지10 — 앞 회차 5천만 + 이번 출산 1천만 = 6천만, ㉞ 자기정합
    expect(amt(r.besshi10Rows, "㉙")).toBe(50_000_000);
    expect(amt(r.besshi10Rows, "㉚")).toBe(10_000_000);
    expect(amt(r.besshi10Rows, "㉙") + amt(r.besshi10Rows, "㉚")).toBe(60_000_000);
    expectBesshi10Consistent(r.besshi10Rows);
  });
});

describe("앞 회차 혼인·출산 공제 재차감 — 게이트·불변", () => {
  it("특례(조특법) 행은 R에서 제외", () => {
    const r = computePriorMarriageBirthReapply(
      [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 100_000_000, specialTreatmentType: "startup" })],
      "father",
    );
    expect(r.amount).toBe(0);
    expect(r.rows).toEqual([]);
  });

  it("직계존속이 아닌 이번 증여자(배우자)는 재차감하지 않는다", () => {
    const r = run({
      donorRelation: "spouse",
      donor: "spouse",
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, donor: "spouse", roundMarriageBirthDeduction: 100_000_000 })],
      deductionInput: { donorRelation: "spouse" },
    });
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
    expect(r.taxBase).toBe(0); // 2.5억 − 배우자 6억 — 값 변화 없음
  });

  it("§53의2 시행 전 증여일(2023-06-01)은 재차감하지 않는다", () => {
    const r = run({
      giftDate: "2023-06-01",
      amount: 100_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2022-03-01", giftAmount: 150_000_000, giftTaxBase: 100_000_000, roundMarriageBirthDeduction: 100_000_000 })],
    });
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
  });

  it("명의신탁 일반 스트림(2018-06-01) — 증여재산공제 없음, 재차감 echo도 없음", () => {
    const r = run({
      giftDate: "2018-06-01",
      amount: 100_000_000,
      giftItems: [{ id: "n", category: "cash", name: "명의신탁", marketValue: 100_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" }],
      priorGiftsWithin10Years: [prior({ giftDate: "2017-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 100_000_000 })],
    });
    expect(r.deductionDetail.totalDeduction).toBe(0);
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBeUndefined();
  });

  it("[2-스트림 일반 스트림] 창업자금 특례 60억(한도 50억) — 초과 10억 일반 스트림 + 앞 회차 1.5억(칸 1억): 재차감 1억 → 일반 과세표준 10억 · 산출 2.4억 · 신고공제 3% 후 232,800,000", () => {
    const r = run({
      amount: 6_000_000_000,
      priorGiftsWithin10Years: [prior({ giftDate: "2024-03-01", giftAmount: 150_000_000, roundMarriageBirthDeduction: 100_000_000 })],
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedMarriageBirthDeduction: 100_000_000 },
      creditInput: {
        isFiledOnTime: true,
        specialTreatment: "startup",
        specialTreatmentDoneeAge: 30,
        specialTreatmentDonorAge: 65,
        startupInvestmentCompleted: true,
        startupNewHiresAtLeast10: false,
      },
    });
    expect(r.deductionDetail.priorMarriageBirthReapplied).toBe(100_000_000);
    expect(r.deductionDetail.relationDeduction).toBe(50_000_000);
    expect(r.ordinaryStreamTax).toBe(232_800_000);
  });
});
