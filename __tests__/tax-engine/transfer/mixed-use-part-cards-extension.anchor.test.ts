/**
 * anchor — 함께 양도 파트 카드 × 주택 부분 증축(`houseExtension`) : 카드 합 = 단건.
 *
 * 종전엔 파트 카드 빌더가 증축 몫을 카드에 싣지 않아 증축을 넣으면 카드 합 과세표준이 단건보다 작았다(양도 10억·토지 1,000㎡·증축 80→100㎡ 시료에서 11,493,600 —
 * 주택분 증축 몫 8,370,000 → 장특 24% 뒤 6,361,200 + 상가분 5,460,000 → 장특 6% 뒤 5,132,400). 1구·1동 공통이었다.
 * 수정: 주택 부수토지 카드는 `houseExtensionLandShare`(엔진 `extensionLandPart.gain`)를 받아 같은 식으로 과세하고, 상가분은 «상가 부수토지(증축 증가분)» 카드로 떼어낸다.
 *
 * 기대값의 출처 — 수치 기대값은 `mixed-use-nbl-oh17-dong-extension-override.anchor.test.ts`(손계산)에 있다. 여기는 격자 전수 대조(단건 엔진 = 독립 경로)다.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const TD = new Date("2024-06-01");
const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true, ...over,
});
const companion = (price: number): TransferTaxItemInput =>
  ({
    propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: price, acquisitionPrice: 0, expenses: 0,
    transferDate: TD, acquisitionDate: new Date("2021-06-01"), isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 36,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
  }) as TransferTaxItemInput;

// [주거 연면적, 주택 외 연면적, 증축 전 주거 연면적, 증축 전 정착면적] — 본문(주거 > 주택 외)·단서(주거 < 주택 외)·층만 올린 증축·정착면적이 늘어난 증축
const AREAS = [
  [150, 100, 120, 80],
  [150, 100, 90, 100],
  [100, 150, 60, 100],
  [200, 100, 120, 60],
] as const;

describe("파트 카드 합 = 단건 — 증축 격자(양도가 3 × 토지 3 × 구분 2 × 면적 4)", () => {
  const seen = { housingExt: 0, commercialExt: 0, cases: 0 };
  for (const price of [1_000_000_000, 1_500_000_000, 2_000_000_000]) {
    for (const land of [200, 300, 1000]) {
      for (const unit of ["dong", "gu"] as const) {
        for (const [res, non, pre, preFp] of AREAS) {
          const name = `양도 ${price / 100_000_000}억 · 토지 ${land}㎡ · ${unit} · 주거 ${res}/주택 외 ${non} · 증축 전 ${pre}/${preFp}`;
          it(name, () => {
            const a = asset({
              totalLandArea: land, buildingUnit: unit, residentialFloorArea: res, nonResidentialFloorArea: non,
              houseExtension: { extensionDate: new Date("2024-01-01"), preExtensionResidentialFloorArea: pre, preExtensionFootprintArea: preFp },
            });
            let single;
            try {
              single = calc(price, TD, a, rates);
            } catch (e) {
              // 1구(주거 ≥ 50%)와 증축은 함께 계산하지 않는다(엔진 가드) — 그 조합은 카드도 같은 가드에 걸린다.
              expect(String((e as Error).message)).toContain("증축");
              expect(() => buildMixedUsePartCards(companion(price), withIdentityHousingBuildingStd(a), price, TD, rates, "c1", "자산 2")).toThrow();
              return;
            }
            const cards = buildMixedUsePartCards(companion(price), withIdentityHousingBuildingStd(a), price, TD, rates, "c1", "자산 2");
            const agg = calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates);
            expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
            expect(Math.abs(agg.determinedTax - single.total.transferTax)).toBeLessThanOrEqual(1);
            seen.cases++;
            if (single.housingPart.extensionLandPart) seen.housingExt++;
            if (single.commercialPart.extensionLandGain) seen.commercialExt++;
          });
        }
      }
    }
  }
  it("격자가 증축 몫을 실제로 지났다(빈 통과 방지) — 주택분 증축 · 상가분 증축 둘 다", () => {
    expect(seen.housingExt).toBeGreaterThanOrEqual(40);
    expect(seen.commercialExt).toBeGreaterThanOrEqual(10);
  });
});
