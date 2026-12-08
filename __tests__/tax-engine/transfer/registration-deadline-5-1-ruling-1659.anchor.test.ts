/**
 * anchor: 세법이 정한 임대 등록 기한 = 국세기본법 §5① 「신청」 기한 — 서면-2021-법규재산-2109[법규과-1659](2022.5.30.)
 *
 * 회신: 소령 §167의3①2호가목 단서 「2018년 3월 31일까지 사업자등록등」 기한이 토요일이므로 §5①에 따라 다음 월요일
 * 2018.4.2.를 기한으로 한다. §5①은 민법 §161(토요일·공휴일)과 달리 근로자의 날도 연장 사유다.
 *
 * 1) 조특법 §97의4 — 같은 단서를 3.31.로 비교해 4.1.·4.2. 등록을 배제했다(다주택 `RA_CUT.Y2018_04_02`·종부세는 이미 4.2.).
 * 2) 조특법 §97의5①1호 3개월 등록 — 민법 §161만 써서 평일 5.1.(근로자의 날) 만료 시 5.2. 등록을 배제했다.
 */
import { describe, it, expect } from "vitest";
import { isWithinDeadlineMonths } from "@/lib/tax-engine/civil-period";
import { isWithinNationalTaxDeadlineMonths } from "@/lib/tax-engine/civil-period";
import { evaluateRental974 } from "@/lib/tax-engine/transfer-reductions/rental-97-4";
import { evaluateRental975 } from "@/lib/tax-engine/transfer-reductions/rental-97-5";
import type { Rental97EvaluationInput, Rental97Result } from "@/lib/tax-engine/transfer-reductions/types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const codes = (r: Rental97Result) => (r.isEligible ? [] : r.ineligibleReasons.map((x) => x.code));

describe("§97의4 — 「2018.3.31.까지 사업자등록등」은 4.2.(월)까지", () => {
  const run = (reg: string) =>
    evaluateRental974({
      id: "rental_97_4",
      acquisitionDate: D("2013-01-01"),
      isTaxRegistered: true,
      rentIncreaseViolated: false,
      rental974Category: "purchase_a",
      region: "capital",
      officialPriceAtStart: 300_000_000,
      rentalStartDate: D(reg),
      registrationDate: D(reg),
      taxRegistrationDate: D(reg),
      transferDate: D("2025-06-01"),
    } as Rental97EvaluationInput);

  it.each(["2018-03-31", "2018-04-01", "2018-04-02"])("등록 %s → 추가율 4%%", (reg) => {
    expect(run(reg)).toMatchObject({ isEligible: true, additionalRate: 0.04 });
  });

  it("짝: 4.3. 등록 → 단서 위반 배제", () => {
    expect(codes(run("2018-04-03"))).toEqual(["REGISTRATION_AFTER_2018_03_31"]);
  });
});

describe("§97의5 3개월 — 만료일이 근로자의 날이면 다음날까지", () => {
  const input = (acq: string, reg: string): Rental97EvaluationInput => ({
    id: "rental_97_5",
    acquisitionDate: D(acq),
    registrationDate: D(reg),
    rentalStartDate: D(reg),
    taxRegistrationDate: D(acq),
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

  it("2017.2.1. 취득 → 5.1.(월·근로자의 날) → 5.2. 등록 감면 · 5.3. 배제", () => {
    expect(evaluateRental975(input("2017-02-01", "2017-05-02"))).toMatchObject({ isEligible: true, reductionAmount: 50_000_000 });
    expect(codes(evaluateRental975(input("2017-02-01", "2017-05-03")))).toEqual(["REGISTRATION_AFTER_3_MONTHS"]);
  });

  it("2015.2.1. 취득 → 5.1.(금)·토·일 → 5.4.(월) 등록 감면 · 5.5. 배제", () => {
    expect(evaluateRental975(input("2015-02-01", "2015-05-04")).isEligible).toBe(true);
    expect(codes(evaluateRental975(input("2015-02-01", "2015-05-05")))).toEqual(["REGISTRATION_AFTER_3_MONTHS"]);
  });

  it("헬퍼 짝: 민법 §161만 쓰면 5.2.는 기간 밖 — 근로자의 날만 갈린다", () => {
    expect(isWithinDeadlineMonths(D("2017-02-01"), 3, D("2017-05-02"))).toBe(false);
    expect(isWithinNationalTaxDeadlineMonths(D("2017-02-01"), 3, D("2017-05-02"))).toBe(true);
    // 토요일·공휴일 만료는 두 규칙이 같다 — 4.30. 취득 → 7.31.(일) → 8.1.
    expect(isWithinNationalTaxDeadlineMonths(D("2016-04-30"), 3, D("2016-08-01"))).toBe(true);
    expect(isWithinNationalTaxDeadlineMonths(D("2016-04-30"), 3, D("2016-08-02"))).toBe(false);
  });
});
