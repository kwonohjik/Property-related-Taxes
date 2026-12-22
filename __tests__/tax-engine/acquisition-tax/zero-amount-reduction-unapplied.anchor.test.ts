/**
 * 감면 요건은 성립했지만 감면액 0원인 상세 — 취득세 감면 후속 리뷰 2026-12-22 AF-09(G4-02·G1-01)
 *
 * §80 초과액이 이번 취득 과세표준 전부이거나, §92·§73 전액 면제 뒤 남은 세액이 0이면 §80·§58의3·§29① 상세가 「성립 · 0원」으로
 * 남아 「○○ 감면 적용 — … 추징」·「85%만 감면했습니다」·결합 확인 필요 고지를 결과 경고와 카드에 남겼다(세액은 정상).
 * AR-08 `markUnselected`·`dropUnselectedWarnings`와 같은 방식으로 「감면액 0원 — 미적용」 처리하고 적용·추징 고지를 뺀다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { notAppliedHeading } from "../../../lib/tax-engine/acquisition-reduction-unselected";
import { bought, fr, su } from "./business-fixtures";
import { buy, cal, vet } from "../_helpers/veteran-calamity";
import { replBuy } from "../_helpers/replacement";

type Detail = { isEligible: boolean; amount?: number; ineligibleReasons: string[]; warnings: readonly string[] } | undefined;
const expectZeroUnapplied = (d: Detail) => {
  expect(d?.isEligible).toBe(false);
  expect(d?.amount).toBe(0);
  expect(d?.warnings).toEqual([]);
  expect(d?.ineligibleReasons.at(-1)?.startsWith("감면액 0원 —")).toBe(true);
  expect(notAppliedHeading(d?.ineligibleReasons)).toBe("감면액 0원 — 감면 미적용");
};
const FACTORY_NOTICE = /공장의 지방 이전 감면 적용|결합 방식은 직접 해석례/;

// 이전 전 0 · 이전 후 토지 12억 + 건물 8억 → 초과액 20억 × 12/20 = 12억 ≥ 이번 토지 과세표준(전부 초과액)
const allExcess = { factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 0, factoryRelocNewLandTotal: 1_200_000_000, factoryRelocNewBuildingTotal: 800_000_000 } as const;
const corpBuilding = (price: number, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    acquiredBy: "corporation", houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: false,
    propertyType: "building", acquisitionCause: "purchase", reportedPrice: price, balancePaymentDate: "2026-12-15", registrationDate: "2026-12-20", ...x,
  } as AcquisitionTaxInput);
const cal0 = { isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: 100, calamityNewFloorArea: 100, calamityBuildingValue: 1_000_000_000 } as const;

describe("AF-09 §80 초과액 = 과세표준 전부(감면액 0원)", () => {
  it("F1 토지 1억 단독 — 세액 그대로(감면 없음) · 상세 「감면액 0원 — 미적용」 · 적용·결합 고지 없음", () => {
    const r = bought("land", 100_000_000, fr(allExcess));
    expect(r.reductionType).toBeUndefined();
    expect(r.reductionAmount).toBe(0);
    expectZeroUnapplied(r.factoryRelocDetail);
    expect(r.factoryRelocDetail?.ineligibleReasons.at(-1)).toContain("초과액");
    expect(r.warnings.filter((w) => FACTORY_NOTICE.test(w))).toEqual([]);
  });

  it("H1 + 창업중소기업 성립 — 창업 감면만 적용 고지 · 공장 고지 없음", () => {
    const r = bought("land", 100_000_000, { ...fr(allExcess), ...su() });
    expect(r.reductionType).toBe("startup");
    expect(r.reductionAmount).toBe(3_000_000);
    expectZeroUnapplied(r.factoryRelocDetail);
    expect(r.warnings.some((w) => w.startsWith("창업중소기업 감면 적용"))).toBe(true);
    expect(r.warnings.filter((w) => FACTORY_NOTICE.test(w))).toEqual([]);
  });

  it("대조: 초과액 없는 §80 단독은 성립 · 적용 고지 유지", () => {
    const r = bought("land", 1_000_000_000, fr());
    expect(r.factoryRelocDetail?.isEligible).toBe(true);
    expect(r.factoryRelocDetail?.amount).toBeGreaterThan(0);
    expect(r.warnings.some((w) => w.startsWith("공장의 지방 이전 감면 적용"))).toBe(true);
  });
});

describe("AF-09 먼저 적용한 감면(§92·§73)이 전액 면제해 남은 세액 0", () => {
  it("Z1 법인 건물 10억 · §92 전액 + §80 → 납부 0 · §80 상세 「감면액 0원」(먼저 적용한 천재지변 피해 감면 뒤)", () => {
    const r = corpBuilding(1_000_000_000, { ...cal0, ...fr() });
    expect(r.totalTaxAfterReduction).toBe(0);
    expectZeroUnapplied(r.factoryRelocDetail);
    expect(r.factoryRelocDetail?.ineligibleReasons.at(-1)).toContain("천재지변 피해 감면");
    expect(r.warnings.filter((w) => FACTORY_NOTICE.test(w))).toEqual([]);
  });

  it("Z3 §92 전액 + §58의3 → 창업 상세 「감면액 0원」 · 「창업중소기업 감면 적용」 고지 없음", () => {
    const r = corpBuilding(1_000_000_000, { ...cal0, ...su() });
    expect(r.totalTaxAfterReduction).toBe(0);
    expectZeroUnapplied(r.startupDetail);
    expect(r.warnings.filter((w) => w.startsWith("창업중소기업 감면 적용"))).toEqual([]);
  });

  it("P1 주택 3억 59㎡ · §92 전액 + §29①(기존 감면도 같은 규칙) → 국가유공자 대부금 상세 「감면액 0원」 · 면제 적용 고지 없음", () => {
    const r = buy("housing", 300_000_000, { areaSqm: 59, ...cal({ calamityBuildingValue: 300_000_000 }), ...vet, veteranLoanAmount: 300_000_000 });
    expect(r.reductionType).toBe("calamity");
    expectZeroUnapplied(r.veteranLoanDetail);
    expect(r.warnings.filter((w) => w.includes("면제 적용 — 최소납부 85% 적용 제외"))).toEqual([]);
  });

  it("P2 법인 건물 10억 · §73 전액(보상금 ≥ 가액) + §80 → §80 상세 「감면액 0원」", () => {
    const r = replBuy(1_000_000_000, 1_000_000_000, "2026-12-15", {
      propertyType: "building", acquiredBy: "corporation", areaSqm: undefined, replacementBasisDate: "2025-12-20", replacementContractDate: "2026-11-01", ...fr(),
    });
    expect(r.replacementDetail?.isEligible).toBe(true);
    expectZeroUnapplied(r.factoryRelocDetail);
    expect(r.warnings.filter((w) => FACTORY_NOTICE.test(w))).toEqual([]);
  });
});

describe("AF-09 보완 — 먼저 적용한 감면 뒤 세액이 남아 있으면 0원 사유는 그 감면의 초과액", () => {
  it("P3 법인 건물 10억 · §73 보상 8억(뒤 남은 세액 8,000,000) + §80 초과액 = 과세표준 전부 → 사유 「초과액」 · 「먼저 적용한」 아님", () => {
    const r = replBuy(1_000_000_000, 800_000_000, "2026-12-15", {
      propertyType: "building", acquiredBy: "corporation", areaSqm: undefined, replacementBasisDate: "2025-12-20", replacementContractDate: "2026-11-01",
      ...fr({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 0, factoryRelocNewLandTotal: 0, factoryRelocNewBuildingTotal: 1_000_000_000 }),
    });
    // 세액은 그대로 — §73 감면 32,000,000 · 감면 뒤 9,200,000
    expect(r.reductionType).toBe("replacement");
    expect(r.reductionAmount).toBe(32_000_000);
    expect(r.totalTaxAfterReduction).toBe(9_200_000);
    expectZeroUnapplied(r.factoryRelocDetail);
    const why = r.factoryRelocDetail?.ineligibleReasons.at(-1);
    expect(why).toContain("초과액(1,000,000,000원)");
    expect(why).not.toContain("먼저 적용한");
  });
});

