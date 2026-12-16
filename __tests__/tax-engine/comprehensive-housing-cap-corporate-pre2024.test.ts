/**
 * 귀속 2021~2023 주택별 세부담상한(종전 지방세법 §122) — 법인 소유 주택은 단서 제외 → 본문 150%
 *
 * 법령(KoreanLaw 시행본 본문 실독 2026-12-16):
 *   - 2021.6.1. 시행본: 단서 「다만, 주택의 경우에는 …」 — 법인 괄호 없음 (개정 2011.12.31, 2016.12.27)
 *   - 2022.1.1. 시행본(법률 제18655호, 2021.12.28. 공포): 「주택[법인(국세기본법 §13 단체 포함) 소유의 주택은 제외한다]의 경우에는」
 *     부칙 제2조 「이 법 시행 이후 납세의무가 성립하는 경우부터 적용」 → 2022.6.1. 과세기준일부터
 *   - 2022.6.1.·2023.6.1. 시행본: 위 괄호 유지
 * → 법인: 2021 귀속 = 개인과 같은 105/110/130% / 2022·2023 귀속 = 본문 150%. 2024+ 폐지(getHousingTaxCapPct null).
 *
 * anchor 값은 2026-12-16 probe 실측 — 단일 16억, 직전 공시 5억(직전 표준세율 재산세 570,000, 당해 표준 3,210,000).
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import { getHousingTaxCapPct } from "../../lib/tax-engine/comprehensive-prior-year";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const CORP_TYPES = ["public_housing_operator", "general_corp"] as const; // §9②1·2호 / §9②3호 — 둘 다 법인

const run = (
  year: number,
  assessedValue: number,
  priorAssessedValue: number,
  corp: (typeof CORP_TYPES)[number] | null,
  patch: Record<string, unknown> = {},
) =>
  calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: false,
    ...(corp ? { taxpayerType: "corporate", corporateHousingType: corp } : {}),
    properties: [{ propertyId: "p0", assessedValue, exclusionType: "none", priorAssessedValue, ...patch }],
  } as unknown as ComprehensiveTaxInput).properties[0];

describe("getHousingTaxCapPct — 법인 연도 게이트", () => {
  it("법인: 2021=구간별(개인과 동일) / 2022·2023=150 / 2024+=null", () => {
    expect(getHousingTaxCapPct(2021, 16 * EOK, true)).toBe(130);
    expect(getHousingTaxCapPct(2021, 2 * EOK, true)).toBe(105);
    expect(getHousingTaxCapPct(2022, 16 * EOK, true)).toBe(150);
    expect(getHousingTaxCapPct(2022, 2 * EOK, true)).toBe(150);
    expect(getHousingTaxCapPct(2023, 4 * EOK, true)).toBe(150);
    expect(getHousingTaxCapPct(2024, 16 * EOK, true)).toBeNull();
  });
  it("개인(기본값) 불변: 105/110/130, 2024+ null", () => {
    expect(getHousingTaxCapPct(2022, 3 * EOK)).toBe(105);
    expect(getHousingTaxCapPct(2022, 6 * EOK)).toBe(110);
    expect(getHousingTaxCapPct(2022, 6 * EOK + 1)).toBe(130);
    expect(getHousingTaxCapPct(2023, 16 * EOK, false)).toBe(130);
    expect(getHousingTaxCapPct(2024, 16 * EOK)).toBeNull();
  });
});

describe("단일 주택 — 직전 공시(priorAssessedValue) 경로", () => {
  it.each([2022, 2023])("%i 귀속 법인: capPct 150 · 상한 855,000 · 부과 855,000 (개인 130%=741,000)", (year) => {
    const ind = run(year, 16 * EOK, 5 * EOK, null);
    expect(ind.housingTaxCapDetail).toMatchObject({ capPct: 130, capAmount: 741_000, cappedTax: 741_000 });
    expect(ind.propertyTax).toBe(741_000);
    for (const t of CORP_TYPES) {
      const c = run(year, 16 * EOK, 5 * EOK, t);
      expect(c.housingTaxCapDetail).toMatchObject({ capPct: 150, capAmount: 855_000, cappedTax: 855_000, priorStandardTax: 570_000 });
      expect(c.propertyTax).toBe(855_000);
    }
  });

  it("2021 귀속: 법인도 개인과 같은 130% — 괄호 없는 시행본(연도 게이트)", () => {
    for (const t of CORP_TYPES) {
      const c = run(2021, 16 * EOK, 5 * EOK, t);
      expect(c.housingTaxCapDetail).toMatchObject({ capPct: 130, capAmount: 741_000, cappedTax: 741_000 });
      expect(c.propertyTax).toBe(741_000);
    }
  });

  it("공시 구간 무관: 법인 2022 — 2억(개인 105%)·4억(개인 110%)에서도 150%", () => {
    expect(run(2022, 2 * EOK, 1 * EOK, null).housingTaxCapDetail).toMatchObject({ capPct: 105, capAmount: 63_000, cappedTax: 63_000 });
    expect(run(2022, 2 * EOK, 1 * EOK, "general_corp").housingTaxCapDetail).toMatchObject({ capPct: 150, capAmount: 90_000, cappedTax: 90_000 });
    expect(run(2022, 4 * EOK, 3 * EOK, null).housingTaxCapDetail).toMatchObject({ capPct: 110, capAmount: 297_000, cappedTax: 297_000 });
    expect(run(2022, 4 * EOK, 3 * EOK, "public_housing_operator").housingTaxCapDetail).toMatchObject({ capPct: 150, capAmount: 405_000, cappedTax: 405_000 });
  });

  it("직접입력(propertyTaxAmount) 우선 — 상한 경로를 타지 않는다 (법인·개인 동일)", () => {
    const c = run(2022, 16 * EOK, 5 * EOK, "public_housing_operator", { propertyTaxAmount: 1_234_567 });
    expect(c.propertyTax).toBe(1_234_567);
    expect(c.housingTaxCapDetail).toBeUndefined();
  });
});

describe("다가구(floorUnits) × 직전 공시 결합 경로", () => {
  const floors = [{ label: "1층", area: 120 }, { label: "2층", area: 120 }, { label: "지하", area: 60 }];
  it("2022 법인: capPct 150(상한 855,000) / 개인 130(741,000) — 상한 미충족이라 부과는 구별합산 714,000으로 동일", () => {
    const ind = run(2022, 8 * EOK, 5 * EOK, null, { floorUnits: floors });
    const c = run(2022, 8 * EOK, 5 * EOK, "public_housing_operator", { floorUnits: floors });
    expect(ind.housingTaxCapDetail).toMatchObject({ capPct: 130, capAmount: 741_000, cappedTax: 714_000 });
    expect(c.housingTaxCapDetail).toMatchObject({ capPct: 150, capAmount: 855_000, cappedTax: 714_000 });
  });
  it("2021 법인: 130 유지", () => {
    const c = run(2021, 8 * EOK, 5 * EOK, "public_housing_operator", { floorUnits: floors });
    expect(c.housingTaxCapDetail).toMatchObject({ capPct: 130, capAmount: 741_000 });
  });
});
