/**
 * parity anchor (V-13) — 본인 신축 「건물(토지 제외)」의 건물분 가산세 범위(`selfBuiltHousingScope`)가 F-2 술어(`buildingStdTwoPartsApplies`)와 **같은 집합**인가.
 *
 * 계획서: docs/00-pm/donor-built-114-2-penalty-land-base.plan.md §4.3 ④ 기본안(새 import 없음) · V-13 · R-5.
 * scope 는 `building-std-two-parts.ts`를 import 하지 않고 자기 판정(매매 `selfBuiltActive` · 분리 `isSplitPayloadActive` · 부담부증여 종류 조건)으로 같은 집합을 만든다.
 * 특히 날짜 플래그 원본(`hasSeperateLandAcquisitionDate` — F-2)과 정규화 사본(`normalizeBuildingCauseInputs` — `isSplitPayloadActive`)이 갈리는 칸을 격자에 넣는다.
 * 나머지 축(본인 신축 · 신축 · 환산 · 5년 이내)은 켜 둔다 — 그 축은 주택과 같은 게이트다.
 */
import { describe, it, expect } from "vitest";
import { selfBuiltHousingScope } from "@/lib/calc/self-built-housing-scope";
import { selfBuiltBuildingExpropriationExcluded } from "@/lib/calc/self-built-housing-scope";
import { buildingStdTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const CAUSES = ["purchase", "gift", "inheritance", "carryover_gift", "newConstruction"] as const;
const TRANSFER_TYPES = ["regular", "", "burdened_gift"] as const;
// `selfOwns` 빈 값은 폼에 없다(타입 필수 · 정규화 `calc-wizard-asset-migrate-rental-split.ts`가 "both"로 채운다) — 격자에 넣지 않는다.
//   (넣으면 F-2는 "both"로, ④ `isSplitPayloadActive`는 분리로 읽어 갈린다 — 이 PR 전부터 있는 차이이고 scope 는 ④ 쪽을 따른다.)
const SELF_OWNS = ["both", "building_only", "land_only"] as const;
const DATE_FLAGS: Array<Partial<AssetForm>> = [
  { hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" },
  { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2015-05-01" },
  // 원본 플래그만 켜지고 날짜가 빈 잔재 · 날짜만 남은 잔재
  { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "" },
  { hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "2015-05-01" },
];

function asset(over: Partial<AssetForm>): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "building",
    acquisitionDate: "2022-01-10",
    useEstimatedAcquisition: true,
    isSelfBuilt: true,
    buildingType: "new",
    constructionDate: "2022-01-10",
    ...over,
  } as AssetForm;
}

describe("V-13 건물(토지 제외) 범위 = F-2 두 칸 술어", () => {
  const grid: Array<{ label: string; a: AssetForm }> = [];
  for (const acquisitionCause of CAUSES)
    for (const transferType of TRANSFER_TYPES)
      for (const selfOwns of SELF_OWNS)
        for (const d of DATE_FLAGS)
          grid.push({
            label: `${acquisitionCause}/${transferType || "빈값"}/${selfOwns}/${d.hasSeperateLandAcquisitionDate}:${d.landAcquisitionDate || "-"}`,
            a: asset({ acquisitionCause, transferType, selfOwns, ...d } as Partial<AssetForm>),
          });

  it.each([false, true])("isNonPrimary=%s — 격자 전 칸에서 두 판정이 같다", (isNonPrimary) => {
    const diff = grid
      .filter(({ a }) => (selfBuiltHousingScope(a, { transferDate: "2026-03-01", isNonPrimary }) !== null) !== buildingStdTwoPartsApplies(a))
      .map((g) => g.label);
    expect(diff).toEqual([]);
    // 격자가 양쪽 값을 모두 낸다(공허한 parity 방지)
    expect(grid.some(({ a }) => buildingStdTwoPartsApplies(a))).toBe(true);
    expect(grid.some(({ a }) => !buildingStdTwoPartsApplies(a))).toBe(true);
  });

  it("범위 안 건물은 부분 칸을 ③이 그린다는 표시(partsInAcqSection)를 싣는다 · 주택은 싣지 않는다", () => {
    expect(selfBuiltHousingScope(asset({ acquisitionCause: "purchase" }), { transferDate: "2026-03-01" })).toMatchObject({ method: "estimated", partsInAcqSection: true });
    expect(selfBuiltHousingScope(asset({ acquisitionCause: "purchase", assetKind: "housing" }), { transferDate: "2026-03-01" })).not.toHaveProperty("partsInAcqSection");
  });

  it("환산 × 영 §164⑨1호 공익수용 건물은 범위 밖(엔진 unreachableReason과 같은 조건 — 종전 base · ⑤ 고지) · 2호 공매·경락은 범위 안 · 감정은 무관", () => {
    const base = { acquisitionCause: "purchase" } as Partial<AssetForm>;
    const expr = asset({ ...base, transferCause: "public_expropriation" } as Partial<AssetForm>);
    expect(selfBuiltHousingScope(expr, { transferDate: "2026-03-01" })).toBeNull();
    expect(selfBuiltBuildingExpropriationExcluded(expr, { transferDate: "2026-03-01" })).toBe(true);
    // 1호가 2호보다 우선한다(두 플래그가 함께 켜진 잔재)
    expect(selfBuiltHousingScope(asset({ ...base, transferCause: "public_expropriation", isAuctionTransfer: true } as Partial<AssetForm>), { transferDate: "2026-03-01" })).toBeNull();
    const auction = asset({ ...base, isAuctionTransfer: true } as Partial<AssetForm>);
    expect(selfBuiltHousingScope(auction, { transferDate: "2026-03-01" })).toMatchObject({ method: "estimated", sec164_9: "auction", partsInAcqSection: true });
    expect(selfBuiltBuildingExpropriationExcluded(auction, { transferDate: "2026-03-01" })).toBe(false);
    // 고지 술어는 범위 안 자산·주택·게이트 닫힘(5년 경과)에서 거짓
    expect(selfBuiltBuildingExpropriationExcluded(asset(base), { transferDate: "2026-03-01" })).toBe(false);
    expect(selfBuiltBuildingExpropriationExcluded(asset({ ...base, assetKind: "housing", transferCause: "public_expropriation" } as Partial<AssetForm>), { transferDate: "2026-03-01" })).toBe(false);
    expect(selfBuiltBuildingExpropriationExcluded(expr, { transferDate: "2027-03-01" })).toBe(false);
    expect(
      selfBuiltHousingScope(asset({ ...base, transferCause: "public_expropriation", useEstimatedAcquisition: false, isAppraisalAcquisition: true } as Partial<AssetForm>), { transferDate: "2026-03-01" }),
    ).toMatchObject({ method: "appraisal" });
  });
});
