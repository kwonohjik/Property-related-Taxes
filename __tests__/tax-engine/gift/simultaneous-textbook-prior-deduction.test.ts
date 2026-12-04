/**
 * 동시증여 §53 공제 — 교재 규칙 anchor (상증령 §46①1호·2호, 2026-12-01 H-1 번복)
 *
 * 교재 문제(해답 확정): 거주자 갑. 모친·조모 동시증여(2026.3.1.).
 *   모친: 현금 50M, 합산 사전증여 = 부친 2025.6.1. 15M, 부 외(조부) 기공제 10M
 *   조모: 25M,       합산 사전증여 = 조부 2024.7.1. 10M, 부 외(부친) 기공제 15M
 *
 * 규칙: 공제_i = D_i + floor(R × V_i / ΣV), V_i = 합산 후 과세가액,
 *       D_i = 합산되는 사전증여 때 받은 공제(= min(P_i, 한도 − U_i)),
 *       R   = 한도 − U_i − D_i, 캡 ≤ V_i.
 * 교재 해답: 모친 공제 31,250,000 / 과표 33,750,000 / 산출 3,375,000
 *            조모 공제 18,750,000 / 과표 16,250,000 / 산출 2,112,500 (= 16,250,000 × 10% × 1.3)
 */
import { describe, it, expect } from "vitest";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftDeductions, calcRelationDeduction } from "@/lib/tax-engine/deductions/gift-deductions";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = (id: string, v: number) => ({ id, category: "cash", name: "현금", marketValue: v }) as const;

/** 모친 건 — 부친 사전증여 15M 합산, 조부분 공제 10M은 U로 입력 */
const mother: GiftTaxInput = {
  giftDate: "2026-03-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "mother",
  giftItems: [cash("m", 50_000_000)],
  priorGiftsWithin10Years: [
    { giftDate: "2025-06-01", giftAmount: 15_000_000, donor: "father", giftTaxPaid: 0, isHeir: false },
  ],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 10_000_000 },
  creditInput: { isFiledOnTime: false },
};

/** 조모 건 — 조부 사전증여 10M 합산, 부친분 공제 15M은 U로 입력 */
const grandmother: GiftTaxInput = {
  giftDate: "2026-03-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "grandparent",
  giftItems: [cash("g", 25_000_000)],
  priorGiftsWithin10Years: [
    { giftDate: "2024-07-01", giftAmount: 10_000_000, donor: "grandparent", giftTaxPaid: 0, isHeir: false },
  ],
  isGenerationSkip: true,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 15_000_000 },
  creditInput: { isFiledOnTime: false },
};

describe("교재 동시증여 — 엔진 직접 경로", () => {
  it("모친 공제 31,250,000 · 과표 33,750,000 · 산출 3,375,000", () => {
    const [m] = calcSimultaneousGifts([mother, grandmother]);
    expect(m.aggregatedGiftValue).toBe(65_000_000);
    expect(m.totalDeduction).toBe(31_250_000);
    expect(m.taxBase).toBe(33_750_000);
    expect(m.computedTax).toBe(3_375_000);
  });

  it("조모 공제 18,750,000 · 과표 16,250,000 · 결정 2,112,500 (할증 포함)", () => {
    const [, g] = calcSimultaneousGifts([mother, grandmother]);
    expect(g.aggregatedGiftValue).toBe(35_000_000);
    expect(g.totalDeduction).toBe(18_750_000);
    expect(g.taxBase).toBe(16_250_000);
    expect(g.computedTax).toBe(1_625_000);
    expect(g.generationSkipSurcharge).toBe(487_500);
    expect(g.computedTax + g.generationSkipSurcharge).toBe(2_112_500);
  });

  it("건 순서를 바꿔도 같은 값", () => {
    const [g, m] = calcSimultaneousGifts([grandmother, mother]);
    expect(m.totalDeduction).toBe(31_250_000);
    expect(g.totalDeduction).toBe(18_750_000);
  });
});

describe("교재 동시증여 — 화면 경로 (buildSimultaneousGiftInputs → 엔진)", () => {
  const baseForm: FormState = {
    ...INITIAL_FORM,
    giftDate: "2026-03-01",
    donor: "mother",
    filingStatus: "none" as FormState["filingStatus"],
    giftItems: [cash("m", 50_000_000)] as unknown as FormState["giftItems"],
    priorGifts: [
      { giftDate: "2025-06-01", giftAmount: 15_000_000, donor: "father", giftTaxPaid: 0, isHeir: false },
    ] as FormState["priorGifts"],
    priorUsedDeduction: "10,000,000",
    simultaneousGiftForms: [
      {
        ...INITIAL_FORM,
        giftDate: "2026-03-01",
        donor: "grandparent",
        filingStatus: "none" as FormState["filingStatus"],
        giftItems: [cash("g", 25_000_000)] as unknown as FormState["giftItems"],
        priorGifts: [
          { giftDate: "2024-07-01", giftAmount: 10_000_000, donor: "grandparent", giftTaxPaid: 0, isHeir: false },
        ] as FormState["priorGifts"],
        priorUsedDeduction: "15,000,000",
        simultaneousGiftForms: undefined,
      } as never,
    ],
  };

  it("모친 33,750,000/3,375,000 · 조모 16,250,000/2,112,500", () => {
    const inputs = buildSimultaneousGiftInputs(baseForm);
    expect(inputs).toHaveLength(2);
    const [m, g] = calcSimultaneousGifts(inputs);
    expect(m.taxBase).toBe(33_750_000);
    expect(m.computedTax + m.generationSkipSurcharge).toBe(3_375_000);
    expect(g.taxBase).toBe(16_250_000);
    expect(g.computedTax + g.generationSkipSurcharge).toBe(2_112_500);
  });
});

describe("단건 경로 불변 (교재 입력 · probe 실측값)", () => {
  const single = (over: Partial<GiftTaxInput["deductionInput"]>, g: GiftTaxInput = mother) =>
    calcGiftTax({ ...g, deductionInput: { ...g.deductionInput, ...over } });

  it("모친 단건(부친 15M 합산, U=0) 공제 50,000,000 · 과표 15,000,000", () => {
    const r = single({ priorUsedDeduction: undefined });
    expect(r.aggregatedGiftValue).toBe(65_000_000);
    expect(r.totalDeduction).toBe(50_000_000);
    expect(r.taxBase).toBe(15_000_000);
  });
  it("모친 단건 U=10M → 공제 40,000,000", () => {
    expect(single({}).totalDeduction).toBe(40_000_000);
  });
});

describe("calcGiftDeductions 직접 — 경계 매트릭스 (한도 50M)", () => {
  const input = (U: number, peerV: number) => ({
    donorRelation: "lineal_ascendant_adult" as const,
    priorUsedDeduction: U,
    simultaneousGifts: [{ donorRelation: "lineal_ascendant_adult" as const, taxableValue: peerV }],
  });

  it("[M1] 사전증여 없는 동시증여 50M+25M = 33,333,333 (불변)", () => {
    expect(calcGiftDeductions(input(0, 25_000_000), 50_000_000, "2024-06-01", 50_000_000).relationDeduction).toBe(33_333_333);
  });
  it("[M2] A(50M, P 15M, U 0) + 피어 V 25M(P 0, U 15M): A 40,277,777", () => {
    // V_A=65M, D=15M, R=35M, 분모 90M → 15M + floor(35M×65/90)=25,277,777
    expect(calcGiftDeductions(input(0, 25_000_000), 65_000_000, "2024-06-01", 50_000_000).relationDeduction).toBe(40_277_777);
  });
  it("[M2 상대] B(25M, P 0, U 15M) + 피어 V 65M: B 9,722,222", () => {
    // D=0, R=35M, 분모 90M → floor(35M×25/90)
    expect(calcGiftDeductions(input(15_000_000, 65_000_000), 25_000_000, "2024-06-01", 25_000_000).relationDeduction).toBe(9_722_222);
  });
  it("[M6] 캡: A(5M, P 10M, U 0) V=15M → min(15M, …) = 15,000,000", () => {
    expect(calcGiftDeductions(input(0, 60_000_000), 15_000_000, "2024-06-01", 5_000_000).relationDeduction).toBe(15_000_000);
  });
  it("[M7] 한도 소진 U=40M, P=15M → D=10M, R=0 → 10,000,000", () => {
    expect(calcGiftDeductions(input(40_000_000, 25_000_000), 65_000_000, "2024-06-01", 50_000_000).relationDeduction).toBe(10_000_000);
  });
  it("[M8] P가 한도 초과(60M) → D=50M, R=0 → 50,000,000", () => {
    expect(calcGiftDeductions(input(0, 25_000_000), 110_000_000, "2024-06-01", 50_000_000).relationDeduction).toBe(50_000_000);
  });
  it("[C9-fix] gross 300M · currentNet 100M · 피어 V 100M · U=0 → D=50M · 50,000,000", () => {
    expect(calcGiftDeductions(input(0, 100_000_000), 300_000_000, "2024-06-01", 100_000_000).relationDeduction).toBe(50_000_000);
  });
});

describe("미성년 한도 20M · R 불일치 경고", () => {
  const minor = (U: number, peerV: number) => ({
    donorRelation: "lineal_ascendant_minor" as const,
    priorUsedDeduction: U,
    simultaneousGifts: [{ donorRelation: "lineal_ascendant_minor" as const, taxableValue: peerV }],
  });

  it("[M5] A(30M, P 10M, U 0) + B(30M, P 0, U 10M): A 15,714,285 / B 4,285,714", () => {
    // 한도 20M · D_A=10M · R=10M · 분모 70M
    expect(calcGiftDeductions(minor(0, 30_000_000), 40_000_000, "2024-06-01", 30_000_000).relationDeduction).toBe(15_714_285);
    expect(calcGiftDeductions(minor(10_000_000, 40_000_000), 30_000_000, "2024-06-01", 30_000_000).relationDeduction).toBe(4_285_714);
  });

  it("교재 입력은 R이 일치해 경고가 없다", () => {
    const results = calcSimultaneousGifts([mother, grandmother]);
    for (const r of results) expect(r.warnings.some((w) => w.includes("10년 내 기사용 증여재산공제 합계"))).toBe(false);
  });

  it("[M2′] 조모 건의 U(부친분 15M)를 빠뜨리면 R 불일치 경고만 — 값은 보정하지 않는다", () => {
    const noU: GiftTaxInput = { ...grandmother, deductionInput: { donorRelation: "lineal_ascendant_adult" } };
    const [m, g] = calcSimultaneousGifts([mother, noU]);
    // 모친: D=15M, R=25M → 15M + floor(25M×65/100) = 31,250,000 (U 불일치여도 입력값 그대로)
    expect(m.totalDeduction).toBe(31_250_000);
    // 조모: D=10M, R=40M → 10M + floor(40M×35/100) = 24,000,000 (조용히 보정하지 않는다)
    expect(g.totalDeduction).toBe(24_000_000);
    for (const r of [m, g]) expect(r.warnings.some((w) => w.includes("10년 내 기사용 증여재산공제 합계"))).toBe(true);
  });
});

describe("breakdown 행 합 = 증여재산공제 적용액 (캡 행)", () => {
  const input = (U: number, peerV: number) => ({
    donorRelation: "lineal_ascendant_adult" as const,
    priorUsedDeduction: U,
    simultaneousGifts: [{ donorRelation: "lineal_ascendant_adult" as const, taxableValue: peerV }],
  });
  const rowSum = (rows: { label: string; amount: number }[]) =>
    rows
      .filter((x) => ["합산 사전증여 때 받은 공제 (순차 공제)", "동시증여 안분", "과세가액 한도 적용"].includes(x.label))
      .reduce((s, x) => s + x.amount, 0);

  it("[캡 걸림] V=15M, D=10M, 안분 8M → 캡 행 −3,000,000 · 행 합 = 적용액 15,000,000", () => {
    const { relationDeduction, breakdown } = calcRelationDeduction(input(0, 60_000_000), 15_000_000, "2024-06-01", 5_000_000);
    expect(relationDeduction).toBe(15_000_000);
    expect(breakdown.find((x) => x.label === "과세가액 한도 적용")?.amount).toBe(-3_000_000);
    expect(rowSum(breakdown)).toBe(relationDeduction);
  });
  it("[캡 안 걸림] 캡 행 없음 · 행 합 = 적용액 (교재 모친 31,250,000)", () => {
    const { relationDeduction, breakdown } = calcRelationDeduction(input(10_000_000, 35_000_000), 65_000_000, "2024-06-01", 50_000_000);
    expect(relationDeduction).toBe(31_250_000);
    expect(breakdown.some((x) => x.label === "과세가액 한도 적용")).toBe(false);
    expect(rowSum(breakdown)).toBe(relationDeduction);
  });
  it("[재배분 입력 없는 피어] 피어에 금번 순 과세가액·U가 없으면 재배분 없이 1차 안분만 — 조모 7,500,000", () => {
    // 캡 초과분 재배분은 피어의 D_j·R_j를 도출할 입력이 있어야 한다(오케스트레이터가 주입). 없으면 종전 동작.
    // 재배분 있는 경로 anchor: simultaneous-cap-redistribute.test.ts
    expect(calcRelationDeduction(input(0, 10_000_000), 30_000_000, "2024-06-01", 10_000_000).relationDeduction).toBe(30_000_000);
    expect(calcRelationDeduction(input(20_000_000, 30_000_000), 10_000_000, "2024-06-01", 10_000_000).relationDeduction).toBe(7_500_000);
  });
});
