/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) × 축 B 지분 카드 — 둘째 이후 지분 레코드가 필지 행·면적을 첫 카드에서 그대로 물려받는다.
 *
 * 14지점 점검의 열린 항목: 「⑫ refine이 지분 raw마다 돌므로 지분의 `acquisitionArea`가 자산 면적과 다르면 UI 통과 → API 400」 가능성.
 * `buildFractionalShareNblRecord`는 `...primary`로 면적(땅 사실)·필지 행을 첫 카드에서 가져오고 취득일·지분율만 지분 값으로 덮는다 → 면적 합 검사의 분모가 지분마다 같다.
 * 이 anchor가 그 전제를 고정한다(깨지면 지분 양도에서 필지별 모드가 400으로 막힌다).
 */
import { describe, it, expect } from "vitest";
import { buildFractionalShareNblRecord, buildNblEngineInput, buildNonBusinessLandRaw } from "@/lib/calc/non-business-land-request";
import { nonBusinessLandRawSchema } from "@/lib/api/transfer-tax-schema-nbl";
import { revenueParcelsInputIssue } from "@/lib/tax-engine/non-business-land/revenue-parcels-issue";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { PARCEL_CASES, parcelFormRows, summedAssetCells } from "../../tax-engine/_helpers/nbl-revenue-parcel-table";

const TRANSFER = "2024-12-31";
const R3 = PARCEL_CASES.find((x) => x.id === "R3")!;

const primary = (): AssetForm =>
  Object.assign({ ...makeDefaultAsset(1) }, {
    assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2014-01-01", acquisitionArea: "1000", transferArea: "1000",
    addressJibun: "서울 강남구 테스트동 1", isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "other_land",
    nblZoneType: "general_residential", nblOtherPropertyTaxType: "comprehensive", nblOtherHasBuilding: false, nblOtherStateHistoryMode: "unchanged",
    nblRevenueBusinessType: "parking_operation", ...summedAssetCells(R3.rows),
    nblRevenuePerParcel: true, nblRevenueParcels: parcelFormRows(R3.rows),
  }) as AssetForm;

/** 둘째 지분 — 취득일·지분율만 다르다(지분 카드에는 면적·필지 입력이 없다). */
const share = (): AssetForm =>
  Object.assign({ ...makeDefaultAsset(2) }, {
    assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2018-06-01", acquisitionArea: "", ownershipNumerator: "1", ownershipDenominator: "2",
  }) as AssetForm;

describe("필지별 수입금액비율 × 축 B 지분 레코드", () => {
  const rec = buildFractionalShareNblRecord(share(), primary());

  it("필지 행·토글·면적은 첫 카드 값을 그대로 물려받고 취득일만 지분 값이다", () => {
    expect(rec.nblRevenuePerParcel).toBe(true);
    expect(rec.nblRevenueParcels).toEqual(parcelFormRows(R3.rows));
    expect(rec.acquisitionArea).toBe("1000");
    expect(rec.acquisitionDate).toBe("2018-06-01");
  });

  it("④ raw → ⑫ Zod(면적 합 refine 포함)를 지분 레코드도 통과한다 — UI 통과 → API 400이 없다", () => {
    const raw = buildNonBusinessLandRaw(rec, TRANSFER);
    expect(raw?.nblRevenueParcels).toEqual(parcelFormRows(R3.rows));
    const parsed = nonBusinessLandRawSchema.safeParse(raw);
    expect(parsed.success, JSON.stringify(parsed.success ? "" : parsed.error.issues)).toBe(true);
    expect(revenueParcelsInputIssue({ rows: raw!.nblRevenueParcels as never, landArea: raw!.acquisitionArea as string })).toBeUndefined();
  });

  it("⑭ → 엔진: 지분 레코드도 필지별로 판정한다(R3 — 비사업용 비율 0.4)", () => {
    const raw = buildNonBusinessLandRaw(rec, TRANSFER);
    const j = judgeNonBusinessLand(buildNblEngineInput(raw as never)!, DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(j.revenueParcelDetail?.map((p) => [p.id, p.pass])).toEqual([["A", true], ["B", false]]);
    expect(j.surcharge?.nonBusinessAreaRatio).toBe(0.4);
  });
});
