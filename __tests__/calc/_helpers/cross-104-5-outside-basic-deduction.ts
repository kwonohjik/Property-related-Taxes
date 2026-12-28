/**
 * §104⑤ 합산 화면 시료 — 두 계산기 route를 실제로 태워 이력(`CalculationRecord`)을 만든다(T27-17 · T27-42).
 * 쓰는 쪽에서 `@/lib/db/tax-rates`를 fallback 세율로 mock하고 `stubCrossRoutes()`를 부른다.
 */
import { vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as POST_MULTI } from "@/app/api/calc/transfer/multi/route";
import { POST as POST_STOCK } from "@/app/api/calc/stock-transfer/route";
import { POST as POST_CROSS } from "@/app/api/calc/cross-104-5/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { callStockTransferTaxAPI } from "@/lib/calc/stock-transfer-tax-api";
import { defaultMultiTransferFormData, type MultiTransferFormData, type PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { CalculationRecord } from "@/lib/storage/types";

export function stubCrossRoutes() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string, init?: RequestInit) => {
      const req = new NextRequest(`http://localhost${u}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: String(init?.body),
      });
      if (u.endsWith("/multi")) return POST_MULTI(req);
      if (u.endsWith("/stock-transfer")) return POST_STOCK(req);
      return POST_CROSS(req);
    }),
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
export const FULL = 2_500_000;

// ── 시료 ─────────────────────────────────────────────────────────

const assetForm = (year: number, asset: J): TransferFormData =>
  ({
    ...createDefaultTransferFormData(),
    transferDate: `${year}-09-15`,
    contractTotalPrice: asset.actualSalePrice,
    isOneHousehold: true,
    householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    bundledSaleMode: "actual",
    assets: [{ ...makeDefaultAsset(1), ...asset }],
  }) as unknown as TransferFormData;

const land = (sale: string) => ({
  assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01",
  fixedAcquisitionPrice: "100000000", actualSalePrice: sale, addressJibun: "제주시 9-9", regionCode: "5011010100",
});
const LONG_RES_HOUSE = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2013-03-01", fixedAcquisitionPrice: "700000000",
  actualSalePrice: "1850000000", addressJibun: "제주시 2-2", regionCode: "5011010100", residenceInputMode: "interval",
  residencePeriods: [{ moveInDate: "2013-03-10", moveOutDate: "2025-03-20" }],
  longResidenceFacts: { relatedBuyer: "no", nonResident: "no" },
};

export type ReShape = { loss: boolean; house: boolean };

export function reInput(year: number, used: number, shape: ReShape) {
  const assets = [land(shape.loss ? "70000000" : "250000000"), ...(shape.house ? [LONG_RES_HOUSE] : [])];
  const properties: PropertyItem[] = assets.map((a, i) => ({
    propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}`, form: assetForm(year, a), completionPercent: 100,
  }));
  const form: MultiTransferFormData = {
    ...defaultMultiTransferFormData, taxYear: year, annualBasicDeductionUsed: String(used), properties: [],
  };
  return { form, properties };
}

const oaForm = (year: number, used: number, loss: boolean): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "과점주주 주식",
  marketType: "other_asset",
  isQualifyingBlockShareholder: true,
  priorYearEndDate: `${year - 1}-12-31`,
  cumulativeTransferRatio: "60",
  blockShareholderRealEstateRatio: "60",
  blockShareholderOwnershipRatio: "60",
  aggregationFirstTransferDate: `${year}-03-01`,
  acquisitionDate: "2015-01-02",
  transferDate: `${year}-03-01`,
  shareCount: "1000",
  totalIssuedShares: "10000",
  transferTotalPrice: loss ? "170000000" : "320000000",
  acquisitionTotalPrice: "200000000",
  realEstateGroupBasicDeductionUsed: String(used),
});

export const runRe = (year: number, used: number, shape: ReShape, ext?: J) => {
  const { form, properties } = reInput(year, used, shape);
  return callMultiTransferTaxAPI(form, properties, { crossLossOffsetExternal: ext });
};
export const runOa = (year: number, used: number, loss: boolean, income?: number) =>
  callStockTransferTaxAPI(oaForm(year, used, loss), { crossLossOffsetIncome: income });

export const rec = (id: string, taxType: string, inputData: J, resultData: J): CalculationRecord =>
  ({ id, userId: "u", taxType, title: id, inputData, resultData, taxLawVersion: "2027", createdAt: "2027-09-20T00:00:00.000Z" }) as unknown as CalculationRecord;

export async function records(year: number, a: number, b: number, shape: ReShape, oaLoss: boolean) {
  const { form, properties } = reInput(year, a, shape);
  const reResult = await runRe(year, a, shape);
  const oaResult = await runOa(year, b, oaLoss);
  return {
    realEstateRecord: rec("re", "transfer", { __multiTransfer: true, ...form, properties }, reResult),
    otherAssetRecord: rec("oa", "stock_transfer", oaForm(year, b, oaLoss), oaResult),
    taxYear: year,
  };
}
