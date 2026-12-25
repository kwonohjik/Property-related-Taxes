/** anchor — 다필지 §77의2·§77의3 필지별 판정: 상세 카드 · 신고서 ⑲ · 자산별 신고서가 요건을 채운 필지의 값만 보인다. */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GbDesignatedLand77_3DetailCard } from "@/components/calc/results/transfer/GbDesignatedLand77_3DetailCard";
import { ReplacementLand77_2DetailCard } from "@/components/calc/results/transfer/ReplacementLand77_2DetailCard";
import { eligibleIncomeBasisText, sumReductionEligibleIncome } from "@/components/calc/results/transfer/reduction-eligible-income";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { breakdownToFilingResult } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);
const d = (s: string) => new Date(s);
const rates = makeMockRates();
const GB = { type: "gb_designated_land", branch: "in_zone", purchaseRoute: "negotiated", designationDate: d("2000-01-01"), triggerDate: d("2026-02-01"), residedFromAcqToTrigger: true };
const RL = { type: "replacement_land_comp", cashCompensation: 250e6, replacementLandComp: 250e6, businessApprovalDate: d("2025-01-01"), transferCause: "public_expropriation" };
const input = (reduction: object, lots: [string, number][]) =>
  baseTransferInput({
    propertyType: "land", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, transferDate: d("2026-02-16"), transferPrice: 250e6 * lots.length, acquisitionPrice: 0,
    acquisitionDate: d(lots.map((l) => l[0]).sort()[0]), reductions: [reduction],
    parcels: lots.map(([q, c], i) => ({ id: `p${i}`, acquisitionDate: d(q), acquisitionMethod: "actual", acquisitionPrice: c, acquisitionArea: 100, transferArea: 100, expenses: 0 })),
  } as unknown as Partial<TransferTaxInput>);
const agg = (x: TransferTaxInput) =>
  calculateTransferTaxAggregate({ properties: [{ ...x, propertyId: "a", propertyLabel: "a" }], taxYear: 2026, annualBasicDeductionUsed: 0 } as never, rates);

const GB3 = input(GB, [["1995-06-01", 90e6], ["2003-06-01", 50e6], ["2015-06-01", 90e6]]); // 소득 112,000,000 · 140,000,000 · 128,000,000
const RL2 = input(RL, [["2024-06-01", 20e6], ["2010-06-01", 90e6]]); // 소득 230,000,000 · 112,000,000

describe("§77의3 카드", () => {
  it("필지마다 감면율과 산식을 적는다", () => {
    const r = calculateTransferTax(GB3, rates);
    const { container, getByTestId } = render(<GbDesignatedLand77_3DetailCard detail={r.gbDesignatedLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
    const t = container.textContent!;
    expect(t).toContain("필지 2 — 25% (2호)");
    expect(t).toContain("필지 1 — 40% (1호)");
    expect(t).toContain("필지 2 = 140,000,000 × 25% = 35,000,000");
    expect(t).toContain("합계 79,800,000");
    expect(getByTestId("reduction-part-wise").textContent).toContain("감면 제외 필지 3 128,000,000 (기본공제 −2,500,000는 감면 제외분에서 먼저 공제");
  });
  it("감면 필지의 호가 따로 있으면 그 호의 산식을 적는다", () => {
    const r = calculateTransferTax(input(GB, [["2003-06-01", 50e6], ["2024-06-01", 20e6]]), rates);
    const { getAllByTestId } = render(<GbDesignatedLand77_3DetailCard detail={r.gbDesignatedLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
    expect(getAllByTestId("reduction-clause-row").map((e) => e.textContent)).toEqual([expect.stringContaining("= 8,390,000")]); // 33,560,000 × 25%
  });
  it("판정이 갈리지 않으면 종전 카드", () => {
    const r = calculateTransferTax(input(GB, [["1995-06-01", 90e6], ["1996-06-01", 50e6]]), rates);
    const { container, queryByTestId } = render(<GbDesignatedLand77_3DetailCard detail={r.gbDesignatedLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
    expect([queryByTestId("reduction-part-wise"), container.textContent!.includes("§77의3① 1호)40%")]).toEqual([null, true]);
  });
});

it("§77의2 카드 — 감면대상 필지의 대토보상분만 적는다", () => {
  const r = calculateTransferTax(RL2, rates);
  const { container, getByTestId } = render(<ReplacementLand77_2DetailCard detail={r.replacementLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
  expect(getByTestId("reduction-part-wise").textContent).toContain("감면대상 필지 2 양도소득금액 112,000,000 · 감면 제외 필지 1 230,000,000");
  expect(container.textContent).toContain("② 감면대상 필지의 대토보상분 소득 (기본공제 배정 후)56,000,000");
  expect(getByTestId("reduction-clause-row").textContent).toContain("= 4,752,000");
});

describe("신고서 ⑲ 세액감면대상금액 — 감면율 전, 요건을 채운 필지의 소득", () => {
  it.each([["§77의3", GB3, 252_000_000], ["§77의2", RL2, 56_000_000]] as const)("%s 단건 · 다건", (_n, x, want) => {
    const r = calculateTransferTax(x, rates);
    const f = { transferDate: "2026-02-16", assets: [], houses: [], presaleRights: [] } as unknown as TransferFormData;
    const row19 = (res: typeof r) => buildRows(res, deriveColumns(res).mode, f).find((row) => row.label === "세액감면대상금액")!.values.total;
    expect(row19(r)).toBe(want);
    const { properties } = agg(x);
    expect(sumReductionEligibleIncome(properties)).toBe(want);
    // 자산별 신고서 어댑터 — §77의2 대토분 echo가 빠져 감면율이 곱해진 값(22,400,000)이 실리던 것도 함께 고정한다
    expect(row19(breakdownToFilingResult(properties[0]))).toBe(want);
  });
  it("산출 근거 문구에 필지별 감면율을 적는다", () => {
    const pw = calculateTransferTax(GB3, rates).gbDesignatedLandDetail!.partWise;
    expect(eligibleIncomeBasisText("gb_designated_land", 252_000_000, pw)).toBe(
      "감면대상 필지 양도소득금액 252,000,000 (필지 2 감면율 25%, 필지 1 감면율 40% — 필지 3은(는) 감면 제외, 조특법 §77의3)",
    );
  });
});

describe("토지·건물 따로 취득 — 필지가 아니라 토지분 · 건물분으로 적는다", () => {
  const split = (reduction: object, landOn: string, buildingOn: string) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "building", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, transferDate: d("2026-02-16"), transferPrice: 800e6, acquisitionPrice: 450e6,
        acquisitionDate: d(buildingOn), landAcquisitionDate: d(landOn), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: 500e6, buildingTransferPrice: 300e6,
        landStandardPriceAtTransfer: 500e6, buildingStandardPriceAtTransfer: 300e6, landAcquisitionPrice: 300e6, buildingAcquisitionPrice: 150e6, expenses: 0, reductions: [reduction],
      } as unknown as Partial<TransferTaxInput>),
      rates,
    );
  it("§77의3", () => {
    const r = split(GB, "1995-06-01", "2003-06-01"); // 소득 토지 140,000,000(40%) · 건물 105,000,000(25%)
    const { container, getByTestId } = render(<GbDesignatedLand77_3DetailCard detail={r.gbDesignatedLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
    expect(getByTestId("reduction-part-wise").textContent).toContain("토지·건물별 판정");
    expect(container.textContent).toContain("건물분 = (105,000,000 − 2,500,000) × 25% = 25,625,000");
    expect(container.textContent).not.toContain("필지");
    expect(eligibleIncomeBasisText("gb_designated_land", 245_000_000, r.gbDesignatedLandDetail!.partWise)).toBe("감면대상 양도소득금액 245,000,000 (건물분 감면율 25%, 토지분 감면율 40%, 조특법 §77의3)");
  });
  it("§77의2 — 호가 갈리면 감면 파트의 호로 적는다", () => {
    const r = split({ ...RL, cashCompensation: 0, replacementLandComp: 800e6 }, "2024-06-01", "2010-06-01"); // 토지 단기 40%
    const { container, getByTestId } = render(<ReplacementLand77_2DetailCard detail={r.replacementLandDetail!} calculatedTax={r.calculatedTax} taxBase={r.taxBase} />);
    expect(getByTestId("reduction-part-wise").textContent).toContain("감면대상 건물분 양도소득금액 105,000,000 · 감면 제외 토지분 200,000,000");
    expect(container.textContent).toContain("② 건물분 중 대토보상분 소득");
    expect(container.textContent).toContain("감면대상 건물분이 속한 호의 산출세액");
    expect(container.textContent).not.toContain("필지");
  });
});
