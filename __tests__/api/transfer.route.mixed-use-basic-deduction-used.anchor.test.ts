/**
 * 겸용주택 — 같은 해 다른 양도에서 이미 쓴 기본공제를 뺀다 (소득세법 §103① · 계획서 transfer-2027-amendment §6.1b FX-1)
 *
 * 종전에는 겸용 엔진이 연 한도만 받아 기사용액을 무시했다 — 폼에 250만원을 넣어도 공제 250만원·산출세액 129,155,680 그대로였다.
 *
 * 합산 양도소득금액 390,239,201(기사용과 무관)에서 손으로 계산한다(누진 40% − 25,940,000):
 * | 기사용 | 공제 | 과세표준 | 산출세액 |
 * |---:|---:|---:|---:|
 * | 0 | 2,500,000 | 387,739,201 | 129,155,680 |
 * | 1,000,000 | 1,500,000 | 388,739,201 | 129,555,680 |
 * | 2,500,000 | 0 | 390,239,201 | 130,155,680 |
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { MixedUseTotalTaxSection } from "@/components/calc/results/mixed-use/MixedUseTotalTaxSection";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

const body = (used: number, over: object = {}) => ({
  transferPrice: 2_500_000_000, transferDate: "2027-06-01", acquisitionPrice: 1_000_000_000, acquisitionDate: "2015-06-01", expenses: 0,
  useEstimatedAcquisition: false, householdHousingCount: 1, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
  isNonBusinessLand: false, isOneHousehold: true, reductions: [], annualBasicDeductionUsed: used, residencePeriodMonths: 120,
  propertyType: "mixed-use-house",
  mixedUse: {
    isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
    landAcquisitionDate: "2015-06-01", buildingAcquisitionDate: "2015-06-01",
    transferStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
    acquisitionStandardPrice: { housingPrice: 150_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 1_000_000 },
    residencePeriodYears: 10, zoneType: "general_residential", isOneHouseExempt: true,
  },
  ...over,
});
async function calc(used: number, over: object = {}): Promise<MixedUseGainBreakdown> {
  const res = await POST(new NextRequest("http://l/api/calc/transfer", { method: "POST", body: JSON.stringify(withIdentityStdInBody(body(used, over) as never)) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 600)).toBe(200);
  expect(json.data.mode).toBe("mixed-use");
  return json.data.result;
}
const html = (r: MixedUseGainBreakdown) => renderToStaticMarkup(createElement(MixedUseTotalTaxSection, { breakdown: r, open: true, onToggle: () => {} } as never));
/** 계산결과 상세명세서의 기본공제 행 */
const statement = (r: MixedUseGainBreakdown) => buildStatementItems(mixedUseToFilingResult(r), undefined, undefined, undefined, undefined).get("basicDeduction");

describe("겸용 단건 — 연간 기사용 기본공제", () => {
  it.each([
    [0, 2_500_000, 387_739_201, 129_155_680],
    [1_000_000, 1_500_000, 388_739_201, 129_555_680],
    [2_500_000, 0, 390_239_201, 130_155_680],
  ])("기사용 %i → 공제 %i · 과세표준 %i · 산출세액 %i", async (used, deduction, base, tax) => {
    const t = (await calc(used)).total;
    expect(t.aggregateIncome).toBe(390_239_201);
    expect(t.basicDeduction).toBe(deduction);
    expect(t.taxBase).toBe(base);
    expect(t.transferTax).toBe(tax);
    expect(t.basicDeductionPriorUsed).toBe(used > 0 ? used : undefined);
  });

  it("산식 — 기사용이 있으면 「연 250만원 - 기사용」을 화면과 계산 단계에 적고, 없으면 종전 문구다", async () => {
    const used = await calc(1_000_000);
    expect(html(used)).toContain("연 250만원 - 기사용 1,000,000 (소득세법 §103)");
    expect(JSON.stringify(used.steps)).toContain("기본공제 (같은 해 기사용 1,000,000 차감 후)");
    expect(statement(used)).toMatchObject({ value: 1_500_000, formula: "연 250만원 - 기사용 1,000,000" });
    const none = await calc(0);
    expect(html(none)).toContain("연 250만원 (소득세법 §103)");
    expect(html(none)).not.toContain("기사용");
    expect(statement(none)).toMatchObject({ value: 2_500_000, formula: "연 250만원 한도 (§103) — 자산별 배분 후 합계" });
  });

  it("미등기 — 기본공제가 원래 배제라 기사용이 세액을 바꾸지 않는다", async () => {
    const [a, b] = [await calc(0, { isUnregistered: true }), await calc(2_500_000, { isUnregistered: true })];
    expect(a.total.basicDeduction).toBe(0);
    expect(b.total.transferTax).toBe(a.total.transferTax);
    expect(b.total.basicDeductionPriorUsed).toBeUndefined();
  });

  it("폼 → ④ — 겸용 단건 요청에도 기사용액이 실린다", () => {
    const form = {
      ...createDefaultTransferFormData(), transferDate: "2027-06-01", contractTotalPrice: "2500000000", annualBasicDeductionUsed: "1,000,000",
      assets: [{ ...makeDefaultAsset(1), assetKind: "housing", isMixedUseHouse: true }],
    } as TransferFormData;
    const sent = buildTransferTaxRequestBody(form) as { propertyType: string; annualBasicDeductionUsed: number };
    expect(sent.propertyType).toBe("mixed-use-house");
    expect(sent.annualBasicDeductionUsed).toBe(1_000_000);
  });
});
