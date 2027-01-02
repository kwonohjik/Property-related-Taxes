/**
 * anchor: 함께 양도 결과 화면의 감면 상세 카드가 **다건 화면에만 있는** 「감면세액 합산 재계산」 섹션을 가리키던 것.
 * 합산 문맥의 카드는 두 화면이 같이 쓰므로(`aggregatedContext`) 어느 화면에나 있는 것만 가리킨다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));

afterEach(cleanup);

const D = (s: string) => new Date(s);
const common = { transferDate: D("2024-06-01"), isOneHousehold: false };

/** §97 장기임대주택 감면 + §77 공익수용 — 카드가 서로 다른 두 컴포넌트다 */
function aggregate() {
  const items = [
    {
      ...baseTransferInput({
        ...common, transferPrice: 600_000_000, acquisitionPrice: 300_000_000, acquisitionDate: D("2009-06-01"), householdHousingCount: 3,
        reductions: [{ type: "rental_97_main", constructionYear: 1990, isNationalHousing: true, rentalStartDate: D("1998-04-01"), isTaxRegistered: true, hasMin5RentalUnits: true }],
      }),
      propertyId: "a", propertyLabel: "임대주택",
    },
    {
      ...baseTransferInput({
        ...common, propertyType: "land", transferPrice: 600_000_000, acquisitionPrice: 200_000_000, acquisitionDate: D("2010-01-01"), householdHousingCount: 0,
        reductions: [{ type: "public_expropriation", cashCompensation: 600_000_000, bondCompensation: 0, businessApprovalDate: D("2013-01-01") }],
      }),
      propertyId: "b", propertyLabel: "수용토지",
    },
  ];
  return calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: items } as never, makeMockRates());
}

describe("함께 양도 결과 — 감면 상세 카드의 안내는 이 화면에 있는 것만 가리킨다", () => {
  it("§97 · §77 카드에 「감면세액 합산 재계산」 참조가 없다", () => {
    const { container } = render(
      <BundledAllocationCard
        apportionment={{ apportioned: [], totalStandardAtTransfer: 0, residualAbsorbedBy: null, legalBasis: "소득세법 시행령 §166⑥", warnings: [] } as never}
        aggregated={aggregate()}
        formData={createDefaultTransferFormData()}
      />,
    );
    const text = container.textContent ?? "";
    // 두 카드가 실제로 그려졌다
    expect(text).toContain("감면세액 산출근거");
    expect(text).toContain("⑤ 감면세액은 여러 건 합산 재계산");
    expect(text).toContain("합산 과세 내역");
    // 이 화면에는 그 제목의 섹션이 없다 — 가리키지 않는다
    expect(text).not.toContain("합산 재계산 내역");
    expect(text).not.toContain("「감면세액 합산 재계산」");
  });
});
