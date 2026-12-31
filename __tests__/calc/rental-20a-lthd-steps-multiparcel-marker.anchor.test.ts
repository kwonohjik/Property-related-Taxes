/**
 * anchor — 표지 없는 조기 반환 2곳의 장기보유특별공제 표시 신호
 * (계획서 `docs/00-pm/one-house-display-remaining-4.plan.md` §1.4-§1.5(D1) · §2.5-§2.6(D2) ·
 *  사용자 결정 2026-12-24 P4-Q1 (a) · P4-Q2 (a) · P4-Q3 (a) 다필지 = 결과 표지 한 줄 · P4-Q4 (a) · P4-Q10 (a)).
 *
 * D1 — §155⑳ 시나리오 A(표2) 조기 반환이 부모 「장기보유특별공제」 step + 보유·거주 기간분 sub-step을 낸다.
 *   종전: sub-step이 없어 ⑯ 02, 화면이 폼 거주 개월로 부동소수 재안분(480,000,001 / 191,999,999), 상생임대(거주 0)는 「표1」로 적힘.
 * D2 — 다필지 토지 조기 반환이 결과 표지 `lthdTable2OneHouseAxis`를 싣는다 → 화면 「거주 ≥ 24 = 표2」 추정이 꺼진다.
 *   종전: 화면 거주 36이면 13,000,000 → 10,000,000 / 3,000,000 · 「1세대1주택 표2 적용」.
 * 세액은 모두 불변(표시 전용).
 *
 * ── 손계산 (계획서 §1.1 · §2.2 — 엔진 출력을 베끼지 않는다) ──
 *  formA: 강남 · 2015-01-01 취득 3억 · 2026-09-18 양도 → 양도차익 1,200,000,000 · 보유 11년(표2 보유 40%)
 *   P1 거주 48(16%): 1,200,000,000 × 40% = 480,000,000 · × 16% = 192,000,000 · 합 × 56% = 672,000,000
 *       과세 양도차익 (1,200,000,000 − 672,000,000) × (15억 − 12억)/15억 = 105,600,000 → 과표 103,100,000
 *       → 103,100,000 × 35% − 15,440,000 = 20,645,000 → + 지방 10% = 22,709,500
 *   P3 상생 거주 0: 480,000,000 / 0 · 과세 (1,200,000,000 − 480,000,000) × 0.2 = 144,000,000 → 과표 141,500,000
 *       → 141,500,000 × 35% − 15,440,000 = 34,085,000 → 37,493,500
 *   P6 거주 30(8%): 480,000,000 / 96,000,000
 *   P4 RH-A1 10억: 700,000,000 × 40% = 280,000,000 · × 16% = 112,000,000 · 합 392,000,000 · 세액 0
 *   P2 다건 토지(2010-01-01 · 1억 → 3억): 200,000,000 × 30%(16년 × 2%, 30% 한도) = 60,000,000 · 표1 → ⑯ 02
 *  분리 취득 ⑳ A(appurtenant-land-lthd-95-0-1 시료 :80-95): 보유 = 토지 1,400,000,000 × 26% 364,000,000 + 건물
 *   300,000,000 × 16% 48,000,000 = 412,000,000 · 거주 = 건물 300,000,000 × 8% = 24,000,000
 *  2009~2020 ⑳ A(이 파일 시료 — 계획서는 값 미기재, 손계산은 이 파일): 2012-01-01 취득 5억 → 2020-06-01 양도 10억 ·
 *   보유 8년 → 표2 연 8% = 64% → 500,000,000 × 64% = 320,000,000 · 거주 0
 *  다필지 E3: 2필지 × (125,000,000 − 100,000,000) = 50,000,000 · 13년 × 2% = 26% → 13,000,000 ·
 *   과표 50,000,000 − 13,000,000 − 2,500,000 = 34,500,000 → × 15% − 1,260,000 = 3,915,000 → 4,306,500
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset, makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { oneHouseJudgmentExtraDefaults } from "@/lib/stores/one-house-extra-fields.types";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { RentalUnitInput } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/types";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { runCalc, redevAptForm } from "./_helpers/redev-one-house-route";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { FILING_CODE_ROW_LABEL } from "@/components/calc/results/transfer/FilingFormTableRowDefs";
import { resolveLthdFilingCode } from "@/components/calc/results/transfer/filing-form-codes";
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

const rates = makeMockRates();
const D = (s: string) => new Date(s);
const GANGNAM = "1168010100";
type Step = { label: string; amount: number; formula?: string; legalBasis?: string; sub?: boolean; lthdTable2HoldingOnly?: boolean };
const stepsOf = (r: { steps: Step[] }) => r.steps;
const holdStep = (r: { steps: Step[] }) => stepsOf(r).filter((s) => s.label === LTHD_HOLDING_STEP_LABEL);
const resStep = (r: { steps: Step[] }) => stepsOf(r).filter((s) => s.label === LTHD_RESIDENCE_STEP_LABEL);

// ─────────────────────────────────────────────────────────────────────────────
// 시료 — formA는 `rh-b-lthd-residence-split-display.anchor.test.ts`의 대조군을 복사(같은 사실)
// ─────────────────────────────────────────────────────────────────────────────
function formA(opts: { sale?: string; res?: string; winWin?: boolean; withLand?: boolean } = {}) {
  const { sale = "1,500,000,000", res = "48", winWin = false, withLand = false } = opts;
  const RENTAL: HouseEntry = {
    id: "h4", region: "capital", regionCode: GANGNAM, acquisitionDate: "2013-06-01", officialPrice: "300000000",
    isInherited: false, isLongTermRental: true, isApartment: false, isOfficetel: false, isUnsoldHousing: false,
    rentalType: "A", rentalStartOfficialPrice: "300000000", // SR1225-12 — 유형 필수(결과 불변 유형)
  };
  const saleN = Number(sale.replace(/,/g, ""));
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300,000,000", regionCode: GANGNAM,
    addressJibun: "서울 강남구 역삼동 1", actualSalePrice: sale,
  } as never;
  if (withLand) {
    f.assets.push({
      ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-01", acquisitionArea: "300",
      fixedAcquisitionPrice: "100,000,000", actualSalePrice: "300,000,000", regionCode: GANGNAM, addressJibun: "서울 강남구 역삼동 2",
    } as never);
  }
  Object.assign(f, {
    householdNoPresaleRightsConfirmed: true, transferDate: "2026-09-18", contractTotalPrice: String(saleN + (withLand ? 300_000_000 : 0)),
    residencePeriodMonths: "0", householdHousingCount: "2", isRegulatedArea: true, wasRegulatedAtAcquisition: false, houses: [RENTAL],
    ...(withLand ? { bundledSaleMode: "actual" } : {}),
  });
  if (winWin) {
    Object.assign(f, {
      importedOneHouseFacts: {
        ...oneHouseJudgmentExtraDefaults,
        winWinRentalSpecial: true, winWinRentalContractDate: "2022-03-01", winWinRentalIncreaseRatePct: "5",
        winWinRentalPriorLeaseMonths: "24", winWinRentalLeaseMonths: "24",
      },
    });
  }
  const a = f.assets[0] as unknown as Record<string, unknown>;
  a.residenceInputMode = "direct";
  a.residencePeriodMonthsAsset = res;
  a.rentalHousingException = {
    ...(a.rentalHousingException as object), applyException: true, scenario: "A",
    rentalUnits: [{
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-03-01", rentalRegistrationDate: "2019-03-01", rentalRegisteredDate: "2019-03-01",
      standardPriceAtRentalStart: "250,000,000", rentalInputMode: "direct", rentalMonths: "90", requirementsConfirmed: true,
    }],
  };
  return f;
}

type Row = { label: string; values: Record<string, number | string | null> };

/** 단건 화면 — 신고서 표(`buildRows`)와 상세명세서(`buildStatementItems`) */
function screen(res: TransferTaxResult, f: TransferFormData, asset: AssetForm | undefined) {
  const rows = buildRows(res, "single", f, asset) as never as Row[];
  const row = (label: string) => rows.find((x) => x.label.trim() === label)?.values.total;
  const items = buildStatementItems(res, f, asset, undefined, undefined);
  return {
    filing: { holding: row("보유 기간분 장특"), residence: row("거주 기간분 장특"), code: row(FILING_CODE_ROW_LABEL.lthdCode) },
    statement: {
      lt: items.get("ltDeduction"),
      holding: items.get("ltHoldingPart"),
      residence: items.get("ltResidencePart"),
    },
  };
}

async function single(f: TransferFormData) {
  const r = await runCalc(f);
  expect(r.status).toBe(200);
  const res = r.result as TransferTaxResult;
  return { res, ...screen(res, f, f.assets[0]) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 엔진 시료
// ─────────────────────────────────────────────────────────────────────────────
/** `appurtenant-land-lthd-95-0-1.ui.anchor.test.tsx` 시료 그대로 — 토지 2008-07-01 · 건물 2018-03-01 · 2022-06-01 20억 · 거주 24 */
const rentalA20: NonNullable<TransferTaxInput["rentalHousingException"]> = {
  applyException: true,
  scenario: "A",
  rentalUnits: [
    {
      businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"),
      rentalCategory: "long_general" as const, rentalAcquisitionType: "purchase" as const, isApartment: false,
      region: "non-metro" as const, isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000,
      hasMinimum2Units: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
    },
  ],
};
function splitHouse(over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  return baseTransferInput({
    propertyType: "housing", transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000,
    landTransferPrice: 1_600_000_000, buildingTransferPrice: 400_000_000,
    landStandardPriceAtTransfer: 1_600_000_000, buildingStandardPriceAtTransfer: 400_000_000,
    landAcquisitionPrice: 200_000_000, buildingAcquisitionPrice: 100_000_000,
    acquisitionDate: D("2018-03-01"), landAcquisitionDate: D("2008-07-01"), transferDate: D("2022-06-01"),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    buildingFootprintArea: 60, acquisitionArea: 300, appurtenantLandZone: "non_urban" as const,
    residencePeriodMonths: 24, isOneHousehold: true, householdHousingCount: 1, expenses: 0, annualBasicDeductionUsed: 0,
    rentalHousingException: rentalA20,
    ...over,
  } as Partial<TransferTaxInput>);
}

/** 2009~2020 ⑳ A — `rh-155-20-era-d1.anchor.test.ts` inputA를 양도일 2020-06-01로 */
const unitOk: RentalUnitInput = {
  businessRegistrationDate: D("2016-06-01"), rentalRegistrationDate: D("2016-06-01"), rentalCategory: "long_general",
  rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro", isExcluded918Rule: false,
  standardPriceAtRentalStart: 300_000_000, hasMinimum2Units: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
};
const eraA = (over: Partial<TransferTaxInput> = {}): TransferTaxInput =>
  baseTransferInput({
    transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("2012-01-01"), transferDate: D("2020-06-01"),
    residencePeriodMonths: 60, householdHousingCount: 1,
    rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unitOk] },
    ...over,
  });
/** ⑳ B — 같은 파일 inputB(2021-06-01 PHRP 10억 → RH-B2) */
const eraB = (): TransferTaxInput =>
  baseTransferInput({
    transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("2012-01-01"), transferDate: D("2021-06-01"),
    residencePeriodMonths: 60, householdHousingCount: 1,
    rentalHousingException: {
      applyException: true, scenario: "B", rentalUnits: [unitOk], priorResidenceTransferDate: D("2016-08-25"),
      standardPriceAtAcquisition: 300_000_000, standardPriceAtPriorTransfer: 400_000_000, standardPriceAtTransfer: 700_000_000,
      postRegistrationResidenceMonths: 60,
    },
  });

/** 배율 초과 부수토지(nbl) ⑳ A — `rental-housing-appurtenant-excess.anchor.test.ts` excessLandHouse(true) */
const excessLandRhe = (): TransferTaxInput =>
  baseTransferInput({
    propertyType: "housing", transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000,
    landTransferPrice: 1_600_000_000, buildingTransferPrice: 400_000_000,
    landStandardPriceAtTransfer: 1_600_000_000, buildingStandardPriceAtTransfer: 400_000_000,
    landAcquisitionPrice: 200_000_000, buildingAcquisitionPrice: 100_000_000,
    acquisitionDate: D("2014-09-01"), landAcquisitionDate: D("2008-07-01"), transferDate: D("2024-06-01"),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    buildingFootprintArea: 60, acquisitionArea: 660, appurtenantLandZone: "non_urban" as const,
    residencePeriodMonths: 60, isOneHousehold: true, householdHousingCount: 1, expenses: 0, annualBasicDeductionUsed: 0,
    rentalHousingException: rentalA20,
  });

/** 다필지 토지(E3) — 2필지 각 500㎡ · 취득 1억씩 · 양도 2.5억 · 화면(숨은) 거주 36 */
const parcel = (id: string, acq: string) => ({
  id, acquisitionDate: D(acq), acquisitionMethod: "actual" as const, acquisitionPrice: 100_000_000, acquisitionArea: 500, transferArea: 500, expenses: 0,
});
const multiParcel = (acq = "2011-01-01"): TransferTaxInput =>
  baseTransferInput({
    propertyType: "land", transferPrice: 250_000_000, transferDate: D("2024-05-01"), acquisitionDate: D(acq), acquisitionPrice: 0,
    isOneHousehold: true, householdHousingCount: 0, residencePeriodMonths: 36, useEstimatedAcquisition: false,
    parcels: [parcel("p1", acq), parcel("p2", acq)],
  } as Partial<TransferTaxInput>);
const landScreenForm = (acq: string) => {
  const asset = {
    assetId: "primary", assetKind: "land", acquisitionDate: acq, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "36",
  } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), contractTotalPrice: "250000000", transferDate: "2024-05-01", assets: [asset] } as unknown as TransferFormData;
  return { asset, form };
};

// ─────────────────────────────────────────────────────────────────────────────
// D1 — §155⑳ 시나리오 A
// ─────────────────────────────────────────────────────────────────────────────
describe("D1 §155⑳ A — 부모 장특 step + 보유·거주 sub-step (⑯ 01 · 정수 분할)", () => {
  it("T1 P1 RH-A2 15억 · 거주 48 — ⑯ 01 · 신고서·명세서 480,000,000 / 192,000,000 · 부모 step 672,000,000이 sub-step 바로 앞 · 명세서 장특 산식 = 부모 산식 · 세액 22,709,500", async () => {
    const { res, filing, statement } = await single(formA());
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(res.totalTax).toBe(22_709_500);
    expect(res.longTermHoldingDeduction).toBe(672_000_000);
    expect(resolveLthdFilingCode(res)).toBe("01");
    expect(filing.code).toBe("01");
    expect(filing.holding).toBe(480_000_000);
    expect(filing.residence).toBe(192_000_000);
    expect(statement.holding?.value).toBe(480_000_000);
    expect(statement.residence?.value).toBe(192_000_000);
    // 부모 step — sub-step 바로 앞
    const steps = stepsOf(res as never);
    const pi = steps.findIndex((s) => s.label === "장기보유특별공제");
    expect(pi).toBeGreaterThanOrEqual(0);
    expect(steps.filter((s) => s.label === "장기보유특별공제")).toHaveLength(1);
    expect(steps[pi].amount).toBe(672_000_000);
    expect(steps[pi].sub).toBeFalsy();
    expect(steps[pi + 1].label).toBe(LTHD_HOLDING_STEP_LABEL);
    expect(steps[pi + 1].amount).toBe(480_000_000);
    expect(steps[pi + 1].sub).toBe(true);
    expect(steps[pi + 2].label).toBe(LTHD_RESIDENCE_STEP_LABEL);
    expect(steps[pi + 2].amount).toBe(192_000_000);
    expect(steps[pi + 2].sub).toBe(true);
    expect(steps[pi + 2].legalBasis).toBeDefined();
    expect(holdStep(res as never)).toHaveLength(1);
    expect(resStep(res as never)).toHaveLength(1);
    // 명세서 단건 장특 줄 = 부모 step 산식(대체 문구가 아님)
    expect(statement.lt?.formula).toBe(steps[pi].formula);
    expect(statement.lt?.formula).not.toBe("과세대상 양도차익 × 56% (보유 + 거주)");
    expect(statement.holding?.note).toBe("1세대1주택 표2 적용");
  });

  it("T2 P3 상생임대 · 본인 거주 0 — ⑯ 01 · 480,000,000 / 0 · 비고 「1세대1주택 표2 적용」 · 근거 표1 아님 · 세액 37,493,500", async () => {
    const { res, filing, statement } = await single(formA({ res: "0", winWin: true }));
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(res.totalTax).toBe(37_493_500);
    expect(res.longTermHoldingDeduction).toBe(480_000_000);
    expect(filing.code).toBe("01");
    expect(filing.holding).toBe(480_000_000);
    expect(filing.residence).toBe(0);
    expect(statement.holding?.value).toBe(480_000_000);
    expect(statement.residence?.value).toBe(0);
    expect(statement.holding?.note).toBe("1세대1주택 표2 적용");
    expect(statement.holding?.legalBasis).not.toMatch(/표1/);
    expect(statement.residence?.legalBasis).not.toMatch(/표1/);
    const live = resStep(res as never);
    expect(live).toHaveLength(1);
    expect(live[0].amount).toBe(0);
    expect(live[0].legalBasis).toBeDefined();
  });

  it("T3 P2 다건(A2 15억 주택 + 토지 3억) — 주택 열 ⑯ 01 · 토지 열 02 · 주택 480,000,000 / 192,000,000 · 명세서 비고 「자산별 적용 표 — 표2: … · 표1: …」", async () => {
    const f = formA({ withLand: true });
    const r = await runCalc(f);
    expect(r.status).toBe(200);
    const agg = r.json.data.aggregated;
    const filing = aggregateToFilingResult(agg) as never;
    const rows = buildAggregateRows(filing, { properties: agg.properties, aggregated: agg }, f) as never as Row[];
    const row = (label: string) => rows.find((x) => x.label.trim() === label)!.values;
    const [house, land] = agg.properties.map((p: PerPropertyBreakdown) => p.propertyId) as [string, string];
    expect(row(FILING_CODE_ROW_LABEL.lthdCode)[house]).toBe("01");
    expect(row(FILING_CODE_ROW_LABEL.lthdCode)[land]).toBe("02");
    expect(row("보유 기간분 장특")[house]).toBe(480_000_000);
    expect(row("거주 기간분 장특")[house]).toBe(192_000_000);
    expect(row("보유 기간분 장특")[land]).toBe(60_000_000);
    expect(row("거주 기간분 장특")[land]).toBe(0);
    const items = buildStatementItems(filing, f, f.assets[0], { properties: agg.properties, aggregated: agg }, undefined);
    const note = items.get("ltHoldingPart")?.note ?? "";
    expect(note).toMatch(/^자산별 적용 표 — 표2: .+ · 표1: .+/);
    expect(note).not.toMatch(/거주분 0/);
    expect(items.get("ltHoldingPart")?.perAsset?.map((p) => p.value)).toEqual([480_000_000, 60_000_000]);
    expect(items.get("ltResidencePart")?.perAsset?.map((p) => p.value)).toEqual([192_000_000, 0]);
  });

  it("T4 P6 거주 30 — 480,000,000 / 96,000,000", async () => {
    const { res, filing, statement } = await single(formA({ res: "30" }));
    expect(res.longTermHoldingDeduction).toBe(576_000_000);
    expect(filing.code).toBe("01");
    expect(filing.holding).toBe(480_000_000);
    expect(filing.residence).toBe(96_000_000);
    expect(statement.holding?.value).toBe(480_000_000);
    expect(statement.residence?.value).toBe(96_000_000);
  });

  it("T5 분리 취득 ⑳ A2(토지 13년 · 건물 4년) — sub-step 보유 412,000,000 · 거주 24,000,000 = 파트 echo 합", () => {
    const r = calculateTransferTax(splitHouse(), rates);
    expect(r.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    const hold = holdStep(r as never);
    const live = resStep(r as never);
    expect(hold).toHaveLength(1);
    expect(live).toHaveLength(1);
    const landDed = Math.floor((1_400_000_000 * 26) / 100); // 364,000,000
    const bldHold = Math.floor((300_000_000 * 16) / 100); // 48,000,000
    const bldRes = Math.floor((300_000_000 * 8) / 100); // 24,000,000
    expect(hold[0].amount).toBe(landDed + bldHold);
    expect(hold[0].amount).toBe(412_000_000);
    expect(live[0].amount).toBe(bldRes);
    const sp = r.splitDetail!;
    expect(hold[0].amount).toBe((sp.land.holdingDeductionAmount ?? NaN) + (sp.building.holdingDeductionAmount ?? NaN));
    expect(live[0].amount).toBe((sp.land.residenceDeductionAmount ?? NaN) + (sp.building.residenceDeductionAmount ?? NaN));
  });

  it("T6 2020-06-01 양도 ⑳ A2(표2 연 8% 단일축) — 보유 sub-step lthdTable2HoldingOnly · 320,000,000 · 거주 0 · ⑯ 01", () => {
    const r = calculateTransferTax(eraA(), rates);
    expect(r.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(r.longTermHoldingDeduction).toBe(320_000_000);
    const hold = holdStep(r as never);
    const live = resStep(r as never);
    expect(hold).toHaveLength(1);
    expect(hold[0].lthdTable2HoldingOnly).toBe(true);
    expect(hold[0].amount).toBe(320_000_000);
    expect(live).toHaveLength(1);
    expect(live[0].amount).toBe(0);
    // ⑯ — 화면 함수(신고서 표와 같은 술어)
    expect(resolveLthdFilingCode(r)).toBe("01");
    const form = { ...createDefaultTransferFormData(), contractTotalPrice: "1000000000", transferDate: "2020-06-01" } as unknown as TransferFormData;
    const asset = { assetId: "primary", assetKind: "housing", acquisitionDate: "2012-01-01", residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "60" } as unknown as AssetForm;
    const s = screen(r, { ...form, assets: [asset] } as TransferFormData, asset);
    expect(s.filing.code).toBe("01");
    expect(s.filing.holding).toBe(320_000_000);
    expect(s.filing.residence).toBe(0);
  });

  it("T7 P4 RH-A1 10억 전액 비과세 — sub-step 280,000,000 / 112,000,000 · ⑯ 01 · 세액 0 · 장특 392,000,000 불변", async () => {
    const { res, filing } = await single(formA({ sale: "1,000,000,000" }));
    expect(res.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A1");
    expect(res.totalTax).toBe(0);
    expect(res.longTermHoldingDeduction).toBe(392_000_000);
    expect(holdStep(res as never)[0]?.amount).toBe(280_000_000);
    expect(resStep(res as never)[0]?.amount).toBe(112_000_000);
    expect(filing.code).toBe("01");
    expect(filing.holding).toBe(280_000_000);
    expect(filing.residence).toBe(112_000_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D2 — 다필지 토지 결과 표지
// ─────────────────────────────────────────────────────────────────────────────
describe("D2 다필지 토지 — 결과 표지 한 줄(P4-Q3 (a)) · 화면 거주 36이어도 표1", () => {
  it("T1′ E3(13년 · 장특 13,000,000) — 표지 있음 · sub-step 없음 · 신고서·명세서 13,000,000 / 0 · 「표1 적용 — 거주분 0 …」 · ⑯ 02 · 세액 4,306,500", () => {
    const r = calculateTransferTax(multiParcel(), rates);
    expect(r.parcelDetails).toHaveLength(2);
    expect(r.longTermHoldingDeduction).toBe(13_000_000);
    expect(r.totalTax).toBe(4_306_500);
    expect(r.lthdTable2OneHouseAxis).not.toBeUndefined();
    expect(holdStep(r as never)).toHaveLength(0);
    expect(resStep(r as never)).toHaveLength(0);
    const { asset, form } = landScreenForm("2011-01-01");
    const s = screen(r, form, asset);
    expect(s.filing.holding).toBe(13_000_000);
    expect(s.filing.residence).toBe(0);
    expect(s.filing.code).toBe("02");
    expect(resolveLthdFilingCode(r)).toBe("02");
    expect(s.statement.holding?.value).toBe(13_000_000);
    expect(s.statement.residence?.value).toBe(0);
    expect(s.statement.holding?.note).toMatch(/^표1 적용 — 거주분 0/);
    expect(s.statement.holding?.legalBasis).toMatch(/표1/);
  });

  it("T1″ 3년 미만 다필지(장특 0) — sub-step 없음 · 명세서 비고 「장기보유특별공제 없음 (공제액 0원)」", () => {
    const r = calculateTransferTax(multiParcel("2022-01-01"), rates);
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(holdStep(r as never)).toHaveLength(0);
    expect(resStep(r as never)).toHaveLength(0);
    const { asset, form } = landScreenForm("2022-01-01");
    const s = screen(r, form, asset);
    expect(s.statement.holding?.note).toBe("장기보유특별공제 없음 (공제액 0원)");
    expect(s.statement.holding?.legalBasis).toBe("소득세법 §95②");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// T4′ 계약(격자) 가드 — calculateTransferTax 반환 경로
// ─────────────────────────────────────────────────────────────────────────────
describe("T4′ 격자 — (1) 장특 > 0 ⇒ 표지 ∨ 보유 sub-step ∨ 재개발 · (2) sub-step 있으면 보유 + 거주 = 장특 총액", () => {
  const fbHouse = (): TransferTaxInput =>
    baseTransferInput({
      propertyType: "housing", transferPrice: 2_000_000_000, acquisitionPrice: 1_200_000_000,
      acquisitionDate: D("2022-04-10"), transferDate: D("2026-10-15"), acquisitionCause: "inheritance", decedentAcquisitionDate: D("2012-03-08"),
      isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 48, expenses: 0, transferExpense: 0, reductions: [], annualBasicDeductionUsed: 0,
      familyBusinessInheritance: {
        decedentAcquisitionPrice: 300_000_000, inheritanceMarketValue: 1_200_000_000, fbDeductionAppliedRate: 1 / 2, inheritanceDate: "2022-04-10",
        fbRateBasis: { kind: "deduction_ratio", deductionAmount: 100_000_000, businessEstateValue: 200_000_000 },
      },
    } as Partial<TransferTaxInput>);

  const engineCells: Array<[string, () => TransferTaxResult]> = [
    ["일반 1주택 표2(20억 · 2012-06-15 → 2022-06-15 · 거주 120)", () => calculateTransferTax(baseTransferInput({
      transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000, acquisitionDate: D("2012-06-15"), transferDate: D("2022-06-15"), residencePeriodMonths: 120,
      finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] },
    } as Partial<TransferTaxInput>), rates)],
    ["2주택 표1(비조정 · 거주 36)", () => calculateTransferTax(baseTransferInput({
      transferPrice: 1_000_000_000, acquisitionPrice: 400_000_000, acquisitionDate: D("2014-06-01"), transferDate: D("2024-06-01"),
      householdHousingCount: 2, residencePeriodMonths: 36,
    }), rates)],
    ["다필지 토지(13년)", () => calculateTransferTax(multiParcel(), rates)],
    ["다필지 토지(3년 미만 · 장특 0)", () => calculateTransferTax(multiParcel("2022-01-01"), rates)],
    ["⑳ A 분리 취득(파트 echo)", () => calculateTransferTax(splitHouse(), rates)],
    ["⑳ A 2020 양도(표2 단일축)", () => calculateTransferTax(eraA(), rates)],
    ["⑳ A 배율 초과 부수토지(nbl 표1 장특 → 보유분)", () => calculateTransferTax(excessLandRhe(), rates)],
    ["⑳ B(RH-B2)", () => calculateTransferTax(eraB(), rates)],
    ["가업상속 주택(§95④ 후단 부분별)", () => calculateTransferTax(fbHouse(), rates)],
    ["비과세 1주택(5억)", () => calculateTransferTax(baseTransferInput(), rates)],
    ["차손", () => calculateTransferTax(baseTransferInput({ transferPrice: 200_000_000, householdHousingCount: 2 }), rates)],
  ];

  const routeCells: Array<[string, () => TransferTaxInput | TransferFormData]> = [
    ["⑳ A2 route(P1)", () => formA()],
    ["⑳ A2 route(상생 · 거주 0)", () => formA({ res: "0", winWin: true })],
    ["⑳ A1 route(비과세 · 장특 보고)", () => formA({ sale: "1,000,000,000" })],
    ["재개발 원조합원 완공APT route", () => redevAptForm()],
  ];

  const check = (name: string, r: TransferTaxResult) => {
    const hold = holdStep(r as never);
    const live = resStep(r as never);
    if (r.longTermHoldingDeduction > 0) {
      const signal = r.lthdTable2OneHouseAxis !== undefined || hold.length > 0 || r.redevelopmentDetail !== undefined;
      expect(signal, `${name}: 장특 ${r.longTermHoldingDeduction} — 표지·보유 sub-step·재개발 echo 중 하나`).toBe(true);
    }
    if (hold.length > 0 || live.length > 0) {
      expect((hold[0]?.amount ?? 0) + (live[0]?.amount ?? 0), `${name}: 보유 + 거주 = 장특 총액`).toBe(r.longTermHoldingDeduction);
    }
  };

  for (const [name, run] of engineCells) {
    it(name, () => check(name, run()));
  }
  for (const [name, build] of routeCells) {
    it(name, async () => {
      const r = await runCalc(build() as TransferFormData);
      expect(r.status).toBe(200);
      check(name, r.result as TransferTaxResult);
    });
  }

  it("격자 sanity — ⑳ A nbl 시료는 실제로 배율 초과 표1 장특을 싣고 sub-step을 낸다(③ 뮤테이션 감지 조건)", () => {
    const r = calculateTransferTax(excessLandRhe(), rates);
    expect(r.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(r.splitDetail?.nonBusinessLandPart?.longTermDeduction ?? 0).toBeGreaterThan(0);
    expect(holdStep(r as never)).toHaveLength(1);
    expect(resStep(r as never)).toHaveLength(1);
  });
});

describe("산식 문구 — Fable 검토 F-1~F-3(금액이 아니라 명세서 「보유·거주 기간분 장특」 줄 산식)", () => {
  it("F-1·F-2 분리 취득 — 파트별 문구(토지분·건물분) · 자산 단위 「보유 4년 × 4%」 없음 · 「= X = X」 중복 없음", () => {
    const r = calculateTransferTax(splitHouse(), rates);
    const parent = stepsOf(r as never).find((s) => s.label === "장기보유특별공제")!;
    const hold = holdStep(r as never)[0];
    const live = resStep(r as never)[0];
    expect(parent.formula).not.toMatch(/보유 \d+년 · 거주/);
    expect(hold.formula).toContain("토지분 364,000,000");
    expect(hold.formula).toContain("건물분 48,000,000");
    expect(hold.formula).not.toContain("보유 4년 × 4%");
    expect(hold.formula).not.toContain("412,000,000 = 412,000,000");
    expect(live.formula).toContain("건물분 24,000,000");
  });

  it("F-3 직접 산식 절사 잔액 — 양도차익 1,200,000,004 × 40% = 480,000,001 + 절사 잔액 1 = 480,000,002", async () => {
    const { res } = await single(formA({ sale: "1,500,000,004" }));
    const hold = holdStep(res as never)[0];
    expect(hold.amount).toBe(480_000_002);
    expect(hold.formula).toContain("1,200,000,004 × 40% = 480,000,001 + 절사 잔액 1 = 480,000,002");
  });
});
