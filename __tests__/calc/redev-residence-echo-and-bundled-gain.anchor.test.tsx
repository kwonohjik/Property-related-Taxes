/**
 * anchor — 재개발 상세의 거주기간 표시와 「함께 양도」 자산 카드의 양도차익(둘 다 표시 전용 · 세액 불변).
 *
 * ① 종전·신축 주택별 거주 칸이 비어 있고 Step4 거주기간만 있으면 공제율은 그 값으로 구하면서(표2 80%) 카드·명세서는 「거주 0개월」이라 적었다.
 * ② 「함께 양도」 자산 카드는 재개발 고가주택의 12억 초과분(200,000,000)을 「양도차익」으로 적었고, 일반 고가주택은 전체와 공제 사이의 과세분 행이 없었다.
 * 폼 → ④ → ⑫⑭ → 엔진(시드 세율) → 카드.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { PropertyCard } from "@/components/calc/results/BundledAllocationSubCards";
import { APT, LAND, SUCC, redevForm, runRedevForm, withBundledLand, type J } from "./_helpers/sr1225-redev-route";

afterEach(cleanup);
const DATE = "2026-06-10";
const STEP4 = { residencePeriodMonthsAsset: "120" };
const attribution = async (asset: J) => {
  const { status, json, result } = await runRedevForm(redevForm(DATE, asset, 0));
  expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
  const a = result.redevelopmentDetail.lthdResidenceAttribution;
  return { a, rate: result.redevelopmentDetail.postApprovalExistingHouse.lthdRate, tax: result.calculatedTax };
};

describe("① 거주기간 표시 = 공제율에 쓴 거주기간", () => {
  it("Step4 거주 120개월만 입력 — 표2 80%이고 거주도 120개월로 적는다", async () => {
    const { a, rate, tax } = await attribution({ ...APT, ...STEP4 });
    expect([rate, a.existingTable, a.existingResidenceMonths, a.payResidenceMonths]).toEqual([0.8, "table2", 120, 0]);
    expect(tax).toBe(5_295_000);
  });
  it("종전 100 + 신축 20으로 나눠 입력하면 종전대로 나눈 값이다", async () => {
    const { a } = await attribution({ ...APT, ...STEP4, redevPriorHouseResidenceMonths: "100", redevNewHouseResidenceMonths: "20" });
    expect([a.existingResidenceMonths, a.payResidenceMonths]).toEqual([120, 20]);
  });
  it.each([["토지 출자", { ...LAND, redevCompletionDate: "2012-06-01", redevApprovalDate: "2009-06-01" }], ["승계조합원", { ...SUCC, redevCompletionDate: "2012-06-01", acquisitionDate: "2010-03-01", redevApprovalDate: "2009-06-01" }]] as [string, J][])(
    "%s — Step4 거주 120개월", async (_n, asset) => {
      const { a } = await attribution({ ...asset, ...STEP4 });
      expect(a.existingResidenceMonths).toBe(120);
      expect(a.existingTable).toBe("table2");
    });
});

describe("①-2 승계조합원 — 표2 공제를 보유분·거주분으로 나눠 적는다(종전: 전액 보유분 · 「표1」)", () => {
  const S: J = { ...SUCC, acquisitionDate: "2010-03-01", redevApprovalDate: "2009-06-01", redevCompletionDate: "2012-06-01" };
  const post = async (asset: J) => {
    const { result } = await runRedevForm(redevForm(DATE, asset, 0));
    const b = result.redevelopmentDetail.postApprovalExistingHouse;
    return [b.lthdRate, b.lthd, b.lthdHoldingPart, b.lthdResidencePart, result.redevelopmentDetail.lthdResidenceAttribution.existingTable, result.calculatedTax];
  };
  it("거주 10년 — 180,000,000 × (40% + 40%)", async () => {
    expect(await post({ ...S, ...STEP4 })).toEqual([0.8, 144_000_000, 72_000_000, 72_000_000, "table2", 3_765_000]);
  });
  it("거주 3년 — 40% + 12%", async () => {
    const [rate, , holding, residence, table] = await post({ ...S, redevNewHouseResidenceMonths: "36" });
    expect([rate, holding, residence, table]).toEqual([0.52, 72_000_000, 21_600_000, "table2"]);
  });
  it("짝 — 취득 때 비조정이라 거주 없이 비과세면 표1이고 전액 보유분이다", async () => {
    const [rate, lthd, holding, residence, table] = await post({ ...S, residencePeriodMonthsAsset: "0", wasRegulatedAtAcquisition: false });
    expect([rate, holding, residence, table]).toEqual([0.28, lthd, 0, "table1"]);
  });
});

describe("② 「함께 양도」 자산 카드 — 전체 양도차익 → 과세대상 → 공제 → 소득금액", () => {
  const card = async (asset: J) => {
    const { status, json, result } = await runRedevForm(withBundledLand(redevForm(DATE, asset, 0), 1_500_000_000));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    const rows = (i: number) => {
      cleanup();
      const { container } = render(<PropertyCard breakdown={result.properties[i]} />);
      return [...container.querySelector("table")!.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
    };
    return { rows, result };
  };
  const num = (v: string | null) => Number(v!.replace(/[^\d-]/g, ""));
  it.each([
    ["재개발 완공 APT", { ...APT, ...STEP4 }, 1_000_000_000, 200_000_000],
    ["일반 고가주택", { acquisitionDate: "2005-03-01", ...STEP4 }, 1_100_000_000, 220_000_000],
  ] as [string, J, number, number][])("%s 15억", async (_n, asset, gross, taxable) => {
    const rows = (await card(asset)).rows(0);
    expect(rows[0][0]).toBe("양도차익");
    expect(rows[1][0]).toMatch(/12억 초과/);
    expect([num(rows[0][1]), num(rows[1][1])]).toEqual([gross, taxable]);
    expect(num(rows[1][1]) - num(rows[2][1])).toBe(num(rows[3][1])); // 과세대상 − 장특공 = 양도소득금액
  });
  it("짝 — 안분이 없는 토지는 과세대상 행이 없다", async () => {
    const rows = (await card({ ...APT, ...STEP4 })).rows(1);
    expect(rows.map((r) => r[0])).toEqual(["양도차익", "장특공", "양도소득금액"]);
  });
});
