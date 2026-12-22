/**
 * anchor: 한 물건의 토지·건물 파트 장기보유특별공제 합 = floor(양도차익 합 × 공제율)
 *
 * 교재 논현동(주택→상가 용도변경 2021.8.7. · 2026.2.19. 양도) — 양도차익 4억 × 8% = 32,000,000인데 카드마다 원 미만을 버려
 * 31,999,999가 나왔다(사용자 지정 버그 2026-12-22 · `docs/00-pm/house-to-commercial-findings-fix.plan.md` §1).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildLthFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { lthdAfterSameRateParts, lthdOfSamePieceParts, lthdRemainderText, sameGbPieceKey } from "@/lib/tax-engine/lthd-same-piece";
import { applyFairMarketRatio } from "@/lib/tax-engine/tax-utils";
import { makeMockRates } from "../_helpers/mock-rates";

const LAND_GAIN = 374_331_551;
const BUILDING_GAIN = 25_668_449;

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
  houseToCommercialConversion: true,
  conversionDate: new Date("2021-08-07"),
  wasMultiHouseAtConversion: true,
  ...extra,
});

const run = (properties: object[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "PARTS_HIGHEST_RATE", properties } as never,
    makeMockRates(),
  );
const deductions = (r: ReturnType<typeof run>) => r.properties.map((p) => p.longTermHoldingDeduction);

describe("일반건물 파트 카드 — 같은 공제율이면 합계 × 율", () => {
  it("논현동: 32,000,000 · 과세표준 365,500,000 · 산출세액 120,260,000", () => {
    const r = run([card("land", LAND_GAIN), card("building", BUILDING_GAIN)]);
    expect(deductions(r)).toEqual([29_946_524, 2_053_476]);
    expect(r.totalLongTermHoldingDeduction).toBe(32_000_000);
    expect(r.taxBase).toBe(365_500_000);
    expect(r.calculatedTax).toBe(120_260_000);
  });

  it("잔액을 받은 파트는 산식에 절사 잔액을 밝힌다 · 받지 않은 파트는 종전 문구", () => {
    const r = run([card("land", LAND_GAIN), card("building", BUILDING_GAIN)]);
    expect(buildLthFormula(r.properties[0])).toBe("과세대상양도차익 374,331,551 × 8% = 29,946,524");
    expect(buildLthFormula(r.properties[1])).toBe("과세대상양도차익 25,668,449 × 8% = 2,053,475 + 절사 잔액 1 = 2,053,476");
    const step = r.properties[1].steps.find((s) => s.label === "장기보유특별공제")!;
    expect(step.formula).toContain("25,668,449 × 8% = 2,053,475 + 절사 잔액 1 |");
  });

  it("비사업용 토지 카드도 공제율이 같으면 함께 묶는다", () => {
    const r = run([card("land_business", LAND_GAIN), card("land_nbl", LAND_GAIN, { isNonBusinessLand: true }), card("building", BUILDING_GAIN)]);
    expect(r.totalLongTermHoldingDeduction).toBe(applyFairMarketRatio(LAND_GAIN * 2 + BUILDING_GAIN, 0.08));
    expect(r.totalLongTermHoldingDeduction).toBe(61_946_524);
  });

  it("공제율이 다르면 그대로 (토지 12% · 건물 8%)", () => {
    const r = run([card("land", LAND_GAIN, { conversionDate: new Date("2019-08-07") }), card("building", BUILDING_GAIN)]);
    expect(deductions(r)).toEqual([44_919_786, 2_053_475]);
  });

  it("한쪽이 차손이면 그대로", () => {
    const r = run([card("land", LAND_GAIN), card("building", -5_000_001)]);
    expect(deductions(r)).toEqual([29_946_524, 0]);
  });

  it("서로 다른 물건(일반건물 파트 카드가 아님)은 묶지 않는다", () => {
    const r = run([card("prop-1", LAND_GAIN), card("prop-2", BUILDING_GAIN)]);
    expect(deductions(r)).toEqual([29_946_524, 2_053_475]);
  });

  it("지분 카드는 지분 안에서만 묶는다 — 지분끼리·물건끼리는 섞지 않는다", () => {
    const r = run([card("land#0", LAND_GAIN), card("land#1", LAND_GAIN), card("building#0", BUILDING_GAIN), card("building#1", BUILDING_GAIN)]);
    expect(deductions(r)).toEqual([29_946_524, 29_946_524, 2_053_476, 2_053_476]);
  });
});

describe("leaf", () => {
  it("불변식: 같은 율 파트 합 = floor(차익 합 × 율) (3파트 · 임의 금액)", () => {
    let seed = 7;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    for (let i = 0; i < 3_000; i++) {
      const gains = [next(), next(), next()];
      const rate = (2 + (next() % 79)) / 100;
      const sum = lthdOfSamePieceParts(gains.map((taxableGain) => ({ taxableGain, rate }))).reduce((s, v) => s + v, 0);
      expect(sum).toBe(applyFairMarketRatio(gains[0] + gains[1] + gains[2], rate));
    }
  });

  it("앞에 같은 율이 없으면 종전 식 · 차손 파트는 0", () => {
    expect(lthdAfterSameRateParts(undefined, BUILDING_GAIN, 0.08)).toBe(2_053_475);
    expect(lthdAfterSameRateParts([{ rate: 0.1, taxableGain: LAND_GAIN }], BUILDING_GAIN, 0.08)).toBe(2_053_475);
    expect(lthdOfSamePieceParts([{ taxableGain: -LAND_GAIN, rate: 0.08 }, { taxableGain: BUILDING_GAIN, rate: 0.08 }])).toEqual([0, 2_053_475]);
  });

  it("묶음 키 — 매입분 꼬리 카드·일반 자산은 제외, 접미사는 전체를 본다", () => {
    expect(sameGbPieceKey("land")).toBe("");
    expect(sameGbPieceKey("building2#prop-1.0")).toBe("#prop-1.0");
    expect(sameGbPieceKey("land__purchased#0")).toBeUndefined();
    expect(sameGbPieceKey("prop-1")).toBeUndefined();
  });

  it("문구 — 차이가 1원일 때만", () => {
    expect(lthdRemainderText(BUILDING_GAIN, 8, 2_053_475)).toBe("");
    expect(lthdRemainderText(BUILDING_GAIN, 8, 2_060_000)).toBe("");
  });
});
