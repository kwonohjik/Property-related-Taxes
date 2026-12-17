/**
 * anchor — 겸용주택 상가 부수토지 판정의 **필수 입력**(건물 전체 바닥면적 · 용도지역) · «건물의 구분» 질문 확장(PR-A2 · 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-6 · Q-G·Q-H)
 *
 * 한 술어(`mixed-use-commercial-site-required.ts`)를 ⑤(노출)·④(전송)·⑧(검증)·⑫(Zod)·엔진 가드가 같이 읽는다 — «⑧ 통과 ↔ ⑫ 400» 모순이 없어야 한다.
 * ⚠️ 이 파일은 시드 보정 헬퍼(`withIdentityHousingBuildingStd*` — 바닥면적을 «판정 무영향» 값으로 채운다)를 거치지 않는다. 기본값이 필수 가드를 가리기 때문이다.
 */
import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import {
  assertMixedCommercialSiteInputs,
  isMixedCommercialBaseAreaRequired,
  isMixedCommercialZoneRequired,
  isMixedCommercialStdPriceRequired,
  MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE,
  mixedCommercialSiteExcessPossibleOnDong,
  mixedCommercialSiteJudged,
  MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE,
  MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE,
} from "@/lib/tax-engine/mixed-use-commercial-site-required";
import { isMixedBuildingUnitSelectionRequired, mixedBuildingUnitMatters } from "@/lib/tax-engine/mixed-use-building-unit-required";
import { refineMixedCommercialSiteInputs } from "@/lib/api/transfer-tax-schema-mixed-site-refine";
import { validateMixedUseAreas } from "@/lib/calc/transfer-tax-validate-mixed-area";
import { collectWithFields } from "@/lib/calc/transfer-tax-validate-field";
import { buildMixedUsePayload } from "@/lib/calc/transfer-tax-api-mixed-use";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { makeMockRates } from "../_helpers/mock-rates";

const D = new Date("2024-06-01");
/** 주거 150 / 상가 100 · 정착 100 · 토지 400 → 상가 토지 160㎡ · 상가 몫 = 0.4F. 일반주거(4배)·수도권. */
const base = {
  residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 400,
  isMetropolitanArea: true as boolean | undefined, zoneType: "general_residential" as string | undefined,
};
/** PR-A4b — 「상가 건물 시가표준액」(§101①2호 나목) «미달 아님»: 상가 토지 160㎡ × 1,000,000 = 160,000,000의 100분의 2보다 훨씬 크다. 상가 몫 바닥면적 < 상가 토지면 필수다. */
const NB = { commercialBuildingLocalStdPrice: 1_000_000_000_000, transferStandardPrice: { landPricePerSqm: 1_000_000 } };

describe("술어 — 판정 경로 · 바닥면적 필수 · 용도지역 필수", () => {
  it("상가 부수토지가 있고 1구(주거 ≥ 50%)가 아니면 판정 경로", () => {
    expect(mixedCommercialSiteJudged({ ...base })).toBe(true);
    expect(mixedCommercialSiteJudged({ ...base, buildingUnit: "dong" })).toBe(true);
    expect(mixedCommercialSiteJudged({ ...base, buildingUnit: "gu" })).toBe(false); // 건물 전체를 주택으로 봄
    expect(mixedCommercialSiteJudged({ ...base, buildingUnit: "gu", residentialFloorArea: 99, nonResidentialFloorArea: 100 })).toBe(true); // 주거 < 50% 1구 — 1동과 같은 경로(Q-E)
    expect(mixedCommercialSiteJudged({ ...base, commercialLandAreaOverride: 0 })).toBe(false); // 상가 부수토지 0
  });

  it("바닥면적 미입력·0은 필수 — 0은 «적법한 0»이 아니다 · 허가 미이행이면 묻지 않는다 · 1구는 묻지 않는다", () => {
    expect(isMixedCommercialBaseAreaRequired({ ...base })).toBe(true);
    expect(isMixedCommercialBaseAreaRequired({ ...base, commercialBuildingBaseArea: 0 })).toBe(true);
    expect(isMixedCommercialBaseAreaRequired({ ...base, commercialBuildingBaseArea: 80 })).toBe(false);
    expect(isMixedCommercialBaseAreaRequired({ ...base, commercialUnapprovedBuilding: true })).toBe(false);
    expect(isMixedCommercialBaseAreaRequired({ ...base, buildingUnit: "gu" })).toBe(false);
  });

  it("용도지역: 최소 배율(3배)로도 한도를 넘을 수 있고 §101② 표에 없으면 필수 — 비세분 `residential`·미선택", () => {
    // F=80 → 상가 몫 32㎡ × 3 = 96㎡ < 상가 토지 160㎡ → 최소 배율로도 초과
    expect(isMixedCommercialZoneRequired({ ...base, ...NB, commercialBuildingBaseArea: 80, zoneType: "residential" })).toBe(true);
    expect(isMixedCommercialZoneRequired({ ...base, ...NB, commercialBuildingBaseArea: 80, zoneType: undefined })).toBe(true);
    expect(isMixedCommercialZoneRequired({ ...base, ...NB, commercialBuildingBaseArea: 80, zoneType: "general_residential" })).toBe(false);
    // 시가표준액이 먼저다(미달이면 용도지역을 읽지 않는다) — 미입력이면 아직 용도지역을 묻지 않는다
    expect(isMixedCommercialZoneRequired({ ...base, commercialBuildingBaseArea: 80, zoneType: "residential" })).toBe(false);
    expect(isMixedCommercialStdPriceRequired({ ...base, commercialBuildingBaseArea: 80, zoneType: "residential" })).toBe(true);
  });
  it("…최소 배율로도 한도 안이면(F=140 → 56㎡ × 3 = 168㎡ ≥ 160㎡) 용도지역을 읽지 않는다 · 바닥면적이 없으면 아직 묻지 않는다 · 허가 미이행이면 묻지 않는다", () => {
    expect(isMixedCommercialZoneRequired({ ...base, commercialBuildingBaseArea: 140, zoneType: "residential" })).toBe(false);
    expect(isMixedCommercialZoneRequired({ ...base, zoneType: "residential" })).toBe(false);
    expect(isMixedCommercialZoneRequired({ ...base, commercialBuildingBaseArea: 80, zoneType: "residential", commercialUnapprovedBuilding: true })).toBe(false);
  });
});

describe("Q-G — «건물의 구분» 질문이 상가 판정까지 넓어진다", () => {
  // 주거 150 > 상가 100 · 토지 150(주택 배율 초과 없음: 주택 90㎡ ≤ 60×3) · 상가 토지 60㎡
  const noHousingExcess = { ...base, totalLandArea: 150 };
  it("종전 술어만으로는 묻지 않는다(주택 배율 초과 없음)", () => {
    expect(mixedBuildingUnitMatters({ ...noHousingExcess })).toBe(false);
  });
  it("바닥면적을 입력해 1동이면 상가 몫이 기준면적을 넘는 경우(F=20 → 8㎡ × 3 = 24 < 60) 구분이 세액을 가른다 → 필수", () => {
    const a = { ...noHousingExcess, commercialBuildingBaseArea: 20 };
    expect(mixedCommercialSiteExcessPossibleOnDong(a)).toBe(true);
    expect(mixedBuildingUnitMatters(a, D)).toBe(true);
    expect(isMixedBuildingUnitSelectionRequired(a, D)).toBe(true);
    expect(isMixedBuildingUnitSelectionRequired({ ...a, buildingUnit: "dong" }, D)).toBe(false);
  });
  it("바닥면적이 넉넉하거나(F=100 → 40 × 3 = 120 ≥ 60) 아직 없으면 묻지 않는다 · 허가 미이행이면 전량 비사업용이라 묻는다", () => {
    expect(mixedBuildingUnitMatters({ ...noHousingExcess, commercialBuildingBaseArea: 100 }, D)).toBe(false);
    expect(mixedBuildingUnitMatters({ ...noHousingExcess }, D)).toBe(false);
    expect(mixedBuildingUnitMatters({ ...noHousingExcess, commercialUnapprovedBuilding: true }, D)).toBe(true);
  });
  it("주거 < 50%면 묻지 않는다(1구여도 종전 — 계획서 Q-2 안 B)", () => {
    expect(mixedBuildingUnitMatters({ ...noHousingExcess, residentialFloorArea: 99, nonResidentialFloorArea: 100, commercialBuildingBaseArea: 20 }, D)).toBe(false);
  });
});

describe("엔진 가드 — 미제공 + 필수면 던진다(판정을 생략하고 계산하지 않는다)", () => {
  const std = { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000, housingBuildingPrice: 200_000_000 };
  const acq = { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000, housingBuildingPrice: 140_000_000 };
  const asset = (over: object) =>
    ({
      isMixedUseHouse: true, ...base, landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
      transferStandardPrice: std, acquisitionStandardPrice: acq, residencePeriodYears: 3, isOneHouseExempt: false, buildingUnit: "dong", ...over,
    }) as never;
  const run = (over: object) => calcMixedUseTransferTax(1_000_000_000, D, asset(over), makeMockRates());

  it("바닥면적 미제공 → INVALID_INPUT 문구(⑧·⑫와 같은 DETAIL)", () => {
    expect(() => run({})).toThrow(MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE);
  });
  it("바닥면적을 주면 계산한다 · 허가 미이행이면 바닥면적 없이도 계산한다 · 1구(주거 ≥ 50%)는 요구하지 않는다", () => {
    expect(() => run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: NB.commercialBuildingLocalStdPrice })).not.toThrow();
    expect(() => run({ commercialUnapprovedBuilding: true })).not.toThrow();
    expect(() => run({ buildingUnit: "gu" })).not.toThrow();
  });
  it("용도지역: 비세분 + 최소 배율로도 초과 → 던진다 · 세분하면 계산 · 최소 배율로 한도 안이면 비세분이어도 계산", () => {
    const nb = { commercialBuildingLocalStdPrice: NB.commercialBuildingLocalStdPrice };
    expect(() => run({ ...nb, commercialBuildingBaseArea: 80, zoneType: "residential" })).toThrow(MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE);
    expect(() => run({ ...nb, commercialBuildingBaseArea: 80, zoneType: "general_residential" })).not.toThrow();
    expect(() => run({ ...nb, commercialBuildingBaseArea: 140, zoneType: "residential" })).not.toThrow();
  });
  it("PR-A4b — 상가 건물 시가표준액: 상가 부수토지 > 상가 몫 바닥면적이면 필수(바닥면적 다음 · 용도지역보다 먼저) · 바닥면적 이하이면 묻지 않는다 · 허가 미이행이면 묻지 않는다", () => {
    expect(() => run({ commercialBuildingBaseArea: 80, zoneType: "residential" })).toThrow(MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE);
    expect(() => run({ commercialBuildingBaseArea: 100 })).toThrow(MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE);
    // F=400 → 상가 몫 160㎡ = 상가 토지 160㎡ — 미달이어도 기준면적 안
    expect(isMixedCommercialStdPriceRequired({ ...base, commercialBuildingBaseArea: 400 })).toBe(false);
    expect(() => run({ commercialBuildingBaseArea: 400 })).not.toThrow();
    expect(isMixedCommercialStdPriceRequired({ ...base, commercialBuildingBaseArea: 399 })).toBe(true);
    expect(isMixedCommercialStdPriceRequired({ ...base, commercialUnapprovedBuilding: true })).toBe(false);
    expect(isMixedCommercialStdPriceRequired({ ...base, buildingUnit: "gu", commercialBuildingBaseArea: 80 })).toBe(false);
  });
  it("묻는 순서 — 바닥면적이 건물의 구분보다 먼저", () => {
    expect(() => assertMixedCommercialSiteInputs({ ...base })).toThrow(MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE);
    expect(() => run({ buildingUnit: undefined })).toThrow(MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE);
  });
});

describe("⑫ Zod refine — 단건·컴패니언, 판정은 엔진 leaf와 같다", () => {
  const issuesOf = (data: Parameters<typeof refineMixedCommercialSiteInputs>[0]) => {
    const out: { path: (string | number)[]; message: string }[] = [];
    const ctx = { addIssue: (i: { path: (string | number)[]; message: string }) => out.push(i) } as unknown as z.RefinementCtx;
    refineMixedCommercialSiteInputs(data, ctx);
    return out;
  };
  it("단건 겸용 바닥면적 미제공 → mixedUse.commercialBuildingBaseArea 이슈", () => {
    expect(issuesOf({ propertyType: "mixed-use-house", mixedUse: { ...base } })).toEqual([
      { path: ["mixedUse", "commercialBuildingBaseArea"], message: MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE, code: "custom" },
    ]);
  });
  it("용도지역 필수 → mixedUse.zoneType 이슈 · 통과하는 입력은 이슈 없음", () => {
    const r = issuesOf({ propertyType: "mixed-use-house", mixedUse: { ...base, ...NB, commercialBuildingBaseArea: 80, zoneType: "residential" } });
    expect(r.map((x) => x.path)).toEqual([["mixedUse", "zoneType"]]);
    expect(issuesOf({ propertyType: "mixed-use-house", mixedUse: { ...base, ...NB, commercialBuildingBaseArea: 80 } })).toEqual([]);
    // PR-A4b — 시가표준액 미제공이면 그 칸이 먼저
    expect(issuesOf({ propertyType: "mixed-use-house", mixedUse: { ...base, commercialBuildingBaseArea: 80, zoneType: "residential" } })).toEqual([
      { path: ["mixedUse", "commercialBuildingLocalStdPrice"], message: MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE, code: "custom" },
    ]);
    expect(issuesOf({ propertyType: "mixed-use-house", mixedUse: { ...base, commercialUnapprovedBuilding: true } })).toEqual([]);
  });
  it("컴패니언 겸용도 같다 — companionAssets[i].mixedUse", () => {
    const r = issuesOf({ propertyType: "housing", companionAssets: [{ assetKind: "land" }, { assetKind: "mixed_use_house", mixedUse: { ...base } }] });
    expect(r.map((x) => x.path)).toEqual([["companionAssets", 1, "mixedUse", "commercialBuildingBaseArea"]]);
  });
});

describe("⑧ validate · ④ 전송 — 같은 술어, 표시 순서 바닥면적 → 건물 구분 → 수도권 → 용도지역(주택) → 용도지역(상가)", () => {
  const asset = (over: Partial<AssetForm>): AssetForm => ({
    ...makeDefaultAsset(1), assetKind: "housing", isMixedUseHouse: true,
    residentialFloorArea: "150", nonResidentialFloorArea: "100", buildingFootprintArea: "100", mixedUseTotalLandArea: "400",
    mixedIsMetropolitanArea: true, mixedZoneType: "general_residential", mixedBuildingUnit: "dong", ...over,
  });
  const validate = (a: AssetForm) => collectWithFields(() => validateMixedUseAreas(a, "자산 1", "2024-06-01"));

  it("바닥면적 미입력 → mixedCommercialBaseArea 칸 지목(건물의 구분보다 먼저)", () => {
    const { result, fieldOf } = validate(asset({ mixedBuildingUnit: undefined }));
    expect(result).toContain("건물 전체의 바닥면적");
    expect(fieldOf(result!)).toBe("mixedCommercialBaseArea");
  });
  it("바닥면적을 넣으면 통과(최소 배율로 한도 안이거나 용도지역을 골랐으므로) — 상가 부수토지가 상가 몫 바닥면적을 넘으면 시가표준액도", () => {
    expect(validate(asset({ mixedCommercialBaseArea: "100", mixedCommercialLocalStdPrice: "1000000000000" })).result).toBeNull();
    expect(validate(asset({ mixedCommercialBaseArea: "400" })).result).toBeNull(); // 상가 몫 160㎡ = 상가 토지 — 시가표준액을 묻지 않는다
  });
  it("PR-A4b — 시가표준액 미입력 → mixedCommercialLocalStdPrice 칸(바닥면적 다음 · 건물의 구분보다 먼저)", () => {
    const { result, fieldOf } = validate(asset({ mixedCommercialBaseArea: "100", mixedBuildingUnit: undefined }));
    expect(result).toContain("상가 부분 건물의 시가표준액");
    expect(fieldOf(result!)).toBe("mixedCommercialLocalStdPrice");
  });
  it("비세분 용도지역 + 최소 배율로도 초과 → mixedZoneType 칸(상가 판정 문구) · 허가 미이행이면 통과", () => {
    // 토지 150: 주택 부수토지(90㎡)는 정착면적 × 3배(180㎡) 안이라 주택 쪽 용도지역 질문이 서지 않는다 — 상가 쪽(F=20 → 8㎡ × 3 = 24㎡ < 상가 토지 60㎡)만 선다
    const { result, fieldOf } = validate(asset({ mixedUseTotalLandArea: "150", mixedCommercialBaseArea: "20", mixedCommercialLocalStdPrice: "1000000000000", mixedZoneType: "" }));
    expect(result).toContain("상가 부수토지가 건물 바닥면적의 최소 배율(3배)");
    expect(fieldOf(result!)).toBe("mixedZoneType");
    expect(validate(asset({ mixedUseTotalLandArea: "150", mixedCommercialUnapproved: true, mixedZoneType: "" })).result).toBeNull();
  });
  it("1구(주거 ≥ 50%)는 바닥면적을 묻지 않는다 — 단 구분 칸이 보일 때만 1구가 유효하다", () => {
    // 토지 1000: 주택 배율 초과 → 구분 칸이 보인다 → 1구 유효 → 상가 판정 안 함 → 바닥면적 불필요
    expect(validate(asset({ mixedUseTotalLandArea: "1000", mixedBuildingUnit: "gu" })).result).toBeNull();
  });

  const payload = (a: AssetForm) => {
    const form = { ...createDefaultTransferFormData(), transferDate: "2024-06-01", assets: [a] } as never;
    return buildMixedUsePayload(a, form) as { commercialBuildingBaseArea?: number; commercialUnapprovedBuilding?: boolean; buildingUnit?: string } | undefined;
  };
  it("④ — 판정 경로에서 입력한 바닥면적을 싣는다 · 미입력은 키 없음 · 허가 미이행은 그것만", () => {
    expect(payload(asset({ mixedCommercialBaseArea: "100" }))?.commercialBuildingBaseArea).toBe(100);
    // PR-A4b — 시가표준액: 칸이 보일 때(상가 부수토지 > 상가 몫 바닥면적)만 싣는다 · 허가 미이행이면 싣지 않는다
    expect((payload(asset({ mixedCommercialBaseArea: "100", mixedCommercialLocalStdPrice: "5,000,000" })) as { commercialBuildingLocalStdPrice?: number })?.commercialBuildingLocalStdPrice).toBe(5_000_000);
    expect((payload(asset({ mixedCommercialBaseArea: "400", mixedCommercialLocalStdPrice: "5,000,000" })) as { commercialBuildingLocalStdPrice?: number })?.commercialBuildingLocalStdPrice).toBeUndefined();
    expect((payload(asset({ mixedCommercialBaseArea: "100", mixedCommercialLocalStdPrice: "5,000,000", mixedCommercialUnapproved: true })) as { commercialBuildingLocalStdPrice?: number })?.commercialBuildingLocalStdPrice).toBeUndefined();
    expect(payload(asset({}))?.commercialBuildingBaseArea).toBeUndefined();
    const un = payload(asset({ mixedCommercialBaseArea: "100", mixedCommercialUnapproved: true }));
    expect(un?.commercialUnapprovedBuilding).toBe(true);
    expect(un?.commercialBuildingBaseArea).toBeUndefined();
  });
  it("④ — 판정 경로가 아니면(1구 · 구분 칸이 보이는 경우) 숨겨진 바닥면적은 싣지 않는다(stale 방지)", () => {
    const p = payload(asset({ mixedUseTotalLandArea: "1000", mixedBuildingUnit: "gu", mixedCommercialBaseArea: "100" }));
    expect(p?.buildingUnit).toBe("gu");
    expect(p?.commercialBuildingBaseArea).toBeUndefined();
  });
  it("🔑 ④ ↔ 엔진 — 구분 칸이 숨겨지면(주택 배율 초과 없음) 남은 `gu`는 전송되지 않으므로 엔진은 판정 경로로 읽는다 → 바닥면적을 싣는다", () => {
    // 토지 150: 주택 초과 없음 · 바닥면적 입력 전이라 구분 칸은 숨겨져 있다(`mixedBuildingUnit: "gu"`는 이전 선택의 잔재)
    const p = payload(asset({ mixedUseTotalLandArea: "150", mixedBuildingUnit: "gu", mixedCommercialBaseArea: "100" }));
    expect(p?.buildingUnit).toBeUndefined();
    expect(p?.commercialBuildingBaseArea).toBe(100);
  });
});
