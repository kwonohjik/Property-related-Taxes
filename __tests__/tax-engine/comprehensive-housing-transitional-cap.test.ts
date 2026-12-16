/**
 * 주택 세부담상한 경과조치 — 종합부동산세법 시행령 부칙 제35352호 제6조① (2024~2028 귀속)
 *
 * 지방세법 법률 제19230호 부칙 제15조: 2024.1.1. 전 과세된 주택은 2028.12.31.까지 종전 §122(105/110/130%).
 * 영 부칙 제6조①: 해당연도 재산세액(영 §5①1호)을 종전 §122로 산출 → §9③ 공제 ⓐ·§10 상한 재산세 항이 모두 바뀐다.
 * 영 부칙 제6조②: 직전 상당액(영 §5②)은 상한 적용을 제외 — 기존 표준세율 재계산 유지(아래 SC-P).
 *
 * anchor 값은 2026-12-16 probe 실측. 직전 본세 입력값 = 같은 시나리오의 직전연도 표준세율 재산세(고지 금액으로 가정).
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import { calcPreviousYearEquivalent } from "../../lib/tax-engine/comprehensive-prior-year";
import { comprehensiveTaxInputSchema } from "../../lib/validators/comprehensive-input";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";
import { NA8_NOT_APPLICABLE } from "./_helpers/comprehensive-8na-not-applicable";

const EOK = 100_000_000;
const BIRTH = new Date("1960-01-01");
const ACQ = new Date("2010-01-01");

/** 화면(auto 모드) 경로 — 주택별 priorAssessedValue + previousYearAuto 동시 */
function mk(
  year: number,
  curs: number[],
  priors: number[],
  bases: (number | undefined)[],
  one: boolean,
  patch: (p: ComprehensiveTaxInput["properties"][number], i: number) => Record<string, unknown> = () => ({}),
): ComprehensiveTaxInput {
  return {
    assessmentYear: year,
    isOneHouseOwner: one,
    birthDate: BIRTH,
    acquisitionDate: ACQ,
    properties: curs.map((c, i) => ({
      propertyId: `p${i}`,
      assessedValue: c,
      exclusionType: "none" as const,
      priorAssessedValue: priors[i],
      ...(bases[i] !== undefined ? { previousYearHousingBaseTax: bases[i] } : {}),
      ...patch({ propertyId: `p${i}`, assessedValue: c }, i),
    })),
    previousYearAuto: {
      assessedValue: priors.reduce((a, b) => a + b, 0),
      priorHouseValues: priors,
      isOneHouseOwner: one,
      birthDate: BIRTH,
      acquisitionDate: ACQ,
    },
  };
}
const det = (i: ComprehensiveTaxInput) => calculateComprehensiveTax(i).determinedHousingTax;

describe("SC-1 직전 본세 입력 시 상한 적용 — 2025 귀속 (before → after)", () => {
  it.each([
    ["비1주택 단일 16억(직전 12억)", 2025, [16 * EOK], [12 * EOK], [2_250_000], false, 867_000, 1_152_000],
    ["비1주택 단일 20억(직전 15억)", 2025, [20 * EOK], [15 * EOK], [2_970_000], false, 1_869_000, 2_178_000],
    ["1세대1주택 16억(직전 12억)", 2025, [16 * EOK], [12 * EOK], [1_530_000], true, 45_000, 163_623],
    ["2주택 14+11억(직전 10+8억)", 2025, [14 * EOK, 11 * EOK], [10 * EOK, 8 * EOK], [1_770_000, 1_290_000], false, 3_007_902, 3_769_902],
    ["3주택 11×3억(직전 8×3억)", 2025, [11 * EOK, 11 * EOK, 11 * EOK], [8 * EOK, 8 * EOK, 8 * EOK], [1_290_000, 1_290_000, 1_290_000], false, 7_230_789, 8_229_789],
  ] as const)("%s", (_n, year, curs, priors, bases, one, before, after) => {
    expect(det(mk(year, [...curs], [...priors], [], one))).toBe(before); // 빈칸 = 현행 불변
    expect(det(mk(year, [...curs], [...priors], [...bases], one))).toBe(after);
  });

  it("호출자 시나리오 echo — ⓐ 3,210,000 → 2,925,000, 상한율 130%, 공제 1,008,000 → 918,505", () => {
    const r = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [2_250_000], false));
    expect(r.properties[0].housingTransitionalCap).toEqual({
      applied: true,
      previousYearBaseTax: 2_250_000,
      capRate: 1.3,
      capLimit: 2_925_000,
      calculatedTax: 3_210_000,
      determinedTax: 2_925_000,
      legalBasis: "종합부동산세법 시행령 대통령령 제35352호 부칙 제6조",
    });
    expect(r.properties[0].propertyTax).toBe(2_925_000);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(2_925_000);
    expect(r.propertyTaxCredit.creditAmount).toBe(918_505);
    expect(r.properties[0].housingTaxCapDetail?.imposedTax).toBe(2_925_000); // 주택별 echo ⓐ와 일치
    expect(r.warnings.some((w) => w.includes("세부담상한"))).toBe(false);
  });

  it("상한이 안 걸리는 증가율(+8%)은 값이 있어도 결정세액 불변 — 38,400 (echo는 적용 여부와 무관하게 applied:true)", () => {
    const r = calculateComprehensiveTax(mk(2025, [13 * EOK], [12 * EOK], [1_530_000], true));
    expect(r.determinedHousingTax).toBe(38_400);
    expect(r.properties[0].housingTransitionalCap?.determinedTax).toBe(1_710_000);
  });
});

describe("SC-2 빈칸 / 0 / 경고", () => {
  const WARN = "직전 연도 고지서의 재산세(본세)를 입력하지 않은";
  it("빈칸 = 미적용 + 경고 1건(확인 필요·주택 수), 결과는 현행과 동일", () => {
    const r = calculateComprehensiveTax(mk(2025, [14 * EOK, 11 * EOK], [10 * EOK, 8 * EOK], [], false));
    expect(r.determinedHousingTax).toBe(3_007_902);
    const w = r.warnings.filter((x) => x.includes(WARN));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("주택 2채");
    expect(w[0]).toContain("확인 필요");
    expect(w[0]).toContain("105%");
    expect(w[0]).not.toMatch(/유리|불리|절감/);
    expect(r.properties[0].housingTransitionalCap).toBeUndefined();
  });
  it("0 = 직전 과세 없음(신축 등) → 미적용·경고 없음, 결과는 빈칸과 동일", () => {
    const r = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [0], false));
    expect(r.determinedHousingTax).toBe(867_000);
    expect(r.warnings.some((x) => x.includes(WARN))).toBe(false);
    expect(r.properties[0].housingTransitionalCap).toBeUndefined();
  });
  it("일부 주택만 입력 → 입력한 주택만 상한, 빈칸 주택 수만 경고", () => {
    const r = calculateComprehensiveTax(mk(2025, [14 * EOK, 11 * EOK], [10 * EOK, 8 * EOK], [1_770_000, undefined], false));
    expect(r.properties[0].housingTransitionalCap?.applied).toBe(true);
    expect(r.properties[1].housingTransitionalCap).toBeUndefined();
    expect(r.warnings.find((x) => x.includes(WARN))).toContain("주택 1채");
  });
  it("합산배제 주택의 빈칸은 경고에 세지 않는다 (과세 주택은 입력함)", () => {
    const AD = new Date("2025-06-01");
    const rental = {
      propertyId: "p1", assessedValue: 300_000_000, area: 75, location: "non_metro",
      exclusionType: "private_purchase_rental_long",
      rentalInfo: {
        registrationType: "private_purchase_long", ...NA8_NOT_APPLICABLE,
        rentalRegistrationDate: new Date("2020-01-01"), businessRegistrationDate: new Date("2020-01-01"),
        rentalStartDate: new Date("2020-02-01"), assessedValue: 300_000_000, area: 75, location: "non_metro",
        currentRent: 500_000, isInitialContract: true, assessmentDate: AD,
      },
    };
    const r = calculateComprehensiveTax({
      assessmentYear: 2025,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "p0", assessedValue: 14 * EOK, exclusionType: "none", previousYearHousingBaseTax: 1_770_000 },
        rental,
      ],
    } as unknown as ComprehensiveTaxInput);
    expect(r.properties[1].isExcluded).toBe(true); // 전제: 합산배제 판정
    expect(r.warnings.find((x) => x.includes(WARN))).toBeUndefined();
  });
  it("과세 주택 빈칸 + 합산배제 주택 → 경고는 과세 주택 수만", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2025,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p0", assessedValue: 14 * EOK, exclusionType: "none" }],
    } as unknown as ComprehensiveTaxInput);
    expect(r.warnings.find((x) => x.includes(WARN))).toContain("주택 1채");
  });
});

describe("SC-3 연도 경계 · 직접입력 우선 · 법인", () => {
  it("2023 귀속(현행 §122 단서 연도)·2029 귀속: 값이 있어도 경과조치 미적용·경고 없음", () => {
    for (const year of [2023, 2029]) {
      const r = calculateComprehensiveTax(mk(year, [16 * EOK], [12 * EOK], [2_250_000], false));
      expect(r.properties[0].housingTransitionalCap).toBeUndefined();
      expect(r.warnings.some((x) => x.includes("종전 지방세법 제122조"))).toBe(false);
    }
  });
  it("빈칸 경고도 2024~2028 귀속에서만 — 2023·2029 귀속 빈칸은 경고 없음", () => {
    for (const year of [2023, 2029]) {
      const r = calculateComprehensiveTax(mk(year, [16 * EOK], [12 * EOK], [], false));
      expect(r.warnings.some((x) => x.includes("직전 연도 고지서의 재산세(본세)를 입력하지 않은"))).toBe(false);
    }
    for (const year of [2024, 2028]) {
      const r = calculateComprehensiveTax(mk(year, [16 * EOK], [12 * EOK], [], false));
      expect(r.warnings.some((x) => x.includes("직전 연도 고지서의 재산세(본세)를 입력하지 않은"))).toBe(true);
    }
  });
  it("2024·2028 귀속은 적용 대상", () => {
    for (const year of [2024, 2028]) {
      const r = calculateComprehensiveTax(mk(year, [16 * EOK], [12 * EOK], [2_250_000], false));
      expect(r.properties[0].housingTransitionalCap?.applied).toBe(true);
    }
  });
  it("propertyTaxAmount(고지서 직접입력) 우선 — 값이 있어도 상한으로 다시 깎지 않는다", () => {
    const input = mk(2025, [16 * EOK], [12 * EOK], [1_530_000], true, () => ({ propertyTaxAmount: 2_925_000 }));
    const r = calculateComprehensiveTax(input);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(2_925_000);
    expect(r.properties[0].housingTransitionalCap).toBeUndefined();
    // 같은 입력에서 previousYearHousingBaseTax만 뺀 결과와 동일
    const without = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [], true, () => ({ propertyTaxAmount: 2_925_000 })));
    expect(r.determinedHousingTax).toBe(without.determinedHousingTax);
    expect(r.warnings.some((x) => x.includes("종전 지방세법 제122조"))).toBe(false);
  });
});

/**
 * SC-C 법인 소유 주택 — 상한율 150% (정정: 종전에는 corporate_special을 제외하고 일반 법인에 105/110/130을 적용했다)
 *
 * 종전 지방세법 §122(2023.7.10. 시행본, KoreanLaw 확인): 본문 「100분의 150」, 단서 「주택[법인(국세기본법 §13에 따라
 * 법인으로 보는 단체 포함) 소유의 주택은 제외한다]의 경우에는 …3억원 이하 105 · 3억 초과 6억 이하 110 · 6억 초과 130」.
 * → 법인 소유 주택은 단서가 아니라 본문 150%를 받는다. 경과조치(법률 제19230호 부칙 제15조)도 종전 규정.
 * 종부세 §9②3호(corporate_special)는 §10 세부담상한만 배제될 뿐 ⓐ(§9③ 재산세 공제·재산세 항)는 지방세법 §122 적용 세액이다.
 * anchor 값은 probe 실측: 2025 귀속, 단일 16억 주택(당해 표준 재산세 3,210,000).
 */
describe("SC-C 법인 소유 주택 — 본문 150%", () => {
  const corp = (type: string, base: number | undefined) =>
    calculateComprehensiveTax({
      assessmentYear: 2025,
      isOneHouseOwner: false,
      taxpayerType: "corporate",
      corporateHousingType: type,
      properties: [
        { propertyId: "p0", assessedValue: 16 * EOK, exclusionType: "none", ...(base !== undefined ? { previousYearHousingBaseTax: base } : {}) },
      ],
    } as unknown as ComprehensiveTaxInput);
  const personal = (base: number) =>
    calculateComprehensiveTax({
      assessmentYear: 2025,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p0", assessedValue: 16 * EOK, exclusionType: "none", previousYearHousingBaseTax: base }],
    } as unknown as ComprehensiveTaxInput);

  it("직전 본세 2,250,000: 개인 상한 2,925,000(130%) / 법인 상한 3,375,000(150%) — 법인은 당해 3,210,000이 상한 미만이라 유지", () => {
    const p = personal(2_250_000).properties[0].housingTransitionalCap!;
    expect(p).toMatchObject({ capRate: 1.3, capLimit: 2_925_000, determinedTax: 2_925_000 });
    for (const [type, cls] of [["general_corp", "corporate_special"], ["public_housing_operator", "corporate_general"]] as const) {
      const r = corp(type, 2_250_000);
      expect(r.corporateHousingClass).toBe(cls);
      expect(r.properties[0].housingTransitionalCap).toMatchObject({
        applied: true, capRate: 1.5, capLimit: 3_375_000, calculatedTax: 3_210_000, determinedTax: 3_210_000,
      });
      expect(r.properties[0].propertyTax).toBe(3_210_000);
    }
  });

  it("직전 본세 1,800,000: 법인 상한 2,700,000(150%)이 발동 — 개인 130%는 2,340,000 (§9②3호·§9②1호 모두)", () => {
    expect(personal(1_800_000).properties[0].housingTransitionalCap).toMatchObject({ capRate: 1.3, capLimit: 2_340_000, determinedTax: 2_340_000 });
    const sp = corp("general_corp", 1_800_000);
    expect(sp.properties[0].housingTransitionalCap).toMatchObject({ capRate: 1.5, capLimit: 2_700_000, determinedTax: 2_700_000 });
    expect(sp.propertyTaxCredit.totalPropertyTax).toBe(2_700_000);
    const gen = corp("public_housing_operator", 1_800_000);
    expect(gen.properties[0].housingTransitionalCap).toMatchObject({ capRate: 1.5, capLimit: 2_700_000, determinedTax: 2_700_000 });
    expect(gen.propertyTaxCredit.totalPropertyTax).toBe(2_700_000);
    expect(gen.propertyTaxCredit.creditAmount).toBe(847_850);
  });

  it("빈칸 경고: 법인은 「법인 소유 주택은 …150%」 문구, 개인 구간(105/110/130) 문구는 쓰지 않는다", () => {
    for (const type of ["general_corp", "public_housing_operator"]) {
      const w = corp(type, undefined).warnings.find((x) => x.includes("직전 연도 고지서의 재산세(본세)를 입력하지 않은"));
      expect(w).toBeDefined();
      expect(w).toContain("법인 소유 주택은 직전 연도 재산세액 상당액의 150%");
      expect(w).not.toContain("105%");
      expect(w).toContain("확인 필요");
    }
    const pw = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [], false)).warnings.find((x) => x.includes("종전 지방세법 제122조"));
    expect(pw).toContain("105%");
    expect(pw).not.toContain("법인 소유 주택");
  });

  it("0 = 직전 과세 없음: 법인도 미적용·경고 없음", () => {
    const r = corp("general_corp", 0);
    expect(r.properties[0].housingTransitionalCap).toBeUndefined();
    expect(r.warnings.some((x) => x.includes("종전 지방세법 제122조"))).toBe(false);
  });
});

describe("SC-4 감면·지분 곱셈 순서 · 다가구 · 상한율 구간", () => {
  it("지분 50%: 당해 값에 지분을 먼저 곱한 뒤 직전 본세(지분 후 고지액) 상한과 비교", () => {
    // 16억(직전 12억) 비1주택, 지분 50% → 당해 재산세 3,210,000 × 0.5 = 1,605,000, 직전 본세(지분 후) 1,125,000 → 상한 1,462,500
    const r = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [1_125_000], false, () => ({ ownershipRatio: 0.5 })));
    expect(r.properties[0].housingTransitionalCap).toMatchObject({
      calculatedTax: 1_605_000, capLimit: 1_462_500, determinedTax: 1_462_500,
    });
  });
  it("감면율 30%: 감면 후 당해 값 2,247,000 vs 직전 본세 상한 — 곱셈 후 비교", () => {
    const r = calculateComprehensiveTax(mk(2025, [16 * EOK], [12 * EOK], [1_500_000], false, () => ({ reductionRate: 0.3 })));
    expect(r.properties[0].housingTransitionalCap).toMatchObject({ calculatedTax: 2_247_000, capLimit: 1_950_000, determinedTax: 1_950_000 });
  });
  it("상한율 구간: 공시 3억 이하 105% · 3~6억 110% · 6억 초과 130% (당해 공시 기준)", () => {
    const rate = (cur: number) =>
      calculateComprehensiveTax(mk(2025, [cur], [cur / 2], [1_000_000], false)).properties[0].housingTransitionalCap?.capRate;
    expect(rate(3 * EOK)).toBe(1.05);
    expect(rate(5 * EOK)).toBe(1.1);
    expect(rate(8 * EOK)).toBe(1.3);
  });
  it("다가구(floorUnits) + 직전공시 결합 분기에도 같은 게이트 — echo 생성·ⓐ 상한 이하", () => {
    const base = mk(2025, [16 * EOK], [12 * EOK], [1_000_000], false, () => ({
      floorUnits: [{ label: "1층", area: 60 }, { label: "2층", area: 60 }],
    }));
    const r = calculateComprehensiveTax(base);
    const cap = r.properties[0].housingTransitionalCap!;
    expect(cap.applied).toBe(true);
    expect(cap.capLimit).toBe(1_300_000);
    expect(r.properties[0].propertyTax).toBe(Math.min(cap.calculatedTax, 1_300_000));
    expect(r.properties[0].multiFamilyBreakdown).toBeDefined();
    // floorUnits 단독(직전공시 없음)도 동일
    const solo = calculateComprehensiveTax({
      ...base,
      properties: [{ ...base.properties[0], priorAssessedValue: undefined }],
    });
    expect(solo.properties[0].housingTransitionalCap?.capLimit).toBe(1_300_000);
  });
});

describe("SC-P 직전 상당액은 상한 제외 유지(영 부칙 제6조②) · 기존 §122 집계 단서 ≥2024 미확장", () => {
  it("2025 직전 12억 1주택: 직전 재산세상당액 = 표준세율 1,530,000 (상한 미반영)", () => {
    const pv = calcPreviousYearEquivalent(
      { assessedValue: 12 * EOK, priorHouseValues: [12 * EOK], isOneHouseOwner: true }, 2025);
    expect(pv.propertyTaxEquiv).toBe(1_530_000);
  });
  it("previousYearHousingBaseTax는 집계 G-5 Min(getHousingTaxCapPct ≥2024 null)에 쓰이지 않는다 — auto-only 입력도 같은 값", () => {
    const both = mk(2025, [16 * EOK], [12 * EOK], [2_250_000], false);
    const autoOnly: ComprehensiveTaxInput = {
      ...both,
      properties: [{ ...both.properties[0], priorAssessedValue: undefined }],
    };
    const r = calculateComprehensiveTax(autoOnly);
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull();
    expect(r.determinedHousingTax).toBe(1_152_000);
  });
});

describe("SC-Z Zod(⑫) — previousYearHousingBaseTax", () => {
  const base = {
    assessmentYear: 2025,
    isOneHouseOwner: false,
    properties: [{ propertyId: "h1", assessedValue: 1_600_000_000 }],
  };
  const parse = (v: unknown) =>
    comprehensiveTaxInputSchema.safeParse({
      ...base,
      properties: [{ ...base.properties[0], previousYearHousingBaseTax: v }],
    });
  it("양수·0·미입력 허용 / 음수·소수 거부", () => {
    expect(parse(2_250_000).success).toBe(true);
    expect(parse(0).success).toBe(true);
    expect(parse(undefined).success).toBe(true);
    expect(parse(-1).success).toBe(false);
    expect(parse(1.5).success).toBe(false);
  });
  it("파싱 후에도 값이 보존된다(strip되지 않음)", () => {
    const r = parse(2_250_000);
    expect(r.success && r.data.properties[0].previousYearHousingBaseTax).toBe(2_250_000);
  });
});
