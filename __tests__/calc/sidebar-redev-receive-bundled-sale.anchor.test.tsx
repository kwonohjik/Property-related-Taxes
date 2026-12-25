/**
 * anchor — 함께 양도 × 재개발 청산금 수령: 사이드바 양도가액 = 신고서 양도가액(청산금 포함). 표시만 — 세액 불변.
 * 종전에는 단건 결과에만 §166 합계를 적용해, 함께 양도에서는 청산금이 빠졌다(부담부증여 600,000,000 ↔ 680,000,000).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({ ...(await o<typeof import("@/lib/api/rate-limit")>()), checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }), shouldBypassRateLimit: vi.fn().mockReturnValue(true) }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { captureBody, postTransfer } from "./_helpers/redev-one-house-route";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = any;
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

const APT: B = { addressJibun: "서울 강남구 테스트동 1-1", assetKind: "redevelopment_apt", acquisitionCause: "purchase", acquisitionDate: "2009-03-01", redevSubject: "apt", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2018-06-01", redevRightsValue: "500,000,000", redevSettlementDirection: "receive", redevSettlementAmount: "200,000,000", redevSettlementSaleDate: "2026-01-02", redevPreApprovalExpenses: "0", redevPostApprovalExpenses: "0", redevCompletionDate: "2021-09-01", redevManagementDisposalHousingPrice: "400,000,000", redevAcquisitionHousingPrice: "300,000,000" };
const BG: B = { ...APT, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgMortgageDebtAmount: "600,000,000", bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "converted", standardPriceAtTransfer: "1,500,000,000", standardPriceAtAcq: "100,000,000" };
const BG_LAND: B = { addressJibun: "서울 강남구 테스트동 9-9", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2009-03-01", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgMortgageDebtAmount: "200,000,000", bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "actual", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500,000,000", standardPriceAtAcq: "100,000,000" };
const REG: B = { ...APT, transferType: "regular", standardPriceAtTransfer: "1,500,000,000", actualSalePrice: "600,000,000", fixedSalePrice: "600000000", redevActualAcquisitionPrice: "100000000" };
const LAND: B = { addressJibun: "제주특별자치도 테스트동 9-9", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2001-06-01", actualSalePrice: "200000000", fixedSalePrice: "200000000", fixedAcquisitionPrice: "40000000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500000000" };

async function run(as: B[], contract: string) {
  const f = rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, contractTotalPrice: contract, assets: as.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })) })) as B;
  const r = await postTransfer(await captureBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  const d = r.json.data;
  return { rows: computeTransferPerAssetSummary(f, d as B).rows, props: d.aggregated.properties };
}

describe("함께 양도 × 청산금 수령 — 사이드바 양도가액", () => {
  it.each([
    ["부담부증여", [BG, BG_LAND], "", 680_000_000],
    ["일반 양도", [REG, LAND], "800000000", 800_000_000],
  ] as [string, B[], string, number][])("%s", async (_n, as, contract, want) => {
    const { rows, props } = await run(as, contract);
    expect(rows[0].salePrice).toBe(want);
    expect(props[0].transferPrice).toBe(want);
    expect(rows[1].salePrice).toBe(props[1].transferPrice);
  });
  it("청산금 납부 — 종전과 같다", async () => {
    const { rows } = await run([{ ...REG, redevSettlementDirection: "pay", redevSettlementSaleDate: "" }, LAND], "800000000");
    expect(rows.map((x) => x.salePrice)).toEqual([600_000_000, 200_000_000]);
  });
});
