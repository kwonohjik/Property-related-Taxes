/**
 * SR1225-23(결정 Q-11) — 토지를 건물보다 나중에 산 겸용주택. 건물의 세율 보유기간은 건물 취득일부터 센다.
 *
 * 종전에는 주택 토지·건물 중 짧은 보유기간 하나를 주택 전체에 써서, 21년 보유한 건물에도 토지의 단기세율(소득세법 §104①2·3호)이 붙었다.
 * 일반 주택의 토지·건물 분리 취득(`prepareSplitParts`)과 같이 토지 파트만 단기세율로 가른다. 해당 호가 다르면 확정 세율이 우연히 같아도 가른다(Q-6).
 * 토지를 먼저 산 겸용은 그대로다(조심 2024인3140 — 주택을 취득하기 전의 토지 보유기간은 세지 않는다).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const NOTICE = "토지와 건물의 세율 보유기간을 각각";
/** 토지·건물을 따로 취득한 겸용 */
const SEP = (building: string, land: string, o: J = {}): J =>
  MIX({
    hasSeperateLandAcquisitionDate: true, landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
    mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", mixedLandPricePerSqmAtBuildingAcq: "1000000",
    acquisitionDate: building, landAcquisitionDate: land, ...o,
  });

describe("SR1225-23 겸용 — 건물 2005-01-04, 토지를 나중에 취득", () => {
  it.each<[string, string, string, number, number, boolean]>([
    ["유예 중 양도 · 토지 1~2년 · 다른 주택 1채", "2026-05-01", "2024-09-01", 1, 611_265_780, true],
    ["토지 1~2년 · 다른 주택 1채", "2026-06-10", "2024-09-01", 1, 796_251_502, true],
    ["토지 1년 미만 · 다른 주택 1채", "2026-06-10", "2025-09-01", 1, 888_420_766, true],
    ["토지 1~2년 · 다른 주택 없음", "2026-06-10", "2024-09-01", 0, 485_895_687, true],
    ["토지 2년 이상 — 단기세율이 없어 그대로", "2026-06-10", "2023-09-01", 1, 790_942_798, false],
    ["토지 1~2년 · 다른 주택 2채 — 두 파트의 세율이 같아도(72%) 해당 호가 달라 가른다(Q-6)", "2026-06-10", "2024-09-01", 2, 881_864_568, true],
  ])("%s", async (_l, transferDate, land, n, want, split) => {
    const single = await run(mkForm({ assets: [SEP("2005-01-04", land)], n, transferDate }));
    const bundled = await run(mkForm({ assets: [SEP("2005-01-04", land), LAND()], n, transferDate }));
    expect(Math.abs(single.tax - want)).toBeLessThanOrEqual(1); // 파트별 절사 자리가 1원 다를 수 있다
    expect(Math.abs(bundled.tax - want)).toBeLessThanOrEqual(1);
    expect(count(single.warnings, NOTICE)).toBe(split ? 1 : 0);
    expect(count(bundled.warnings, NOTICE)).toBe(split ? 1 : 0);
  });

  it("단건 결과 — 파트별 적용 호가 토지·건물로 갈리고 자산별 산출세액 항의 합이 산출세액이다", async () => {
    const { result } = await run(mkForm({ assets: [SEP("2005-01-04", "2025-09-01")], transferDate: "2026-06-10" }));
    const t = result.total;
    expect(t.partRateClauses.map((p: J) => [p.kind, p.rateClause])).toEqual(
      expect.arrayContaining([["housing_land", "104-1-3"], ["housing_building", "104-7-1"]]),
    );
    expect(t.clause2Terms.reduce((s: number, x: J) => s + x.tax, 0)).toBe(t.transferTax);
    expect(t.surchargeAddon).toBe(0.2);
  });

  it("짝 — 토지를 먼저 산 겸용은 주택 파트 하나로 남는다", async () => {
    const { result, warnings } = await run(mkForm({ assets: [SEP("2025-09-01", "2005-01-04")], transferDate: "2026-06-10" }));
    expect(result.total.partRateClauses.map((p: J) => p.kind)).toContain("housing");
    expect(count(warnings, NOTICE)).toBe(0);
  });
});
