/**
 * anchor: 합산 신고서 합계 세율·세율구분 코드 + 용도변경일 기산 표시
 * (`docs/00-pm/house-to-commercial-findings-fix.plan.md` §4·§5 · 2026-12-22 사용자 결정)
 *
 * - 합계 세율 = 합산 과세표준에 실제로 적용된 세율. 종전에는 자산별 단독 세율이 같으면 그것을 적어 35%로 나왔다(실제 38%).
 * - 용도변경일부터 센 카드만 기산일을 밝힌다. 신고서 보유기간 칸(취득일부터)은 그대로다.
 */
import { describe, it, expect, vi } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { collectFilingAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const card = (propertyId: string, gain: number, extra: object = {}) => ({
  propertyId,
  propertyLabel: propertyId,
  propertyType: propertyId.startsWith("building") ? "building" : "land",
  transferPrice: 700_000_000,
  transferDate: new Date("2026-02-19"),
  acquisitionPrice: 700_000_000 - gain,
  acquisitionDate: new Date("2008-05-02"),
  expenses: 0,
  useEstimatedAcquisition: false,
  acquisitionMethod: "actual",
  householdHousingCount: 0,
  residencePeriodMonths: 0,
  isRegulatedArea: false,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  isOneHousehold: false,
  reductions: [],
  ...extra,
});
const CONVERTED = { houseToCommercialConversion: true, conversionDate: new Date("2021-08-07"), wasMultiHouseAtConversion: true };

function view(properties: object[], kind: "general_building" | "land" = "general_building") {
  const agg = calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "PARTS_HIGHEST_RATE", properties } as never,
    makeMockRates(),
  );
  const form = createDefaultTransferFormData();
  form.transferDate = "2026-02-19";
  form.assets[0] = { ...form.assets[0], assetKind: kind, acquisitionDate: "2008-05-02" };
  const result = aggregateToFilingResult(agg);
  const meta = { properties: agg.properties, aggregated: agg } as unknown as AggregateMeta;
  const rows = buildAggregateRows(result, meta, form);
  const items = buildStatementItems(result, form, undefined, meta, undefined);
  const cell = (label: string, col = "total") => rows.find((r) => r.label === label)?.values[col] ?? null;
  const cols = [...agg.properties.map((p) => ({ key: p.propertyId, label: p.propertyLabel })), { key: "total", label: "합계" }];
  return { agg, rows, items, cell, notes: collectFilingAnnotations(cols as never, rows) };
}
const statementRate = (v: ReturnType<typeof view>) => /과세표준 × 세율\((\d+(?:\.\d+)?%)\)/.exec(String(v.items.get("calculatedTax")?.formula))?.[1] ?? null;

describe("합계 세율·세율구분 코드 = 합산 과세표준에 적용된 세율", () => {
  it.each([
    ["논현동 — 토지·건물 단독 세율이 다르다", [card("land", 374_331_551, CONVERTED), card("building", 25_668_449, CONVERTED)], "general_building", "40%", "1-10"],
    ["토지·건물 단독 세율이 같다(35%·35%)", [card("land", 200_000_000), card("building", 200_000_000)], "general_building", "38%", "1-10"],
    ["일반 토지 2건 단독 세율이 같다(35%·35%)", [card("prop-1", 200_000_000), card("prop-2", 200_000_000)], "land", "38%", "1-10"],
    ["비사업용 토지가 섞였다", [card("land_business", 200_000_000), card("land_nbl", 200_000_000, { isNonBusinessLand: true }), card("building", 50_000_000)], "general_building", null, null],
    ["건물만 단기", [card("land", 200_000_000), card("building", 50_000_000, { acquisitionDate: new Date("2025-06-01") })], "general_building", null, null],
  ] as const)("%s", (_name, properties, kind, rate, code) => {
    const v = view([...properties], kind);
    expect([v.cell("세율"), v.cell("세율구분 코드")]).toEqual([rate, code]);
    // 같은 화면의 상세명세서 산식과 같은 세율이다(없으면 둘 다 없다).
    expect(statementRate(v)).toBe(rate);
  });

  it("일반건물 파트 열의 세율·코드 칸은 계속 비운다", () => {
    const v = view([card("land", 200_000_000), card("building", 200_000_000)]);
    for (const col of ["land", "building"]) expect([v.cell("세율", col), v.cell("세율구분 코드", col)]).toEqual([null, null]);
  });

  it("차손 자산은 코드 판정에서 뺀다 — 과세되는 자산의 코드만 본다", () => {
    const v = view([card("land", 200_000_000), card("building", -10_000_000, { acquisitionDate: new Date("2025-06-01") })]);
    expect(v.cell("세율구분 코드")).toBe(v.cell("세율") === null ? null : "1-10");
  });
});

describe("용도변경일 기산 표시", () => {
  const conv = (extra: object = {}) => view([card("land", 374_331_551, { ...CONVERTED, ...extra }), card("building", 25_668_449, { ...CONVERTED, ...extra })]);
  const shown = (v: ReturnType<typeof view>) => {
    const lt = v.items.get("ltDeduction")!;
    return {
      echo: v.agg.properties.map((p) => p.lthdConversionStart),
      formula: JSON.stringify(lt.perAsset).includes("용도변경일"),
      note: lt.note !== undefined,
      annotation: v.notes.some((n) => n.text.includes("용도변경일")),
    };
  };
  const NONE = { echo: [undefined, undefined], formula: false, note: false, annotation: false };

  it("「예」 → 산식·설명·신고서 항목 주석에 기산일과 보유 4년 · 신고서 보유기간 칸은 취득일부터 그대로", () => {
    const v = conv();
    expect(v.agg.properties.map((p) => p.lthdConversionStart)).toEqual([{ date: "2021-08-07", years: 4 }, { date: "2021-08-07", years: 4 }]);
    const lt = v.items.get("ltDeduction")!;
    expect(JSON.stringify(lt.perAsset)).toContain("374,331,551 × 8% = 29,946,524 (용도변경일 2021-08-07부터 보유 4년)");
    expect(lt.note).toBe("용도변경 당시 장기보유특별공제에서 제외되는 중과 주택 — 용도변경일부터 보유기간 계산 (사전-2022-법규재산-0684)");
    expect(v.notes.filter((n) => n.text.includes("용도변경일"))).toEqual(
      ["land", "building"].map((c) => ({ item: `보유기간 — ${c}`, text: "장기보유특별공제는 용도변경일 2021-08-07부터 보유 4년으로 계산 (사전-2022-법규재산-0684)", inStatement: false })),
    );
    expect(v.cell("보유기간", "land")).toMatch(/^17년/);
  });

  it("보유 3년 미만으로 공제가 0이어도 이유를 밝힌다", () => {
    const v = conv({ conversionDate: new Date("2024-08-07") });
    expect(v.agg.totalLongTermHoldingDeduction).toBe(0);
    expect(JSON.stringify(v.items.get("ltDeduction")!.perAsset)).toContain("(용도변경일 2024-08-07부터 보유 1년)");
  });

  it("「아니오」 · 2015년 용도변경(배제 자산일 수 없던 시기) · 용도변경 없음 → 문구 없음", () => {
    expect(shown(conv({ wasMultiHouseAtConversion: false }))).toEqual(NONE);
    expect(shown(conv({ conversionDate: new Date("2015-06-01") }))).toEqual(NONE);
    expect(shown(view([card("land", 374_331_551), card("building", 25_668_449)]))).toEqual(NONE);
  });
});
