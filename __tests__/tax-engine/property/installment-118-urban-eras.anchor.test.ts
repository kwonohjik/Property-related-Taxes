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
