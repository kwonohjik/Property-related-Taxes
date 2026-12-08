/**
 * RO2612 pdf-transfer-09 배선 — 일괄 결과 카드의 「선택 항목 PDF」가 신고서 머리 행에 토지 성격 맵을 넘긴다.
 *
 * 형제 anchor(`ro2612-a2-bundled-land-nature-pdf.anchor.test.ts`)는 `buildFilingHeadPdfRows`에 맵을 **직접** 넣어
 * 라벨 조립만 본다. 실제 수정은 `BundledAllocationCard`의 `handlePrintPdf`가 `landNatureMap`을 넘기는 두 줄이라,
 * 그 줄을 되돌려도 형제 anchor는 통과한다. 여기서는 카드를 렌더하고 PDF 생성 호출(`downloadSelectedPdf`)이
 * 받은 `inputData.filingHeadRows`를 단언한다(`foreign-filing-form.test.tsx`의 downloadMock 패턴).
 */
import { it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

const APPORTIONMENT = {
  apportioned: [],
  totalStandardAtTransfer: 0,
  residualAbsorbedBy: null,
  legalBasis: "소득세법 시행령 §166⑥",
  warnings: [],
};

it("독립 나대지 토지 자산 → 「선택 항목 PDF」 머리·코드 행에 «자산 2 (독립 나대지)»", () => {
  const base = (id: string, label: string, over: Record<string, unknown>) => ({ ...baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, ...over } as never), propertyId: id, propertyLabel: label });
  const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: [
    base("primary", "자산 1", { propertyType: "housing", householdHousingCount: 2, transferPrice: 600_000_000, acquisitionPrice: 400_000_000, acquisitionDate: new Date("2015-01-01"), transferDate: new Date("2024-06-01") }),
    base("asset-2", "자산 2", { propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 100_000_000, acquisitionDate: new Date("2015-01-01"), transferDate: new Date("2024-06-01") }),
  ] } as never, makeMockRates());
  const formData = { assets: [{ assetId: "primary", assetKind: "housing" }, { assetId: "asset-2", assetKind: "land", landNature: "standalone" }] } as unknown as TransferFormData;

  render(<BundledAllocationCard aggregated={agg} apportionment={APPORTIONMENT as never} formData={formData} />);
  fireEvent.click(screen.getByLabelText("핵심 결과·계산 내역"));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));

  expect(downloadMock).toHaveBeenCalledTimes(1);
  const [args] = downloadMock.mock.calls[0] as [{ inputData: { filingHeadRows: { label: string }[]; filingCodeRows: { label: string }[] } }];
  expect(args.inputData.filingHeadRows.map((r) => r.label)).toContain("양도가액 — 자산 2 (독립 나대지)");
  // ③ 세율구분 코드 행도 같은 맵을 받는다(BundledAllocationCard handlePrintPdf의 filingCodeRows)
  expect(args.inputData.filingCodeRows.map((r) => r.label)).toContain("세율구분 코드 — 자산 2 (독립 나대지)");
});
