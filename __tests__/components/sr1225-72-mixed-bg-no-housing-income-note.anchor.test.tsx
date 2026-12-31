/**
 * SR1225-72 — 주택분 소득이 없는 겸용 부담부증여(채무 전부 상가 귀속)에는 다주택 중과 비교 문구를 내지 않는다.
 *
 * 세율 비교에 들어간 주택분 과세표준이 0원이라 가산세율이 쓰인 곳이 없다. 세액은 그대로다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { MIX, MIX_BG, mkForm, run, type J } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(cleanup);

async function show(asset: J) {
  const form = mkForm({ assets: [asset] });
  const r = await run(form);
  return { r, text: render(<MixedUseResultCard breakdown={r.result} formData={form} />).container.textContent ?? "" };
}
const NOTE = "주택분에 다주택 중과";

describe("SR1225-72 겸용 — 중과 비교 문구는 주택분 소득이 있을 때만", () => {
  it("채무가 모두 상가에 귀속 — 162,324,516 그대로, 문구 없음", async () => {
    const { r, text } = await show(MIX_BG({ bgMortgageAttribution: "commercial" }));
    expect(r.tax).toBe(162_324_516);
    expect(r.result.total.surchargeAddon).toBeUndefined();
    expect(text).not.toContain(NOTE);
  });

  it("짝 — 주택분 소득이 있는 겸용 양도는 종전대로 중과 근거가 나온다", async () => {
    const { r, text } = await show(MIX());
    expect(r.result.total.surchargeAddon).toBe(0.2);
    expect(text).toContain("(소득세법 §104⑤ 2호·§104⑦)");
  });
});
