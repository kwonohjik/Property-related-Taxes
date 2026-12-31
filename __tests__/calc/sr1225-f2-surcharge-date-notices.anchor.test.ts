/**
 * SR1225-51 · SR1225-94 — 다주택 중과 판정에 쓰는 날짜를 알리는 고지(세액은 그대로).
 *  · SR1225-51 (결정 Q-29) — 토지와 건물의 취득일이 다르고 하나만 2009.3.16.~2012.12.31. 안이면, 위기 취득 특례를 건물 취득일로 주택 전체에
 *    적용할지 자산별로 나눌지 정한 해석이 없다 — 지금 기준(건물 취득일)으로 계산하고 확인 필요를 낸다.
 *  · SR1225-94 — 「주택」 양도의 원조합원 블록(종전주택 취득일 < 취득일): 단기세율 · 장기보유특별공제는 취득일 칸으로 센다.
 *
 * 폼 → ⑧ → ④ → ⑫ → route → 엔진(시드 세율). 수정 전 관측(계획서 F §3.4 · probe 05 · 06): 세액 아래 값 그대로 · 고지 0.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

const SPLIT = "토지와 건물의 취득일 중 하나만 위기 취득 기간(2009.3.16.~2012.12.31.)에 있습니다";
const BLOCK = "단기세율과 장기보유특별공제는 취득일 칸의 날짜로 셉니다";

async function run(f: J) {
  const o = await runRedevForm(f);
  expect(o.issues, o.issues.join(" / ")).toEqual([]);
  expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
  return { ...o, has: (s: string) => o.warnings.filter((w) => w.includes(s)).length };
}
const landBuilding = (land: string, building: string): J => ({
  hasSeperateLandAcquisitionDate: true,
  landAcquisitionDate: land,
  acquisitionDate: building,
  landSplitMode: "actual",
  landTransferPrice: "600000000",
  buildingTransferPrice: "400000000",
  landAcquisitionPrice: "300000000",
  buildingAcquisitionPrice: "200000000",
  landDirectExpenses: "0",
  buildingDirectExpenses: "0",
  acquisitionArea: "100",
  transferArea: "100",
  actualSalePrice: "1000000000",
  fixedAcquisitionPrice: "500000000",
  standardPriceAtTransfer: "900000000",
  standardPricePerSqmAtTransfer: "6000000",
  buildingStandardPriceAtTransfer: "300000000",
});
const sale51 = (land: string, building: string, n: number) =>
  run(redevForm("2026-06-01", landBuilding(land, building), n, { contractTotalPrice: "1000000000", wasRegulatedAtAcquisition: false }));

describe("SR1225-51 토지 · 건물 취득일 중 하나만 위기 취득 기간 안 — 세액 그대로 + 확인 필요", () => {
  it.each([
    [1, 272_560_000],
    [2, 322_310_000],
  ])("F2-51-1: 토지 2010-05-01 · 건물 2005-01-01 · 다른 주택 %i채 → 산출 %i + 고지", async (n, tax) => {
    const o = await sale51("2010-05-01", "2005-01-01", n);
    expect(o.result.calculatedTax).toBe(tax);
    expect(o.has(SPLIT)).toBe(1);
  });
  it.each([[1], [2]])("F2-51-2: 토지 2014-05-01 · 건물 2010-05-01 · 다른 주택 %i채 → 산출 173,060,000 + 고지", async (n) => {
    const o = await sale51("2014-05-01", "2010-05-01", n);
    expect(o.result.calculatedTax).toBe(173_060_000);
    expect(o.has(SPLIT)).toBe(1);
  });
  it("F2-51-3: 토지 2005 · 건물 2014(둘 다 기간 밖) → 고지 없음", async () => {
    const o = await sale51("2005-01-01", "2014-05-01", 1);
    expect(o.result.calculatedTax).toBe(272_560_000);
    expect(o.has(SPLIT)).toBe(0);
  });
});

describe("SR1225-94 「주택」 원조합원 블록 — 단기세율 · 장기보유특별공제 기산 고지", () => {
  const block = (existing: string) =>
    run(
      redevForm(
        "2026-08-19",
        { actualSalePrice: "900000000", fixedAcquisitionPrice: "400000000", acquisitionDate: "2025-10-01", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: existing },
        1,
        { contractTotalPrice: "900000000" },
      ),
    );
  it("F2-94: 종전주택 2005-02-01 · 취득일 2025-10-01 · 2주택 → 산출 348,250,000 그대로 + 고지", async () => {
    const o = await block("2005-02-01");
    expect(o.result.calculatedTax).toBe(348_250_000);
    expect(o.has(BLOCK)).toBe(1);
  });
  it("F2-94 대조: 원조합원 블록 없음(일반 취득) → 고지 없음", async () => {
    const o = await run(redevForm("2026-08-19", { actualSalePrice: "900000000", fixedAcquisitionPrice: "400000000", acquisitionDate: "2025-10-01" }, 1, { contractTotalPrice: "900000000" }));
    expect(o.has(BLOCK)).toBe(0);
  });
});
