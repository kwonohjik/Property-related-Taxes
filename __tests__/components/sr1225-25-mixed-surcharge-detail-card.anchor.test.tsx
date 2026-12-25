/**
 * SR1225-25 — 겸용주택 결과 화면에 다주택 중과 판정(유예 · 위기 취득 세율 배제 · 산정에서 뺀 주택)을 보인다.
 *
 * 종전에는 엔진이 `breakdown.multiHouseSurcharge`를 싣고도 결과 화면이 `warnings`만 그려, 세액은 맞는데 이유가 없었다.
 * 폼 → ④ → route → 엔진 → `MixedUseResultCard`까지 화면 경로 그대로 렌더한다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { MIX, mkForm, other, run, type MixedFormArgs } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(cleanup);

const CARD = "다주택 중과세 판정 상세";

async function show(o: MixedFormArgs) {
  const form = mkForm(o);
  const r = await run(form);
  const { container } = render(<MixedUseResultCard breakdown={r.result} formData={form} />);
  return { r, text: container.textContent ?? "", container };
}

describe("SR1225-25 겸용 결과 — 다주택 중과 판정 카드", () => {
  it("한시 유예(3주택 · 2026-05-09) — 유예 결론과 근거를 보이고, 신고서용 결과에도 유예를 싣는다", async () => {
    const { r, text } = await show({ n: 2, transferDate: "2026-05-09" });
    expect(r.tax).toBe(445_935_000);
    expect(text).toContain("다주택 중과세 유예 기간 적용");
    expect(text).toContain("2026-05-09까지 양도 (소득세법 시행령 §167의3①12의2 가목)");
    expect(text).toContain(CARD);
    expect(mixedUseToFilingResult(r.result).isSurchargeSuspended).toBe(true);
  });

  it("위기 취득(2010-06-01 · 2주택) — 세율 배제 이유를 보이고 유예 문구는 없다", async () => {
    const { r, text } = await show({ assets: [MIX({ acquisitionDate: "2010-06-01" })] });
    expect(r.tax).toBe(538_935_793);
    expect(text).toContain("다주택 중과세율 배제(기본세율)");
    expect(text).not.toContain("유예 기간 적용");
  });

  it("산정에서 뺀 주택 — 지방 3억원 이하 주택을 이유와 함께 보인다", async () => {
    const local = other("h2", { regionCode: "5211113600", region: "non_capital", officialPrice: "200000000" });
    const { text } = await show({ houses: [other("h1"), local] });
    expect(text).toContain("산정 제외 주택 (1채)");
  });

  it("중과 — 판정 카드의 경고는 위쪽 「확인이 필요한 사항」과 겹쳐 나오지 않는다", async () => {
    // 전주 — 주택분만 3억원 이하(SR1225-73 고지가 판정 경고에 실린다)
    const mix = MIX({
      regionCode: "5211113600", addressJibun: "전북특별자치도 전주시 완산구 효자동1가 1",
      mixedTransferHousingPrice: "290000000", mixedTransferCommercialBuildingPrice: "44000000", mixedTransferLandPricePerSqm: "100000",
    });
    const { r, text } = await show({ assets: [mix], transferDate: "2022-03-01" });
    const w: string[] = r.result.multiHouseSurcharge.warnings;
    expect(w.length).toBeGreaterThan(0);
    for (const x of w) expect(text.split(x).length - 1).toBe(1);
  });

  it("카드는 「계산 내역」 인쇄 구역 안에 있고, 그 구역은 하나다", async () => {
    await show({ n: 2 });
    expect(document.querySelectorAll('[data-print-id="calculation"]')).toHaveLength(1);
    expect(screen.getByText(CARD, { exact: false }).closest("[data-print-id]")?.getAttribute("data-print-id")).toBe("calculation");
  });

  it("1세대1주택 전액 비과세 — 카드가 없다", async () => {
    const { r, text } = await show({ assets: [MIX({ actualSalePrice: "1000000000", residencePeriodMonthsAsset: "60" })], n: 0 });
    expect(r.result.housingPart.isExempt).toBe(true);
    expect(text).not.toContain(CARD);
  });
});
