/**
 * 원조합원 입주권(§166①1호, 청산금 납부) 계산명세서 「필요경비」 합계 줄 — 개산공제 문구는 환산일 때만.
 *
 * 종전: 실가 모드(종전 토지 실제 취득가액)인데도 「분할별 필요경비 합 — 인가전 개산공제(§163⑥) + …」 ·
 *       근거 「소득세법 시행령 §163⑥」으로 적었다. 분할 행(`buildRedevExpenseFormula`)은 이미
 *       「실가 모드 — 개산공제 미적용」이라 합계 줄과 어긋났다.
 * 시료: 교재 재개발 토지 출자 입주권 — 토지 1억(2002.4.9.) · 권리가액 3억 · 인가 2018.10.23. ·
 *       청산금 납부 0.9억 · 양도 5.2억(2026.3.2.) · 결정세액 81,710,000.
 */
import { describe, expect, it, vi } from "vitest";
import { applyRedevelopmentOverrides } from "@/components/calc/results/transfer/DetailedStatementRedevOverrides";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { captureBody } from "../calc/_helpers/redev-one-house-route";
import { postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const RIGHT: Record<string, unknown> = {
  addressJibun: "제주특별자치도 제주시 테스트동 1-1", assetKind: "right_to_move_in", isSuccessorRightToMoveIn: false,
  redevSubject: "right", acquisitionCause: "purchase", acquisitionDate: "2002-04-09", fixedAcquisitionPrice: "",
  actualSalePrice: "520000000", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2018-10-23",
  redevRightsValue: "300000000", redevSettlementDirection: "pay", redevSettlementAmount: "90000000",
  redevPreApprovalExpenses: "0", redevExemptionEligibleAtApproval: "no",
};
const LAND_ACTUAL = {
  redevOriginalAssetType: "land", redevLandHouseholdOwnedBuilding: "no",
  useEstimatedAcquisition: false, redevActualAcquisitionPrice: "100000000",
};
const HOUSE_ESTIMATED = {
  redevOriginalAssetType: "housing", useEstimatedAcquisition: true, redevActualAcquisitionPrice: "",
  redevManagementDisposalHousingPrice: "200000000", redevAcquisitionHousingPrice: "50000000",
};

const form = (over: Record<string, unknown>): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-03-02", filingDate: "2026-05-31", contractTotalPrice: "520000000",
    householdHousingCount: "0", householdRightCount: "1", isOneHousehold: true,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [{ ...makeDefaultAsset(1), ...RIGHT, ...over } as AssetForm],
  }) as TransferFormData;

async function expenseItem(over: Record<string, unknown>) {
  const r = await postTransfer((await captureBody(form(over))) as Loose);
  expect(r.status).toBe(200);
  const result = r.result as Loose;
  const item = { key: "expenses", label: "필요경비", value: 0, formula: "", legalBasis: "", perAsset: undefined };
  applyRedevelopmentOverrides(new Map([["expenses", item]]) as never, result.redevelopmentDetail, 520_000_000, "right", "pay");
  return { item, result };
}

describe("원조합원 입주권 필요경비 합계 줄 — 개산공제 문구", () => {
  it("실가(종전 토지 실제 취득가액): 개산공제를 말하지 않고 근거는 소득세법 §97 ①", async () => {
    const { item, result } = await expenseItem(LAND_ACTUAL);
    expect(result.determinedTax).toBe(81_710_000); // 세액 불변
    expect(item.formula).not.toContain("개산공제(§163⑥)");
    expect(item.formula).toContain("인가전 필요경비(실지거래가액 — 개산공제 미적용)");
    expect(item.legalBasis).toBe("소득세법 §97 ①");
  });

  it("환산(주택 기준시가 비율): 개산공제 문구·§163⑥ 근거 유지", async () => {
    const { item, result } = await expenseItem(HOUSE_ESTIMATED);
    expect(result.redevelopmentDetail.estimatedLumpDeduction).toBeGreaterThan(0);
    expect(item.formula).toContain("인가전 개산공제(§163⑥)");
    expect(item.legalBasis).toBe("소득세법 시행령 §163⑥");
  });
});
