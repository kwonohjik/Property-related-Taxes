/**
 * 토지·건물 별개 취득 주택 — 결과 4뷰가 ① 토지 세율을 주택부수토지로서의 보유기간으로 정한 이유 ② 양도가액 안분 산식을 보인다(표시 전용 · 세액 불변).
 *
 * 사례: 교재 별내동 — 나대지 2025-01-08 취득(1.5억) → 주택 2025-08-29 신축(1억) → 2026-03-06 일괄양도(4억).
 *   토지 기준시가 540,000 × 206.6㎡ = 111,564,000 · 건물 기준시가 819,000 × 123.12㎡ = 100,835,280.
 *   과세표준 147,500,000 × 70% = 103,250,000.
 * 입력은 엔진 결과를 그대로 먹인다(손으로 만든 echo 아님).
 */
import { describe, it, expect, afterEach } from "vitest";
import type { ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { SplitGainDetailSection } from "@/components/calc/results/transfer/SplitGainDetailSection";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { TransferSplitSection } from "@/lib/pdf/ResultPdfTransferSections";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { TransferTaxInput, TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const rates = makeMockRates();

const seed = (o: Partial<TransferTaxInput> = {}): TransferTaxInput =>
  baseTransferInput({
    propertyType: "housing", transferPrice: 400_000_000, transferDate: D("2026-03-06"), acquisitionPrice: 250_000_000, acquisitionCause: "purchase",
    acquisitionDate: D("2025-08-29"), landAcquisitionDate: D("2025-01-08"), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landAcquisitionPrice: 150_000_000, buildingAcquisitionPrice: 100_000_000, landStandardPriceAtTransfer: 111_564_000, buildingStandardPriceAtTransfer: 100_835_280,
    isOneHousehold: true, householdHousingCount: 1, ...o,
  });

const FORM = { transferDate: "2026-03-06", contractTotalPrice: "400000000", assets: [{ acquisitionDate: "2025-08-29", landAcquisitionDate: "2025-01-08", residencePeriodMonthsAsset: "0" }] } as unknown as TransferFormData;

function collect(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) collect(c, out); return out; }
  const el = node as ReactElement<{ children?: unknown }> & { type?: unknown };
  if (typeof el.type === "function") { collect((el.type as (p: unknown) => unknown)(el.props), out); return out; }
  collect((el.props as { children?: unknown } | undefined)?.children, out);
  return out;
}

function views(r: TransferTaxResult) {
  render(<SplitGainDetailSection splitDetail={r.splitDetail!} assetKind="housing" />);
  const cardReason = screen.queryByTestId("split-card-house-basis-rate")?.textContent ?? "";
  const cardApportion = screen.queryByTestId("split-card-sale-apportion")?.textContent ?? "";
  cleanup();
  const items = buildStatementItems(r, FORM, undefined, undefined, 400_000_000);
  return {
    cardReason,
    cardApportion,
    rateNote: items.get("calculatedTax")?.note ?? "",
    priceNote: items.get("transferPrice")?.note ?? "",
    filing: JSON.stringify(buildRows(r, "split-2col", FORM, undefined, 400_000_000).map((x) => x.roseNotes ?? null)),
    pdf: collect(TransferSplitSection({ r: r as unknown as Record<string, unknown> })).join("|"),
  };
}

const REASON =
  "토지 세율은 토지 취득일(2025-01-08)이 아니라 주택 취득일(2025-08-29)부터 센 주택부수토지로서의 보유기간으로 정했습니다 " +
  "(소득세법 §104①2호 괄호 · 소득세법 시행령 §167의5 · 기획재정부 재산세제과-1354 · 조심 2024인3140)";
const LAND_LINE = "토지 = 400,000,000 × 토지 기준시가 111,564,000 ÷ (토지 111,564,000 + 건물 100,835,280) = 210,102,407";
const BUILDING_LINE = "건물 = 400,000,000 − 토지 210,102,407 = 189,897,593";

const expectNoReason = (v: ReturnType<typeof views>) => {
  for (const t of [v.cardReason, v.rateNote, v.filing, v.pdf]) expect(t).not.toContain("주택부수토지로서의 보유기간으로 정했습니다");
};

describe("별내동 — 나대지 취득 후 주택 신축 일괄양도", () => {
  const r = calculateTransferTax(seed(), rates);

  it("세액 불변: 과세표준 147,500,000 × 70% = 103,250,000", () => {
    expect(r.taxBase).toBe(147_500_000);
    expect(r.calculatedTax).toBe(103_250_000);
  });
  it("토지에 주택 단기세율을 적용한 이유가 4뷰에 있다", () => {
    const v = views(r);
    expect(v.cardReason).toBe(REASON);
    expect(v.rateNote).toContain(REASON);
    expect(v.filing).toContain(REASON);
    expect(v.pdf).toContain(REASON);
  });
  it("양도가액 안분 산식이 카드·상세명세서·PDF에 있다", () => {
    const v = views(r);
    for (const t of ["111,564,000", "100,835,280", "210,102,407", "189,897,593", "기준시가 비율", "소득세법 시행령 §166 ⑥"]) expect(v.cardApportion).toContain(t);
    for (const t of [v.priceNote, v.pdf]) {
      expect(t).toContain(LAND_LINE);
      expect(t).toContain(BUILDING_LINE);
    }
  });
});

describe("세율 이유를 내지 않는 경우", () => {
  it("장기 보유 — 토지·주택 모두 2년 이상이라 구간이 같다(안분 산식은 남는다)", () => {
    const v = views(calculateTransferTax(seed({ landAcquisitionDate: D("2010-03-15"), acquisitionDate: D("2018-06-01"), householdHousingCount: 2, isOneHousehold: false }), rates));
    expectNoReason(v);
    expect(v.cardApportion).toContain("210,102,407");
  });
  it("토지를 주택보다 나중에 취득 — 토지 취득일 그대로다", () => {
    expectNoReason(views(calculateTransferTax(seed({ landAcquisitionDate: D("2025-10-01"), acquisitionDate: D("2023-01-08") }), rates)));
  });
  it("비주택 — 토지는 자기 취득일로 판정한다", () => {
    expectNoReason(views(calculateTransferTax(seed({ propertyType: "building", isOneHousehold: false, householdHousingCount: 0 }), rates)));
  });
  it("취득원인이 다르면 기존 「세율 기산일」 행이 말한다", () => {
    const r = calculateTransferTax(seed({ landAcquisitionCause: "gift" }), rates);
    expectNoReason(views(r));
    render(<SplitGainDetailSection splitDetail={r.splitDetail!} assetKind="housing" />);
    expect(screen.getByTestId("split-card-rate-basis-land").textContent).toContain("2025-08-29");
  });
  it("구주택 멸실·신축 통산 — 통산 안내만 나온다", () => {
    const r = calculateTransferTax(
      seed({ landAcquisitionDate: D("2023-01-08"), landRebuildPriorHouse: { startMode: "since_land", footprintUnchanged: true, demolitionDate: D("2024-03-31") } }), // 통산 14 + 6 = 20개월 — 토지 자기 기산(3년)과 구간이 다르다
      rates,
    );
    expect(r.splitDetail?.land.rateHoldingAggregation).toBeDefined();
    expectNoReason(views(r));
  });
});

describe("안분 산식의 basis", () => {
  it("계약서 구분 기재 — 안분하지 않았으므로 산식이 없다", () => {
    const v = views(calculateTransferTax(seed({ landTransferPrice: 210_000_000, buildingTransferPrice: 190_000_000 }), rates));
    expect(v.cardApportion).toBe("");
    for (const t of [v.priceNote, v.pdf]) expect(t).not.toContain("비율로 안분");
  });
  it("소유자 분리 — 타인 소유 파트의 금액을 드러내지 않도록 산식이 없다", () => {
    for (const selfOwns of ["building_only", "land_only"] as const) {
      const v = views(calculateTransferTax(seed({ selfOwns }), rates));
      expect(v.cardApportion).toBe("");
      for (const t of [v.priceNote, v.pdf]) expect(t).not.toContain("비율로 안분");
    }
  });
  it("감정평가가액 — 감정가액과 그 근거를 쓴다", () => {
    const v = views(calculateTransferTax(seed({ landAppraisalAtTransfer: 300_000_000, buildingAppraisalAtTransfer: 100_000_000 }), rates));
    for (const t of [v.priceNote, v.pdf]) {
      expect(t).toContain("토지 = 400,000,000 × 토지 감정평가가액 300,000,000 ÷ (토지 300,000,000 + 건물 100,000,000) = 300,000,000");
      expect(t).toContain("부가가치세법 시행령 §64①1호 단서");
    }
    expect(v.cardApportion).toContain("감정평가가액 비율");
  });
});
