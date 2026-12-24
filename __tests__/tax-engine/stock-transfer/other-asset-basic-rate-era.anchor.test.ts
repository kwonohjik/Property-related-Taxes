/**
 * 기타자산(§94①4호) 세율 — 양도일 당시 §55① 표를 쓴다.
 * 기대값은 시행본 원문의 구간·세율로 손계산했다(`docs/00-pm/stock-facility-membership.plan.md` §9.2).
 */
import { describe, expect, it } from "vitest";
import { basicProgressiveBracketsFor, nblHeavyCorpBracketsFor } from "@/lib/tax-engine/stock-transfer/stock-basic-progressive-era";
import { BASIC_PROGRESSIVE_BRACKETS, NBL_HEAVY_CORP_BRACKETS } from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import { applyStockTaxRate } from "@/lib/tax-engine/stock-transfer/stock-transfer-rate-calc";
import { transferTaxSeeds } from "@/lib/tax-engine/data/transfer-rate-seed";

const tax = (base: number, day: string, cat: "other_asset_heavy_re" | "other_asset_heavy_re_nbl" = "other_asset_heavy_re") =>
  applyStockTaxRate(base, cat, false, false, new Date(day)).calculatedTax;

describe("기타자산 §55① 세율 — 양도일 기준", () => {
  it.each([
    // 과세표준 154,800,000
    ["2026-02-16", 38_884_000], // 154.8M × 38% − 19,940,000
    ["2023-01-01", 38_884_000],
    ["2022-12-31", 39_424_000], // 37,600,000 + 4.8M × 38%
    ["2014-01-01", 39_424_000],
    ["2013-12-31", 39_280_000], // 15,900,000 + (154.8M − 88M) × 35%
  ])("%s 양도 과세표준 1억 5,480만 → %i", (day, expected) => {
    expect(tax(154_800_000, day)).toBe(expected);
  });

  it.each([
    // 과세표준 12억 — 최고구간이 시기마다 다르다
    ["2026-01-01", 474_060_000], // × 45% − 65,940,000
    ["2021-01-01", 474_600_000], // × 45% − 65,400,000
    ["2020-12-31", 468_600_000], // × 42% − 35,400,000
    ["2017-12-31", 450_600_000], // × 40% − 29,400,000
    ["2016-12-31", 436_600_000], // × 38% − 19,400,000
  ])("%s 양도 과세표준 12억 → %i", (day, expected) => {
    expect(tax(1_200_000_000, day)).toBe(expected);
  });

  it("9호는 같은 시기 기본세율 + 10%p", () => {
    // 2022년: 154.8M × 48% − 19,400,000
    expect(tax(154_800_000, "2022-06-01", "other_asset_heavy_re_nbl")).toBe(54_904_000);
  });

  it("2023.1.1. 이후는 현행 배열을 그대로 돌려준다", () => {
    expect(basicProgressiveBracketsFor(new Date("2023-01-01"))).toBe(BASIC_PROGRESSIVE_BRACKETS);
    expect(nblHeavyCorpBracketsFor(new Date("2023-01-01"))).toBe(NBL_HEAVY_CORP_BRACKETS);
  });

  it("현행 상수표 = 부동산 시드 현행표", () => {
    const seed = transferTaxSeeds.find((s) => s.category === "progressive_rate")!;
    const rows = (seed.rate_table as unknown as { brackets: { max?: number; rate: number; deduction: number }[] }).brackets;
    expect(BASIC_PROGRESSIVE_BRACKETS.map((b) => [b.max ?? null, b.rate, b.deduction])).toEqual(
      rows.map((b) => [b.max ?? null, b.rate, b.deduction]),
    );
  });
});
