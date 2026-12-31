/**
 * anchor — ① 서울 등 거주요건은 2003년 양도분까지 1년(대통령령 제18127호 「1년」→「2년」, 부칙 제1조 2004-01-01 시행)
 * ② 상생임대 임대기간 합 ≤ 취득일~양도일(시행령 §155의3①1호) ③ §154① 1호 거주 개월 ≤ 임차일~양도일.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { qualifiesWinWinRental } from "@/lib/tax-engine/transfer-tax-exemption-residence-waivers";
import { winWinRentalFieldErrors } from "@/lib/calc/one-house-extra-facts-payload";
import { collectExemptionProvisoErrors } from "@/lib/calc/exemption-proviso-validate";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
const run = (over: Partial<TransferTaxInput>) =>
  calculateTransferTax(baseTransferInput({ transferPrice: 500_000_000, ...over }), rates);

describe("① 서울·과천·5개 신도시 거주 1년 → 2년 (2004-01-01)", () => {
  const seoul = (transferDate: string, residencePeriodMonths: number) =>
    run({ regionCode: "1168010100", acquisitionDate: D("1999-01-10"), transferDate: D(transferDate), residencePeriodMonths });
  it.each([
    ["2003-11-20", 12, true],
    ["2003-12-31", 12, true],
    ["2003-12-31", 11, false],
    ["2004-01-01", 12, false],
    ["2004-01-01", 24, true],
  ])("%s 양도 · 거주 %i개월 → 비과세 %s", (date, months, exempt) => {
    expect(seoul(date, months).isExempt).toBe(exempt);
  });
});

describe("② 상생임대 — 직전 + 상생 임대기간은 취득 뒤 기간 안", () => {
  const house = (priorLeaseMonths: number) => ({
    winWinContractDate: D("2022-01-10"), increaseRatePct: 5, priorLeaseMonths, winWinLeaseMonths: 24,
  });
  const judge = (priorLeaseMonths: number, sameHousehold = false) =>
    qualifiesWinWinRental({
      winWinRentalHouse: house(priorLeaseMonths),
      acquisitionDate: D("2019-06-15"),
      transferDate: D("2024-06-15"),
      decedentSameHouseholdBeforeInheritance: sameHousehold,
    });
  it("합이 취득~양도 60개월 + 올림 2 안이면 인정, 넘으면 불인정", () => {
    expect(judge(38)).toBe(true);
    expect(judge(39)).toBe(false);
  });
  it("동일세대 상속은 보지 않는다(①1호 날짜 하한과 같은 범위)", () => {
    expect(judge(39, true)).toBe(true);
  });
  it("⑧도 같은 경계에서 직전임대 칸을 막는다", () => {
    const errors = (prior: string) =>
      winWinRentalFieldErrors(
        { winWinRentalSpecial: true, winWinRentalContractDate: "2022-01-10", winWinRentalIncreaseRatePct: "5",
          winWinRentalPriorLeaseMonths: prior, winWinRentalLeaseMonths: "24", winWinRentalLeaseEndDate: "" },
        "2024-06-15",
        { acquisitionDate: "2019-06-15" },
      ).map((e) => e.field);
    expect(errors("38")).toEqual([]);
    expect(errors("39")).toEqual(["winWinRentalPriorLeaseMonths"]);
  });
});

describe("③ §154① 1호 — 거주 개월은 임차일~양도일 안", () => {
  const lease = (rentalLeaseResidenceMonths: number, rentalLeaseStartDate?: string) =>
    run({
      acquisitionDate: D("2024-01-10"), transferDate: D("2025-01-10"), residencePeriodMonths: 12,
      oneHouseExemptionProviso: {
        reason: "rental_5yr_residence", rentalLeaseResidenceMonths,
        rentalLeaseStartDate: rentalLeaseStartDate ? D(rentalLeaseStartDate) : undefined,
      },
    }).isExempt;
  it("임차일이 뒷받침하면 비과세", () => expect(lease(72, "2019-01-10")).toBe(true));
  it("임차일~양도일(72개월 + 1)보다 길면 그 개월을 쓰지 않는다", () => expect(lease(74, "2019-01-10")).toBe(false));
  it("임차일이 없으면 그 개월을 쓰지 않는다", () => expect(lease(72)).toBe(false));
  it("⑧은 개월만 있고 임차일이 없으면 막는다", () => {
    const errors = (rentalLeaseStartDate: string) =>
      collectExemptionProvisoErrors({ reason: "rental_5yr_residence", rentalLeaseResidenceMonths: "72", rentalLeaseStartDate } as never)
        .join();
    expect(errors("")).toContain("임차일을 입력하세요");
    expect(errors("2019-01-10")).toBe("");
  });
});
