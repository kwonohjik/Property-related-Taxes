/**
 * anchor — 겸용주택 양도 주택의 9호 단서(정비구역·사업시행구역) 질문 칸 (집행기준 104-167의10-6 · 소령 §154③ · §167의10①9호 단서).
 *
 * 겸용은 양도 당시 기준시가(9호 1억)를 엔진이 4부분 기준시가에서 직접 만든다(`mixedSellingStdPrice`). 종전에는 이 사실을 받는 칸이 없어
 * 9호 배제를 영영 받을 수 없었다(#4300 — 「모름」으로 막고 확인 필요 고지). 이 앵커는 ⑤ 노출·④ 전송·⑧ 필수가 **같은 술어**를 쓰는지,
 * 그 술어의 가액이 엔진의 가액과 같은지를 본다.
 *
 * | # | 내용 |
 * |---|---|
 * | A | 범위 — 주택>상가는 건물 전체, 아니면 주택분만. 정확히 1억 = 안, 1억+1 = 밖, 주택분 0 = 밖 |
 * | B | ④ 전송 — 「예」·「아니오」·「모름」 3상태가 양도 행(`selling`)에 실린다. 범위 밖이면 싣지 않는다 |
 * | C | ⑧ — 범위 안 ∧ 미답이면 막고, 답하면 푼다 |
 * | D | 클라 가액 ↔ 엔진 가액 일치(같은 사실 두 계산식 drift 가드) |
 * | E | 양도일 경계 — 2022-01-01 전 양도는 겸용 분리계산 밖이라 질문하지 않는다 |
 */
import { describe, it, expect } from "vitest";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import {
  collectSellingSmallHouseFactsIssues,
  sellingRedevZoneFactInScope,
  sellingRedevZonePayload,
  sellingRedevZoneQuestionInScope,
} from "@/lib/calc/selling-house-12ho-9ho";
import { mixedSellingStdPriceOfForm } from "@/lib/calc/mixed-use-selling-std-form";
import { mixedSellingStdPrice } from "@/lib/tax-engine/mixed-use-surcharge-std-price";
import { computeDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const OPTS = { judgmentMenu: false } as const;

/** 토지 380㎡(주택 220 · 상가 160) · 단가 10만원/㎡ → 상가 토지 16,000,000 */
function mixedAsset(over: { res: string; non: string; housing: string; commercialBuilding: string }): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "housing",
    isMixedUseHouse: true,
    acquisitionCause: "purchase",
    acquisitionDate: "2014-03-15",
    residentialFloorArea: over.res,
    nonResidentialFloorArea: over.non,
    buildingFootprintArea: "150",
    mixedUseTotalLandArea: "380",
    mixedResidentialLandAreaOverride: "220",
    mixedCommercialLandAreaOverride: "160",
    mixedTransferLandPricePerSqm: "100000",
    mixedTransferHousingPrice: over.housing,
    mixedTransferCommercialBuildingPrice: over.commercialBuilding,
  } as AssetForm;
}

function form(asset: AssetForm, extra: Partial<TransferFormData> = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    assets: [asset],
    transferDate: "2026-06-01",
    contractTotalPrice: "4000000000",
    householdHousingCount: "2",
    isOneHousehold: true,
    isRegulatedArea: true,
    isRegulatedAreaTouched: true,
    houses: [
      { id: "h2", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2015-03-01", officialPrice: "800000000", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
    ],
    ...extra,
  } as unknown as TransferFormData;
}

// 주택 220㎡ > 상가 100㎡ → 건물 전체. 주택분 89,000,000 + 상가분(16,000,000 + 건물 X)
const WHOLE = (commercialBuilding: string) => mixedAsset({ res: "200", non: "100", housing: "89000000", commercialBuilding });
// 주택 100㎡ ≤ 상가 200㎡ → 주택분만
const HOUSING_ONLY = (housing: string) => mixedAsset({ res: "100", non: "200", housing, commercialBuilding: "900000000" });

describe("MZQ-A 범위 — 엔진과 같은 가액", () => {
  it("주택>상가: 건물 전체 합계로 판정한다 — 정확히 1억 = 범위 안 · 1억+1 = 밖", () => {
    // 89,000,000 + 16,000,000 + 건물 → 건물 −5,000,000은 불가 → 주택분 단독 값으로 경계를 만든다
    const at = mixedAsset({ res: "200", non: "100", housing: "70000000", commercialBuilding: "14000000" }); // 70M + 16M + 14M = 100M
    const over = mixedAsset({ res: "200", non: "100", housing: "70000000", commercialBuilding: "14000001" });
    expect(sellingRedevZoneFactInScope(at, "2026-06-01")).toBe(true);
    expect(sellingRedevZoneFactInScope(over, "2026-06-01")).toBe(false);
  });
  it("주택≤상가: 주택분만으로 판정한다 — 상가가 커도 범위 안", () => {
    expect(sellingRedevZoneFactInScope(HOUSING_ONLY("100000000"), "2026-06-01")).toBe(true);
    expect(sellingRedevZoneFactInScope(HOUSING_ONLY("100000001"), "2026-06-01")).toBe(false);
  });
  it("주택분 기준시가 0(미입력) = 범위 밖 — 가액을 모르면 질문하지 않는다(엔진이 종전 값을 둔다)", () => {
    expect(sellingRedevZoneFactInScope(HOUSING_ONLY("0"), "2026-06-01")).toBe(false);
  });
  it("[집행기준 사례] 89M + 상가 45M = 134M → 범위 밖(소형주택 아님)", () => {
    expect(sellingRedevZoneFactInScope(WHOLE("29000000"), "2026-06-01")).toBe(false); // 16M + 29M = 45M
  });
});

describe("MZQ-B ④ 전송 — 3상태", () => {
  const a = HOUSING_ONLY("90000000");
  it("예·아니오·모름이 각각 양도 행 키로 간다", () => {
    expect(sellingRedevZonePayload(a, { redevelopmentZoneAnswer: "yes" }, "2026-06-01")).toEqual({ isRedevelopmentZone: true });
    expect(sellingRedevZonePayload(a, { redevelopmentZoneAnswer: "no" }, "2026-06-01")).toEqual({ isRedevelopmentZone: false });
    expect(sellingRedevZonePayload(a, { redevelopmentZoneAnswer: "unknown" }, "2026-06-01")).toEqual({ redevelopmentZoneUnknown: true });
    expect(sellingRedevZonePayload(a, undefined, "2026-06-01")).toEqual({});
  });
  it("범위 밖(1억+1)이면 답이 있어도 싣지 않는다", () => {
    expect(sellingRedevZonePayload(HOUSING_ONLY("100000001"), { redevelopmentZoneAnswer: "no" }, "2026-06-01")).toEqual({});
  });
  it("요청 본문의 양도 행(`selling`)에 실린다 — 화면 → ④ 전체 경로", () => {
    const f = form(a, { sellingHouseExclusion: { redevelopmentZoneAnswer: "no" } });
    const body = buildTransferTaxRequestBody(f) as { houses?: Array<Record<string, unknown>> };
    const selling = body.houses?.find((h) => h.id === "selling");
    expect(selling?.isRedevelopmentZone).toBe(false);
  });
});

describe("MZQ-C ⑧ — 범위 안 ∧ 미답이면 막는다", () => {
  const a = HOUSING_ONLY("90000000");
  it("질문 범위 안 · 미답 → 1건", () => {
    const f = form(a);
    expect(sellingRedevZoneQuestionInScope(f, OPTS)).toBe(true);
    expect(collectSellingSmallHouseFactsIssues(f, OPTS).map((i) => i.field)).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
  });
  it("답하면 풀린다", () => {
    const f = form(a, { sellingHouseExclusion: { redevelopmentZoneAnswer: "unknown" } });
    expect(collectSellingSmallHouseFactsIssues(f, OPTS)).toEqual([]);
  });
  it("범위 밖(1억+1)이면 묻지도 막지도 않는다", () => {
    const f = form(HOUSING_ONLY("100000001"));
    expect(sellingRedevZoneQuestionInScope(f, OPTS)).toBe(false);
    expect(collectSellingSmallHouseFactsIssues(f, OPTS)).toEqual([]);
  });
  it("비조정대상지역이면 질문하지 않는다(중과가 없다)", () => {
    const f = form(a, { isRegulatedArea: false });
    expect(sellingRedevZoneQuestionInScope(f, OPTS)).toBe(false);
  });
});

describe("MZQ-D 클라 가액 ↔ 엔진 가액 일치", () => {
  it.each([
    ["건물 전체", WHOLE("14000000")],
    ["주택분만", HOUSING_ONLY("90000000")],
  ])("%s — 클라 leaf = 엔진 leaf(body.mixedUse → mixedSellingStdPrice)", (_n, asset) => {
    const f = form(asset);
    const body = buildTransferTaxRequestBody(f) as { mixedUse: Parameters<typeof mixedSellingStdPrice>[0] & { buildingFootprintArea: number; totalLandArea: number; residentialLandAreaOverride?: number; commercialLandAreaOverride?: number } };
    const m = body.mixedUse;
    const derived = computeDerivedAreas({
      residentialFloorArea: m.residentialFloorArea,
      nonResidentialFloorArea: m.nonResidentialFloorArea,
      buildingFootprintArea: m.buildingFootprintArea,
      totalLandArea: m.totalLandArea,
      residentialLandAreaOverride: m.residentialLandAreaOverride,
      commercialLandAreaOverride: m.commercialLandAreaOverride,
    });
    expect(mixedSellingStdPriceOfForm(asset)).toEqual(mixedSellingStdPrice(m, derived));
  });
});

describe("MZQ-E 양도일 경계", () => {
  it("2021-12-31 양도 = 겸용 분리계산 밖 → 질문하지 않는다 · 2022-01-01 = 안", () => {
    const a = HOUSING_ONLY("90000000");
    expect(sellingRedevZoneFactInScope(a, "2021-12-31")).toBe(false);
    expect(sellingRedevZoneFactInScope(a, "2022-01-01")).toBe(true);
  });
});
