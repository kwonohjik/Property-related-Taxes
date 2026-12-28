/**
 * 상생임대 임대개월 ↔ 날짜 모순 · 사이드바 권리 건수 anchor.
 *
 * 법령: 「소득세법 시행령」 제155조의3제1항제3호 「상생임대차계약에 따라 임대한 기간이 2년 이상일 것」 ·
 *   제3항 「월력에 따라 계산하며, 1개월 미만인 경우에는 1개월로 본다」 — 계약 체결일부터 양도일까지보다 길게 임대할 수 없다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { qualifiesWinWinRental } from "@/lib/tax-engine/transfer-tax-exemption-residence-waivers";
import { computeOneHouseJudgmentSummary } from "@/lib/calc/one-house-judgment-summary";
import { winWinRentalFieldErrors } from "@/lib/calc/one-house-extra-facts-payload";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date("2026-06-01")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

const d = (s: string) => new Date(s);
const engine = (transfer: string, months: number) =>
  qualifiesWinWinRental({
    winWinRentalHouse: { winWinContractDate: d("2023-03-10"), increaseRatePct: 4, priorLeaseMonths: 18, winWinLeaseMonths: months },
    acquisitionDate: d("2019-01-01"),
    transferDate: d(transfer),
  });
const fields = (months: string) => ({
  winWinRentalSpecial: true,
  winWinRentalContractDate: "2023-03-10",
  winWinRentalIncreaseRatePct: "4",
  winWinRentalPriorLeaseMonths: "18",
  winWinRentalLeaseMonths: months,
  winWinRentalLeaseEndDate: "",
});
const overMonths = (transfer: string, months: string) =>
  winWinRentalFieldErrors(fields(months), transfer, { acquisitionDate: "2019-01-01" }).filter(
    (e) => e.field === "winWinRentalLeaseMonths",
  );

describe("상생임대 — 임대개월이 계약일~양도일을 넘는 입력", () => {
  it("3개월 만에 24개월 임대는 성립하지 않는다(엔진 · ⑧)", () => {
    expect(engine("2023-06-01", 24)).toBe(false);
    expect(overMonths("2023-06-01", "24")).toHaveLength(1);
  });

  it("경계 — 월력 1개월 미만 절상: 만 23개월 + 며칠이면 24개월 가능, 만 22개월 + 며칠이면 불가", () => {
    expect(engine("2025-02-20", 24)).toBe(true);
    expect(overMonths("2025-02-20", "24")).toEqual([]);
    expect(engine("2025-01-20", 24)).toBe(false);
    expect(overMonths("2025-01-20", "24")).toHaveLength(1);
  });
});

describe("판정 메뉴 사이드바 — 양도일 현재 보유한 권리만 센다", () => {
  const summary = (dates: string[]) =>
    computeOneHouseJudgmentSummary(
      buildCaseForm(
        mkCase("2026-06-10", {
          transferDate: "2026-06-01",
          presaleRights: dates.map((acquisitionDate, i) => ({ id: `R${i}`, type: "presale_right", acquisitionDate, region: "capital" })),
        }),
      ),
    ).find((x) => x.label === "분양권·입주권")?.value;

  it("양도일 뒤·당일 취득분은 빼고, 남는 것이 없으면 줄을 숨긴다", () => {
    expect(summary(["2025-01-01", "2026-09-01"])).toBe("1건");
    expect(summary(["2026-06-01"])).toBeUndefined();
  });
});
