/**
 * anchor — §104⑤ 크로스 「다시 계산」 × 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」 단건 이력.
 * 크로스 재계산은 단건 폼을 다건 ④(`multi-transfer-property-payload.ts`)로 돌린다. 다건 ④에 단건의 `isCarryoverGeneral` 갈래가 없어
 * 같은 이력이 다건 route 400(「이월과세 환산취득가액은 … 기준시가가 필요합니다」)이었다.
 * 계획서 `docs/00-pm/multi-carryover-estimated.plan.md` §1.5 · Q-1 a(사용자 결정 2026-12-23).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as POST_SINGLE } from "@/app/api/calc/transfer/route";
import { POST as POST_MULTI } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { checkRealEstateRecalc, recalcRealEstate } from "@/lib/calc/cross-104-5-recalc";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { buildMultiBody } from "./_helpers/single-multi-route-parity";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { CalculationRecord } from "@/lib/storage/types";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Asset = ReturnType<typeof makeDefaultAsset>;

function routeFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string, init?: RequestInit) => {
      const req = new NextRequest(`http://localhost${u}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: String(init?.body),
      });
      return u.endsWith("/multi") ? POST_MULTI(req) : POST_SINGLE(req);
    }),
  );
}

function singleRecord(f: TransferFormData, resultData: unknown): CalculationRecord {
  return {
    id: "r", userId: "u", taxType: "transfer", title: "t", inputData: f, resultData, taxLawVersion: f.transferDate,
    linkedCalculationId: null, clientId: null, createdAt: "2026-03-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z",
  } as unknown as CalculationRecord;
}
async function singleResult(f: TransferFormData) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-11T03:00:00Z"));
  routeFetch();
  try {
    return (await callTransferTaxAPI(f)) as unknown as { mode: string; result: { isExempt: boolean; totalTax: number } };
  } finally {
    vi.useRealTimers();
  }
}


const GEN_HOUSE = (): TransferFormData => {
  const d = createDefaultTransferFormData();
  const a = {
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "carryover_gift", acquisitionDate: "", actualSalePrice: "1500000000",
    addressJibun: "테스트 6", regionCode: "2826010100",
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2010-05-20", donorAcquisitionPrice: "", useEstimatedAcquisition: true,
      estimationMode: "general", donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "600000000", giftDateValuation: "700000000",
      giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
    },
  } as Asset;
  return {
    ...d, transferDate: "2026-02-16", contractTotalPrice: "1500000000", assets: [a], houses: [], presaleRights: [], isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, annualBasicDeductionUsed: "0",
  } as TransferFormData;
};

describe("크로스 재계산 × 이월과세 일반 환산 단건 이력", () => {
  it("재계산 가능 · 다건 route로 계산되고 단건과 같은 세액 (수정 전 400)", async () => {
    const f = GEN_HOUSE();
    const single = await singleResult(f);
    expect(single.mode).toBe("single");
    const rec = singleRecord(f, single);
    expect(checkRealEstateRecalc(rec)).toEqual({ ok: true, kind: "single" });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-11T03:00:00Z"));
    routeFetch();
    const agg = await recalcRealEstate(rec);
    expect(agg.totalTax).toBe(single.result.totalTax);
  });
});
