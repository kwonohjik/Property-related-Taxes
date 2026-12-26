/**
 * 영 §167의3①2호 단서 — 말소된 장기임대주택의 중과 2호 판정 (`rental-cancellation-deeming.ts` · #20 C 후속).
 *
 * 단서는 「가목 및 다목부터 마목까지」만 정한다 — 나목(기존사업자)·바목(장기일반 건설)·아·자목(2025 신설 단기)은 자동말소여도
 * 간주하지 않는다. 자동말소 제도는 법률 제17482호(2020.8.18. 시행)로 생겼다 — 그 전에 의무기간이 끝난 주택은 같은 법 부칙 제7조로
 * 2020.8.18. 말소로 본다(Q-3 · `rental-cancellation-addenda7.anchor.test.ts`).
 */
import { describe, it, expect } from "vitest";
import { rentalCancellationStatus } from "@/lib/tax-engine/rental-cancellation-deeming";
import { isSeparateHouseholdGiftOfCancelledRental } from "@/lib/tax-engine/rental-cancellation-deeming";
import { isLongTermRentalHousingExempt } from "@/lib/tax-engine/multi-house-surcharge-count";
import type { HouseInfo } from "@/lib/tax-engine/types/multi-house-surcharge.types";

const T = new Date("2026-09-18");
/** 가목 매입 · 2018.3.1. 등록 · 4년 임대 · 2022.3.1. 말소 — 기간(5년)만 모자란다 */
const house = (over: Partial<HouseInfo> = {}): HouseInfo => ({
  id: "r",
  acquisitionDate: new Date("2016-01-01"),
  officialPrice: 300_000_000,
  region: "capital",
  isCapitalArea: true,
  isInherited: false,
  isOfficetel: false,
  isUnsoldHousing: false,
  isApartment: false,
  isLongTermRental: true,
  isRegisteredRental: true,
  rentalType: "A",
  businessRegistrationDate: new Date("2018-03-01"),
  rentalRegistrationDate: new Date("2018-03-01"),
  rentalPeriodYears: 4,
  rentIncreaseUnder5Pct: true,
  rentalStartOfficialPrice: 250_000_000,
  rentalCancelledDate: new Date("2022-03-01"),
  rentalCancellationReason: "auto",
  terminatedRegistrationType: "short_term", // SR1225-18 — 가목 비아파트는 말소 전 등록 유형으로 부칙 제5조① 대상을 가른다
  ...over,
});

describe("rentalCancellationStatus", () => {
  it("D-1 가·다·라·마목 자동말소 → 간주 · 그 밖의 목은 간주하지 않는다", () => {
    for (const t of ["A", "C", "D"] as const) expect(rentalCancellationStatus(house({ rentalType: t }), T)).toBe("auto_deemed");
    // SR1225-18 — 마목(장기일반 매입)은 아파트만 부칙 제5조① 폐지 유형 · 가목 비아파트 장기일반 · 미답은 대상 아님
    expect(rentalCancellationStatus(house({ rentalType: "E", isApartment: true }), T)).toBe("auto_deemed");
    expect(rentalCancellationStatus(house({ rentalType: "E" }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ terminatedRegistrationType: "long_term_general" }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ terminatedRegistrationType: undefined }), T)).toBe("not_deemed");
    for (const t of ["B", "F", "G", "H", "I"] as const) expect(rentalCancellationStatus(house({ rentalType: t }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ rentalType: undefined }), T)).toBe("not_deemed");
  });
  it("D-2 자진말소 · 미선택 → 간주하지 않는다 / 2020.8.18. 전 자동말소일은 부칙 제7조로 2020.8.18. 말소(Q-3) / 양도일 뒤 말소 · 말소일 없음 → 말소 아님", () => {
    expect(rentalCancellationStatus(house({ rentalCancellationReason: "voluntary" }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ rentalCancellationReason: undefined }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ rentalCancelledDate: new Date("2020-08-17") }), T)).toBe("auto_deemed");
    expect(rentalCancellationStatus(house({ rentalCancelledDate: new Date("2020-08-17"), rentalCancellationReason: "voluntary" }), T)).toBe("not_deemed");
    expect(rentalCancellationStatus(house({ rentalCancelledDate: new Date("2020-08-18") }), T)).toBe("auto_deemed");
    expect(rentalCancellationStatus(house({ rentalCancelledDate: new Date("2026-09-19") }), T)).toBe("none");
    expect(rentalCancellationStatus(house({ rentalCancelledDate: undefined }), T)).toBe("none");
  });
});

describe("isLongTermRentalHousingExempt — 단서는 임대기간요건만 면제한다", () => {
  it("D-3 ★ 자동말소 가목 · 4년 → 2호 / 미선택 → 2호 아님", () => {
    expect(isLongTermRentalHousingExempt(house(), T)).toBe(true);
    expect(isLongTermRentalHousingExempt(house({ rentalCancellationReason: undefined }), T)).toBe(false);
  });
  it("D-4 짝 — 다른 요건(수도권 6억 상한 · 등록 완비)은 그대로 본다", () => {
    expect(isLongTermRentalHousingExempt(house({ rentalStartOfficialPrice: 700_000_000 }), T)).toBe(false);
    expect(isLongTermRentalHousingExempt(house({ isRegisteredRental: false }), T)).toBe(false);
  });
});

describe("S-4 별도세대 증여 전 말소 — isSeparateHouseholdGiftOfCancelledRental", () => {
  const gifted = (o: Partial<HouseInfo> = {}) => house({ acquisitionDate: new Date("2022-03-01"), ...o });
  it("D-5 ★ 별도세대 · 말소일(2022-03-01) ≤ 증여일(2022-03-01) → 2호 아님 / 동일세대 · 미답 → 2호", () => {
    expect(isSeparateHouseholdGiftOfCancelledRental(gifted({ rentalGiftDonorHousehold: "separate" }))).toBe(true);
    expect(isLongTermRentalHousingExempt(gifted({ rentalGiftDonorHousehold: "separate" }), T)).toBe(false);
    expect(isLongTermRentalHousingExempt(gifted({ rentalGiftDonorHousehold: "same" }), T)).toBe(true);
    expect(isLongTermRentalHousingExempt(gifted(), T)).toBe(true);
  });
  it("D-6 짝 — 말소일이 증여 뒤면 술어 밖 · 사목은 rentalCancellationDate로 본다", () => {
    expect(isSeparateHouseholdGiftOfCancelledRental(gifted({ rentalGiftDonorHousehold: "separate", acquisitionDate: new Date("2022-02-28") }))).toBe(false);
    expect(
      isSeparateHouseholdGiftOfCancelledRental(
        gifted({ rentalGiftDonorHousehold: "separate", rentalType: "G", rentalCancelledDate: undefined, rentalCancellationDate: new Date("2022-01-01") }),
      ),
    ).toBe(true);
  });
});

