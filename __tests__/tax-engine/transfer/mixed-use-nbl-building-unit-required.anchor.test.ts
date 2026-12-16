/**
 * anchor — 겸용주택 «건물의 구분(1동/1구)» 필수 판정·가드·⑫·⑧·④ (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` PR-B)
 *
 * 한 술어(`isMixedBuildingUnitSelectionRequired`)를 ⑤(노출)·④(전송)·⑧(검증)·⑫(Zod)·엔진 가드가 같이 읽는다 — «⑧ 통과 ↔ ⑫ 400» 모순이 없어야 한다.
 * ⚠️ 이 파일은 시드 보정 헬퍼(`withIdentityHousingBuildingStd*` — 미선택을 1동으로 채운다)를 거치지 않는다. 기본값이 필수 가드를 가리기 때문이다.
 */
import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import {
  isMixedBuildingUnitSelectionRequired,
  mixedBuildingUnitMatters,
  mixedUnitGuHasWholeExcess,
  MIXED_BUILDING_UNIT_REQUIRED_MESSAGE,
  MIXED_UNIT_GU_EXTENSION_DETAIL,
} from "@/lib/tax-engine/mixed-use-building-unit-required";
import { refineMixedBuildingUnitSelected } from "@/lib/api/transfer-tax-schema-mixed-unit-refine";
import { validateMixedUseAreas } from "@/lib/calc/transfer-tax-validate-mixed-area";
import { collectWithFields } from "@/lib/calc/transfer-tax-validate-field";
import { buildMixedUsePayload } from "@/lib/calc/transfer-tax-api-mixed-use";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { makeMockRates } from "../_helpers/mock-rates";
import { mixedUseExcessLand, CASE14_TRANSFER_DATE } from "../_helpers/mixed-use-fixture";

/** 주거 100 / 비주거 100 · 정착 100 · 수도권 주거 3배 — 한도 300㎡ */
const base = {
  residentialFloorArea: 100,
  nonResidentialFloorArea: 100,
  buildingFootprintArea: 100,
  isMetropolitanArea: true as boolean | undefined,
  zoneType: "residential",
};
const D = new Date("2024-06-01");

describe("술어 — isMixedBuildingUnitSelectionRequired / mixedBuildingUnitMatters", () => {
  it("주거 ≥ 비주거 + 배율 초과(어느 해석이든) + 미선택 → 필수", () => {
    expect(isMixedBuildingUnitSelectionRequired({ ...base, totalLandArea: 1000 }, D)).toBe(true);
  });
  it("선택했으면 필수가 아니다(영향은 있다 — 칸은 계속 보인다)", () => {
    const a = { ...base, totalLandArea: 1000, buildingUnit: "gu" as const };
    expect(isMixedBuildingUnitSelectionRequired(a, D)).toBe(false);
    expect(mixedBuildingUnitMatters(a, D)).toBe(true);
  });
  it("초과가 없으면(토지 200 ≤ 한도) 묻지 않는다 — 선택이 세액과 무관", () => {
    expect(isMixedBuildingUnitSelectionRequired({ ...base, totalLandArea: 200 }, D)).toBe(false);
    expect(mixedBuildingUnitMatters({ ...base, totalLandArea: 200 }, D)).toBe(false);
  });
  it("주거 50% 미만이면 묻지 않는다(1구여도 종전 — 계획서 Q-2 안 B)", () => {
    expect(isMixedBuildingUnitSelectionRequired({ ...base, residentialFloorArea: 99.99, totalLandArea: 1000 }, D)).toBe(false);
  });
  it("정확히 50%는 묻는다(§106②2호 «이상»)", () => {
    expect(isMixedBuildingUnitSelectionRequired({ ...base, residentialFloorArea: 100, nonResidentialFloorArea: 100, totalLandArea: 1000 }, D)).toBe(true);
  });
  it("🔑 주거 > 비주거(OH-17 후보)에서도 묻는다 — 1동 쪽을 max(안분, 전체)로 두면 질문이 사라져 비과세가 아닌 1구 건물이 조용히 1동으로 계산된다", () => {
    expect(isMixedBuildingUnitSelectionRequired({ ...base, residentialFloorArea: 150, totalLandArea: 1000 }, D)).toBe(true);
  });
  it("수도권 미선택이면 두 배율 중 하나라도 초과가 있을 때 묻는다 — 수도권 3배 한도 300 vs 그 밖 5배 한도 500", () => {
    const a = { ...base, isMetropolitanArea: undefined, totalLandArea: 400 };
    expect(isMixedBuildingUnitSelectionRequired(a, D)).toBe(true); // 3배에서 초과 100
    expect(isMixedBuildingUnitSelectionRequired({ ...a, isMetropolitanArea: false }, D)).toBe(false); // 5배 한도 500 안
  });
  it("mixedUnitGuHasWholeExcess — 1구(주거 ≥ 50%)에서 전체 토지 기준 초과 여부", () => {
    expect(mixedUnitGuHasWholeExcess({ ...base, totalLandArea: 1000 }, D)).toBe(true);
    expect(mixedUnitGuHasWholeExcess({ ...base, totalLandArea: 300 }, D)).toBe(false); // 한도 300 = 토지 300
    expect(mixedUnitGuHasWholeExcess({ ...base, residentialFloorArea: 99, totalLandArea: 1000 }, D)).toBe(false);
  });
});

describe("엔진 가드 — 미선택 + 필수면 던진다(1동으로 간주해 계산하지 않는다)", () => {
  const std = { housingPrice: 2_000_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 6_100_000, housingBuildingPrice: 700_000_000 };
  const acq = { housingPrice: 800_000_000, commercialBuildingPrice: 30_000_000, landPricePerSqm: 2_380_000, landPricePerSqmAtBuildingAcq: 2_380_000, housingBuildingPrice: 400_000_000 };
  const asset = (over: object) => ({ ...mixedUseExcessLand({ residentialFloorArea: 500, nonResidentialFloorArea: 333.06, isOneHouseExempt: false, transferStandardPrice: std, acquisitionStandardPrice: acq }), ...over }) as never;
  const run = (over: object) => calcMixedUseTransferTax(8_000_000_000, CASE14_TRANSFER_DATE, asset(over), makeMockRates());

  it("미선택 → INVALID_INPUT 문구", () => {
    expect(() => run({})).toThrow(MIXED_BUILDING_UNIT_REQUIRED_MESSAGE);
  });
  it("1동·1구를 고르면 계산한다", () => {
    expect(() => run({ buildingUnit: "dong" })).not.toThrow();
    expect(() => run({ buildingUnit: "gu" })).not.toThrow();
  });
  it("묻는 순서 — 건물의 구분이 수도권 여부보다 먼저(둘 다 미선택이면 건물 구분 오류)", () => {
    expect(() => run({ isMetropolitanArea: undefined })).toThrow(MIXED_BUILDING_UNIT_REQUIRED_MESSAGE);
  });
  it("1구 + 주택 부분 증축 + 전체 토지 기준 초과 → 증축 충돌 문구(⑧·⑫와 같은 DETAIL)", () => {
    expect(() => run({ buildingUnit: "gu", houseExtension: { extensionDate: new Date("2015-01-01"), preExtensionResidentialFloorArea: 300, preExtensionFootprintArea: 60 } })).toThrow(MIXED_UNIT_GU_EXTENSION_DETAIL);
  });
});

describe("⑫ Zod refine — 단건·컴패니언, 판정은 엔진 leaf와 같다", () => {
  const issuesOf = (data: Parameters<typeof refineMixedBuildingUnitSelected>[0]) => {
    const out: { path: (string | number)[]; message: string }[] = [];
    const ctx = { addIssue: (i: { path: (string | number)[]; message: string }) => out.push(i) } as unknown as z.RefinementCtx;
    refineMixedBuildingUnitSelected(data, ctx);
    return out;
  };
  const mu = { ...base, totalLandArea: 1000 };
  it("단건 겸용 미선택 + 필수 → mixedUse.buildingUnit 이슈", () => {
    const r = issuesOf({ propertyType: "mixed-use-house", transferDate: "2024-06-01", mixedUse: mu });
    expect(r).toEqual([{ path: ["mixedUse", "buildingUnit"], message: MIXED_BUILDING_UNIT_REQUIRED_MESSAGE, code: "custom" }]);
  });
  it("선택했으면 통과 · 초과 없으면 통과", () => {
    expect(issuesOf({ propertyType: "mixed-use-house", transferDate: "2024-06-01", mixedUse: { ...mu, buildingUnit: "dong" } })).toEqual([]);
    expect(issuesOf({ propertyType: "mixed-use-house", transferDate: "2024-06-01", mixedUse: { ...base, totalLandArea: 200 } })).toEqual([]);
  });
  it("컴패니언 겸용도 같다 — companionAssets[i].mixedUse.buildingUnit", () => {
    const r = issuesOf({ propertyType: "housing", transferDate: "2024-06-01", companionAssets: [{ assetKind: "land" }, { assetKind: "mixed_use_house", mixedUse: mu }] });
    expect(r.map((x) => x.path)).toEqual([["companionAssets", 1, "mixedUse", "buildingUnit"]]);
  });
  it("1구 + 증축 + 전체 토지 초과 → 증축 충돌 이슈 · 1동이면 통과", () => {
    const ext = { extensionDate: "2015-01-01", preExtensionResidentialFloorArea: 60, preExtensionFootprintArea: 60 };
    const gu = issuesOf({ propertyType: "mixed-use-house", transferDate: "2024-06-01", mixedUse: { ...mu, buildingUnit: "gu", houseExtension: ext } });
    expect(gu).toHaveLength(1);
    expect(gu[0].message).toContain(MIXED_UNIT_GU_EXTENSION_DETAIL);
    expect(issuesOf({ propertyType: "mixed-use-house", transferDate: "2024-06-01", mixedUse: { ...mu, buildingUnit: "dong", houseExtension: ext } })).toEqual([]);
  });
});

describe("⑧ validate · ④ 전송 — 같은 술어, 표시 순서 건물 구분 → 수도권 → 용도지역", () => {
  const asset = (over: Partial<AssetForm>): AssetForm => ({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    isMixedUseHouse: true,
    residentialFloorArea: "100",
    nonResidentialFloorArea: "100",
    buildingFootprintArea: "100",
    mixedUseTotalLandArea: "1000",
    mixedCommercialBaseArea: "99999", // 판정 무영향 — 이 파일의 주제는 건물의 구분(상가 판정의 바닥면적은 `mixed-use-commercial-site-required.anchor`)
    mixedIsMetropolitanArea: true,
    mixedZoneType: "residential",
    ...over,
  });
  const validate = (a: AssetForm) => collectWithFields(() => validateMixedUseAreas(a, "자산 1", "2024-06-01"));

  it("미선택 + 필수 → mixedBuildingUnit 칸 지목", () => {
    const { result, fieldOf } = validate(asset({}));
    expect(result).toContain("건물의 구분(1동·1구)을 선택하세요");
    expect(fieldOf(result!)).toBe("mixedBuildingUnit");
  });
  it("수도권·용도지역도 미선택이면 건물 구분이 먼저", () => {
    const { result, fieldOf } = validate(asset({ mixedIsMetropolitanArea: undefined, mixedZoneType: "" }));
    expect(fieldOf(result!)).toBe("mixedBuildingUnit");
  });
  it("선택하면 통과하고 다음 칸(수도권)을 묻는다", () => {
    const { result, fieldOf } = validate(asset({ mixedBuildingUnit: "dong", mixedIsMetropolitanArea: undefined }));
    expect(fieldOf(result!)).toBe("mixedIsMetropolitanArea");
  });
  it("초과가 없으면 묻지 않는다", () => {
    expect(validate(asset({ mixedUseTotalLandArea: "200" })).result).toBeNull();
  });
  it("1구 + 증축 켬 + 전체 토지 초과 → 증축 충돌(같은 칸)", () => {
    const { result, fieldOf } = validate(asset({ mixedBuildingUnit: "gu", hasFootprintExtension: true }));
    expect(result).toContain(MIXED_UNIT_GU_EXTENSION_DETAIL);
    expect(fieldOf(result!)).toBe("mixedBuildingUnit");
  });

  const payloadUnit = (a: AssetForm) => {
    const form = { ...createDefaultTransferFormData(), transferDate: "2024-06-01", assets: [a] } as never;
    return (buildMixedUsePayload(a, form) as { buildingUnit?: string } | undefined)?.buildingUnit;
  };
  it("④ — 칸이 보이는 조건과 같을 때만 키를 싣는다: 선택 + 영향 있음 → 전송", () => {
    expect(payloadUnit(asset({ mixedBuildingUnit: "gu" }))).toBe("gu");
  });
  it("④ — 미선택은 키 없음", () => {
    expect(payloadUnit(asset({}))).toBeUndefined();
  });
  it("④ — 숨겨진 칸(초과가 사라짐)에 남은 이전 선택은 전송하지 않는다(stale 방지)", () => {
    expect(payloadUnit(asset({ mixedBuildingUnit: "gu", mixedUseTotalLandArea: "200" }))).toBeUndefined();
    expect(payloadUnit(asset({ mixedBuildingUnit: "gu", residentialFloorArea: "50" }))).toBeUndefined(); // 주거 < 50%
  });
});
