/**
 * SR1225-71 — 합산 세율군 이름의 2년 경계를 세율이 쓰는 보유기간(「소득세법」 제95조④ · 취득일 산입)과 맞춘다.
 *
 * 종전에는 세율군만 취득일을 빼고 달을 세어, 만 2년이 되는 날 양도하면 세율은 2년 이상(중과)인데 이름은 단기 세율군이었다.
 * 세액은 세율이 정하므로 그대로다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, mkForm, run } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

describe("SR1225-71 겸용 + 토지 함께 양도 · 2026-06-10", () => {
  it.each([
    ["2024-06-10", "multi_house_surcharge"],
    ["2024-06-11", "multi_house_surcharge"], // 취득일을 넣어 세면 2026-06-10이 만 2년
    ["2024-06-12", "short_term"], // 하루 모자란다
  ])("%s 취득 — 주택 카드 세율군 %s", async (acquisitionDate, group) => {
    const r = await run(mkForm({ assets: [MIX({ acquisitionDate }), LAND()] }));
    const house = r.cards.filter((c) => c.propertyId.startsWith("mu-house"));
    expect(house.length).toBeGreaterThan(0);
    expect(new Set(house.map((c) => c.rateGroup))).toEqual(new Set([group]));
    if (group === "multi_house_surcharge") expect(r.tax).toBe(754_348_951);
  });
});
