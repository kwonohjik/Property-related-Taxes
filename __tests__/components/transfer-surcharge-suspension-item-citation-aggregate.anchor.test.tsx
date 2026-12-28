/**
 * anchor — 연간 합산 · 함께 양도의 유예 결론 줄도 근거를 목까지 적는다(단건 유예 배너 · PDF와 같은 규칙).
 * 가목 신설(2026-02-27) 전 양도에는 목이 없어 호만 적는다.
 * 함께 양도는 화면(`BundledAllocationCard`)이 폼의 양도일을 자산 카드까지 넘기는지도 본다 — 끊기면 2026-02-26 결론 줄에 목이 붙는다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { PropertyCard } from "@/components/calc/results/BundledAllocationSubCards";
import { PropertyBreakdownAccordion } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { surchargeDecisionPdfLines } from "@/lib/pdf/surcharge-decision-pdf-lines";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { baseTransferInput, makeHouseInfo } from "../tax-engine/_helpers/mock-rates";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));

const aggregateOf = (transferYmd: string) => {
  const TD = new Date(transferYmd);
  const item = {
    ...baseTransferInput({
      transferDate: TD, acquisitionDate: new Date("2014-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
      householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: true, residencePeriodMonths: 0,
      houses: [makeHouseInfo("selling"), makeHouseInfo("h2", { acquisitionDate: new Date("2015-03-01") })],
      sellingHouseId: "selling",
    }),
    propertyId: "p1", propertyLabel: "주택",
  } as unknown as TransferTaxItemInput;
  return calculateTransferTaxAggregate({ taxYear: TD.getFullYear(), properties: [item], annualBasicDeductionUsed: 0 }, loadFallbackTransferRates(TD));
};
afterEach(cleanup);
const conclusion = () => screen.getByTestId("surcharge-detail-conclusion").textContent;

describe.each([
  ["2026-04-01", "소득세법 시행령 §167의10①12의2 가목"],
  ["2026-02-26", "소득세법 시행령 §167의10①12의2"],
])("%s 양도 — %s", (transferYmd, cite) => {
  const expected = `판정 결론: 2주택 중과 — 한시 유예 — 일반세율로 계산했습니다 (${cite})`;
  const aggregated = aggregateOf(transferYmd);
  const breakdown = aggregated.properties[0];
  it("함께 양도 결과 화면 — 폼의 양도일이 자산 카드까지 간다", () => {
    const formData = { ...createDefaultTransferFormData(), transferDate: transferYmd };
    const apportionment = {
      apportioned: [], totalStandardAtTransfer: 0, residualAbsorbedBy: null, legalBasis: TRANSFER.BUNDLED_APPORTIONMENT, warnings: [],
    };
    render(<BundledAllocationCard apportionment={apportionment} aggregated={aggregated} formData={formData} />);
    expect(conclusion()).toBe(expected);
  });
  it("함께 양도 카드", () => {
    render(<PropertyCard breakdown={breakdown} transferDate={transferYmd} />);
    expect(conclusion()).toBe(expected);
  });
  it("연간 합산 자산별 카드", () => {
    const property = { propertyId: "p1", propertyLabel: "주택", form: { transferDate: transferYmd, assets: [], houses: [] } };
    render(<PropertyBreakdownAccordion breakdown={breakdown} property={property as never} />);
    expect(conclusion()).toBe(expected);
  });
  it("대조 — PDF 줄은 종전과 같은 근거", () => {
    expect(surchargeDecisionPdfLines(breakdown, transferYmd)).toEqual([`다주택 중과 판정 — 2주택 중과 — 한시 유예(${cite})`]);
  });
});
