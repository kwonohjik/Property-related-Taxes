/** 감면 한도를 함께 쓰는 유형이 둘일 때만 「먼저 양도한 자산부터」 안내가 나온다 — 수용 감면이 한도 1억 표시와 함께 0으로 나오는 까닭(조특법 §133 · 재산세과-355). */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax/multi" }));
vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
import { POST } from "@/app/api/calc/transfer/multi/route";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { NextRequest } from "next/server";
import { LAND, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";

afterEach(cleanup);
const FARM = { type: "self_farming", farmingYears: "15", decedentFarmingYears: "0" };
const E77 = (approval: string) => ({ type: "public_expropriation", expropriationCash: "3000000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: approval });
const land = (lot: string, reduction: J, transferDate: string, price: string): J => ({
  ...mkForm({
    houses: [], assets: [LAND({ acquisitionDate: "2008-01-01", fixedAcquisitionPrice: "200000000", actualSalePrice: price, addressJibun: `서울특별시 강남구 역삼동 ${lot}`, reductions: [reduction] })],
    form: { isOneHousehold: false, householdHousingCount: "0" },
  }),
  transferDate,
});
const show = async (taxYear: number, price: string) => {
  const forms = [land("9", FARM, `${taxYear}-06-09`, "1200000000"), land("10", E77(`${taxYear - 1}-06-01`), `${taxYear}-06-10`, price)];
  const properties = forms.map((f, i) => ({ propertyId: `p${i}`, propertyLabel: `양도 ${i + 1}번`, ...buildMultiItemPayload(f, false) }));
  const res = await POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify({ taxYear, annualBasicDeductionUsed: 0, properties }) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  const items = forms.map((form, i) => ({ propertyId: `p${i}`, propertyLabel: `양도 ${i + 1}번`, form, completionPercent: 100 }));
  return { data: json.data, note: render(<MultiTransferTaxResultView result={json.data} properties={items as never} taxYear={taxYear} />).queryByTestId("reduction-limit-order-note") };
};
it("2024년 자경 + 수용 — 안내가 나온다", async () => {
  expect((await show(2024, "1200000000")).note?.textContent).toContain("먼저 양도한 자산부터 한도를 쓰고");
});
it("짝 — 2026년은 둘 다 한도에 걸려도 한도가 따로라 안내가 없다", async () => {
  const { data, note } = await show(2026, "6000000000");
  expect((data.reductionBreakdown as J[]).map((b) => b.cappedByLimit)).toEqual([true, true]);
  expect(note).toBeNull();
});
