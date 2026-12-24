/**
 * parity anchor (V-13) — 이월과세 증여자 신축 「건물(토지 제외)」의 건물분 입력 술어가 F-2 양도시 두 칸 술어 안에 있다.
 *
 * 계획서: docs/00-pm/donor-built-114-2-penalty-land-base.plan.md §4.4 ④ 기본안(새 import 없음 · R-5) — PR-2.
 * `donorBuiltNeedsHousingSplit`(건물분)는 `building-std-two-parts.ts`를 import하지 않고 `donorBuiltApplicable`(부담부증여·파트 이월과세·
 * 소유자 분리·토지 취득일 다름을 이미 뺀다) 안에서만 쓰인다. 그 집합의 자산은 모두 기준시가 = 토지분 + 건물분(`buildingStdTransferTwoPartsApplies`)이어야
 * 판매 블록이 읽기 전용 합계로 바뀌고(`BuildingSaleStdParts`) 양도 당시 두 칸이 한 번만 그려진다.
 */
import { describe, expect, it } from "vitest";
import { buildingStdTransferTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { donorBuiltActive, donorBuiltBuildingBase, donorBuiltBuildingTransferPartsInSection, donorBuiltNeedsHousingSplit } from "@/lib/calc/donor-built-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const base = (over: Partial<AssetForm>, co: Partial<NonNullable<AssetForm["carryover"]>>): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "building", acquisitionCause: "carryover_gift", transferType: "regular", acquisitionDate: "2024-05-01",
    acquisitionArea: "100", transferArea: "100",
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2022-01-10", useEstimatedAcquisition: true, estimationMode: "general",
      donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "340000000", donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10", ...co,
    },
    ...over,
  }) as AssetForm;

describe("V-13 — donorBuiltActive ∧ 건물분(split) ⇒ buildingStdTransferTwoPartsApplies", () => {
  const cells: { label: string; a: AssetForm; isNonPrimary: boolean }[] = [];
  for (const transferType of ["regular", "burdened_gift"] as const)
    for (const selfOwns of ["both", "building_only", "land_only"] as const)
      for (const dates of ["none", "flag", "flag+date", "date-only"] as const)
        for (const carryoverDonorSplit of [false, true])
          for (const residue of [false, true])
            for (const donorBuiltType of ["new", "extension", ""] as const)
              for (const transferCause of ["general", "public_expropriation"] as const)
                for (const isNonPrimary of [false, true]) {
                  const a = base(
                    {
                      transferType, selfOwns, carryoverDonorSplit, transferCause, useEstimatedAcquisition: residue,
                      hasSeperateLandAcquisitionDate: dates === "flag" || dates === "flag+date",
                      landAcquisitionDate: dates === "flag+date" || dates === "date-only" ? "2010-01-01" : "",
                    } as Partial<AssetForm>,
                    { donorBuiltType },
                  );
                  cells.push({ label: `${transferType}/${selfOwns}/${dates}/C${carryoverDonorSplit}/잔재${residue}/${donorBuiltType || "미선택"}/${transferCause}/${isNonPrimary ? "2nd" : "1st"}`, a, isNonPrimary });
                }

  it(`격자 ${cells.length}칸 — 건물분 입력을 받는 칸은 모두 F-2 양도시 두 칸 경로다 · 공허하지 않다`, () => {
    let inScope = 0;
    for (const { label, a, isNonPrimary } of cells) {
      const split = donorBuiltBuildingTransferPartsInSection(a, { transferDate: "2026-02-16", isNonPrimary });
      expect(split, label).toBe(donorBuiltActive(a, { transferDate: "2026-02-16", isNonPrimary }) && donorBuiltNeedsHousingSplit(a, { transferDate: "2026-02-16" }));
      if (!split) continue;
      inScope++;
      expect(buildingStdTransferTwoPartsApplies(a, { isNonPrimary }), label).toBe(true);
    }
    expect(inScope).toBeGreaterThan(3);
  });

  it("건물 경로 판정 — 신축만 · 부담부증여 제외 · 1호 공익수용은 1호가 엔진에 닿을 때만 고지 경로 · 주택·토지는 해당 없음", () => {
    const ctx = { transferDate: "2026-02-16" };
    expect(donorBuiltBuildingBase(base({}, {}))).toBe("split");
    expect(donorBuiltBuildingBase(base({}, { donorBuiltType: "extension" }))).toBeUndefined();
    expect(donorBuiltBuildingBase(base({}, { donorBuiltType: "" }))).toBeUndefined();
    expect(donorBuiltBuildingBase(base({ transferType: "burdened_gift" }, {}))).toBeUndefined();
    // 리뷰 반영(§15.7): 이월과세 화면 경로는 자산 수준 환산 플래그가 꺼져 1호(보상액)가 엔진에 닿지 않는다 — 건물분 경로(수정 전 "expropriation_excluded")
    expect(donorBuiltBuildingBase(base({ transferCause: "public_expropriation" }, {}), ctx)).toBe("split");
    expect(donorBuiltNeedsHousingSplit(base({ transferCause: "public_expropriation" }, {}), ctx)).toBe(true);
    // 자산 수준 환산 잔재가 켜져 ④가 보상액을 싣는 경우만 고지 경로 — ④ `exprCompensationSendGates().perSqm`과 같은 술어
    const live = base({ transferCause: "public_expropriation", useEstimatedAcquisition: true }, {});
    expect(donorBuiltBuildingBase(live, ctx)).toBe("expropriation_excluded");
    expect(donorBuiltNeedsHousingSplit(live, ctx)).toBe(false);
    // 양도일 2009-02-04 전이면 1호가 닿지 않는다(같은 게이트)
    expect(donorBuiltBuildingBase(live, { transferDate: "2009-02-03" })).toBe("split");
    expect(donorBuiltBuildingBase(base({ assetKind: "housing" }, {}))).toBeUndefined();
    expect(donorBuiltNeedsHousingSplit(base({ assetKind: "housing" }, {}))).toBe(true);
    expect(donorBuiltNeedsHousingSplit(base({ assetKind: "land" }, {}))).toBe(false);
  });
});
