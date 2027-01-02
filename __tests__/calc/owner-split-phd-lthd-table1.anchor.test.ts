/**
 * anchor — 계획서 docs/02-design/features/owner-split-phd-gate-and-lthd-table1-display.plan.md
 *
 * D-1 소유자 분리(같은 날 취득) × §164⑦ 3시점 환산: ⑧ V8이 화면에 없는 「취득 당시 ㎡당 공시지가·면적·기준시가 총액」을 요구했다.
 *     ⑤는 PHD면 그 칸을 그리지 않고(`acqStdPriceBranch` "phd"), ④는 총액을 보내지 않으며, 엔진은 3시점 경로로 먼저 반환한다.
 * D-2 표1로 계산된 장특을 결과 화면이 「거주 ≥ 24개월」 추정으로 표2처럼 보유분·거주분으로 나눴다(세액 무영향 · 설명·두 칸만 틀림).
 *
 * 시료: 교재 길음동 21-15(1999.5.20. 취득 · 2026.2.16. 15억 양도 · 아파트 1채 더 보유한 2주택 · 거주 26년).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { table2Fallback } from "@/components/calc/results/transfer/lthd-split-display";
import { buildRows, deriveColumns, type AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { breakdownToFilingResult } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { runSingle, runMulti } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const OTHER_APT = {
  id: "h1", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2021-02-16", officialPrice: "300000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionPrice: "",
  exclusiveArea: "", isUnsoldNewHouse: false, completionDate: "", isSpouseOwned: false, isCoInherited: false,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, isRankingDisqualifiedInheritedHouse: false,
};
/** §164⑦ 3시점 입력 — 교재 값(1998·2004·2025 공시지가, 2005·2025 개별주택가격) + 앱 계산기 건물 기준시가. */
const PHD = {
  usePreHousingDisclosure: true, phdHousingType: "individual", phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "430000000",
  phdLandPriceYearAtAcq: "1998", phdLandPricePerSqmAtAcq: "930000", phdBuildingStdPriceAtAcq: "6044400",
  phdLandPriceYearAtFirst: "2004", phdLandPricePerSqmAtFirst: "1470000", phdBuildingStdPriceAtFirst: "3220000",
  phdTransferHousingPrice: "690000000", phdLandPriceYearAtTransfer: "2025", phdLandPricePerSqmAtTransfer: "2548000", phdBuildingStdPriceAtTransfer: "10235000",
};

function form(asset: Record<string, unknown>, top: Record<string, unknown> = {}): TransferFormData {
  const a = {
    ...makeDefaultAsset(1), assetKind: "housing", addressJibun: "서울특별시 성북구 길음동 21-15", acquisitionCause: "purchase",
    acquisitionDate: "1999-05-20", useEstimatedAcquisition: true, isAppraisalAcquisition: false, actualSalePrice: "1500000000",
    acquisitionArea: "350", transferArea: "350", standardPricePerSqmAtTransfer: "2548000", buildingStandardPriceAtTransfer: "10235000",
    residenceInputMode: "interval", residencePeriods: [{ moveInDate: "1999-05-20", moveOutDate: "2026-02-16" }],
    ...asset,
  };
  return {
    ...createDefaultTransferFormData(), assets: [a], transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1500000000",
    isOneHousehold: true, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true, houses: [OTHER_APT], ...top,
  } as unknown as TransferFormData;
}
const ownerSplit = (selfOwns: "building_only" | "land_only", extra: Record<string, unknown> = {}) =>
  form({
    selfOwns, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "1999-05-20", ...PHD,
    ...(selfOwns === "land_only" ? { buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false } : {}),
    ...extra,
  });
/** V8이 요구하는 세 칸 — 화면에 그 칸이 있을 때만 요구해야 한다. */
const V8_FIELDS = ["standardPricePerSqmAtAcq", "acquisitionArea", "standardPriceAtAcq"];
const acqStdIssues = (f: TransferFormData) => collectStepIssues(0, f).filter((i) => V8_FIELDS.includes(i.field ?? ""));

describe("D-1 — 소유자 분리 × §164⑦ 3시점 환산: ⑧ V8이 숨은 칸을 요구하지 않는다", () => {
  for (const selfOwns of ["building_only", "land_only"] as const) {
    for (const modes of [{ landAcqMode: "", buildingAcqMode: "" }, { landAcqMode: "estimated", buildingAcqMode: "estimated" }]) {
      it(`M-1·M-2 ${selfOwns} · 파트 모드 ${JSON.stringify(modes)} — ⑧ 1단계 오류 없음 · route 200`, async () => {
        const f = ownerSplit(selfOwns, modes);
        expect(collectStepIssues(0, f)).toEqual([]);
        const r = await runSingle(f);
        expect(r.status).toBe(200);
        expect((r.body as Record<string, unknown>).standardPriceAtAcquisition).toBeUndefined();
      });
    }
  }

  it("M-1 세액 — 건물만 본인 총세액 110,149(교재 풀이 이력과 같음)", async () => {
    const r = await runSingle(ownerSplit("building_only"));
    expect(r.totalTax).toBe(110_149);
  });

  it("M-3 부정 짝 — PHD를 끄면 취득 당시 기준시가 칸을 지금처럼 요구한다(칸이 보이는 경로)", () => {
    expect(acqStdIssues(ownerSplit("building_only", { usePreHousingDisclosure: false })).length).toBe(1);
  });

  it("A-3 — PHD 3시점 칸을 비우면 ⑧이 그 칸을 요구한다(빠진 필수 입력 없음)", () => {
    const issues = collectStepIssues(0, ownerSplit("building_only", { phdBuildingStdPriceAtAcq: "" }));
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.field)).toContain("phdBuildingStdPriceAtAcq");
  });
});

/** 일반 2주택(표1 20%) · 실가 · 거주 3년 */
const plain2House = () =>
  form({ acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", residencePeriods: [{ moveInDate: "2015-03-01", moveOutDate: "2018-03-01" }] });
/** 1주택 고가(표2) · 거주 3년 */
const oneHouseHighPrice = () =>
  form(
    { acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", residencePeriods: [{ moveInDate: "2015-03-01", moveOutDate: "2018-03-01" }] },
    { householdHousingCount: "1", houses: [], householdNoOtherHousesConfirmed: true },
  );

async function single(f: TransferFormData) {
  const r = await runSingle(f);
  expect(r.status).toBe(200);
  const result = r.r as unknown as TransferTaxResult;
  const items = buildStatementItems(result, f, undefined, undefined, undefined);
  const { mode } = deriveColumns(result);
  const rows = buildRows(result, mode, f, f.assets[0]);
  const cell = (label: string) => rows.find((x) => x.label.trim() === label)?.values.total;
  return { result, items, cell };
}

describe("D-2 — 표1 장특을 표2처럼 나누지 않는다", () => {
  it("table2Fallback — 표지(lthdTable2OneHouseAxis)가 있으면 false, 없는 옛 결과는 거주 24개월 추정 유지", () => {
    expect(table2Fallback({ lthdTable2OneHouseAxis: false }, 36)).toBe(false);
    expect(table2Fallback({ lthdTable2OneHouseAxis: true }, 36)).toBe(false);
    expect(table2Fallback({}, 36)).toBe(true);
    expect(table2Fallback({}, 23)).toBe(false);
  });

  it("M-6 일반 2주택 · 거주 3년 — 명세서·신고서 보유분 = 공제 전액, 거주분 0, 표1", async () => {
    const { result, items, cell } = await single(plain2House());
    const total = result.longTermHoldingDeduction;
    expect(result.longTermHoldingRate).toBe(0.2);
    expect(items.get("ltHoldingPart")?.value).toBe(total);
    expect(items.get("ltResidencePart")?.value).toBe(0);
    expect(items.get("ltHoldingPart")?.legalBasis).toBe("소득세법 §95② 표1");
    expect(items.get("ltHoldingPart")?.formula).not.toMatch(/표2/);
    expect(cell("보유 기간분 장특")).toBe(total);
    expect(cell("거주 기간분 장특")).toBe(0);
  });

  it("M-9 길음동(분리·PHD·표1·거주 26년) — 명세서 보유분 1,786,686 · 거주분 0", async () => {
    const { result, items } = await single(ownerSplit("building_only"));
    expect(result.longTermHoldingDeduction).toBe(1_786_686);
    expect(items.get("ltHoldingPart")?.value).toBe(1_786_686);
    expect(items.get("ltResidencePart")?.value).toBe(0);
    expect(items.get("ltHoldingPart")?.note).not.toMatch(/표2/);
  });

  it("M-7 1주택 고가 · 거주 3년 — 엔진 sub-step 그대로(변화 없음)", async () => {
    const { result, items, cell } = await single(oneHouseHighPrice());
    const sub = (label: string) => result.steps.find((s) => s.label === label)!.amount;
    expect(items.get("ltHoldingPart")?.value).toBe(sub("보유 기간분 장특"));
    expect(items.get("ltResidencePart")?.value).toBe(sub("거주 기간분 장특"));
    expect(sub("거주 기간분 장특")).toBeGreaterThan(0);
    expect(cell("거주 기간분 장특")).toBe(sub("거주 기간분 장특"));
  });

  it("M-8 표지 없는 옛 결과 — 거주 ≥ 24개월 추정을 그대로 쓴다(종전 동작)", async () => {
    const f = plain2House();
    const r = await runSingle(f);
    const old = { ...(r.r as unknown as TransferTaxResult), lthdTable2OneHouseAxis: undefined, lthdAppliedTable: undefined };
    const items = buildStatementItems(old, f, undefined, undefined, undefined);
    expect(items.get("ltResidencePart")?.value).toBeGreaterThan(0);
  });

  // 표1 일반 주택 2건으로 본다(다건 3시점 환산 자산의 단건 parity는 `multi-phd-164-7.anchor.test.ts`).
  it("M-6 다건 — 집계 echo·건별 신고서·합산 신고서·상세명세서 모두 보유분 = 공제 전액, 거주분 0", async () => {
    const second = plain2House();
    second.assets[0] = { ...second.assets[0], acquisitionDate: "2014-03-01", residencePeriods: [{ moveInDate: "2014-03-01", moveOutDate: "2019-03-01" }] };
    const forms = [plain2House(), second];
    const m = await runMulti(forms);
    expect(m.status).toBe(200);
    const props = m.props as unknown as PerPropertyBreakdown[];
    expect(props).toHaveLength(2);
    for (const p of props) {
      expect(p.longTermHoldingDeduction).toBeGreaterThan(0);
      expect(p.filingDisplay?.lthdHoldingPart).toBe(p.longTermHoldingDeduction);
      expect(p.filingDisplay?.lthdResidencePart ?? 0).toBe(0);
      const fr = breakdownToFilingResult(p);
      const { mode } = deriveColumns(fr);
      const rows = buildRows(fr, mode, forms[0]);
      expect(rows.find((x) => x.label.trim() === "거주 기간분 장특")?.values.total ?? 0).toBe(0);
    }
    const agg = (m.json as { data: Record<string, unknown> }).data;
    const meta = { properties: props, aggregated: agg } as unknown as AggregateMeta;
    const aggRows = buildAggregateRows({} as unknown as TransferTaxResult, meta, forms[0]);
    const row = (label: string) => aggRows.find((x) => x.label.trim() === label)!.values;
    for (const p of props) {
      expect(row("보유 기간분 장특")[p.propertyId]).toBe(p.longTermHoldingDeduction);
      expect(row("거주 기간분 장특")[p.propertyId]).toBe(0);
    }
    const items = buildStatementItems(aggregateToFilingResult(agg as never), forms[0], undefined, meta, undefined);
    expect(items.get("ltResidencePart")?.perAsset?.map((x) => x.value)).toEqual([0, 0]);
    expect(items.get("ltHoldingPart")?.perAsset?.map((x) => x.value)).toEqual(props.map((p) => p.longTermHoldingDeduction));
    // 합계 행도 자산별 합 — 대표 자산 거주 개월수로 다시 나누지 않는다
    expect(items.get("ltResidencePart")?.value).toBe(0);
    expect(items.get("ltHoldingPart")?.value).toBe(props.reduce((s, p) => s + p.longTermHoldingDeduction, 0));
    expect(row("거주 기간분 장특").total).toBe(0);
  });
});
