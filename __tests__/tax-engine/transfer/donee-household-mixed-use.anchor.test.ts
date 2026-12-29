/**
 * 겸용주택 × 부담부증여 × 같은 세대 수증자 — 단건 엔진과 같은 leaf(`one-house/donee-household.ts`)가 겸용 진입부에도 걸린다.
 * 시료: `mixed-use-burdened-gift.anchor.test.ts` F1(주택 100㎡·상가 100㎡ · 시가 15억 · 채무 6억 · 취득 2010-03-15 · 증여 2024-03-01) + 세대 2주택.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import { makeMockRates } from "../_helpers/mock-rates";

const ACQ = new Date("2010-03-15");
const run = (info: Partial<BurdenedGiftInfo>, over: Partial<MixedUseAssetInput>) =>
  calcMixedUseTransferTax(1, new Date("2024-03-01"), {
    isMixedUseHouse: true, commercialBuildingBaseArea: 99_999, residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
    landAcquisitionDate: ACQ, buildingAcquisitionDate: ACQ,
    transferStandardPrice: { housingPrice: 600e6, commercialBuildingPrice: 100e6, landPricePerSqm: 5_000_000, housingBuildingPrice: 100e6 },
    acquisitionStandardPrice: { housingPrice: 300e6, commercialBuildingPrice: 50e6, landPricePerSqm: 2_500_000, housingBuildingPrice: 50e6 },
    residencePeriodYears: 10, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false, isOneHousehold: true, householdHousingCountForExclusion: 2,
    acquisitionCause: "purchase",
    burdenedGift: {
      valuationMode: "sangjeungbeop_market", lendingDepositTotal: 0, mortgageDebtAmount: 600e6, annualRentTotal: 0, marketValueAtTransfer: 1_500_000_000,
      acquisitionMethod: "actual", actualAcquisitionTotal: 700e6, landStdPriceAtTransfer: 0, buildingStdPriceAtTransfer: 1_200_000_000,
      landStdPriceAtAcquisition: 0, buildingStdPriceAtAcquisition: 600e6, donorRelation: "lineal_descendant",
      debtAttribution: { housing: 0, commercial: 0, unallocated: 600e6 }, housingAppraisal: { exists: false }, ...info,
    },
    ...over,
  } as MixedUseAssetInput, makeMockRates() as never);

const TEMP: Partial<MixedUseAssetInput> = { temporaryTwoHouse: { previousAcquisitionDate: ACQ, newAcquisitionDate: new Date("2023-01-02") } };

describe("겸용 × 부담부증여 — 받는 사람의 세대", () => {
  it("①일시적 2주택: 별도세대 주택분 비과세(M-1과 같은 25,125,000) · 같은 세대·배우자·미입력 과세(M-0과 같은 69,094,001)", () => {
    const separate = run({ doneeSameHousehold: false }, TEMP);
    expect(separate.housingPart.isExempt).toBe(true);
    expect(separate.total.determinedTax).toBe(25_125_000);
    for (const info of [{ doneeSameHousehold: true }, { donorRelation: "spouse" as const, doneeSameHousehold: false }, {}]) {
      const r = run(info, TEMP);
      expect(r.housingPart.isExempt).toBe(false);
      expect(r.total.determinedTax).toBe(69_094_001);
      expect(r.warnings.filter((w) => w.includes("일시적 2주택(§155①)"))).toHaveLength(1);
    }
  });
  it("세대의 주택이 그 한 채뿐이면 배우자에게 넘겨도 비과세 · 고지 없음", () => {
    const r = run({ donorRelation: "spouse" }, { isOneHouseExempt: true, householdHousingCountForExclusion: 1 });
    expect(r.housingPart.isExempt).toBe(true);
    expect(r.warnings.some((w) => w.includes("같은 세대"))).toBe(false);
  });
});
