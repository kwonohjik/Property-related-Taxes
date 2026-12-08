/**
 * anchor — ④ 양도 주택 행의 공동상속 소수지분 사실 배선 (MHS2612-COINH · 계획서 §5.2 ④ · U1·U2)
 *
 * 화면 폼(`sellingHouseExclusion.isCoInherited` + 3지선다) → `buildHousesPayload` 양도 행.
 * 노출 술어(`sellingCoInheritedVisible`)와 ④ 범위(`sellingCoInheritedFactScope`)는 같은 사실 범위를 쓴다.
 *
 * | 3지선다 | ④ 양도 행 |
 * |---|---|
 * | 소수지분 상속인(minor) | isCoInherited true · isLargestCoInheritedShareholder false |
 * | 소유자로 보는 상속인(owner) | isCoInherited true · isLargestCoInheritedShareholder true |
 * | 모름(unknown) | isCoInherited true · coInheritedShareStatusUnconfirmed true · 지위 키 없음 |
 * | 미답 | 아무 키도 싣지 않는다(⑧이 막는다) |
 */
import { describe, it, expect } from "vitest";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry, TransferFormData } from "@/lib/stores/calc-wizard-store";

type Payload = Record<string, unknown>;
type Se = NonNullable<TransferFormData["sellingHouseExclusion"]>;

const ROW: HouseEntry = {
  id: "h1",
  region: "capital",
  acquisitionDate: "2012-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
};

function sellingRow(se: Se | undefined, over: Partial<AssetForm> = {}): Payload {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionDate: "2015-01-01",
    acquisitionCause: "inheritance",
    inheritanceDate: "2015-01-01",
    ...over,
  };
  f.houses = [ROW];
  f.sellingHouseExclusion = se;
  const rows = buildHousesPayload(f.assets[0], f.houses, 0, f.sellingHouseExclusion, "2026-09-18") as Payload[];
  // 주택이 아닌 양도는 빌더가 행 목록 자체를 만들지 않는다 — 「싣지 않음」과 같으므로 빈 객체로 본다
  return (rows ?? []).find((r) => r.id === "selling") ?? {};
}

describe("④ 양도 행 공동상속 — 3지선다 변환", () => {
  it("[P1] minor → isCoInherited true · 최대지분 false", () => {
    const r = sellingRow({ isCoInherited: true, coInheritedShareAnswer: "minor" });
    expect(r.isCoInherited).toBe(true);
    expect(r.isLargestCoInheritedShareholder).toBe(false);
    expect(r.coInheritedShareStatusUnconfirmed).toBeUndefined();
  });
  it("[P2] owner → 최대지분 true", () => {
    const r = sellingRow({ isCoInherited: true, coInheritedShareAnswer: "owner" });
    expect(r.isCoInherited).toBe(true);
    expect(r.isLargestCoInheritedShareholder).toBe(true);
  });
  it("[P3] unknown → 모름 표지만 싣고 지위는 싣지 않는다", () => {
    const r = sellingRow({ isCoInherited: true, coInheritedShareAnswer: "unknown" });
    expect(r.isCoInherited).toBe(true);
    expect(r.coInheritedShareStatusUnconfirmed).toBe(true);
    expect(r.isLargestCoInheritedShareholder).toBeUndefined();
  });
  it("[P4] 미답(토글 ON · 지위 없음)·토글 OFF는 아무것도 싣지 않는다", () => {
    for (const se of [{ isCoInherited: true }, { isCoInherited: false, coInheritedShareAnswer: "minor" as const }, undefined]) {
      const r = sellingRow(se as Se | undefined);
      expect(r.isCoInherited).toBeUndefined();
      expect(r.isLargestCoInheritedShareholder).toBeUndefined();
      expect(r.coInheritedShareStatusUnconfirmed).toBeUndefined();
    }
  });
  it("[P5] 숨은 값 — 매매 취득·수유자·건물만 상속(D2)이면 싣지 않는다", () => {
    const se: Se = { isCoInherited: true, coInheritedShareAnswer: "minor" };
    expect(sellingRow(se, { acquisitionCause: "purchase" }).isCoInherited).toBeUndefined();
    expect(sellingRow(se, { nonHeirBequest: true }).isCoInherited).toBeUndefined();
    // D2 — 주택 양도 · 건물만 상속 + 토지 매매(`effectiveBuildingCauseMix` 성립). 양도 행은 만들어지지만 공동상속 키는 없다.
    const d2 = sellingRow(se, { hasSeperateLandAcquisitionDate: true, landCauseHost: "inheritance", landAcquisitionCause: "purchase" });
    expect(d2.id).toBe("selling");
    expect(d2.isCoInherited).toBeUndefined();
    expect(d2.isLargestCoInheritedShareholder).toBeUndefined();
  });
  it("[P5b] 주택 아님 — 토지 양도는 양도 행 자체가 없다", () => {
    const se: Se = { isCoInherited: true, coInheritedShareAnswer: "minor" };
    expect(sellingRow(se, { assetKind: "land" }).isCoInherited).toBeUndefined();
  });
});
