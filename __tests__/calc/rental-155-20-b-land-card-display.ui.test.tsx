/**
 * @vitest-environment jsdom
 *
 * ⑳ B(직전거주주택보유주택) × 함께 양도 부수토지 카드 — 결과 카드 문구(#4678 브라우저 확인 후속 · 사용자 결정 2026-12-23 A안).
 * 카드는 짝 주택 판정을 따라 같은 §161 안분을 받는다(엔진 echo `followsHouseVerdict`). 종전에는 토지 카드에도 주택 문구
 * (「직전거주주택보유주택 — 기간분 비과세」 · 「임대→거주 전환 주택 양도」 배지 · 「✓ 요건 충족」)가 그대로 나와 토지 자체가 그 주택처럼 읽혔다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RentalHousingExceptionDetailCard } from "@/components/calc/results/transfer/RentalHousingExceptionDetailCard";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const D = (s: string) => new Date(s);
const TD = "2026-02-16";
/** ⑳ B 단건 — 6억 주택 · §161 기준시가 3억 / 4.5억 / 6억(비율 50%) */
const houseDetail = () => {
  const r = calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 600_000_000, acquisitionPrice: 300_000_000, transferDate: D(TD), acquisitionDate: D("2014-01-01"),
      residencePeriodMonths: 60, isOneHousehold: true, householdHousingCount: 1, annualBasicDeductionUsed: 0, expenses: 0,
      rentalHousingException: {
        applyException: true, scenario: "B", priorRentalExemptionHistory: "none", postRegistrationResidenceMonths: 60,
        rentalUnits: [{
          businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"), rentalCategory: "long_general", rentalAcquisitionType: "purchase",
          isApartment: false, region: "non-metro", isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false,
          rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
        }],
        priorResidenceTransferDate: D("2020-06-01"), standardPriceAtAcquisition: 300_000_000, standardPriceAtPriorTransfer: 450_000_000, standardPriceAtTransfer: 600_000_000,
      },
    } as never),
    loadFallbackTransferRates(D(TD)),
  );
  expect(r.rentalHousingExceptionDetail?.scenarioId).toBe("RH-B1");
  return r.rentalHousingExceptionDetail!;
};

describe("⑳ B 결과 카드 — 짝 주택 판정을 따른 부수토지 카드는 토지 문구", () => {
  it("부수토지 카드(followsHouseVerdict): 「부수토지 — 짝 주택과 같은 §161 안분」 · 「짝 주택의 판정에 따름」 · 주택 배지·「요건 충족」 없음 · 안분 산식은 남김", () => {
    render(<RentalHousingExceptionDetailCard detail={{ ...houseDetail(), followsHouseVerdict: true }} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("직전거주주택보유주택의 부수토지 — 짝 주택과 같은 §161 안분");
    expect(screen.getByTestId("rental-card-follows-house").textContent).toContain("짝 주택의 판정에 따름");
    expect(text).not.toContain("✓ 요건 충족");
    expect(text).not.toContain("임대→거주 전환 주택 양도");
    expect(text).not.toContain("직전거주주택보유주택 — 기간분 비과세");
    expect(text).toContain("과세 안분 비율 (소득세법 시행령 제161조 제1항)");
  });

  it("[짝] 주택 카드는 종전 그대로 — 「직전거주주택보유주택 — 기간분 비과세」 · 배지 · 「✓ 요건 충족」", () => {
    render(<RentalHousingExceptionDetailCard detail={houseDetail()} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("직전거주주택보유주택 — 기간분 비과세");
    expect(text).toContain("임대→거주 전환 주택 양도");
    expect(text).toContain("✓ 요건 충족");
    expect(screen.queryByTestId("rental-card-follows-house")).toBeNull();
  });
});
