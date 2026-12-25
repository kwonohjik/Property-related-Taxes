import { describe, expect, it } from "vitest";
import { calculateGbDesignatedLandReduction } from "@/lib/tax-engine/gb-designated-land-reduction";

/**
 * 조특법 §77의3 개발제한구역 지정에 따른 매수대상 토지 감면 (KoreanLaw 원문 확정)
 *  40%(지정일 이전 취득+거주) / 25%(매수·고시일−20년 이전 취득+거주) / 0%(비적격) — 「이전」은 당일을 포함한다
 *  감면세액 = 산출세액 × (양도소득금액−기본공제)×율 / 과세표준
 */

const base = {
  calculatedTax: 50_000_000,
  transferIncome: 100_000_000,
  basicDeduction: 2_500_000,
  taxBase: 97_500_000,
  residedFromAcqToTrigger: true,
  transferDate: new Date("2026-05-01"),
} as const;

describe("G77-3-1: ①1호 40% (지정일 이전 취득 + 거주)", () => {
  it("감면세액 = 산출세액 × 40% = 20,000,000", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.isEligible).toBe(true);
    expect(r.reductionRate).toBe(0.4);
    expect(r.appliedClause).toBe("1호");
    expect(r.reducibleIncome).toBe(39_000_000); // 97,500,000 × 40%
    expect(r.rawReductionAmount).toBe(20_000_000);
    expect(r.reductionAmount).toBe(20_000_000);
  });
});

describe("G77-3-2: ①2호 25% (지정일 이후 · 매수일−20년 이전 취득)", () => {
  it("감면세액 = 산출세액 × 25% = 12,500,000", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2003-01-01"),
      acquisitionDate: new Date("2004-01-01"), // 지정 후 & 2006-05-01(−20년) 이전
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.reductionRate).toBe(0.25);
    expect(r.appliedClause).toBe("2호");
    expect(r.reducibleIncome).toBe(24_375_000);
    expect(r.reductionAmount).toBe(12_500_000);
  });
});

describe("G77-3-3: 비적격 0% (지정 후 취득 & 매수일 20년 이내)", () => {
  it("감면 없음", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2003-01-01"),
      acquisitionDate: new Date("2010-01-01"), // 지정 후 & 2006 이후
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.isEligible).toBe(false);
    expect(r.reductionRate).toBe(0);
    expect(r.notEligibleReason).toContain("20년 이내");
  });
});

describe("G77-3-3b: 「이전」은 당일을 포함한다 (사용자 확인 2026-12-25)", () => {
  const rateOn = (acquired: string, designated: string, branch: "in_zone" | "released" = "in_zone") => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch,
      designationDate: new Date(designated),
      acquisitionDate: new Date(acquired),
      triggerDate: new Date("2026-05-01"),
      ...(branch === "released" ? { releasedDate: new Date("2026-01-01") } : {}),
    });
    return [r.reductionRate, r.reductionAmount];
  };
  it.each(["in_zone", "released"] as const)("지정일 전날·당일 40%, 다음 날은 1호가 아니다 (%s)", (branch) => {
    expect(rateOn("2010-05-31", "2010-06-01", branch)).toEqual([0.4, 20_000_000]);
    expect(rateOn("2010-06-01", "2010-06-01", branch)).toEqual([0.4, 20_000_000]); // 종전 0
    expect(rateOn("2010-06-02", "2010-06-01", branch)).toEqual([0, 0]);
  });
  it("20년 이전 취득도 당일을 포함한다 — 종전부터 같다", () => {
    expect(rateOn("2006-05-01", "2003-01-01")).toEqual([0.25, 12_500_000]);
    expect(rateOn("2006-05-02", "2003-01-01")).toEqual([0, 0]);
  });
});

describe("G77-3-4: 1·2호 동시 적격 → 40% 우선", () => {
  it("지정일 이전 취득이면서 20년 이전이어도 40%", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2000-01-01"), // 지정 前 & 20년 前 모두 충족
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.reductionRate).toBe(0.4);
    expect(r.appliedClause).toBe("1호");
  });
});

describe("G77-3-5: 거주요건 미충족 → 0%", () => {
  it("감면 없음", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      residedFromAcqToTrigger: false,
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.isEligible).toBe(false);
    expect(r.notEligibleReason).toContain("거주");
  });
});

describe("G77-3-6: ②해제 토지 — 해제~고시 게이트", () => {
  it("해제 1년 이내 고시 → 40% 적용", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "released",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      releasedDate: new Date("2025-08-01"),
      triggerDate: new Date("2026-05-01"), // 해제 후 9개월 → 1년 이내
    });
    expect(r.isEligible).toBe(true);
    expect(r.reductionRate).toBe(0.4);
  });

  it("해제 1년 초과 고시 (일반) → 0%", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "released",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      releasedDate: new Date("2024-01-01"),
      triggerDate: new Date("2026-05-01"), // 2년 3개월 > 1년
    });
    expect(r.isEligible).toBe(false);
    expect(r.notEligibleReason).toContain("1년 이내");
  });

  it("경제자유구역 지정 시 5년까지 허용 → 적용", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "released",
      freeEconZone: true,
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      releasedDate: new Date("2024-01-01"),
      triggerDate: new Date("2026-05-01"), // 2년 3개월 < 5년
    });
    expect(r.isEligible).toBe(true);
    expect(r.reductionRate).toBe(0.4);
  });
});

describe("G77-3-7: sunset 2028-12-31 (양도일 기준)", () => {
  it("2029 양도 → 감면 불가", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      transferDate: new Date("2029-01-01"),
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      triggerDate: new Date("2028-06-01"),
    });
    expect(r.isEligible).toBe(false);
    expect(r.notEligibleReason).toContain("2028");
  });
});

describe("G77-3-8: §133② 연간 한도 (2025+ 2억) capping", () => {
  it("raw > 2억이면 2억으로 capping", () => {
    const r = calculateGbDesignatedLandReduction({
      ...base,
      calculatedTax: 3_000_000_000,
      transferIncome: 20_000_000_000,
      basicDeduction: 2_500_000,
      taxBase: 19_997_500_000,
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2003-03-27"),
      triggerDate: new Date("2026-05-01"),
    });
    // raw = 3,000,000,000 × 40% = 1,200,000,000 > 2억 → capping
    expect(r.cappedByAnnualLimit).toBe(true);
    expect(r.reductionAmount).toBe(200_000_000);
  });
});

describe("G77-3-9: 상속 토지 = 피상속인 취득일 (caller 주입)", () => {
  it("피상속인 취득일(지정 前)을 acquisitionDate로 주입 → 40%", () => {
    // §77의3③: 상속 토지는 피상속인 취득일 기준. caller가 acquisitionDate에 주입.
    const r = calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2005-06-01"),
      acquisitionDate: new Date("2001-02-10"), // 피상속인 취득일 (지정 前)
      triggerDate: new Date("2026-05-01"),
    });
    expect(r.reductionRate).toBe(0.4);
  });
});

describe("G77-3-10: 감면 묶음의 호가 따로 있는 자산 × 장기거주주택 초과분(「소득세법」 §103① 단서)", () => {
  type Slice = NonNullable<Parameters<typeof calculateGbDesignatedLandReduction>[0]["parcelSlices"]>["slices"][number];
  const run = (calculatedTax: number, transferIncome: number, basicDeduction: number, slice: Omit<Slice, "rate">) =>
    calculateGbDesignatedLandReduction({
      ...base,
      branch: "in_zone",
      designationDate: new Date("2015-01-01"),
      acquisitionDate: new Date("2012-02-01"),
      triggerDate: new Date("2027-08-15"),
      transferDate: new Date("2027-09-15"),
      calculatedTax,
      transferIncome,
      basicDeduction,
      taxBase: transferIncome - basicDeduction,
      parcelSlices: { slices: [{ rate: 0.4, ...slice }], excludedName: "감면 없는 쪽" },
    });
  /** 토지(감면 없음 · 60%) + 건물(40% · 누진). 초과분은 건물 소득에서만, 일반분 250만원은 토지에서 빠졌다 */
  const building = (income: number, excess: number, clauseTax: number): Omit<Slice, "rate"> => ({
    name: "건물분", keys: ["building"], income, clauseBasis: { calculatedTax: clauseTax, taxBase: income - excess, basicDeduction: 0, hasLongResidenceExcess: true },
  });
  it("초과분이 감면 묶음의 소득을 다 지우면 그 호의 산출세액이 0이라 감면세액도 0이다 — 토지 세액으로 감면하지 않는다", () => {
    const r = run(186_900_000, 314_000_000 + 15_485_319, 2_500_000 + 15_485_319, building(15_485_319, 15_485_319, 0));
    expect([r.taxableIncome, r.reducibleIncome, r.reductionAmount]).toEqual([0, 0, 0]);
  });
  it("소득이 남으면 그 호의 산출세액 × 40%다 — 과세표준에서만 빠진 초과분으로 비율이 커지지 않는다", () => {
    // 46,666,667 − 22,500,000 = 24,166,667 × 15% − 1,260,000 = 2,365,000. 감면 2,365,000 × 9,666,666(24,166,667 × 40%) ÷ 24,166,667
    const r = run(270_865_000, 450_000_000 + 46_666_667, 25_000_000, building(46_666_667, 22_500_000, 2_365_000));
    expect([r.taxableIncome, r.reducibleIncome, r.reductionAmount]).toEqual([24_166_667, 9_666_666, 945_999]);
    expect(r.partWise?.basicDeductionOnExcluded).toBe(2_500_000);
  });
  it("감면 묶음이 두 호에 걸치면 호마다 같은 규칙이다 — 초과분은 과세표준에 맞는 만큼만 C로 본다", () => {
    // 토지(40%) = 주택 부수토지 16,969,697 + 배율 초과분 163,333,334. 건물(감면 없음) 9,090,909는 일반분 2,500,000 + 초과분 6,590,909로 다 빠지고, 남은 초과분 15,909,091은 부수토지에서 빠졌다
    // 누진 호 1,060,606 × 6% = 63,636 × 40% → 25,454 · 비사업용 호 163,333,334 × 38% − 19,940,000 + 10%p 16,333,333 = 58,459,999 × 40% → 23,383,999
    const r = run(58_523_635, 189_393_940, 25_000_000, {
      name: "토지분", keys: ["land", "non_business_land"], income: 180_303_031,
      clauseBasis: {
        calculatedTax: 58_523_635, taxBase: 164_393_940, basicDeduction: 0, hasLongResidenceExcess: true,
        clauses: [{ calculatedTax: 63_636, taxBase: 1_060_606, basicDeduction: 0, income: 16_969_697, hasLongResidenceExcess: true }, { calculatedTax: 58_459_999, taxBase: 163_333_334, basicDeduction: 0, income: 163_333_334 }],
      },
    });
    expect(r.partWise?.clauseReductions?.map((c) => c.amount)).toEqual([25_454, 23_383_999]);
    expect(r.reductionAmount).toBe(23_409_453);
  });
});
