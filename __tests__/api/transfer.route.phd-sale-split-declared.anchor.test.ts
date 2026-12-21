/**
 * §164⑦ 3-시점 분리 경로 × 양도가액 구분 기재 (2026-12-21 사용자 결정 「가」).
 *
 * 종전: 이 경로는 양도가액을 항상 3-시점 ③ 성분 비율로 나눠 「계약서에 구분 기재」를 경고 없이 무시했다.
 * 지금: 일반 분리 경로와 같은 판정(`resolveTransferPriceSplit` — 구분 기재 → 소득세법 §100③ 30% → 안분)을 쓰고,
 *       구분 가액이 쓰이면 환산취득가는 파트별(그 파트 양도가액 × 취득시 성분 ÷ 양도시 성분)이다.
 *
 * 시료: 신축 다가구(토지 2013-06-01 매입 · 건물 2014-09-14 사용승인 · 양도 2026-02-16 · 715,000,000) — 교재 정답 22,963,912와 일치한 입력.
 *   ③ 성분: 토지 471,793,444 · 건물 155,206,556 (P_T 627,000,000) · 취득시 성분: 토지 336,336,292 · 건물 148,491,976.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { newForm, runCalc, type Form } from "../calc/_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

function form(over: Partial<AssetForm> = {}): Form {
  const f = newForm();
  return {
    ...f,
    transferDate: "2026-02-16",
    contractTotalPrice: "715000000",
    isOneHousehold: true,
    isRegulatedArea: true,
    householdHousingCount: "2",
    householdNoPresaleRightsConfirmed: true,
    houses: [
      {
        id: "hX", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2009-03-15", officialPrice: "100000000",
        isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false,
      },
    ],
    assets: [
      {
        ...makeDefaultAsset(1),
        assetKind: "housing",
        acquisitionCause: "purchase",
        addressJibun: "서울특별시 은평구 테스트동 1",
        regionCode: "1138010100",
        residenceInputMode: "direct",
        residencePeriods: [],
        actualSalePrice: "715000000",
        acquisitionArea: "212",
        transferArea: "212",
        buildingFloorArea: "324.64",
        acquisitionDate: "2014-09-14",
        hasSeperateLandAcquisitionDate: true,
        landAcquisitionDate: "2013-06-01",
        useEstimatedAcquisition: true,
        isSelfBuilt: true,
        buildingType: "new",
        constructionDate: "2014-09-14",
        usePreHousingDisclosure: true,
        phdFirstDisclosureDate: "2015-04-30",
        phdFirstDisclosureHousingPrice: "486000000",
        phdLandPricePerSqmAtAcq: "2360000",
        phdBuildingStdPriceAtAcq: "220890540",
        phdLandPricePerSqmAtFirst: "2369000",
        phdBuildingStdPriceAtFirst: "220725560",
        phdTransferHousingPrice: "627000000",
        phdLandPricePerSqmAtTransfer: "3486000",
        phdBuildingStdPriceAtTransfer: "243120400",
        buildingDirectExpenses: "34000000",
        ...over,
      } as AssetForm,
    ],
  } as Form;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const split = (r: any) => r.splitDetail as any;

describe("§164⑦ 3-시점 분리 경로 — 양도가액 구분 기재", () => {
  it("일괄양도(구분 없음) — 종전 ③ 비율 안분 그대로(회귀 0)", async () => {
    const out = await runCalc(form({ saleSplitMode: "apportioned" }));
    expect(out.issues).toEqual([]);
    expect(out.status).toBe(200);
    expect(split(out.r).land.transferPrice).toBe(538_010_067);
    expect(split(out.r).building.transferPrice).toBe(176_989_933);
    expect(split(out.r).land.acquisitionPrice).toBe(383_541_385);
    expect(split(out.r).building.acquisitionPrice).toBe(169_332_955);
    expect(out.r.transferGain).toBe(147_580_813);
    expect(split(out.r).preHousingDisclosureDetail.saleSplitSource).toBeUndefined();
  });

  it("구분 기재(§100③ 30% 안) — 계약서 가액을 쓰고 환산은 파트별", async () => {
    const out = await runCalc(form({ saleSplitMode: "actual", landTransferPrice: "500000000", buildingTransferPrice: "215000000" }));
    expect(out.issues).toEqual([]);
    expect(out.status).toBe(200);
    const s = split(out.r);
    expect(s.land.transferPrice).toBe(500_000_000);
    expect(s.building.transferPrice).toBe(215_000_000);
    // 500,000,000 × 336,336,292 ÷ 471,793,444 · 215,000,000 × 148,491,976 ÷ 155,206,556
    expect(s.land.acquisitionPrice).toBe(356_444_431);
    expect(s.building.acquisitionPrice).toBe(205_698_622);
    expect(s.land.gain).toBe(500_000_000 - 356_444_431 - 10_090_088);
    expect(s.building.gain).toBe(215_000_000 - 205_698_622 - 4_454_759);
    expect(s.preHousingDisclosureDetail.saleSplitSource).toBe("declared");
    expect(s.saleSplitJudgment.deemedUnclear).toBe(false);
  });

  it("구분 기재가 안분 가액과 30% 이상 차이 — 불분명 의제(§100③), ③ 비율 안분으로", async () => {
    // 건물 300,000,000 vs 안분 176,989,933 → 69% 차이
    const out = await runCalc(form({ saleSplitMode: "actual", landTransferPrice: "415000000", buildingTransferPrice: "300000000" }));
    expect(out.status).toBe(200);
    const s = split(out.r);
    expect(s.land.transferPrice).toBe(538_010_067);
    expect(s.land.acquisitionPrice).toBe(383_541_385);
    expect(s.saleSplitJudgment.deemedUnclear).toBe(true);
    expect(s.preHousingDisclosureDetail.saleSplitSource).toBeUndefined();
  });
});
