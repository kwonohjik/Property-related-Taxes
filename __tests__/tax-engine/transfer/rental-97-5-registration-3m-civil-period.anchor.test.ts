/**
 * anchor: §97의5①1호 「취득일로부터 3개월 이내 … 등록」 — 민법 기간 계산 (기한·가산세 형제 리뷰 C-1, 2026-12-08)
 *
 * 기간이라 국세기본법 §4 → 민법: 초일불산입(§157) · 말일 응당일, 취득일이 말일이면 만료 월의 말일(§160)
 * · 만료일이 토요일·일요일·공휴일·근로자의 날이면 다음날(국세기본법 §5① — 등록 기한, 법규과-1659 · 근로자의 날은
 *   `registration-deadline-5-1-ruling-1659.anchor.test.ts`). 종전 `addMonths`는 4.30. 취득 → 7.30.(민법 7.31.)으로 하루 짧아
 * 7.31. 등록을 「3개월 초과」로 보고 100% 감면을 전액 배제했다. 세무서 사업자등록 3개월(사용자 정책)도 같은 계산.
 */
import { describe, it, expect } from "vitest";
import { evaluateRental975 } from "@/lib/tax-engine/transfer-reductions/rental-97-5";
import type { Rental97EvaluationInput, Rental97Result } from "@/lib/tax-engine/transfer-reductions/types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const codes = (r: Rental97Result) => (r.isEligible ? [] : r.ineligibleReasons.map((x) => x.code));

const input = (acq: string, reg: string, taxReg = acq): Rental97EvaluationInput => ({
  id: "rental_97_5",
  acquisitionDate: D(acq),
  registrationDate: D(reg),
  rentalStartDate: D(reg),
  taxRegistrationDate: D(taxReg),
  transferDate: D("2030-06-01"),
  isPurchaseRental: true,
  isTaxRegistered: true,
  rentIncreaseViolated: false,
  isNationalHousingScale: true,
  region: "capital",
  officialPriceAtStart: 300_000_000,
  rentalContinuesToTransfer: true,
  calculatedTax: 50_000_000,
});

describe("C-1 지자체 등록 3개월 — 말일 취득은 만료 월의 말일", () => {
  it.each([
    ["2016-04-30", "2016-07-31"], // addMonths 7.30.
    ["2016-09-30", "2016-12-30"], // 12.30.(금) — 짝: 종전에도 통과
    ["2017-02-28", "2017-05-31"], // addMonths 5.28. — 3일 차이
  ])("취득 %s · 등록 %s → 감면", (acq, reg) => {
    expect(evaluateRental975(input(acq, reg))).toMatchObject({ isEligible: true, reductionAmount: 50_000_000 });
  });

  it("만료일이 휴일이면 익일까지 — 4.30. 취득 → 7.31.(일) → 8.1. 등록 통과 · 8.2. 배제", () => {
    expect(evaluateRental975(input("2016-04-30", "2016-08-01")).isEligible).toBe(true);
    expect(codes(evaluateRental975(input("2016-04-30", "2016-08-02")))).toEqual(["REGISTRATION_AFTER_3_MONTHS"]);
  });

  it("9.10. 취득 → 12.10.(토) → 12.12.(월) 등록 통과", () => {
    expect(evaluateRental975(input("2016-09-10", "2016-12-12")).isEligible).toBe(true);
  });
});

describe("C-1 세무서 사업자등록 3개월도 같은 계산", () => {
  it("4.30. 취득 · 사업자등록 7.31. → 통과 · 8.2. → 배제", () => {
    expect(evaluateRental975(input("2016-04-30", "2016-04-30", "2016-07-31")).isEligible).toBe(true);
    expect(codes(evaluateRental975(input("2016-04-30", "2016-04-30", "2016-08-02")))).toEqual(["TAX_REGISTRATION_AFTER_3_MONTHS"]);
  });
});
