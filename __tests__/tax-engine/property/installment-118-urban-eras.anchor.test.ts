/**
 * anchor: RO2612 prop-118-installment — 재산세 §118 분할납부 3결함.
 *
 * ① 비주택 분할납부 기준 세액에 §112 도시지역분 포함.
 *    지방세법 §112①(2026.7.1. 시행본): 「제1호에 따른 세액에 제2호에 따른 세액을 합산하여 산출한 세액을 재산세액으로 부과」.
 *    지방세관계법 운영 예규 법118-1(행정안전부예규 제249호) 1.①: 「재산세액(「지방세법」제112조에 따른 도시지역분을
 *    포함한 금액을 말한다)만을 기준으로 한다」. 결함: 엔진이 본세만 기준(도시지역 건축물 본세 2,000,000 + 도시지역분 1,120,000
 *    → 합계 3,120,000인데 비대상).
 * ② 과세연도 연혁(재산세 납세의무 성립일 6.1. 기준, 각 개정 부칙 「시행 이후 납세의무가 성립하는 분부터」).
 *    2011~2017: 500만원·45일·시행령 §116① 1천만원 / 2018~2019: 500만원·2개월·1천만원 /
 *    2020~2023: 250만원·2개월·500만원 / 2024~: 250만원·3개월·500만원. 2011년 전은 근거 미확보 → 안내·금액 없음 + 경고.
 * ③ 주택: §115①3호 7월·9월 1/2은 그대로. 각 기분 재산세액(본세+도시지역분)이 그 연도 기준액을 넘으면 안내 플래그만.
 */
import { describe, it, expect } from "vitest";
import { calcInstallment } from "@/lib/tax-engine/property-tax-surtax";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";

type Input = Parameters<typeof calculatePropertyTax>[0];
const calc = (determinedTax: number, urbanAreaTax: number, taxYear: number, objectType: "building" | "land" = "building") =>
  calcInstallment(determinedTax, objectType, { totalSurtax: 0, urbanAreaTax, taxYear });

describe("① 비주택 — 도시지역분 포함 기준 (운영예규 법118-1 1.①)", () => {
  it.each([
    // [본세, 도시지역분, 납기 내, 분할]
    [2_000_000, 1_120_000, 2_500_000, 620_000], // probe E — 건축물 도시지역
    [2_625_000, 1_470_000, 2_500_000, 1_595_000], // probe F — 구 엔진 125,000
    [2_400_000, 300_000, 2_500_000, 200_000], // 본세만으론 비대상
  ])("본세 %i + 도시지역분 %i → 납기 내 %i · 분할 %i", (tax, urban, first, second) => {
    const r = calc(tax, urban, 2026);
    expect(r.eligible).toBe(true);
    expect(r.firstPayment).toBe(first);
    expect(r.secondPayment).toBe(second);
    expect(r.firstPayment + r.secondPayment).toBe(tax + urban);
    expect(r.splitAmountRule).toBe("decree_116_1_incl_urban");
    expect(r.splitBase).toBe(tax + urban);
    expect(r.splitUrbanAreaTax).toBe(urban);
  });

  it("probe A — 도시지역 아님(도시지역분 0)은 종전과 같다", () => {
    const r = calc(3_000_000, 0, 2026, "land");
    expect(r.firstPayment).toBe(2_500_000);
    expect(r.secondPayment).toBe(500_000);
  });

  it.each([
    // [합계(본세 1,000,000 + 도시지역분), 대상, 납기 내, 분할] — 법문 「초과」: 정확히 250만원은 비대상
    [2_500_000, false, 2_500_000, 0],
    [2_500_001, true, 2_500_000, 1],
    [5_000_000, true, 2_500_000, 2_500_000],
    [5_000_001, true, 2_500_001, 2_500_000], // 시행령 §116①2호 100분의 50 이하 — 원 미만 버림
  ])("경계 합계 %i (splitBase 기준) → 대상 %s · 납기 내 %i · 분할 %i", (sum, eligible, first, second) => {
    const r = calc(1_000_000, sum - 1_000_000, 2026);
    expect(r.eligible).toBe(eligible);
    expect(r.firstPayment).toBe(first);
    expect(r.secondPayment).toBe(second);
    expect(r.splitAmountRule).toBe(eligible ? "decree_116_1_incl_urban" : undefined);
  });

  it("엔진 전 경로: 건축물 시가표준액 1,142,857,143 도시지역 — 결정세액·도시지역분·총납부세액 불변, 분할만 바뀐다", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 1_142_857_143, isUrbanArea: true } as unknown as Input);
    expect(r.determinedTax).toBe(2_000_000);
    expect(r.surtax.urbanAreaTax).toBe(1_120_000);
    expect(r.totalPayable).toBe(4_863_728);
    expect(r.installment.eligible).toBe(true);
    expect(r.installment.firstPayment).toBe(2_500_000);
    expect(r.installment.secondPayment).toBe(620_000);
  });

  it("엔진 전 경로: 1,500,000,000 도시지역 — 총납부세액 불변 · 분할 1,595,000", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 1_500_000_000, isUrbanArea: true } as unknown as Input);
    expect(r.determinedTax).toBe(2_625_000);
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.totalPayable).toBe(6_392_300);
    expect(r.installment.secondPayment).toBe(1_595_000);
  });

  it("엔진 전 경로: 같은 건축물 도시지역 아님 — 종전과 같다(비대상)", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 1_142_857_143, isUrbanArea: false } as unknown as Input);
    expect(r.totalPayable).toBe(3_743_728);
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.firstPayment).toBe(2_000_000);
  });
});

describe("② 과세연도 연혁 (재산세 납세의무 성립 6.1. 기준)", () => {
  it("2017 — 500만원·45일: 본세 4,000,000 비대상, 8,000,000 → 5,000,000/3,000,000, 12,000,000 → 6,000,000/6,000,000", () => {
    expect(calc(4_000_000, 0, 2017).eligible).toBe(false);
    const a = calc(8_000_000, 0, 2017);
    expect([a.firstPayment, a.secondPayment]).toEqual([5_000_000, 3_000_000]);
    const b = calc(12_000_000, 0, 2017);
    expect([b.firstPayment, b.secondPayment]).toEqual([6_000_000, 6_000_000]);
    expect(a.splitThreshold).toBe(5_000_000);
    expect(a.splitUpper).toBe(10_000_000);
    expect(a.splitPeriodText).toBe("45일");
  });

  it("2019 — 같은 구간(500만원·1천만원), 기간 2개월", () => {
    expect(calc(4_000_000, 0, 2019).eligible).toBe(false);
    const a = calc(8_000_000, 0, 2019);
    expect([a.firstPayment, a.secondPayment]).toEqual([5_000_000, 3_000_000]);
    expect(a.splitPeriodText).toBe("2개월");
    const b = calc(12_000_000, 0, 2019);
    expect([b.firstPayment, b.secondPayment]).toEqual([6_000_000, 6_000_000]);
  });

  it("2011·2018·2020·2023·2024 연도 경계", () => {
    expect(calc(8_000_000, 0, 2011).splitPeriodText).toBe("45일");
    expect(calc(8_000_000, 0, 2018).splitPeriodText).toBe("2개월");
    expect(calc(4_000_000, 0, 2018).eligible).toBe(false);
    const y2020 = calc(4_000_000, 0, 2020);
    expect([y2020.eligible, y2020.firstPayment, y2020.secondPayment, y2020.splitPeriodText]).toEqual([true, 2_500_000, 1_500_000, "2개월"]);
    expect(calc(4_000_000, 0, 2023).splitPeriodText).toBe("2개월");
    const y2024 = calc(4_000_000, 0, 2024);
    expect([y2024.splitThreshold, y2024.splitUpper, y2024.splitPeriodText]).toEqual([2_500_000, 5_000_000, "3개월"]);
  });

  it("2021 — 250만원·2개월·시행령 500만원 구간", () => {
    const r = calc(7_000_000, 0, 2021);
    expect([r.firstPayment, r.secondPayment, r.splitPeriodText]).toEqual([3_500_000, 3_500_000, "2개월"]);
    expect(calc(5_000_000, 0, 2021).secondPayment).toBe(2_500_000);
  });

  it("2010(2011년 전) — 분할 안내·금액 없음 + 확인 필요 echo (조용한 현행 적용 금지)", () => {
    const r = calc(4_000_000, 1_000_000, 2010);
    expect(r.eligible).toBe(false);
    expect(r.secondPayment).toBe(0);
    expect(r.splitAmountRule).toBeUndefined();
    expect(r.splitEraUnverified).toBe(true);
  });

  it("엔진 전 경로: 2019 건축물 시가표준액 2,285,714,286 → 본세 4,000,000 — 당시 500만원 이하라 비대상, 총납부세액 불변", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 2_285_714_286, isUrbanArea: false, targetDate: "2019-06-01" } as unknown as Input);
    expect(r.determinedTax).toBe(4_000_000);
    expect(r.totalPayable).toBe(7_515_157);
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.firstPayment).toBe(4_000_000);
  });

  it("엔진 전 경로: 2010 targetDate — 경고에 「과세연도 기준 확인 필요」", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 2_285_714_286, targetDate: "2010-06-01" } as unknown as Input);
    expect(r.installment.eligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("분할납부"))).toBe(true);
  });
});

describe("③ 주택 — §115①3호 1/2 불변 · §118 안내 플래그만", () => {
  it("주택 30억 도시지역 — 7월·9월 5,202,000 그대로 · 기분 재산세액 4,545,000 > 250만원 → 안내 플래그", () => {
    const r = calculatePropertyTax({ objectType: "housing", publishedPrice: 3_000_000_000, isUrbanArea: true } as unknown as Input);
    expect(r.determinedTax).toBe(6_570_000);
    expect(r.surtax.urbanAreaTax).toBe(2_520_000);
    expect(r.totalPayable).toBe(10_404_000);
    expect(r.installment.firstPayment).toBe(5_202_000);
    expect(r.installment.secondPayment).toBe(5_202_000);
    expect(r.installment.housingSplitNotice).toBe(true);
    expect(r.installment.splitThreshold).toBe(2_500_000);
    expect(r.installment.splitPeriodText).toBe("3개월");
    expect(r.installment.splitAmountRule).toBeUndefined();
  });

  it("주택 5억 도시지역 — 기분 재산세액 495,000 → 플래그 없음", () => {
    const r = calculatePropertyTax({ objectType: "housing", publishedPrice: 500_000_000, isUrbanArea: true } as unknown as Input);
    expect(r.installment.firstPayment).toBe(552_000);
    expect(r.installment.housingSplitNotice).toBeUndefined();
  });

  it("주택 경계 — 기분 재산세액(본세+도시지역분의 절반, 홀수 원은 1차)이 정확히 250만원이면 플래그 없음, 250만원+1원이면 플래그", () => {
    const at = calcInstallment(3_000_000, "housing", { totalSurtax: 2_000_000, urbanAreaTax: 2_000_000, taxYear: 2026 });
    expect(at.housingSplitNotice).toBeUndefined();
    const over = calcInstallment(3_000_000, "housing", { totalSurtax: 2_000_001, urbanAreaTax: 2_000_001, taxYear: 2026 });
    expect(over.housingSplitNotice).toBe(true);
    expect(over.firstPayment).toBe(2_500_001); // 총액 5,000,001의 1차(홀수 원) — 현행 균등 분납 불변
  });

  it("주택 2010년 — 플래그 없음 + 확인 필요 echo", () => {
    const r = calcInstallment(6_000_000, "housing", { totalSurtax: 3_000_000, urbanAreaTax: 3_000_000, taxYear: 2010 });
    expect(r.housingSplitNotice).toBeUndefined();
    expect(r.splitEraUnverified).toBe(true);
  });
});

describe("RO2612 prop-118-installment 리뷰 — 소방분 §147② 안내 연도 경계(2022년분부터)", () => {
  const fire = (objectType: "building" | "vessel", taxYear: number) =>
    calcInstallment(3_000_000, objectType, { totalSurtax: 0, urbanAreaTax: 0, taxYear }).fireServiceSplitNotice;

  it("건축물·선박 — 2021년분은 안내 없음, 2022년분부터 안내(법률 제18655호 부칙 제2조)", () => {
    expect(fire("building", 2021)).toBeUndefined();
    expect(fire("building", 2022)).toBe(true);
    expect(fire("vessel", 2021)).toBeUndefined();
    expect(fire("vessel", 2022)).toBe(true);
  });

  it("토지는 소방분 과세대상이 아니라 안내 없음", () => {
    expect(fire("building", 2026)).toBe(true);
    expect(calcInstallment(3_000_000, "land", { totalSurtax: 0, urbanAreaTax: 0, taxYear: 2026 }).fireServiceSplitNotice).toBeUndefined();
  });

  it("주택 — §118 안내가 켜지고 소방분(건물분)이 산출되며 2022년분 이후일 때만 안내", () => {
    const ctx = { totalSurtax: 2_100_000, urbanAreaTax: 2_100_000, regionalResourceTax: 50_000 };
    expect(calcInstallment(3_000_000, "housing", { ...ctx, taxYear: 2026 }).fireServiceSplitNotice).toBe(true);
    expect(calcInstallment(3_000_000, "housing", { ...ctx, taxYear: 2022 }).fireServiceSplitNotice).toBe(true);
    expect(calcInstallment(3_000_000, "housing", { ...ctx, taxYear: 2021 }).fireServiceSplitNotice).toBeUndefined();
    // 소방분 없음(주택 건물분 미입력)
    expect(calcInstallment(3_000_000, "housing", { ...ctx, regionalResourceTax: 0, taxYear: 2026 }).fireServiceSplitNotice).toBeUndefined();
    expect(calcInstallment(3_000_000, "housing", { ...ctx, regionalResourceTax: undefined, taxYear: 2026 }).fireServiceSplitNotice).toBeUndefined();
    // §118 안내(기분 재산세액 > 기준액) 없으면 소방분 안내도 없음
    expect(
      calcInstallment(300_000, "housing", { totalSurtax: 100_000, urbanAreaTax: 0, regionalResourceTax: 50_000, taxYear: 2026 }).fireServiceSplitNotice,
    ).toBeUndefined();
  });

  it("엔진 전 경로: 주택 30억 도시지역 + 건물분 시가표준액 입력 → 안내 켜짐 · 건물분 없으면 꺼짐(결정세액·총납부세액은 소방분만큼만 차이)", () => {
    const base = { objectType: "housing", publishedPrice: 3_000_000_000, isUrbanArea: true } as const;
    const without = calculatePropertyTax(base as unknown as Input);
    const withFire = calculatePropertyTax({ ...base, housingBuildingValue: 500_000_000 } as unknown as Input);
    expect(withFire.surtax.regionalResourceTax).toBeGreaterThan(0);
    expect(withFire.installment.fireServiceSplitNotice).toBe(true);
    expect(without.installment.fireServiceSplitNotice).toBeUndefined();
    expect(withFire.determinedTax).toBe(without.determinedTax);
    expect(withFire.totalPayable).toBe(without.totalPayable + withFire.surtax.regionalResourceTax);
  });
});

describe("RO2612 prop-118-installment 리뷰 — 토지 분류별·분리과세 이관 경로 배선(도시지역분·과세연도·경고)", () => {
  const land = (over: Record<string, unknown>) =>
    calculatePropertyTax({ objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, otherComprehensiveValue: 0, targetDate: "2026-06-01", ...over } as unknown as Input);

  it("종합합산 토지 10억 도시지역 — 본세 3,250,000 + 도시지역분 980,000 = 4,230,000 → 납기 내 2,500,000 · 분할 1,730,000 · 결정세액·총납부세액 불변", () => {
    const r = land({ isUrbanArea: true });
    expect(r.determinedTax).toBe(3_250_000);
    expect(r.surtax.urbanAreaTax).toBe(980_000);
    expect(r.totalPayable).toBe(4_880_000);
    expect(r.installment.eligible).toBe(true);
    expect(r.installment.splitBase).toBe(4_230_000);
    expect(r.installment.splitUrbanAreaTax).toBe(980_000);
    expect(r.installment.firstPayment).toBe(2_500_000);
    expect(r.installment.secondPayment).toBe(1_730_000);
  });

  it("같은 토지 도시지역 아님 — 본세 3,250,000만 기준(분할 750,000)", () => {
    const r = land({ isUrbanArea: false });
    expect(r.installment.splitBase).toBe(3_250_000);
    expect(r.installment.secondPayment).toBe(750_000);
  });

  it("과세연도 배선 — 2019 과세연도는 500만원 구간(본세 3,250,000+도시지역분 980,000 = 4,230,000 ≤ 500만원 → 비대상) · 기준액 echo", () => {
    const r = land({ isUrbanArea: true, targetDate: "2019-06-01" });
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.firstPayment).toBe(r.determinedTax + r.surtax.urbanAreaTax);
  });

  it("경고 배선 — 2010 과세연도는 「과세연도 기준 확인 필요」 경고", () => {
    const r = land({ isUrbanArea: true, targetDate: "2010-06-01" });
    expect(r.installment.eligible).toBe(false);
    expect(r.installment.splitEraUnverified).toBe(true);
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("분할납부"))).toBe(true);
  });

  const F_ITEM = {
    isFactoryLand: true, factoryLocation: "industrial_zone", factoryTotalLandArea: 15000, factoryFloorArea: 1200, factoryAreaRatePercent: 12,
  };
  const factory = (over: Record<string, unknown>) =>
    calculatePropertyTax({
      objectType: "land", landTaxType: "separated", publishedPrice: 1_500_000_000, targetDate: "2026-06-01",
      separateTaxationItem: F_ITEM, otherComprehensiveValue: 0, ...over,
    } as unknown as Input);

  it("분리과세 공장용지 초과분 이관 도시지역 — 본세 2,480,000 + 도시지역분 1,470,000 = 3,950,000 → 납기 내 2,500,000 · 분할 1,450,000 · 총납부세액 불변", () => {
    const r = factory({ isUrbanArea: true });
    expect(r.determinedTax).toBe(2_480_000);
    expect(r.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.totalPayable).toBe(4_446_000);
    expect(r.installment.splitBase).toBe(3_950_000);
    expect(r.installment.firstPayment).toBe(2_500_000);
    expect(r.installment.secondPayment).toBe(1_450_000);
  });

  it("분리과세 이관 경로 과세연도·경고 배선 — 2010 과세연도는 확인 필요 경고", () => {
    const r = factory({ isUrbanArea: true, targetDate: "2010-06-01" });
    expect(r.installment.splitEraUnverified).toBe(true);
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("분할납부"))).toBe(true);
  });

  it("분리과세(초과 없음) 경로 경고 배선 — 2010 과세연도 회원제 골프장은 확인 필요 경고", () => {
    const r = calculatePropertyTax({
      objectType: "land", landTaxType: "separated", publishedPrice: 100_000_000, targetDate: "2010-06-01",
      separateTaxationItem: { isGolfCourse: true, golfCourseType: "member" },
    } as unknown as Input);
    expect(r.installment.splitEraUnverified).toBe(true);
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("분할납부"))).toBe(true);
  });

  it("분리과세(초과 없음) 경로 과세연도 배선 — 2019 과세연도 회원제 골프장(4%) 1억 → 본세 2,800,000 ≤ 500만원 비대상", () => {
    const r = calculatePropertyTax({
      objectType: "land", landTaxType: "separated", publishedPrice: 100_000_000, targetDate: "2019-06-01",
      separateTaxationItem: { isGolfCourse: true, golfCourseType: "member" },
    } as unknown as Input);
    expect(r.installment.eligible).toBe(false);
    const r26 = calculatePropertyTax({
      objectType: "land", landTaxType: "separated", publishedPrice: 100_000_000, targetDate: "2026-06-01",
      separateTaxationItem: { isGolfCourse: true, golfCourseType: "member" },
    } as unknown as Input);
    expect(r26.installment.eligible).toBe(true);
  });
});

describe("RO2612 prop-118-same-sigungu-notice — 이 물건만으론 기준액 이하일 때 같은 시·군·구 합산 안내용 echo (운영예규 법118-1 1.①)", () => {
  it("비주택 2026 splitBase 1,750,000 — 비대상 + splitBase·splitThreshold·splitPeriodText echo, 분할 금액 게이트(splitAmountRule·splitUpper) 없음", () => {
    const r = calc(1_750_000, 0, 2026);
    expect(r).toStrictEqual({
      eligible: false,
      firstPayment: 1_750_000,
      secondPayment: 0,
      basis: "non_housing",
      splitBase: 1_750_000,
      splitThreshold: 2_500_000,
      splitPeriodText: "3개월",
    });
  });

  it("경계 — splitBase 정확히 2,500,000은 비대상 + echo / 2,500,001은 대상(기존)", () => {
    const at = calc(1_000_000, 1_500_000, 2026);
    expect(at.eligible).toBe(false);
    expect(at.splitBase).toBe(2_500_000);
    expect(at.splitThreshold).toBe(2_500_000);
    const over = calc(1_000_000, 1_500_001, 2026);
    expect(over.eligible).toBe(true);
    expect(over.splitAmountRule).toBe("decree_116_1_incl_urban");
  });

  it("2019 과세연도 본세 4,000,000 — 비대상 echo도 과세연도별(500만원·2개월)", () => {
    const r = calc(4_000_000, 0, 2019);
    expect(r.eligible).toBe(false);
    expect(r.splitThreshold).toBe(5_000_000);
    expect(r.splitPeriodText).toBe("2개월");
    expect(r.splitBase).toBe(4_000_000);
  });

  it("2010 과세연도 — splitEraUnverified만, 기준액 echo 없음(안내 게이트 닫힘)", () => {
    const r = calc(1_750_000, 0, 2010);
    expect(r.splitEraUnverified).toBe(true);
    expect(r.splitThreshold).toBeUndefined();
    expect(r.splitBase).toBeUndefined();
  });

  it("주택 — 각 기분 재산세액 ≤ 기준액이면 플래그 없이 연 재산세액 echo(splitBase = 본세 + 도시지역분), 7월·9월 금액 불변", () => {
    const r = calcInstallment(3_000_000, "housing", { totalSurtax: 2_600_000, urbanAreaTax: 2_000_000, taxYear: 2026 });
    expect(r.housingSplitNotice).toBeUndefined();
    expect(r.splitBase).toBe(5_000_000);
    expect(r.splitThreshold).toBe(2_500_000);
    expect(r.splitPeriodText).toBe("3개월");
    expect(r.firstPayment).toBe(2_800_000);
    expect(r.secondPayment).toBe(2_800_000);
    expect(r.splitAmountRule).toBeUndefined();
  });

  it("주택 — 플래그가 켜지는 경우는 종전 그대로(splitBase 없음) · 본세 20만원 이하는 echo 없음 · 2010년은 확인 필요 echo만", () => {
    const flagged = calcInstallment(3_000_000, "housing", { totalSurtax: 0, urbanAreaTax: 2_000_002, taxYear: 2026 });
    expect(flagged.housingSplitNotice).toBe(true);
    expect(flagged.splitBase).toBeUndefined();
    expect(calcInstallment(200_000, "housing", { totalSurtax: 0, urbanAreaTax: 0, taxYear: 2026 })).toStrictEqual({
      eligible: false,
      firstPayment: 200_000,
      secondPayment: 0,
      basis: "housing",
    });
    const y2010 = calcInstallment(570_000, "housing", { totalSurtax: 0, urbanAreaTax: 0, taxYear: 2010 });
    expect(y2010.splitThreshold).toBeUndefined();
    expect(y2010.splitBase).toBeUndefined();
  });

  it("엔진 전 경로(세액 불변 가드): 건축물 공시 10억 비도시 — 본세 1,750,000 · 납기 내 1,750,000 · 분할 0 + echo", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 1_000_000_000 } as unknown as Input);
    expect(r.determinedTax).toBe(1_750_000);
    expect(r.installment).toMatchObject({ eligible: false, firstPayment: 1_750_000, secondPayment: 0, splitBase: 1_750_000, splitThreshold: 2_500_000 });
  });

  it("엔진 전 경로: 주택 공시 15억 도시지역 — 연 재산세액 4,230,000(본세 2,970,000 + 도시지역분 1,260,000) > 250만원이지만 기분 2,115,000 → 플래그 없음 + 연세액 echo", () => {
    const r = calculatePropertyTax({ objectType: "housing", publishedPrice: 1_500_000_000, isUrbanArea: true } as unknown as Input);
    expect(r.determinedTax).toBe(2_970_000);
    expect(r.surtax.urbanAreaTax).toBe(1_260_000);
    expect(r.installment.housingSplitNotice).toBeUndefined();
    expect(r.installment.splitBase).toBe(4_230_000);
    expect(r.installment.firstPayment).toBe(2_412_000);
    expect(r.installment.secondPayment).toBe(2_412_000);
  });
});
