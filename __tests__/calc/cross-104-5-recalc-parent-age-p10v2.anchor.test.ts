/**
 * anchor MHS2612-P10-V2 보완 — §104⑤ 크로스 「다시 계산」(이력 재계산)은 ⑧을 거치지 않는 ④ 생산 지점이다.
 *
 * ⑫가 `parentalCareMerge.parentAge`를 필수로 받게 되자(사용자 결정 2026-12-08), 연령 칸 도입(2026-10-11) 전에 저장된 이력 중
 * 동거봉양 합가일이 있고 ③ 섹션이 보이는 구성(주택 양도 · 세대 주택 수 2 이상)은 `checkRealEstateRecalc` ok → ④ 연령 없는 합가 →
 * 다건 route 400이 됐다. 이 화면에는 연령 칸이 없어 사용자가 고칠 수 없다(막다른 길).
 *
 * 처방: `checkRealEstateRecalc`가 계산기 ⑧과 **같은 술어**(`calcTemporaryTwoHouseSectionVisible && parentalCareParentAgeMissing`)로
 * 먼저 막고, 계산기에서 연령을 골라 다시 저장하라고 알린다(`validateMultiSupportedMode`와 같은 방식 — G2-2).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { POST as POST_MULTI } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { checkRealEstateRecalc, recalcRealEstate } from "@/lib/calc/cross-104-5-recalc";
import { PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE } from "@/lib/calc/parental-care-age-issue";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { CalculationRecord } from "@/lib/storage/types";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string, init?: RequestInit) =>
      POST_MULTI(
        new NextRequest(`http://localhost${u}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: String(init?.body),
        }),
      ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

const houseRow = {
  id: "parent", region: "capital", acquisitionDate: "2005-01-01", officialPrice: "300000000", isInherited: false,
  isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, mergeOrigin: "counterpart_side",
} as unknown as HouseEntry;

/** `parental-care-age-route-block-p10v2.anchor.test.ts` cForm과 같은 시료 — 자녀 주택 양도 · 부모 주택 1(명부) · 동거봉양 2020-03-01 · 양도 2023-06-01 8억 */
function cForm(over: Partial<TransferFormData> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  return {
    ...f,
    transferDate: "2023-06-01", filingDate: "2023-08-31", contractTotalPrice: "800000000", householdHousingCount: "2",
    isOneHousehold: true, isRegulatedArea: false, residencePeriodMonths: "60",
    assets: [{
      ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-06-01",
      fixedAcquisitionPrice: "400000000", actualSalePrice: "800000000",
    } as AssetForm],
    houses: [houseRow], householdNoPresaleRightsConfirmed: true, parentalCareMergeDate: "2020-03-01", isFirstTransferredInMerge: true,
    ...over,
  };
}
/** 연령 칸 도입 전 이력 — `parentalCareParentAge` 키 자체가 없다 */
function legacyForm(over: Partial<TransferFormData> = {}): TransferFormData {
  const { parentalCareParentAge: _drop, ...rest } = cForm(over);
  void _drop;
  return rest as TransferFormData;
}

function singleRecord(f: TransferFormData): CalculationRecord {
  return {
    id: "r", userId: "u", taxType: "transfer", title: "자녀 주택", inputData: f, resultData: { mode: "single" },
    taxLawVersion: f.transferDate, linkedCalculationId: null, clientId: null,
    createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}
function multiRecord(f: TransferFormData): CalculationRecord {
  return {
    ...singleRecord(f),
    inputData: { __multiTransfer: true, taxYear: 2023, properties: [{ propertyId: "p1", propertyLabel: "자녀 주택", form: f, completionPercent: 100 }] },
    resultData: { mode: "multi" },
  } as unknown as CalculationRecord;
}

const RECALC_HINT = "계산기에서 이 이력을 불러와 연령을 선택하고 다시 계산·저장하세요";

describe("MHS2612-P10-V2 보완 — 크로스 재계산은 연령 없는 합가 이력(③ 섹션 노출 구성)을 ⑧과 같은 술어로 막는다", () => {
  const blocked: [string, CalculationRecord][] = [
    ["단건 · 연령 키 없음(옛 이력)", singleRecord(legacyForm())],
    ["단건 · 연령 \"\"", singleRecord(cForm({ parentalCareParentAge: "" }))],
    ["다건 · 연령 키 없음(옛 이력)", multiRecord(legacyForm())],
  ];
  it.each(blocked)("%s → ok:false · 사유 = ⑧ 문구 + 계산기 안내 · 재계산도 400 전에 막힌다", async (_l, rec) => {
    const elig = checkRealEstateRecalc(rec);
    expect(elig.ok).toBe(false);
    const reason = !elig.ok ? elig.reason : "";
    expect(reason).toContain(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE);
    expect(reason).toContain(RECALC_HINT);
    await expect(recalcRealEstate(rec)).rejects.toThrow(RECALC_HINT);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("다건 이력 사유에 건 이름을 단다", () => {
    const elig = checkRealEstateRecalc(multiRecord(legacyForm()));
    expect(!elig.ok && elig.reason).toContain("\"자녀 주택\"");
  });

  it("긍정 짝 — 연령 over_60이면 ok이고 route 200(비과세 0원)", async () => {
    for (const rec of [singleRecord(cForm({ parentalCareParentAge: "over_60" })), multiRecord(cForm({ parentalCareParentAge: "over_60" }))]) {
      expect(checkRealEstateRecalc(rec).ok).toBe(true);
      const agg = await recalcRealEstate(rec);
      expect(agg.totalTax).toBe(0);
    }
  });

  it("긍정 짝 — ③ 섹션이 숨은 구성(세대 주택 수 1)의 연령 없는 합가일은 막지 않는다(④가 싣지 않는다 → route 통과)", async () => {
    const rec = singleRecord(legacyForm({ householdHousingCount: "1", houses: [], householdNoOtherHousesConfirmed: true }));
    expect(checkRealEstateRecalc(rec)).toEqual({ ok: true, kind: "single" });
    await expect(recalcRealEstate(rec)).resolves.toBeDefined();
  });
});
