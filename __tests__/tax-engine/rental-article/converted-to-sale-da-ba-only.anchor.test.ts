/**
 * 소령 §167의3①2호 다목·바목 「분양전환(임대사업자에게 매각하는 경우 포함)」 — 임대기간 대안은 두 목에만 있다.
 * 라목 2) 「5년 이상 임대한 것」·자목 2) 「6년 이상 임대하는 것」에는 분양전환 대안이 없다(시행 2026.12.3. 본문 실독).
 * 화면은 C·F(다·바목)에만 「분양전환 해당」 칸을 보이지만, 유형을 바꿔도 값이 남아 엔진에 도달한다 → 엔진이 목으로 가린다.
 */
import { describe, expect, it } from "vitest";
import { checkRentalArticle, type NormalizedRentalUnit } from "@/lib/tax-engine/rental-article/check";

const d = (s: string) => new Date(s);
const unit = (reg: string, o: Partial<NormalizedRentalUnit>): NormalizedRentalUnit => ({
  businessRegistrationDate: d(reg),
  rentalRegistrationDate: d(reg),
  rentalRegisteredDate: d(reg),
  isCapitalArea: false,
  isApartment: false,
  rentalStartOfficialPrice: 100_000_000,
  acquisitionOfficialPrice: 100_000_000,
  rentalYears: 1,
  landAreaM2: 100,
  totalFloorAreaM2: 80,
  hasMinimum2Units: true,
  hasMinimum5UnitsInCity: true,
  rentIncreaseUnder5Pct: true,
  firstSaleContractDate: d("2008-12-01"),
  transferDate: d("2026-12-13"),
  ...o,
});

describe("분양전환 임대기간 대안 — 다·바목 한정", () => {
  it.each([
    ["다", "2017-06-01"],
    ["바", "2025-06-10"],
  ] as const)("%s목: 분양전환이면 임대기간 미달이어도 통과", (a, reg) => {
    expect(checkRentalArticle(a, unit(reg, { isConvertedToSale: false })).failCodes).toContain("RENTAL_PERIOD_SHORT");
    expect(checkRentalArticle(a, unit(reg, { isConvertedToSale: true })).failCodes).toEqual([]);
  });

  it.each([
    ["라", "2009-01-01"],
    ["자", "2025-06-10"],
  ] as const)("%s목: 분양전환 값이 남아 있어도 임대기간 미달은 그대로 실패", (a, reg) => {
    expect(checkRentalArticle(a, unit(reg, { isConvertedToSale: true })).failCodes).toContain("RENTAL_PERIOD_SHORT");
  });
});
