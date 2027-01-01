/**
 * 직전연도 재산세상당액 — 지방세법 §111의2 1세대 1주택 특례세율 (종합부동산세법 시행령 §5②1호·②2호 후단)
 *
 * 영 §5②1호는 직전 연도 「지방세법」에서 §110③·§111③·§112①2호만 제외한다 → §111의2는 제외 목록에 없어
 * 직전연도 재산세상당액(ⓐ 항)에 포함된다. 반면 영 §4의3① 비율안분 분모(⑨)는 「표준세율」이라 특례를 쓰지 않는다.
 * 적용 연도: 직전연도 2021~2029 (법률 제17769호 부칙 제2조 2029.12.31.·제18294호 부칙 제2조 9억 기준).
 *
 * anchor 값은 2026-12-16 probe 실측(수치 추정 아님). 수동 계산: 8.8억×60%=5.28억 →
 *   특례 5.28억×0.35%−63만 = 1,218,000 / 표준 5.28억×0.4%−63만 = 1,482,000.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import { calcPreviousYearEquivalent } from "../../lib/tax-engine/comprehensive-prior-year";
import { buildHousingPropertyTaxWithCap } from "../../lib/tax-engine/comprehensive-housing-tax-cap";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const BIRTH = new Date("1960-01-01");
const ACQ = new Date("2010-01-01");

function input(
  year: number,
  cur: number,
  prior: number,
  mode: "auto" | "both",
  patch: Partial<ComprehensiveTaxInput> = {},
): ComprehensiveTaxInput {
  return {
    assessmentYear: year,
    isOneHouseOwner: true,
    birthDate: BIRTH,
    acquisitionDate: ACQ,
    properties: [
      {
        propertyId: "p1",
        assessedValue: cur,
        exclusionType: "none",
        ...(mode === "both" ? { priorAssessedValue: prior } : {}),
      },
    ],
    previousYearAuto: {
      assessedValue: prior,
      priorHouseValues: [prior],
      isOneHouseOwner: true,
      birthDate: BIRTH,
      acquisitionDate: ACQ,
    },
    ...patch,
  };
}

describe("SPR-1 §111의2 직전 재산세상당액 — 2022 귀속 1세대1주택 (직전 공시 9억 경계)", () => {
  it.each([
    // [직전 공시, 직전 재산세상당액, 상한액(×150%), 결정세액]
    [880_000_000, 1_218_000, 1_827_000, 243_600],
    [900_000_000, 1_260_000, 1_890_000, 252_000],
    [920_000_000, 1_578_000, 2_367_000, 315_600], // 9억 초과 = 표준세율(불변)
  ])("auto 경로 직전 %i → 상당액 %i · 상한액 %i · 결정 %i", (prior, equiv, capAmt, determined) => {
    const r = calculateComprehensiveTax(input(2022, 15 * EOK, prior, "auto"));
    expect(r.previousYearEquivalent?.propertyTaxEquiv).toBe(equiv);
    expect(r.taxCap?.capAmount).toBe(capAmt);
    expect(r.determinedHousingTax).toBe(determined);
  });

  it("both 경로(주택별 priorAssessedValue + previousYearAuto, 화면 경로)도 auto 경로와 같은 값으로 수렴 — 243,600", () => {
    const r = calculateComprehensiveTax(input(2022, 15 * EOK, 880_000_000, "both"));
    expect(r.previousYearEquivalent?.propertyTaxEquiv).toBe(1_218_000);
    expect(r.taxCap?.isApplied).toBe(true);
    expect(r.determinedHousingTax).toBe(243_600);
    // 주택별 §122 단서의 직전 표준액과 §10 직전 상당액이 같은 값(수정 전 1,218,000 ≠ 1,482,000 불일치였다)
    expect(r.properties[0].housingTaxCapDetail?.priorStandardTax).toBe(1_218_000);
  });

  it("both 경로 9.0억 252,000 · 9.2억 315,600 · 당해 14억/직전 8.8억 243,600", () => {
    expect(calculateComprehensiveTax(input(2022, 15 * EOK, 900_000_000, "both")).determinedHousingTax).toBe(252_000);
    expect(calculateComprehensiveTax(input(2022, 15 * EOK, 920_000_000, "both")).determinedHousingTax).toBe(315_600);
    expect(calculateComprehensiveTax(input(2022, 14 * EOK, 880_000_000, "both")).determinedHousingTax).toBe(243_600);
  });

  it("2023 귀속(직전 2022 FMR 45%) 15억/8.8억 — 상당액 756,000 · 결정 151,200", () => {
    const r = calculateComprehensiveTax(input(2023, 15 * EOK, 880_000_000, "auto"));
    expect(r.previousYearEquivalent?.propertyTaxEquiv).toBe(756_000);
    expect(r.determinedHousingTax).toBe(151_200);
  });

  it("상한이 안 걸려도 G-5 집계 Min이 상당액을 쓰므로 결정세액이 바뀐다 — 2023 13억/8.8억 91,312 → 97,266", () => {
    const r = calculateComprehensiveTax(input(2023, 13 * EOK, 880_000_000, "auto"));
    expect(r.taxCap?.isApplied).toBe(false);
    expect(r.determinedHousingTax).toBe(97_266);
  });
});

describe("SPR-2 영 §4의3① 분모(⑨)는 표준세율 유지 · 분자(ⓐ 상당액)만 특례", () => {
  it("8.8억: ⑨ = 5.28억 표준세율 1,482,000, ⑦ 상당액 = 특례 1,218,000", () => {
    const pv = calcPreviousYearEquivalent(
      { assessedValue: 880_000_000, priorHouseValues: [880_000_000], isOneHouseOwner: true },
      2022,
      { oneHouseSpecial: true },
    );
    expect(pv.detail.stdTaxDenominator).toBe(1_482_000);
    expect(pv.propertyTaxEquiv).toBe(1_218_000);
  });
});

describe("SPR-3 echo — 화면이 구간을 재계산하지 않도록 적용 세율·누진공제를 내린다", () => {
  const run = (prior: number, oneHouseSpecial: boolean, year = 2022) =>
    calcPreviousYearEquivalent(
      { assessedValue: prior, priorHouseValues: [prior], isOneHouseOwner: true },
      year,
      { oneHouseSpecial },
    ).detail.propertyTaxBreakdown![0];

  it("특례 적용: 0.35% · 누진공제 630,000 · 산출세액 1,218,000", () => {
    expect(run(880_000_000, true)).toMatchObject({
      oneHouseSpecialApplied: true,
      appliedRate: 0.0035,
      progressiveDeduction: 630_000,
      standardTax: 1_218_000,
      taxBase: 528_000_000,
    });
  });
  it("9억 초과는 게이트 ON이어도 표준세율: 0.4% · 공제 630,000", () => {
    expect(run(920_000_000, true)).toMatchObject({ oneHouseSpecialApplied: false, appliedRate: 0.004, progressiveDeduction: 630_000 });
  });
  it("과표 구간이 낮으면 구간별 echo — 특례 3억 이하 0.2%·공제 180,000 / 표준 0.25%·공제 180,000", () => {
    // 4억 × 60% = 2.4억 (1.5억 초과 3억 이하 구간)
    expect(run(4 * EOK, true)).toMatchObject({ appliedRate: 0.002, progressiveDeduction: 180_000 });
    expect(run(4 * EOK, false)).toMatchObject({ appliedRate: 0.0025, progressiveDeduction: 180_000 });
  });
});

describe("SPR-4 게이트 OFF·연도 경계", () => {
  const auto = { assessedValue: 880_000_000, priorHouseValues: [880_000_000], isOneHouseOwner: true };

  it("opts 미전달(직접 호출 하위호환) = 표준세율 1,482,000", () => {
    expect(calcPreviousYearEquivalent(auto, 2022).propertyTaxEquiv).toBe(1_482_000);
  });
  it("당해 주택 2채(isOneHouseOwner=true라도 properties.length≠1) → 표준세율", () => {
    const r = calculateComprehensiveTax({
      ...input(2022, 15 * EOK, 880_000_000, "auto"),
      properties: [
        { propertyId: "p1", assessedValue: 15 * EOK, exclusionType: "none" },
        { propertyId: "p2", assessedValue: 1 * EOK, exclusionType: "none" },
      ],
    });
    expect(r.previousYearEquivalent?.propertyTaxEquiv).toBe(1_482_000);
  });
  it("직전연도 1세대1주택 아님(previousYearAuto.isOneHouseOwner=false) → 표준세율", () => {
    const base = input(2022, 15 * EOK, 880_000_000, "auto");
    const r = calculateComprehensiveTax({
      ...base,
      previousYearAuto: { ...base.previousYearAuto!, isOneHouseOwner: false },
    });
    expect(r.previousYearEquivalent?.propertyTaxEquiv).toBe(1_482_000);
  });
  it("직전 2020(귀속 2021) = 표준세율 · 직전 2021 = 특례 · 직전 2026(귀속 2027) = 특례 · 직전 2029(귀속 2030) = 특례 · 직전 2030(귀속 2031) = 표준세율", () => {
    const eq = (year: number) => calcPreviousYearEquivalent(auto, year, { oneHouseSpecial: true });
    expect(eq(2021).propertyTaxEquiv).toBe(1_482_000);
    expect(eq(2022).propertyTaxEquiv).toBe(1_218_000);
    expect(eq(2027).propertyTaxEquiv).toBe(756_000); // 직전 2026 FMR 45% × 특례
    // 직전 2027·2029는 1주택 FMR 특례 없음(60%) → 5.28억 × 특례 = 1,218,000
    expect(eq(2028).propertyTaxEquiv).toBe(1_218_000);
    expect(eq(2030).propertyTaxEquiv).toBe(1_218_000);
    expect(eq(2031).propertyTaxEquiv).toBe(1_482_000);
  });
  it("주택별 §122 경로(buildHousingPropertyTaxWithCap)도 같은 연도 게이트 — 귀속 2021(직전 2020)은 표준세율", () => {
    const cap = (year: number) =>
      buildHousingPropertyTaxWithCap(2_070_000, 880_000_000, year, 15 * EOK, true, `${year - 1}-06-01`).priorStandardTax;
    expect(cap(2021)).toBe(1_482_000);
    expect(cap(2022)).toBe(1_218_000);
  });
});
