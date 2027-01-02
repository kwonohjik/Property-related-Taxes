/**
 * A-5 — 저가 건축물 부속토지의 별도합산 제외(「지방세법 시행령」 §101①2호 나목·다목).
 * 나목: 건축물 시가표준액 < 부속토지 시가표준액 × 2% (소유자 무관 · 2011.5.30. 시행본부터 판정)
 * 다목: 2% 이상 5% 미만 ∧ 법인 소유 ∧ 사업장 미사용 (2027.1.1. 이후 납세의무 성립분 — 대통령령 제37060호 부칙 제7조)
 * 제외 대상 = 바닥면적을 뺀 부속토지 → 종합합산.
 *
 * 손계산(토지 1,000㎡ × 500만원 = 50억 · 상업지역 3배 · 바닥 300㎡ · 타 토지 0 · 비도시):
 *   종전  별도 900㎡ 45억×70%=31.5억×0.4%−120만 = 11,400,000 / 종합 100㎡ 5억×70%=3.5억×0.5%−25만 = 1,500,000 → 12,900,000
 *   제외  별도 300㎡ 15억×70%=10.5억×0.4%−120만 = 3,000,000 / 종합 700㎡ 35억×70%=24.5억×0.5%−25만 = 12,000,000 → 15,000,000
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "../../../lib/tax-engine/property-tax";
import { isSeparateAggregateLand } from "../../../lib/tax-engine/separate-aggregate-land";
import { propertyLandSplitRequiredFor } from "../../../lib/tax-engine/property-land-split-tax";
import { PROPERTY_LAND_SPLIT_TRANSFER_REASON_LABEL } from "../../../lib/tax-engine/property-land-split-tax";
import { PROPERTY_SEPARATE } from "../../../lib/tax-engine/legal-codes";
import type { PropertyTaxInput } from "../../../lib/tax-engine/types/property.types";

type Item = NonNullable<PropertyTaxInput["separateAggregateItem"]>;

const ITEM: Item = {
  id: "p1",
  jurisdictionCode: "000000",
  landArea: 1000,
  officialLandPrice: 5_000_000,
  zoningDistrict: "commercial",
  buildingFloorArea: 300,
  buildingPermit: "yes",
};
/** 3% · 법인 소유 · 사업장 아님 */
const DA: Partial<Item> = { buildingStandardValue: 150_000_000, corporateOwned: "yes", usedAsWorkplace: "no" };

function run(over: Partial<Item>, targetDate = "2027-06-01", top: Partial<PropertyTaxInput> = {}) {
  return calculatePropertyTax({
    objectType: "land",
    landTaxType: "separate_aggregate",
    publishedPrice: 5_000_000_000,
    targetDate,
    otherSeparateAggregateValue: 0,
    otherComprehensiveValue: 0,
    separateAggregateItem: { ...ITEM, ...over },
    ...top,
  });
}
const reasons = (r: ReturnType<typeof run>) => r.landSplit?.comprehensive?.transferReasons;

describe("PT4 — 2027년 다목·나목 세액", () => {
  it("PT4-A1 3% · 법인 · 사업장 아님 → 본세 15,000,000 · 합계 18,000,000", () => {
    const r = run(DA);
    expect(r.determinedTax).toBe(15_000_000);
    expect(r.totalPayable).toBe(18_000_000);
    expect(reasons(r)).toEqual(["low_value_building_da", "area_excess"]);
    expect(r.warnings.join("\n")).toContain("시행령 §101①2호 다목");
    expect(r.warnings.join("\n")).toContain("임차인");
  });

  it("PT4-A2 정확히 2% → 다목", () => {
    const r = run({ ...DA, buildingStandardValue: 100_000_000 });
    expect(r.determinedTax).toBe(15_000_000);
    expect(reasons(r)).toContain("low_value_building_da");
  });

  it("PT4-A3 5% 경계 — 249,999,999 제외 / 250,000,000 유지", () => {
    expect(run({ ...DA, buildingStandardValue: 249_999_999 }).determinedTax).toBe(15_000_000);
    expect(run({ ...DA, buildingStandardValue: 250_000_000 }).determinedTax).toBe(12_900_000);
  });

  it("PT4-A4 2% 미달 → 나목 · 개인·사업장 사용과 무관", () => {
    const r = run({ buildingStandardValue: 99_999_999, corporateOwned: "no", usedAsWorkplace: "yes" });
    expect(r.determinedTax).toBe(15_000_000);
    expect(reasons(r)).toContain("low_value_building_na");
    expect(run({ buildingStandardValue: 50_000_000 }).determinedTax).toBe(15_000_000);
  });

  it("PT4-A5 개인 소유 또는 사업장 사용 → 불변", () => {
    expect(run({ ...DA, corporateOwned: "no" }).determinedTax).toBe(12_900_000);
    expect(run({ ...DA, usedAsWorkplace: "yes" }).determinedTax).toBe(12_900_000);
  });

  it("「모름」 = 혜택 불성립 + 확인 필요", () => {
    for (const over of [{ usedAsWorkplace: "unknown" as const }, { corporateOwned: "unknown" as const }]) {
      const r = run({ ...DA, ...over });
      expect(r.determinedTax).toBe(15_000_000);
      expect(r.warnings.join("\n")).toContain("「모름」");
    }
  });

  it("PT4-A6 과세기준일 2026-06-01 → 다목 없음(불변) · 나목은 적용", () => {
    expect(run(DA, "2026-06-01").determinedTax).toBe(12_900_000);
    expect(run({ buildingStandardValue: 50_000_000 }, "2026-06-01").determinedTax).toBe(15_000_000);
  });

  it("값이 없으면 종전 세액 + 확인 필요", () => {
    const r = run({});
    expect(r.determinedTax).toBe(12_900_000);
    expect(r.warnings.join("\n")).toContain("건축물 시가표준액이 입력되지 않아");
  });

  it("PT4-A7 공업지역이 아닌 공장용지는 판정하지 않고 확인 필요", () => {
    const r = run({ ...DA, isFactory: true, buildingStandardValue: 50_000_000 });
    expect(r.determinedTax).toBe(12_900_000);
    expect(r.warnings.join("\n")).toContain("공장용");
  });

  // 영 §101①1호는 읍·면·산업단지·공업지역 «외»의 공장만 — 공업지역 공장은 2호라 나·다목 대상
  // 공업지역 4배: 기준면적 1,200 → 종전 별도 1,000㎡ 50억×70%=35억×0.4%−120만 = 12,800,000
  it("PT4-A8 공업지역 공장 — 나·다목 판정", () => {
    const factory: Partial<Item> = { isFactory: true, zoningDistrict: "industrial" };
    const na = run({ ...factory, buildingStandardValue: 10_000_000 });
    expect(na.determinedTax).toBe(15_000_000);
    expect(reasons(na)).toContain("low_value_building_na");
    expect(na.warnings.join("\n")).not.toContain("판정하지 않았습니다");
    expect(run({ ...DA, ...factory }).determinedTax).toBe(15_000_000);
    expect(run({ ...DA, ...factory, corporateOwned: "no" }).determinedTax).toBe(12_800_000);
  });

  it("PT4-A8 공업지역 공장 — 다목 2026-12-31 / 2027-01-01, 근거는 2호", () => {
    const over = { ...ITEM, ...DA, isFactory: true, zoningDistrict: "industrial" as const };
    expect(isSeparateAggregateLand({ ...over, taxBaseDate: "2026-12-31" }).recognizedArea).toBe(1000);
    const after = isSeparateAggregateLand({ ...over, taxBaseDate: "2027-01-01" });
    expect(after.recognizedArea).toBe(300);
    expect(after.legalBasis).toBe(PROPERTY_SEPARATE.BASE_AREA_GENERAL);
  });

  it("다목 이관 사유·경고는 「모름」을 사업장 미사용으로 단정하지 않는다", () => {
    const r = run({ ...DA, corporateOwned: "unknown" });
    const text = r.warnings.join("\n") + PROPERTY_LAND_SPLIT_TRANSFER_REASON_LABEL.low_value_building_da;
    expect(text).not.toContain("법인이 사업장으로 사용하지 않는");
    expect(PROPERTY_LAND_SPLIT_TRANSFER_REASON_LABEL.low_value_building_da).toContain("확인되지 않은");
  });

  it("토지 시가표준액은 입력한 공시가격 합계다 — 단가 절사(×면적)로 경계가 바뀌지 않는다", () => {
    // 공시가격 5,000,000,999원 → 단가 5,000,000 · 단가×면적 50억. 5% = 250,000,049.95원
    const r = run({ ...DA, buildingStandardValue: 250_000_000 }, "2027-06-01", { publishedPrice: 5_000_000_999 });
    expect(reasons(r)).toContain("low_value_building_da");
  });

  it("이관분이 생기면 직전 세액 직접입력에는 세부담상한을 적용하지 않는다", () => {
    const r = run({ ...DA, landArea: 900 }, "2027-06-01", { publishedPrice: 4_500_000_000, previousYearTax: 1_000_000 });
    expect(r.determinedTax).toBe(r.calculatedTax);
    expect(r.warnings.join("\n")).toContain("세부담상한(150%)을 적용하지 않았습니다");
  });
});

describe("시행일 경계 · 판정 대상", () => {
  const land = (over: Partial<Item>, taxBaseDate: string) =>
    isSeparateAggregateLand({ ...ITEM, ...over, taxBaseDate });

  it("다목 첫 적용 — 2026-12-31 미적용 / 2027-01-01 적용", () => {
    expect(land(DA, "2026-12-31").recognizedArea).toBe(900);
    expect(land(DA, "2027-01-01").recognizedArea).toBe(300);
  });

  it("나목 — 2011-06-01 적용 / 2010-06-01 은 판정하지 않고 고지", () => {
    const over = { buildingStandardValue: 50_000_000 };
    expect(land(over, "2011-06-01").recognizedArea).toBe(300);
    const before = land(over, "2010-06-01");
    expect(before.recognizedArea).toBe(900);
    expect(before.warnings.join("\n")).toContain("2011.5.30.");
    expect(land(over, "2011-05-29").recognizedArea).toBe(900);
    expect(land(over, "2011-05-30").recognizedArea).toBe(300);
  });

  it("토지면적 ≤ 바닥면적이면 판정·고지 없음", () => {
    const r = land({ landArea: 300 }, "2027-06-01");
    expect(r.recognizedArea).toBe(300);
    expect(r.warnings).toEqual([]);
  });

  it("바닥 × 배율 안의 토지(900㎡)도 다목이면 종합합산 칸이 필요해진다", () => {
    const required = (over: Partial<Item>) =>
      propertyLandSplitRequiredFor({
        landTaxType: "separate_aggregate",
        publishedPrice: 4_500_000_000,
        targetDate: "2027-06-01",
        separateAggregateItem: { ...ITEM, landArea: 900, ...over },
      });
    expect(required({ ...DA, corporateOwned: "no" }).otherComprehensive).toBe(false);
    expect(required(DA).otherComprehensive).toBe(true);
  });
});
