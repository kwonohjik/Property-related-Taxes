/**
 * anchor: 공공매입임대주택 건설 목적 토지 감면 (PR-7 · 조특법 §97의10 · 부칙 제22152호 §35 · §59)
 *
 * R-7 — 토지 20억/4억 · 15년 이상 보유(30%) → 과세표준 1,117,500,000 → 산출세액 1,117,500,000 × 45% − 65,940,000 = 436,935,000.
 *   15% = 65,540,250 · 10% = 43,693,500. 기대값은 모두 손계산이다.
 */
import { describe, expect, it } from "vitest";
import { applyAnnualLimits, applyFiveYearLimits, buildLimitGroups } from "@/lib/tax-engine/aggregate-reduction-limits";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
type Row = Partial<Extract<NonNullable<TransferTaxInput["reductions"]>[number], { type: "public_rental_land" }>>;
const land = (transferDate: string, row: Row = {}, over: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    propertyType: "land", isOneHousehold: false, householdHousingCount: 0, transferPrice: 2_000_000_000, acquisitionPrice: 400_000_000,
    acquisitionDate: D("2005-01-01"), transferDate: D(transferDate), reductions: [{ type: "public_rental_land", buyerQualified: "yes", ...row }], ...over,
  });
const calc = (i: TransferTaxInput) => calculateTransferTax(i, loadFallbackTransferRates(i.transferDate));
const TAX = 436_935_000;

describe("감면율 — 양도일 · 신고 시기 · 선택", () => {
  it.each([
    ["2027-03-01", {}, 65_540_250, "public_rental_land"],
    ["2027-01-01", {}, 65_540_250, "public_rental_land"],
    ["2028-12-31", {}, 65_540_250, "public_rental_land"],
    // 2027년 이후 양도는 선택이 아니다 — 종전 규정 답이 남아 있어도 15%
    ["2027-03-01", { filedFrom2027: "no", applyAmended: false }, 65_540_250, "public_rental_land"],
    ["2026-12-01", { filedFrom2027: "yes", applyAmended: true }, 65_540_250, "public_rental_land"],
    ["2026-08-13", { filedFrom2027: "yes", applyAmended: true }, 65_540_250, "public_rental_land"],
    ["2026-12-31", { filedFrom2027: "yes", applyAmended: false }, 43_693_500, "public_rental_land_prior"],
    ["2026-12-01", { filedFrom2027: "no", applyAmended: true }, 43_693_500, "public_rental_land_prior"],
    ["2026-08-12", { filedFrom2027: "yes", applyAmended: true }, 43_693_500, "public_rental_land_prior"],
  ] as const)("%s %j → %i", (d, row, reduction, type) => {
    const r = calc(land(d, row));
    expect([r.calculatedTax, r.reductionAmount, r.determinedTax, r.reductionTypeApplied]).toEqual([TAX, reduction, TAX - reduction, type]);
  });
  it("신고 시기 · 선택을 모르면 10%로 계산하고 확인할 것을 적는다", () => {
    for (const row of [{}, { filedFrom2027: "unknown" as const }, { filedFrom2027: "yes" as const }]) {
      const r = calc(land("2026-12-01", row));
      expect(r.reductionAmount).toBe(43_693_500);
      expect(r.publicRentalLandDetail!.warnings.join()).toContain("부칙 제59조 ②");
    }
    expect(calc(land("2026-08-12")).publicRentalLandDetail!.warnings).toEqual([]);
    expect(calc(land("2025-12-31")).publicRentalLandDetail!.warnings.join()).toContain("§97의9");
    expect(calc(land("2026-01-01")).publicRentalLandDetail!.warnings).toEqual([]);
    expect(calc(land("2026-12-01", { filedFrom2027: "no" })).publicRentalLandDetail!.warnings).toEqual([]);
  });
  it("기간 밖 — 2021.3.16. 전 · 2029.1.1. 이후는 감면 없음, 2021.3.16.은 10%", () => {
    expect(calc(land("2029-01-01")).reductionAmount).toBe(0);
    expect(calc(land("2021-03-15")).reductionAmount).toBe(0);
    const first = calc(land("2021-03-16"));
    expect(first.publicRentalLandDetail!.reductionRate).toBe(0.1);
    expect(first.reductionAmount).toBe(Math.floor(first.calculatedTax / 10));
  });
  it("양수인 요건 — 아니오 · 모름은 감면하지 않고 사유를 적는다", () => {
    for (const buyerQualified of ["no", "unknown"] as const) {
      const r = calc(land("2027-03-01", { buyerQualified }));
      expect([r.reductionAmount, r.publicRentalLandDetail!.isEligible]).toEqual([0, false]);
      expect(r.publicRentalLandDetail!.notEligibleReason).toContain("공공주택사업자와 약정한");
    }
  });
  it("미등기 양도에는 감면이 없다(조특법 §129②)", () => expect(calc(land("2027-03-01", {}, { isUnregistered: true })).reductionAmount).toBe(0));
});

describe("농어촌특별세 — 비과세 열거(농특세령 §4)에 없어 감면세액의 20%", () => {
  it.each([["2027-03-01", {}, 13_108_050], ["2026-08-01", {}, 8_738_700]] as const)("%s", (d, row, tax) => {
    expect(calc(land(d, row)).ruralSurtax).toBe(tax);
  });
});

describe("종합한도(§133②) — 개정규정 적용분만", () => {
  // 100억/10억 → 과세표준 6,297,500,000 → 산출세액 2,767,935,000. 15% = 415,190,250, 10% = 276,793,500.
  const big = { transferPrice: 10_000_000_000, acquisitionPrice: 1_000_000_000 };
  it("15% 적용분은 연 2억원에서 멈추고 10% 적용분은 넘는다", () => {
    expect(calc(land("2027-03-01", {}, big)).reductionAmount).toBe(200_000_000);
    expect(calc(land("2026-12-01", { filedFrom2027: "yes", applyAmended: true }, big)).reductionAmount).toBe(200_000_000);
    expect(calc(land("2026-12-01", { filedFrom2027: "yes", applyAmended: false }, big)).reductionAmount).toBe(276_793_500);
  });
  it("같은 해 §77 1억 5천 + §97의10 1억 → 합계 2억", () => {
    const { cappedByType } = applyAnnualLimits(new Map([["public_expropriation", 150_000_000], ["public_rental_land", 100_000_000]]), buildLimitGroups(2027));
    expect([...cappedByType.values()].reduce((a, b) => a + b, 0)).toBe(200_000_000);
  });
  it("5년 3억 — 이력의 개정규정 적용분과 §77 감면을 합산한다", () => {
    const at = (type: string, amount: number) => calc(land("2027-03-01", {}, { priorReductionUsage: [{ year: 2026, type, amount }] } as unknown as Partial<TransferTaxInput>)).reductionAmount;
    expect(at("public_rental_land", 250_000_000)).toBe(50_000_000);
    expect(at("public_expropriation", 260_000_000)).toBe(40_000_000);
    expect(at("self_farming", 200_000_000)).toBe(65_540_250);
    // 2025년 이전 이력은 종전 규정분뿐이다(15%는 2026.8.13. 양도부터)
    const old = { priorReductionUsage: [{ year: 2025, type: "public_rental_land", amount: 250_000_000 }] } as unknown as Partial<TransferTaxInput>;
    expect(calc(land("2027-03-01", {}, old)).reductionAmount).toBe(65_540_250);
  });
  it("종전 규정 감면세액은 합산하지 않는다(부칙 §35③) · 종전 규정 적용분은 5년 한도도 받지 않는다", () => {
    const groups = buildLimitGroups(2027);
    const { fiveYearCappedByType } = applyFiveYearLimits(new Map([["public_expropriation", 200_000_000]]), [{ year: 2026, type: "public_rental_land_prior", amount: 100_000_000 }], 2027, groups);
    expect(fiveYearCappedByType.get("public_expropriation")).toBe(200_000_000);
    const used = { priorReductionUsage: [{ year: 2025, type: "public_expropriation", amount: 300_000_000 }] } as unknown as Partial<TransferTaxInput>;
    expect(calc(land("2026-12-01", { filedFrom2027: "no" }, used)).reductionAmount).toBe(43_693_500);
  });
  it("2025년 양도의 한도군은 그대로다", () => expect(buildLimitGroups(2025)[1].types).not.toContain("public_rental_land"));
});

describe("다건 합산 — 같은 해 두 토지에 다른 규정", () => {
  // 과세표준 2,240,000,000 − 2,500,000 = 2,237,500,000 → 산출세액 940,935,000.
  //   기본공제는 같은 날이면 감면율이 낮은 소득에서 먼저 뺀다(부동산거래관리과-0893) → 10%분 1,117,500,000 · 15%분 1,120,000,000
  //   940,935,000 × 168,000,000 ÷ 2,237,500,000 = 70,648,974 · 940,935,000 × 111,750,000 ÷ 2,237,500,000 = 46,994,183
  const agg = (rows: Row[]) =>
    calculateTransferTaxAggregate(
      {
        taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: [],
        properties: rows.map((row, i) => ({ ...land("2026-12-01", { filedFrom2027: "yes", ...row }), propertyId: `p${i}`, propertyLabel: `토지 ${i + 1}` })),
      } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(D("2026-12-01")),
    );
  it("유형별로 따로 계산하고 입력 순서가 바뀌어도 같다", () => {
    for (const rows of [[{ applyAmended: true }, { applyAmended: false }], [{ applyAmended: false }, { applyAmended: true }]]) {
      const r = agg(rows);
      expect(r.calculatedTax).toBe(940_935_000);
      const by = Object.fromEntries(r.reductionBreakdown!.map((b) => [b.type, b]));
      expect(by.public_rental_land.rawAggregateReduction).toBe(70_648_974);
      expect(by.public_rental_land_prior.rawAggregateReduction).toBe(46_994_183);
      expect(by.public_rental_land.legalBasis).toBe("조특법 §97의10 + 조특법 §133②");
      expect(by.public_rental_land_prior.legalBasis).toBe("조특법 §97의10");
      expect(by.public_rental_land_prior.annualLimit).toBe(0);
    }
  });
});

describe("취득일이 다른 필지(또는 한 필지의 부분)가 세율의 두 호에 걸친 토지를 다른 자산과 함께 양도 — 호별 산정과 합산 사유", () => {
  const SPAN = "서로 다른 세율의 호에 걸쳐";
  const parcel = (id: string, acquisitionDate: string, acquisitionPrice: number) =>
    ({ id, acquisitionDate: D(acquisitionDate), acquisitionMethod: "actual" as const, acquisitionPrice, acquisitionArea: 150, transferArea: 150, expenses: 0 });
  /** 16억 — 2010년 취득 필지(8억/3억 · 기본세율)와 2026-11-15 취득 필지(8억/5억 · 1년 미만 50%) */
  const parcels = (reductions: TransferTaxInput["reductions"]) =>
    land("2027-09-10", {}, { transferPrice: 1_600_000_000, acquisitionPrice: 0, acquisitionDate: D("2010-03-01"), parcels: [parcel("1", "2010-03-01", 300_000_000), parcel("2", "2026-11-15", 500_000_000)], reductions });
  const other = land("2027-09-10", {}, { transferPrice: 450_000_000, acquisitionPrice: 250_000_000, acquisitionDate: D("2014-02-02"), reductions: [] });
  const filed = (first: TransferTaxInput) =>
    calculateTransferTaxAggregate(
      { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [first, other].map((x, i) => ({ ...x, propertyId: `a${i}`, propertyLabel: `a${i}` })) } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(D("2027-09-10")),
    );
  const spanOf = (r: ReturnType<typeof filed>) => r.warnings.filter((w) => w.includes(SPAN));

  // 1호 172,260,000 × 52,500,000 ÷ 495,500,000 = 18,251,564 · 3호 150,000,000 × 45,000,000 ÷ 300,000,000 = 22,500,000 (T27-35)
  it("§97의10 — 필지마다 호별로 산정해 합산 안내가 없다", () => {
    const r = filed(parcels([{ type: "public_rental_land", buyerQualified: "yes" }]));
    expect(spanOf(r)).toEqual([]);
    expect([r.reductionBreakdown![0].clauseBasis, r.reductionAmount]).toEqual(["per_clause", 40_751_564]);
  });
  it("대조 — 현금과 채권이 섞인 §77은 종전 이유를 적는다", () => {
    // 한 필지의 절반이 비사업용 토지 — 요건은 모두 채웠고 보상 구성만 부분마다 알 수 없다
    const half = land("2027-09-10", {}, {
      isNonBusinessLand: true, nonBusinessLandAreaRatio: 0.5,
      reductions: [{ type: "public_expropriation", cashCompensation: 1_000_000_000, bondCompensation: 1_000_000_000, businessApprovalDate: D("2025-02-01") }],
    });
    const [w, ...rest] = spanOf(filed(half));
    expect(rest).toEqual([]);
    expect(w).toContain("현금·채권 보상이 섞였거나 일부만 감면되어");
  });
});
