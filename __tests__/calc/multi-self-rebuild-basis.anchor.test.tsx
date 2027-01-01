/**
 * §154⑧1호 통산 근거 줄은 다건(연간 합산) 「건별 상세」에도 나온다 — 종전에는 계산 단계에만 실리고,
 * 아코디언이 단계를 라벨 키워드로 골라 써서 화면·인쇄 어디에도 없었다(2027-01-01 브라우저 실측).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax/multi",
}));
vi.mock("@/lib/db/tax-rates", async (orig) => ({ ...(await orig<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { PropertyBreakdownAccordion } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { pdfTextsFromView } from "./_helpers/result-pdf-texts";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { withToday, runJudgment, handoff } from "./_one-house-pr6a-routes";
import { runMulti } from "./_helpers/single-multi-route-parity";

const TODAY = "2026-06-10";
const LINE = '[data-testid="self-rebuild-basis"]';
const PDF_LINE = "1세대1주택 보유·거주기간 — 헐린 주택 통산";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async () => loadFallbackTransferRates(new Date("2026-06-01")) as Awaited<ReturnType<typeof preloadTaxRates>>);
});
afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

const calc = async (asset: Record<string, unknown>, price: string) => {
  const judged = buildCaseForm(
    mkCase(TODAY, {
      isOneHousehold: true,
      transferDate: "2026-06-01",
      contractTotalPrice: price,
      asset: {
        assetKind: "housing", acquisitionDate: "2025-09-01", addressJibun: "서울특별시 종로구 청운동 1", regionCode: "1111010100", fixedAcquisitionPrice: "500000000",
        sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2015-03-01", selfRebuildDemolitionDate: "2024-03-01",
        ...asset,
      },
    }),
  );
  await withToday(TODAY, () => runJudgment(judged));
  const form = handoff(judged);
  const m = await withToday(TODAY, () => runMulti([form]));
  expect(m.status).toBe(200);
  return { form, m };
};

const show = async (asset: Record<string, unknown>, price: string) => {
  const { form, m } = await calc(asset, price);
  const breakdown = m.props[0] as unknown as PerPropertyBreakdown;
  const { container } = render(<PropertyBreakdownAccordion breakdown={breakdown} property={{ propertyId: "p1", form } as never} />);
  return { breakdown, line: container.querySelector(LINE) };
};

describe("다건 건별 상세 — §154⑧1호 근거 줄", () => {
  it("고가주택 일부 과세", async () => {
    const { breakdown, line } = await show({ selfRebuildPriorResidenceMonths: "30" }, "1500000000");
    expect(breakdown.isExempt).toBe(false);
    expect(line?.textContent).toContain("1세대1주택 보유·거주기간 — 헐린 주택 통산");
    expect(line?.textContent).toContain("보유기간 9년 9개월(공사기간 제외)");
    expect(line?.textContent).toContain("거주기간 30개월(헐린 주택 거주 30개월 포함)");
    expect(line?.textContent).toContain("⑧1호");
  }, 60_000);

  it("전액 비과세 — 비과세 사유 아래", async () => {
    const { breakdown, line } = await show({}, "900000000");
    expect(breakdown.isExempt).toBe(true);
    expect(line?.textContent).toContain("헐기 전 주택 취득일 2015-03-01");
  }, 60_000);

  it("멸실일이 없어 통산하지 않으면 줄이 없다", async () => {
    const { line } = await show({ selfRebuildDemolitionDate: "" }, "1500000000");
    expect(line).toBeNull();
  }, 60_000);
});

describe("다건 「선택 항목 PDF」 — §154⑧1호 근거 줄", () => {
  const pdf = async (asset: Record<string, unknown>, price: string) => {
    const { form, m } = await calc(asset, price);
    const result = (m.json as { data: AggregateTransferResult }).data;
    const properties = [{ propertyId: "p1", propertyLabel: "p1", form, completionPercent: 100 }] as unknown as PropertyItem[];
    render(<MultiTransferTaxResultView result={result} properties={properties} taxYear={2026} />);
    return pdfTextsFromView(downloadMock).filter((t) => t.includes(PDF_LINE));
  };

  it.each([
    ["고가주택 일부 과세", { selfRebuildPriorResidenceMonths: "30" }, "1500000000"],
    ["전액 비과세", {}, "900000000"],
  ] as [string, Record<string, unknown>, string][])("%s — 자산 라벨이 붙은 줄 1개", async (_n, asset, price) => {
    const lines = await pdf(asset, price);
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`※ [p1] ${PDF_LINE}`)).toBe(true);
    expect(lines[0]).toContain("헐기 전 주택 취득일 2015-03-01");
    expect(lines[0]).toContain("⑧1호");
  }, 60_000);

  it("통산하지 않으면 줄이 없다", async () => {
    expect(await pdf({ selfRebuildDemolitionDate: "" }, "1500000000")).toEqual([]);
  }, 60_000);
});
