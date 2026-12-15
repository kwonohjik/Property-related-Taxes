/**
 * 집행기준 104의3-168의11-23 — 무주택 1세대가 1필지의 나지를 타인과 공동소유한 경우:
 * 「해당 1세대가 소유하는 **지분의** 토지면적 660㎡ 이내는 무주택 기간 동안 사업용 토지」(영 §168의11①13호).
 *
 * 종전에는 전체 필지 면적에 660㎡를 대고 지분율은 나중에 곱했다 — 지분 500㎡(필지 1,000㎡ × 1/2)가 0.34로 일부 비사업용이었다.
 * 단독 소유(지분율 없음·1)는 종전과 같아야 한다(1,000㎡ → 660 사업용 · 340 비사업용 · 0.34).
 */
import { describe, it, expect } from "vitest";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { resolveAreaLimit } from "@/lib/tax-engine/non-business-land/other-land-area-limit";
import { vacantLotAreaLimitWhole, vacantLotHousePeriodsRead, vacantLotWithinAreaLimit } from "@/lib/tax-engine/non-business-land/other-land-vacant-lot-history";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { vacantLotHousePeriodsPrecondition } from "@/lib/calc/nbl-vacant-lot-household-scope";
import { deriveOwnershipRatio } from "@/lib/calc/nbl-ownership-ratio";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import type { NonBusinessLandInput, OtherLandUsage } from "@/lib/tax-engine/non-business-land/types";

const R = DEFAULT_NON_BUSINESS_LAND_RULES;
const d = (s: string) => new Date(`${s}T00:00:00Z`);

function vacant(landArea: number, ratio?: number): NonBusinessLandInput {
  return {
    landType: "other_land",
    landArea,
    zoneType: "management",
    acquisitionDate: d("2014-01-01"),
    transferDate: d("2024-01-01"),
    otherLand: { propertyTaxType: "comprehensive", hasBuilding: false, isRelatedToResidenceOrBusiness: true, relatedBusinessType: "vacant_lot_1household" },
    businessUsePeriods: [],
    gracePeriods: [],
    ...(ratio !== undefined ? { ownerProfile: { ownershipRatio: ratio } } : {}),
  } as NonBusinessLandInput;
}

describe("[NBL-13호-공동소유] 660㎡는 지분 면적 기준", () => {
  it("단독 소유는 종전 그대로 — 1,000㎡ → 660 사업용 · 340 비사업용 · 0.34", () => {
    const j = judgeNonBusinessLand(vacant(1000), R);
    expect(j.isNonBusinessLand).toBe(true);
    expect(j.areaProportioning?.businessArea).toBe(660);
    expect(j.surcharge.nonBusinessAreaRatio).toBe(0.34);
  });

  it("지분율 1(전체 소유)도 단독과 같다", () => {
    expect(judgeNonBusinessLand(vacant(1000, 1), R).surcharge.nonBusinessAreaRatio).toBe(0.34);
  });

  it.each([
    [1000, 0.5, "지분 500㎡"],
    [1200, 0.5, "지분 600㎡"],
    [1320, 0.5, "지분 660㎡ — 한도와 같다"],
  ])("필지 %d㎡ × 지분 %s (%s) → 전부 사업용", (area, ratio) => {
    const j = judgeNonBusinessLand(vacant(area, ratio), R);
    expect(j.isNonBusinessLand).toBe(false);
    expect(j.surcharge.nonBusinessAreaRatio).toBe(0);
  });

  it("지분 700㎡(1,400㎡ × 1/2) → 지분 면적 40㎡만 비사업용 (비율 80/1,400)", () => {
    const j = judgeNonBusinessLand(vacant(1400, 0.5), R);
    expect(j.isNonBusinessLand).toBe(true);
    expect(j.surcharge.nonBusinessAreaRatio).toBe(0.0571);
    expect(j.areaProportioning?.businessArea).toBe(660);
    expect(j.areaProportioning?.nonBusinessArea).toBe(40);
  });

  it("경계 — 지분 660㎡ 이내(1,320.00)는 사업용, 1,330㎡(지분 665㎡)는 초과분이 생긴다", () => {
    // 초과가 매우 작아 비율이 4자리로 0이면 사업용으로 본다(V9-I Q-7 (나)) — 그래서 경계 바로 위(1,320.01)가 아니라 비율이 0이 아닌 값으로 쓴다.
    expect(judgeNonBusinessLand(vacant(1320, 0.5), R).isNonBusinessLand).toBe(false);
    expect(judgeNonBusinessLand(vacant(1330, 0.5), R).isNonBusinessLand).toBe(true);
  });

  it("지분 1/3 — 필지 1,980㎡(지분 660㎡)까지 사업용, 2,000㎡는 초과", () => {
    expect(judgeNonBusinessLand(vacant(1980, 1 / 3), R).isNonBusinessLand).toBe(false);
    expect(judgeNonBusinessLand(vacant(2000, 1 / 3), R).isNonBusinessLand).toBe(true);
  });
});

describe("[NBL-13호-공동소유] 한도·술어가 같은 값을 쓴다", () => {
  it("vacantLotAreaLimitWhole — 660 ÷ 지분율, 지분율이 없거나 1 이상·0 이하·비정상이면 660", () => {
    expect(vacantLotAreaLimitWhole()).toBe(660);
    expect(vacantLotAreaLimitWhole(1)).toBe(660);
    expect(vacantLotAreaLimitWhole(0.5)).toBe(1320);
    expect(vacantLotAreaLimitWhole(1 / 3)).toBe(1980);
    expect(vacantLotAreaLimitWhole(0)).toBe(660);
    expect(vacantLotAreaLimitWhole(-0.5)).toBe(660);
    expect(vacantLotAreaLimitWhole(Number.NaN)).toBe(660);
  });

  it("resolveAreaLimit(13호) — 세 번째 인자로 지분율을 받고, 다른 호는 영향 없다", () => {
    const o13 = { relatedBusinessType: "vacant_lot_1household" } as OtherLandUsage;
    expect(resolveAreaLimit(o13, "management")).toBe(660);
    expect(resolveAreaLimit(o13, "management", 0.5)).toBe(1320);
    const hatchang = { relatedBusinessType: "hatchang", maxAnnualArea: 100 } as OtherLandUsage;
    expect(resolveAreaLimit(hatchang, "management", 0.5)).toBe(resolveAreaLimit(hatchang, "management"));
  });

  it("vacantLotWithinAreaLimit — 지분 면적 기준", () => {
    expect(vacantLotWithinAreaLimit(1000)).toBe(false);
    expect(vacantLotWithinAreaLimit(1000, 0.5)).toBe(true);
    expect(vacantLotWithinAreaLimit(1400, 0.5)).toBe(false);
  });

  it("행 읽기 술어 — 꼬리 건물 + 이력 changed 일 때 면적이 지분 기준으로 판정된다", () => {
    const base = { relatedBusinessType: "vacant_lot_1household", tailHasBuilding: true, historyChanged: true, historyDeemedBlocked: false, landArea: 1000 };
    expect(vacantLotHousePeriodsRead(base)).toBe(false);
    expect(vacantLotHousePeriodsRead({ ...base, ownershipRatio: 0.5 })).toBe(true);
  });
});

describe("[NBL-13호-공동소유] 화면·전송 쪽 필요조건이 엔진과 같은 면적 기준을 쓴다", () => {
  const base = () => ({
    ...makeDefaultAsset(1),
    nblUseDetailedJudgment: true,
    nblLandType: "other_land" as const,
    nblOtherRelatedBusinessType: "vacant_lot_1household" as const,
    nblOtherHasBuilding: true,
    nblOtherStateHistoryMode: "changed" as const,
    acquisitionArea: "1000",
  });

  it("deriveOwnershipRatio — 분자/분모(%)에서 파생, 단독은 1", () => {
    expect(deriveOwnershipRatio({ ...base() })).toBe(1);
    expect(deriveOwnershipRatio({ ...base(), ownershipNumerator: "50", ownershipDenominator: "100" })).toBe(0.5);
  });

  it("필지 1,000㎡ + 건물 있는 꼬리 + 이력 changed — 단독이면 행을 읽지 않고(660 초과), 지분 1/2이면 읽는다(지분 500㎡)", () => {
    expect(vacantLotHousePeriodsPrecondition(base())).toBe(false);
    expect(vacantLotHousePeriodsPrecondition({ ...base(), ownershipNumerator: "50", ownershipDenominator: "100" })).toBe(true);
  });
});
