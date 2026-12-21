/**
 * 가업승계 특례(조특법 §30의6) — 증여일 구간이 다른 종전 특례분 합산 시 회차별 세율 anchor
 *
 * 근거:
 *   법률 제19199호 부칙 §35① — 2022.12.31. 이전 증여의 가업승계 과세특례는 종전 규정(문턱 30억·공제 5억)
 *   법률 제19936호 부칙 §38① — 2023.12.31. 이전 증여의 세율은 종전 규정(문턱 60억)
 *   사전-2024-법규재산-0526 질의1(2024.8.30.): 1차(2021) 과세표준은 30억까지 10%, 2차(2024)는 120억 − 30억 = 90억까지 10%
 *     (2026-12-21 KoreanLaw MCP nts 원문 실독)
 * 공제: 합산 과세가액에서 이번 증여일 구간 공제(2024 10억) — 회신은 공제를 다루지 않는다(엔진 종전 동작 유지).
 *
 * 수정 전(origin/master d0d0cd323) 실측: A 0원(합산 65억 × 10% − 7억 → 0) · C 400,000,000 · D 150,000,000.
 * 기납부 공제는 상증법 §58② 한도 안(사용자 결정 2026-12-21 — gift-special-prior-credit.ts): 공제 = min(낸 세액,
 *   floor(산출세액 × 종전 특례분 과세표준 ÷ 과세표준)). 한도 전(PR #4551) 값: A 150,000,000 · E 500,000,000 · F 200,000,000.
 */
import { describe, expect, it } from "vitest";

import { calcSpecialTreatmentStream } from "@/lib/tax-engine/gift-special-stream";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { familyBusinessCrossEra } from "@/lib/tax-engine/gift-family-business-cross-era-tax";
import { specialPriorGiftTaxAt } from "@/lib/calc/prior-gift-auto-tax";
import { isSpecialPriorGiftAutoValue } from "@/lib/calc/prior-gift-auto-tax-special";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax-special";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { specialStreamFormulaLabel } from "@/lib/calc/special-treatment-era-rule";
import { giftPriorSpecialLimitIssue } from "@/lib/calc/special-treatment-era-rule";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { GiftTaxCreditInput, GiftTaxInput, EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;

const FB: GiftTaxCreditInput = {
  isFiledOnTime: true,
  specialTreatment: "family_business",
  specialTreatmentDoneeAge: 40,
  specialTreatmentDonorAge: 70,
  familyBusinessYears: 30,
};

const prior = (giftDate: string, giftAmount: number, paid: number): PriorGift =>
  ({
    giftDate, isHeir: false, donor: "father", giftAmount, giftTaxPaid: paid,
    specialTreatmentType: "family_business", priorSpecialTaxPaid: paid,
  }) as PriorGift;

const stream = (current: number, priors: PriorGift[], giftDate: string) =>
  calcSpecialTreatmentStream(current, priors, FB, giftDate, "recorded", [], { ageRequirementRecorded: true });

describe("가업승계 연도 걸친 합산 — 회차별 증여일 구간 세율", () => {
  it("A 회신 구조 예시(금액 가상): 2021 55억(납부 7억) + 2024 20억 → 196,153,847 (수정 전 0)", () => {
    // 합산 75억 − 10억 = 65억. 1차 몫 55억 − 5억 = 50억: 30억 × 10% + 20억 × 20% = 7억.
    // 2차 몫 15억: 10% 문턱 남은 몫 120억 − 30억 = 90억 → 15억 × 10% = 1.5억. 산출 8.5억
    // §58② 한도 = 8.5억 × 50억 ÷ 65억 = 653,846,153 < 낸 세액 7억 → 8.5억 − 653,846,153 = 196,153,847
    const r = stream(20 * EOK, [prior("2021-06-01", 55 * EOK, 7 * EOK)], "2024-06-01");
    expect(r.taxBase).toBe(65 * EOK);
    expect(r.grossSpecialTax).toBe(850_000_000);
    expect(r.priorSpecialAddedTaxBase).toBe(50 * EOK);
    expect(r.priorSpecialTaxCreditLimit).toBe(653_846_153);
    expect(r.priorSpecialTaxCredit).toBe(653_846_153);
    expect(r.priorSpecialTaxPaid).toBe(7 * EOK);
    expect(r.finalTax).toBe(196_153_847);
    expect(r.ratePortions?.length).toBe(2);
  });

  it("B 같은 구간(2024 → 2024)은 종전과 같다: 55억(4.5억) + 20억 → 200,000,000", () => {
    const r = stream(20 * EOK, [prior("2024-03-01", 55 * EOK, 450_000_000)], "2024-06-01");
    expect(r.grossSpecialTax).toBe(650_000_000);
    expect(r.finalTax).toBe(200_000_000);
    expect(r.ratePortions).toBeUndefined();
  });

  it("C 같은 구간(2021 → 2021)은 종전과 같다: 55억(7억) + 20억 → 400,000,000", () => {
    const r = stream(20 * EOK, [prior("2021-06-01", 55 * EOK, 7 * EOK)], "2021-12-01");
    expect(r.finalTax).toBe(400_000_000);
    expect(r.ratePortions).toBeUndefined();
  });

  it("D 1차 몫이 종전 문턱 이하면 결과가 같다: 2021 30억(2.5억) + 2024 20억 → 150,000,000", () => {
    // 합산 50억 − 10억 = 40억. 1차 몫 30억 − 5억 = 25억 × 10% = 2.5억 · 2차 몫 15억, 10% 남은 몫 95억 → 1.5억
    const r = stream(20 * EOK, [prior("2021-06-01", 30 * EOK, 250_000_000)], "2024-06-01");
    expect(r.grossSpecialTax).toBe(400_000_000);
    expect(r.finalTax).toBe(150_000_000);
  });

  it("E 2023 → 2024 (부칙 §38①): 2023 100억(12억) + 2024 50억 → 607,142,858 (합산 한 번 계산이면 400,000,000)", () => {
    // 1차 몫 100억 − 10억 = 90억: 60억 × 10% + 30억 × 20% = 12억 · 2차 몫 140억 − 90억 = 50억, 10% 남은 몫 120억 − 60억 = 60억 → 5억
    // §58② 한도 = 17억 × 90억 ÷ 140억 = 1,092,857,142 < 12억 → 17억 − 1,092,857,142
    const r = stream(50 * EOK, [prior("2023-06-01", 100 * EOK, 12 * EOK)], "2024-06-01");
    expect(r.taxBase).toBe(140 * EOK);
    expect(r.grossSpecialTax).toBe(17 * EOK);
    expect(r.priorSpecialTaxCreditLimit).toBe(1_092_857_142);
    expect(r.finalTax).toBe(607_142_858);
  });

  it("F 세 회차 2021 40억 · 2023 30억 · 2024 20억 → 212,500,000", () => {
    // 2021 몫 35억: 30억 × 10% + 5억 × 20% = 4억 (10% 사용 30억)
    // 2023 누적 70억 − 10억 = 60억 → 몫 25억, 문턱 60억 − 30억 = 30억 남음 → 2.5억
    // 2024 합산 90억 − 10억 = 80억 → 몫 20억, 문턱 120억 − 55억 = 65억 남음 → 2억
    // §58② 한도 = 8.5억 × 종전 과세표준(70억 − 가장 최근 2023 구간 공제 10억 = 60억) ÷ 80억 = 637,500,000 < 낸 세액 6.5억
    const r = stream(
      20 * EOK,
      [prior("2023-06-01", 30 * EOK, 250_000_000), prior("2021-06-01", 40 * EOK, 4 * EOK)],
      "2024-06-01",
    );
    expect(r.grossSpecialTax).toBe(850_000_000);
    expect(r.priorSpecialAddedTaxBase).toBe(60 * EOK);
    expect(r.priorSpecialTaxCredit).toBe(637_500_000);
    expect(r.finalTax).toBe(212_500_000);
  });

  it("G 2014 이전 단일 10% 종전분은 결과가 같다: 2012 30억(2.5억) + 2016 20억 → 250,000,000", () => {
    // 합산 50억 − 5억 = 45억: 한 번 계산 30억 × 10% + 15억 × 20% = 6억 − 2.5억 = 3.5억 → 한도 100억 안
    // 회차별: 2012 몫 25억 × 10% = 2.5억(10% 사용 25억) · 2016 몫 20억, 30억 − 25억 = 5억 × 10% + 15억 × 20% = 3.5억
    const r = stream(20 * EOK, [prior("2012-06-01", 30 * EOK, 250_000_000)], "2016-06-01");
    expect(r.grossSpecialTax).toBe(600_000_000);
    expect(r.finalTax).toBe(350_000_000);
  });

  it("창업자금은 전 구간 단일 10% — 2016 20억(1.5억) + 2024 20억 → (40억 − 5억) × 10% − 1.5억 = 200,000,000", () => {
    const r = calcSpecialTreatmentStream(
      20 * EOK,
      [{ ...prior("2016-06-01", 20 * EOK, 150_000_000), specialTreatmentType: "startup" }],
      { isFiledOnTime: true, specialTreatment: "startup", startupInvestmentCompleted: true, startupNewHiresAtLeast10: true },
      "2024-06-01",
      "recorded",
      [],
      { ageRequirementRecorded: true },
    );
    expect(r.finalTax).toBe(200_000_000);
    expect(r.ratePortions).toBeUndefined();
  });

  it("H 공제가 늘어 누적이 줄면 그 회차 몫은 0 (2022 20억 · 2023 3억 · 2024 20억)", () => {
    // 2022 몫 20억 − 5억 = 15억 × 10% = 1.5억 · 2023 누적 23억 − 10억 = 13억 < 15억 → 몫 0
    // 2024 합산 43억 − 10억 = 33억 → 몫 18억, 10% 남은 몫 120억 − 15억 → 1.8억 · 산출 3.3억
    const r = stream(20 * EOK, [prior("2022-06-01", 20 * EOK, 150_000_000), prior("2023-06-01", 3 * EOK, 0)], "2024-06-01");
    expect(r.ratePortions?.map((x) => x.taxBase)).toEqual([15 * EOK, 0, 18 * EOK]);
    expect(r.grossSpecialTax).toBe(330_000_000);
  });

  it("I 이번 몫이 0이면 합산 과세표준에서 자른다 (2021 55억 + 2024 3억 — 공제 5억 늘어 몫 음수 방지)", () => {
    // 합산 58억 − 10억 = 48억 < 2021 몫 50억 → 2021 몫 48억(30억 × 10% + 18억 × 20% = 6.6억) · 이번 몫 0
    const r = stream(3 * EOK, [prior("2021-06-01", 55 * EOK, 7 * EOK)], "2024-06-01");
    expect(r.ratePortions?.map((x) => x.taxBase)).toEqual([48 * EOK, 0]);
    expect(r.grossSpecialTax).toBe(660_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("J 회차 줄 인용(이번 2024) — 2024.1.1. 전 회차는 부칙 §38①(2015~2022는 note에 → §35①), 2014 이전은 §30의6 본문", () => {
    const r = stream(
      20 * EOK,
      [prior("2012-06-01", 10 * EOK, 50_000_000), prior("2021-06-01", 10 * EOK, 0), prior("2023-06-01", 10 * EOK, 0)],
      "2024-06-01",
    );
    const rows = r.breakdown.filter((s) => s.label.includes("과세표준 몫"));
    expect(rows.map((s) => s.lawRef)).toEqual([
      "조특법 §30의6",
      "조특법 법률 제19936호 부칙 §38①",
      "조특법 법률 제19936호 부칙 §38①",
      "조특법 §30의6",
    ]);
    // 2021 회차는 §38①에서 다시 §35①로 — 회신 관련법령이 둘 다 든다
    expect(rows[1].note).toContain("조특법 법률 제19936호 부칙 §38① → 조특법 법률 제19199호 부칙 §35①");
    expect(rows[2].note).not.toContain("§35①");
  });

  it("J2 회차 줄 인용(이번 2023) — 2015~2022 회차는 부칙 §35①", () => {
    const r = stream(20 * EOK, [prior("2021-06-01", 40 * EOK, 4 * EOK)], "2023-06-01");
    const rows = r.breakdown.filter((s) => s.label.includes("과세표준 몫"));
    expect(rows.map((s) => s.lawRef)).toEqual(["조특법 법률 제19199호 부칙 §35①", "조특법 §30의6"]);
  });

  it("K 앞 회차가 10% 문턱을 다 쓰면 줄에 0원 × 10%를 적지 않는다 (2016 35억 · 2021 50억 · 2024 10억)", () => {
    // 2016 몫 30억(10% 문턱 30억 다 씀) · 2021 누적 85억 − 5억 = 80억 → 몫 50억 전부 20%
    const r = stream(10 * EOK, [prior("2016-06-01", 35 * EOK, 3 * EOK), prior("2021-06-01", 50 * EOK, 10 * EOK)], "2024-06-01");
    const row = r.breakdown.find((s) => s.label.includes("종전 특례분(2021-06-01)"));
    expect(row?.label).toContain("(5,000,000,000 × 20%)");
    expect(row?.amount).toBe(10 * EOK);
  });

  it("familyBusinessCrossEra — 세율 구간이 같으면 false, 다르면 true", () => {
    expect(familyBusinessCrossEra([{ giftDate: "2024-03-01", giftAmount: EOK }], "2024-06-01")).toBe(false);
    expect(familyBusinessCrossEra([{ giftDate: "2016-03-01", giftAmount: EOK }], "2021-06-01")).toBe(false);
    expect(familyBusinessCrossEra([{ giftDate: "2021-06-01", giftAmount: EOK }], "2024-06-01")).toBe(true);
  });
});

describe("증여세 사전증여 특례 행 한도 검사 (⑧·⑫ 공용 giftPriorSpecialLimitIssue)", () => {
  it("2020 가업 특례 150억 — 그 증여일 한도 100억을 넘으면 막는다", () => {
    const rows = [prior("2020-06-01", 150 * EOK, 16 * EOK)];
    expect(giftPriorSpecialLimitIssue(rows, 0)).toContain("한도 100억");
  });

  it("2020 100억 · 2021 1억 — 같은 수증자 누적 101억이 둘째 회차에서 막힌다", () => {
    const rows = [prior("2020-06-01", 100 * EOK, 16 * EOK), prior("2021-06-01", EOK, 0)];
    expect(giftPriorSpecialLimitIssue(rows, 0)).toBeNull();
    expect(giftPriorSpecialLimitIssue(rows, 1)).not.toBeNull();
  });

  it("⑧ validateStep(2) ↔ ⑫ — 폼 → buildGiftTaxInput → giftTaxInputSchema 같은 문구로 막는다", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "father",
      giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: EOK } as EstateItem],
      priorGifts: [prior("2020-06-01", 150 * EOK, 16 * EOK)],
    };
    const step = validateStep(2, form);
    expect(step).toContain("사전증여 1:");
    expect(step).toContain("한도 100억");
    const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    const issues = parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    expect(issues).toContainEqual({
      path: "priorGiftsWithin10Years.0.specialTreatmentType",
      message: giftPriorSpecialLimitIssue([prior("2020-06-01", 150 * EOK, 16 * EOK)], 0),
    });
  });

  // 2026-12-21 — 2023.1.1. 이후 가업 행은 그 행 「부모 가업 영위기간」 한도(§30의6① 각 호), 비우면 10년 300억(사용자 결정).
  //   수정 전: 2023 350억 빈칸이 ⑧·⑫ 모두 통과(600억으로만 검사).
  it.each([
    ["빈칸 → 300억 초과로 막는다", undefined, "300억원(영위기간을 비워 10년 기준)"],
    ["영위 20년 → 400억 안이라 통과(⑫가 칸을 지우면 막힌다)", 20, null],
  ] as [string, number | undefined, string | null][])("2023 가업 350억 %s — ⑧ validateStep(2) = ⑫", (_d, y, expected) => {
    const row = { ...prior("2023-06-01", 350 * EOK, 0), ...(y !== undefined ? { familyBusinessYears: y } : {}) } as PriorGift;
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "father",
      giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: EOK } as EstateItem],
      priorGifts: [row],
    };
    const step = validateStep(2, form);
    const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    const issues = parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    if (expected === null) {
      expect(giftPriorSpecialLimitIssue([row], 0)).toBeNull();
      expect(issues.filter((i) => i.path.startsWith("priorGiftsWithin10Years.0"))).toEqual([]);
      expect(step ?? "").not.toContain("사전증여 1:");
      return;
    }
    const msg = giftPriorSpecialLimitIssue([row], 0)!;
    expect(msg).toContain(expected);
    expect(step).toContain(`사전증여 1: ${msg}`);
    expect(issues).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: msg });
  });

  // 2026-12-22 — 2016.1.1. 이후 창업자금 행은 그 행 「10명 이상 신규 고용」 한도(§30의5① 괄호), 꺼져 있으면 낮은 한도.
  //   수정 전: 2023 창업 80억 고용 꺼짐이 ⑧·⑫ 모두 통과(100억으로만 검사).
  it.each([
    ["고용 꺼짐 → 50억 초과로 막는다", undefined, "50억원(10명 이상 신규 고용 표시 없음 기준)"],
    ["10명 이상 신규 고용 → 100억 안이라 통과(⑫가 표시를 지우면 막힌다)", true, null],
  ] as [string, true | undefined, string | null][])("2023 창업 80억 %s — ⑧ validateStep(2) = ⑫", (_d, hires, expected) => {
    const row = {
      ...prior("2023-06-01", 80 * EOK, 0),
      specialTreatmentType: "startup",
      ...(hires ? { startupNewHiresAtLeast10: true } : {}),
    } as PriorGift;
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "father",
      giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: EOK } as EstateItem],
      priorGifts: [row],
    };
    const step = validateStep(2, form);
    const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    const issues = parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    if (expected === null) {
      expect(giftPriorSpecialLimitIssue([row], 0)).toBeNull();
      expect(issues.filter((i) => i.path.startsWith("priorGiftsWithin10Years.0"))).toEqual([]);
      expect(step ?? "").not.toContain("사전증여 1:");
      return;
    }
    const msg = giftPriorSpecialLimitIssue([row], 0)!;
    expect(msg).toContain(expected);
    expect(step).toContain(`사전증여 1: ${msg}`);
    expect(issues).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: msg });
  });

  it("⑫ giftTaxInputSchema도 같은 행을 막는다", () => {
    const parsed = giftTaxInputSchema.safeParse({
      giftDate: "2024-06-01",
      donorRelation: "lineal_ascendant_adult",
      donor: "father",
      giftItems: [{ id: "s", category: "unlisted_stock", name: "가업주식", marketValue: 10 * EOK, corporateTotalAssets: 10 * EOK }],
      priorGiftsWithin10Years: [{ ...prior("2020-06-01", 150 * EOK, 16 * EOK), sameDonorAsCurrent: true }],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
      creditInput: FB,
    });
    const messages = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
    expect(messages.some((m) => m.includes("한도 100억"))).toBe(true);
  });
});

describe("증여세 계산기·결과 ⑦·상속 사전증여 자동값까지 같은 값", () => {
  const input = (): GiftTaxInput =>
    ({
      giftDate: "2024-06-01",
      donorRelation: "lineal_ascendant_adult",
      donor: "father",
      giftItems: [
        { id: "s", category: "unlisted_stock", name: "가업주식", marketValue: 20 * EOK, corporateTotalAssets: 20 * EOK } as EstateItem,
      ],
      priorGiftsWithin10Years: [prior("2021-06-01", 55 * EOK, 7 * EOK)],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
      creditInput: FB,
    }) as GiftTaxInput;

  it("calcGiftTax specialStreamTax = 196,153,847 · echo 회차 몫 세액 7억 + 1.5억 · §58② 한도 echo 4종", () => {
    const r = calcGiftTax(input());
    expect(r.specialStreamTax).toBe(196_153_847);
    expect(r.specialStreamRatePortions?.map((x) => x.tax)).toEqual([7 * EOK, 150_000_000]);
    expect(r.specialStreamPriorTaxPaid).toBe(7 * EOK);
    expect(r.specialStreamPriorTaxCreditLimit).toBe(653_846_153);
    expect(r.specialStreamPriorAddedTaxBase).toBe(50 * EOK);
    expect(r.specialStreamComputedTax).toBe(850_000_000);
    expect(r.specialStreamTaxBase).toBe(65 * EOK);
  });

  it("결과 ⑦ 산식 줄 — 회차별 산출세액 합계로 바뀐다", () => {
    const label = specialStreamFormulaLabel("family_business", "2024-06-01", {
      eligibleValue: 75 * EOK, priorTaxPaid: 7 * EOK, priorEraRates: true,
    });
    expect(label).toContain("회차별 산출세액 합계");
    const plain = specialStreamFormulaLabel("family_business", "2024-06-01", { eligibleValue: 75 * EOK, priorTaxPaid: 7 * EOK });
    expect(plain).not.toContain("회차별");
    const limited = specialStreamFormulaLabel("family_business", "2024-06-01", {
      eligibleValue: 75 * EOK, priorTaxPaid: 7 * EOK, priorCreditLimited: true, priorEraRates: true,
    });
    expect(limited).toContain("종전 특례 기납부세액 공제(§58② 한도 안)");
    expect(plain).not.toContain("§58②");
  });

  it("상속 사전증여 특례 행 자동값: 2024 회차 = 196,153,847 (앞 2021 회차 7억 — §58② 한도 653,846,153까지 공제)", () => {
    const gifts = [
      { giftDate: "2021-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 55 * EOK, giftTaxPaid: 7 * EOK, specialTreatmentType: "family_business" },
      { giftDate: "2024-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 20 * EOK, giftTaxPaid: 0, specialTreatmentType: "family_business" },
    ] as PriorGift[];
    expect(specialPriorGiftTaxAt(gifts, 0)).toBe(7 * EOK);
    expect(specialPriorGiftTaxAt(gifts, 1)).toBe(196_153_847);
  });

  it("옛 저장 자동값 추정 — 지금 값 196,153,847과 §58② 한도 전 값 150,000,000(7억 전액 차감)은 자동값, 1원 다른 값은 아니다", () => {
    const at = (paid: number) =>
      [
        { giftDate: "2021-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 55 * EOK, giftTaxPaid: 7 * EOK, specialTreatmentType: "family_business" },
        { giftDate: "2024-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 20 * EOK, giftTaxPaid: paid, specialTreatmentType: "family_business" },
      ] as PriorGift[];
    expect(isSpecialPriorGiftAutoValue(at(196_153_847), 1)).toBe(true);
    expect(isSpecialPriorGiftAutoValue(at(150_000_000), 1)).toBe(true);
    expect(isSpecialPriorGiftAutoValue(at(150_000_001), 1)).toBe(false);
  });

  it("④ 옛 저장분 — 한도 전 자동값 150,000,000은 목록의 관계없는 행 유무와 상관없이 196,153,847로 바뀐다(리뷰 2026-12-21)", () => {
    const ch1 = [
      { giftDate: "2021-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 55 * EOK, giftTaxPaid: 7 * EOK, specialTreatmentType: "family_business" },
      { giftDate: "2024-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 20 * EOK, giftTaxPaid: 150_000_000, specialTreatmentType: "family_business" },
    ] as PriorGift[];
    // 다른 수증자 ch2 창업자금 행에 예전 일반 산식 값 — 종전에는 이 행이 있어야만 ④가 진입했다
    const other = {
      giftDate: "2020-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "ch2", doneeRelation: "lineal_descendant",
      giftAmount: 10 * EOK, giftTaxPaid: autoComputePriorGiftTax(10 * EOK, "lineal_descendant", "2020-06-01"), specialTreatmentType: "startup",
    } as PriorGift;
    expect(applySpecialPriorGiftTaxMigration(ch1).map((g) => g.giftTaxPaid)).toEqual([7 * EOK, 196_153_847]);
    expect(applySpecialPriorGiftTaxMigration([...ch1, other]).slice(0, 2).map((g) => g.giftTaxPaid)).toEqual([7 * EOK, 196_153_847]);
    // 이미 지금 값이면 같은 배열(동일성)
    const fresh = [ch1[0], { ...ch1[1], giftTaxPaid: 196_153_847 }];
    expect(applySpecialPriorGiftTaxMigration(fresh)).toBe(fresh);
  });
});

describe("§58② 한도 — 걸리지 않는 경우와 경계 (gift-special-prior-credit.ts)", () => {
  const STARTUP: GiftTaxCreditInput = { isFiledOnTime: true, specialTreatment: "startup", startupInvestmentCompleted: true, startupNewHiresAtLeast10: true };
  const startup = (current: number, priors: PriorGift[], giftDate: string) =>
    calcSpecialTreatmentStream(
      current, priors.map((p) => ({ ...p, specialTreatmentType: "startup" as const })), STARTUP, giftDate, "recorded", [], { ageRequirementRecorded: true },
    );

  it("같은 세율 구간 가업(B 사례) — 한도 = 낸 세액 4.5억이라 전액 공제", () => {
    // 산출 6.5억 × 종전 과세표준 45억 ÷ 65억 = 450,000,000 — 같은 10% 구간이라 한도 = 낸 세액
    const r = stream(20 * EOK, [prior("2024-03-01", 55 * EOK, 450_000_000)], "2024-06-01");
    expect(r.priorSpecialTaxCreditLimit).toBe(450_000_000);
    expect(r.priorSpecialTaxCredit).toBe(450_000_000);
    expect(r.finalTax).toBe(200_000_000);
  });

  it("창업자금 2016 20억(1.5억) + 2024 20억 — 한도 = 3.5억 × 15억 ÷ 35억 = 1.5억, 전액 공제", () => {
    const r = startup(20 * EOK, [prior("2016-06-01", 20 * EOK, 150_000_000)], "2024-06-01");
    expect(r.priorSpecialAddedTaxBase).toBe(15 * EOK);
    expect(r.priorSpecialTaxCreditLimit).toBe(150_000_000);
    expect(r.finalTax).toBe(200_000_000);
  });

  it("경계: 창업 2024 15억(1억) + 2025 500,000,009원 — 산출 끝수 절사로 한도 99,999,999 → 50,000,001 (§58② 문언대로 1원)", () => {
    // 과세표준 1,500,000,009 × 10% = 150,000,000(절사) · 한도 = 150,000,000 × 10억 ÷ 1,500,000,009 = 99,999,999.4 → 99,999,999
    const r = startup(500_000_009, [prior("2024-03-01", 15 * EOK, 100_000_000)], "2025-06-01");
    expect(r.grossSpecialTax).toBe(150_000_000);
    expect(r.priorSpecialTaxCreditLimit).toBe(99_999_999);
    expect(r.finalTax).toBe(50_000_001);
  });

  it("낸 세액이 없으면 한도 echo를 싣지 않는다", () => {
    const r = stream(20 * EOK, [prior("2021-06-01", 55 * EOK, 0)], "2024-06-01");
    expect(r.priorSpecialTaxPaid).toBe(0);
    expect(r.priorSpecialTaxCredit).toBe(0);
    expect(r.priorSpecialTaxCreditLimit).toBeUndefined();
    expect(r.breakdown.some((b) => b.label.includes("기납부 차감"))).toBe(false);
  });

  it("한도가 걸리면 breakdown 차감 줄은 한도 금액이고 note에 산식이 있다", () => {
    const r = stream(20 * EOK, [prior("2021-06-01", 55 * EOK, 7 * EOK)], "2024-06-01");
    const row = r.breakdown.find((b) => b.label.includes("기납부 차감"));
    expect(row?.amount).toBe(-653_846_153);
    expect(row?.note).toContain("850,000,000 × (종전 특례분 과세표준 5,000,000,000) ÷ (과세표준 6,500,000,000) = 653,846,153원");
    expect(row?.note).toContain("한도까지만 공제");
  });
});
