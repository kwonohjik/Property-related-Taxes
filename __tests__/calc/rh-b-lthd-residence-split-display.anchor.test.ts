/**
 * §155⑳·§154⑩ 시나리오 B(직전거주주택보유주택 · §161① 안분) — 장기보유특별공제 보유분·거주분 표시
 * (계획서 `docs/00-pm/rh-b-lthd-residence-split-display.plan.md` · 사용자 결정 2026-12-22 Q-1 (a) B2 포함 · Q-2 (b) 산식 문구 유지).
 *
 * 종전: B 경로는 표1 금액을 보고하면서 표지(sub-step·`lthdTable2OneHouseAxis`)를 싣지 않아, 화면이 「거주 ≥ 24개월 = 표2」로 추정해
 * 표1 금액을 표2 비율로 나눴다 — 이미지 #24 명세서 보유 77,750,001 · 거주 15,549,999(신고서 단건만 `isRHTable1Only`로 맞았다),
 * B2(15억)는 신고서·명세서 모두 거주 29,549,999, 다건 신고서도 주택 열 거주 15,549,999.
 * 세액은 불변이다(표시 전용).
 *
 * 시료: 교재 이미지 #24 — 파주 탄현면(비조정) · 취득 2009-08-12 · 양도 2026-03-03 · 환산(기준시가 3억 → 5억) ·
 * 직전거주주택 양도 2016-08-25(기준시가 4.5억) · 임대주택 0호(§154⑩ 단독).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset, makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { runCalc } from "./_helpers/redev-one-house-route";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { LTHD_HOLDING_STEP_LABEL, LTHD_RESIDENCE_STEP_LABEL } from "@/lib/tax-engine/transfer-tax-lthd-steps";

vi.mock("@/lib/db/tax-rates", async (io) => {
  const a = await io<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const PAJU = "4148032030";
const GANGNAM = "1168010100";

function formB(sale: string, residenceMonths: string, withLand = false) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0], assetKind: "housing", acquisitionDate: "2009-08-12", regionCode: PAJU, addressJibun: "경기도 파주시 탄현면 낙하리 20-1",
    actualSalePrice: sale, useEstimatedAcquisition: true, standardPriceAtAcq: "300000000", standardPriceAtTransfer: "500000000",
  } as never;
  if (withLand) {
    f.assets.push({
      ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-01", acquisitionArea: "300",
      fixedAcquisitionPrice: "100,000,000", actualSalePrice: "300,000,000", regionCode: PAJU, addressJibun: "경기도 파주시 탄현면 낙하리 1",
    } as never);
  }
  Object.assign(f, {
    householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true, transferDate: "2026-03-03",
    contractTotalPrice: String(Number(sale) + (withLand ? 300_000_000 : 0)), bundledSaleMode: "actual", householdHousingCount: "1",
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, houses: [],
  });
  const a = f.assets[0] as unknown as Record<string, unknown>;
  a.residenceInputMode = "direct";
  a.residencePeriodMonthsAsset = residenceMonths;
  a.rentalHousingException = {
    ...(a.rentalHousingException as object), applyException: true, scenario: "B", rentalUnits: [], priorResidenceTransferDate: "2016-08-25",
    wasRegisteredRentalOrChildcare: true, standardPriceAtAcquisitionForPhrp: "300000000", standardPriceAtPriorTransfer: "450000000",
    standardPriceAtTransferForPhrp: "500000000", phrp154_10Answer: "yes",
  };
  return f;
}

/** 대조군 — 시나리오 A(거주주택 양도 · 표2) 15억 · 거주 48개월 */
function formA() {
  const RENTAL: HouseEntry = {
    id: "h4", region: "capital", regionCode: GANGNAM, acquisitionDate: "2013-06-01", officialPrice: "300000000",
    isInherited: false, isLongTermRental: true, isApartment: false, isOfficetel: false, isUnsoldHousing: false,
    rentalType: "A", rentalStartOfficialPrice: "300000000", // SR1225-12 — 유형 필수(결과 불변 유형)
  };
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300,000,000", regionCode: GANGNAM,
    addressJibun: "서울 강남구 역삼동 1", actualSalePrice: "1,500,000,000",
  } as never;
  Object.assign(f, {
    householdNoPresaleRightsConfirmed: true, transferDate: "2026-09-18", contractTotalPrice: "1500000000", residencePeriodMonths: "0",
    householdHousingCount: "2", isRegulatedArea: true, wasRegulatedAtAcquisition: false, houses: [RENTAL],
  });
  const a = f.assets[0] as unknown as Record<string, unknown>;
  a.residenceInputMode = "direct";
  a.residencePeriodMonthsAsset = "48";
  a.rentalHousingException = {
    ...(a.rentalHousingException as object), applyException: true, scenario: "A",
    rentalUnits: [{
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-03-01", rentalRegistrationDate: "2019-03-01", rentalRegisteredDate: "2019-03-01",
      standardPriceAtRentalStart: "250,000,000", rentalInputMode: "direct", rentalMonths: "90", requirementsConfirmed: true,
    }],
  };
  return f;
}

async function single(f: ReturnType<typeof formB>) {
  const r = await runCalc(f);
  expect(r.status).toBe(200);
  const res = r.result;
  const rows = buildRows(res, "single", f, f.assets[0]);
  const filing = (label: string) => rows.find((x) => x.label.trim() === label)?.values.total;
  const items = buildStatementItems(res, f, f.assets[0], undefined, undefined);
  return {
    res,
    filing: { holding: filing("보유 기간분 장특"), residence: filing("거주 기간분 장특") },
    statement: { holding: items.get("ltHoldingPart")?.value, residence: items.get("ltResidencePart")?.value, note: items.get("ltHoldingPart")?.note },
  };
}

describe("시나리오 B — 보고 장특(표1)은 전액 보유 기간분 · 거주 기간분 0", () => {
  it("🔑 이미지 #24(8억 · 거주 24개월) RH-B1 — 명세서도 보유 93,300,000 · 거주 0 (종전 77,750,001 · 15,549,999) · 세액 45,269,950 불변", async () => {
    const { res, filing, statement } = await single(formB("800000000", "24"));
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-B1");
    expect(res.longTermHoldingDeduction).toBe(93_300_000);
    expect(res.totalTax).toBe(45_269_950);
    expect(filing).toEqual({ holding: 93_300_000, residence: 0 });
    expect(statement.holding).toBe(93_300_000);
    expect(statement.residence).toBe(0);
    expect(statement.note).toMatch(/^표1 적용/);
    // 엔진 표지 — 보유 sub-step 하나(거주 sub-step은 표2 신호라 내지 않는다)
    const sub = res.steps.filter((s: { label: string }) => s.label === LTHD_HOLDING_STEP_LABEL);
    expect(sub).toHaveLength(1);
    expect(sub[0].amount).toBe(93_300_000);
    expect(res.steps.some((s: { label: string }) => s.label === LTHD_RESIDENCE_STEP_LABEL)).toBe(false);
  });

  it("거주 114개월 — 거주가 길어도 명세서 거주분 0 (종전 49,105,264 · 44,194,736)", async () => {
    const { filing, statement } = await single(formB("800000000", "114"));
    expect(filing).toEqual({ holding: 93_300_000, residence: 0 });
    expect(statement.holding).toBe(93_300_000);
    expect(statement.residence).toBe(0);
  });

  it("[회귀] 거주 12개월 — 종전에도 맞던 표시 그대로", async () => {
    const { filing, statement } = await single(formB("800000000", "12"));
    expect(filing).toEqual({ holding: 93_300_000, residence: 0 });
    expect(statement.holding).toBe(93_300_000);
    expect(statement.residence).toBe(0);
  });

  it("🔑 RH-B2(15억 · mixed) — 신고서·명세서 보유 177,300,000 · 거주 0 (종전 둘 다 147,750,001 · 29,549,999) · 세액 113,648,040 불변", async () => {
    const { res, filing, statement } = await single(formB("1500000000", "24"));
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-B2");
    expect(res.rentalHousingExceptionDetail?.appliedTable).toBe("mixed");
    // 보고 장특 = 양도차익 591,000,000 × 표1 30% — 표1 금액이라 거주분이 없다
    expect(res.longTermHoldingDeduction).toBe(177_300_000);
    expect(res.totalTax).toBe(113_648_040);
    expect(filing).toEqual({ holding: 177_300_000, residence: 0 });
    expect(statement.holding).toBe(177_300_000);
    expect(statement.residence).toBe(0);
  });

  it("🔑 다건(B1 주택 + 토지) — 신고서 주택 열 보유 93,300,000 · 거주 0 · 합계 153,300,000 · 0 / 명세서 자산별 거주 0", async () => {
    const f = formB("800000000", "24", true);
    const r = await runCalc(f);
    expect(r.status).toBe(200);
    const agg = r.json.data.aggregated;
    const filing = aggregateToFilingResult(agg) as never;
    const rows = buildAggregateRows(filing, { properties: agg.properties, aggregated: agg }, f);
    const row = (label: string) => rows.find((x) => x.label.trim() === label)!.values;
    const [house, land] = agg.properties.map((p: PerPropertyBreakdown) => p.propertyId) as [string, string];
    expect(row("보유 기간분 장특")[house]).toBe(93_300_000);
    expect(row("거주 기간분 장특")[house]).toBe(0);
    expect(row("보유 기간분 장특")[land]).toBe(60_000_000);
    expect(row("보유 기간분 장특").total).toBe(153_300_000);
    expect(row("거주 기간분 장특").total).toBe(0);
    const items = buildStatementItems(filing, f, f.assets[0], { properties: agg.properties, aggregated: agg }, undefined);
    expect(items.get("ltHoldingPart")?.value).toBe(153_300_000);
    expect(items.get("ltResidencePart")?.value).toBe(0);
    expect(items.get("ltResidencePart")?.perAsset?.map((p) => p.value)).toEqual([0, 0]);
  });
});

describe("[대조] 시나리오 A(표2)는 보유 sub-step **하나만** 내지 않는다 — 보유·거주 sub-step 둘(계획서 one-house-display-remaining-4 §1.4 · 2026-12-24 P4-Q1 (a)로 의도적 전환)", () => {
  it("RH-A2 15억 · 거주 48개월 — 보유·거주 sub-step 둘 · 거주 기간분 유지 · 세액 22,709,500 불변", async () => {
    const { res, filing, statement } = await single(formA() as never);
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(res.totalTax).toBe(22_709_500);
    const hold = res.steps.filter((s: { label: string }) => s.label === LTHD_HOLDING_STEP_LABEL);
    const live = res.steps.filter((s: { label: string }) => s.label === LTHD_RESIDENCE_STEP_LABEL);
    expect(hold).toHaveLength(1);
    expect(live).toHaveLength(1);
    expect(live[0].amount).toBeGreaterThan(0);
    expect(filing.residence).toBeGreaterThan(0);
    expect(statement.residence).toBeGreaterThan(0);
  });
});
