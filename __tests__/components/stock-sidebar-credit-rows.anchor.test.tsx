/**
 * @vitest-environment jsdom
 *
 * ⑥ 주식 사이드바 — 차감·가산 행이 모두 있어 요약만으로 금액이 맞는다 (리뷰 L 묶음 ST-80)
 * 설계서 docs/02-design/features/stock-review-medium-L.design.md §5 · 시료는 검증 probe V6와 같다
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData, useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { H1, exitForm } from "../_helpers/exit-tax-2027-form";

afterEach(() => {
  cleanup();
  useStockTransferStore.getState().reset();
});

const mk = (o: Partial<StockTransferFormData>): StockTransferFormData => ({ ...createInitialStockFormData(), securityName: "시료", ...o });
let ip = 0;
async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `10.80.0.${ip++}` },
      body: JSON.stringify(body),
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()).result;
}
/** 화면에 나온 요약 행 — 라벨과 금액 */
function rows(): [string, number][] {
  const { container } = render(<StockSidebar currentStep={3} onStepClick={() => {}} />);
  return [...container.querySelectorAll("aside > div > div")].map((d) => {
    const [label, value] = [...d.children].map((c) => c.textContent ?? "");
    return [label, Number(value.replace(/,/g, "").replace("−", "-"))];
  });
}
async function single(form: StockTransferFormData) {
  expect(validateAllSteps(form).filter((e) => e.severity === "error")).toEqual([]);
  const result = await post(buildStockTransferApiBody(form));
  useStockTransferStore.setState({ formData: form, result, savedItems: [], aggregateResult: null });
  return Object.fromEntries(rows());
}

/** 양도 1,000주 × 200 USD × 1,400 = 280,000,000 · 취득 1,000주 × 100 USD × 1,100 = 110,000,000 */
const foreign = (o: Partial<StockTransferFormData> = {}) =>
  mk({
    marketType: "foreign_stock", yearsResidentInKorea: "8", fgCountryCode: "US", isListedForeignCorp: true,
    transferCurrencyCode: "USD", acquisitionCurrencyCode: "USD", fgTransferPriceMode: "per_share",
    perShareTransferPriceForeign: "200", transferExchangeRate: "1400", shareCount: "1000",
    perShareAcquisitionPriceForeign: "100", acquisitionExchangeRate: "1100",
    transferDate: "2026-05-20", acquisitionDate: "2021-03-02", filingDate: "2027-05-31", ...o,
  });
const CREDIT: Partial<StockTransferFormData> = { hasForeignTax: true, foreignTaxPaidForeign: "5000", foreignTaxExchangeRate: "1400" };
const UNDER: Partial<StockTransferFormData> = { filingViolation: "under_report" };

describe("국외주식", () => {
  it("S-1 세액공제 + 과소신고 — 산출세액 − 공제 + 가산세 = 결정세액", async () => {
    const r = await single(foreign({ ...CREDIT, ...UNDER }));
    expect(r).toMatchObject({
      "산출세액": 33_500_000,
      "△ 외국납부세액공제": -7_000_000,
      "가산세": 2_650_000,
      "결정세액": 29_150_000,
      "지방소득세": 2_650_000,
      "총 납부세액": 31_800_000,
    });
  });

  it("S-2 필요경비 산입이면 공제 행이 없다", async () => {
    const r = await single(foreign({ ...CREDIT, foreignTaxMethod: "expense" }));
    expect(Object.keys(r)).not.toContain("△ 외국납부세액공제");
  });

  it("S-3 공제·가산세가 없으면 결정세액 행도 없다", async () => {
    const r = await single(foreign());
    expect(Object.keys(r)).not.toContain("결정세액");
    expect(r["산출세액"]).toBe(33_500_000);
  });
});

describe("국외전출세", () => {
  it("S-4 세 공제는 음수 행이고 합이 총 납부세액이다", async () => {
    const r = await single(
      exitForm({
        etDepartureDate: "2026-04-10",
        etHoldings: [H1({ shareCount: "20,000", acquisitionDate: "2016-02-01", perShareAcquisitionPrice: "20,000", departureDayMarketPrice: "60,000" })],
        etActualTransferDate: "2026-10-05",
        etActualTransferPricePerShare: "50,000",
        etDomesticSourceTaxWithheld: "30,000,000",
      }),
    );
    expect(r).toMatchObject({ "산출세액": 184_375_000, "△ 조정공제": -50_000_000, "△ 비거주자 세액공제": -30_000_000, "지방소득세": 10_437_500 });
    expect(r["산출세액"] + r["△ 조정공제"] + r["△ 비거주자 세액공제"] + r["지방소득세"]).toBe(r["총 납부세액"]);
    expect(r["총 납부세액"]).toBe(114_812_500);
  });
});

/** 상장 환산 — 양도 200,000,000 · 환산취득가액 20,000,000(평균 200,000 → 20,000) */
const kospi = (o: Partial<StockTransferFormData> = {}) =>
  mk({
    marketType: "kospi", transferDate: "2026-06-15", priorYearEndDate: "2025-12-31", acquisitionDate: "2020-01-02",
    selfShareRatio: "5", selfMarketCap: "6000000000", isMajorShareholder: true, shareCount: "1000", totalIssuedShares: "20000",
    transferActualInputMode: "total", transferTotalPrice: "200000000", acquisitionMode: "estimated",
    transferDatePriceAvg1Month: "200000", acquisitionDatePriceAvg1Month: "20000", filingDate: "2026-08-31", ...o,
  });

describe("국내 환산취득가", () => {
  it("S-5 단서(§97②2호)로 경비를 고르면 취득가액 행이 없다", async () => {
    const r = await single(kospi({ actualExpenses: "40000000" }));
    expect(Object.keys(r)).not.toContain("취득가액");
    expect(r["양도가액"] - r["필요경비"]).toBe(r["양도소득금액"]);
    expect([r["양도가액"], r["필요경비"], r["양도소득금액"]]).toEqual([200_000_000, 40_000_000, 160_000_000]);
  });

  it("S-6 단서가 아니면 환산취득가액이 그대로 나온다", async () => {
    const r = await single(kospi({ actualExpenses: "0" }));
    expect(r["취득가액"]).toBe(20_000_000);
    expect(r["양도가액"] - r["취득가액"] - r["필요경비"]).toBe(r["양도소득금액"]);
  });
});

describe("다종목", () => {
  it("S-7 국내 + 국외(세액공제) — 산출세액 − 공제 + 가산세 = 결정세액", async () => {
    const unit: Partial<StockTransferFormData> = { filingType: "final", filingDate: "2027-05-31", isElectronicFiling: true, ...UNDER };
    const items = [kospi(unit), foreign({ ...unit, ...CREDIT })];
    const aggregateResult = await post({ items: items.map(buildStockTransferApiBody), deductionMode: "aggregate" });
    useStockTransferStore.setState({ formData: items[1], savedItems: [items[0]], aggregateResult, result: null });
    const r = Object.fromEntries(rows());
    expect(r["△ 외국납부세액공제"]).toBeLessThan(0);
    expect(r["산출세액"] + (r["△ 전자신고 세액공제"] ?? 0) + r["△ 외국납부세액공제"] + (r["가산세"] ?? 0)).toBe(r["결정세액"]);
  });
});
