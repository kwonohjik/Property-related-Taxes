/**
 * §78⑨1호 운용소득 — 사용기준비율 시점(70%·80%) · 5년 평균 · 이월액
 *
 * 근거: 상증령 §38⑤⑥ · 대통령령 제31446호 부칙 §1 단서·§4② · 제16660호 부칙 §3② ·
 * 서면-2022-법인-3223 · 상증칙 별지 제25호의4서식 작성방법 2아·자.
 * 계획: docs/02-design/features/public-interest-penalty-operating-income.plan.md
 */
import { describe, it, expect } from "vitest";
import { calcPublicInterestPenalty } from "@/lib/tax-engine/deductions/public-interest-penalty";
import type {
  OperatingIncomeYear,
  PublicInterestPenaltyInput,
} from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

const M = 1_000_000;
const E = 100 * M;
type Row = [string, number, number];
const year = ([incomeYearStart, income, usedAmount]: Row): OperatingIncomeYear => ({ incomeYearStart, income, usedAmount });
const years = (from: number, income: number[], used: number[]): Row[] =>
  income.map((v, k) => [`${from + k}-01-01`, v, used[k]]);

const single = (row: Row) =>
  calcPublicInterestPenalty({ operatingIncome: { ...year(row), fiveYearAverage: { applies: false } } }).operatingIncome!;

/** rows: 오래된 → 당해 (5개) */
const fiveInput = (rows: Row[]): NonNullable<PublicInterestPenaltyInput["operatingIncome"]> => {
  const [a, b, c, d, cur] = rows.map(year);
  return { ...cur, fiveYearAverage: { applies: true, priorYears: [a, b, c, d] } };
};
const five = (rows: Row[]) => calcPublicInterestPenalty({ operatingIncome: fiveInput(rows) }).operatingIncome!;

const amounts = (r: { shortfall: number; penalty: number; carryForward: number }) => [r.shortfall, r.penalty, r.carryForward];

const TEXTBOOK_NA = years(2013, [100, 120, 100, 50, 80].map((v) => v * M), [80, 85, 70, 40, 20].map((v) => v * M));
const TEXTBOOK_2 = years(2014, [120 * M, 100 * M, 50 * M, 80 * M, 93_600_000], [85, 70, 40, 20, 30].map((v) => v * M));
const FIVE_E = (from: number, used: number[]) => years(from, Array(5).fill(E), used);

describe("교재 사례", () => {
  it("A1 ㉮ 운용소득 10억·사용 4억 (70%) → 3억 / 3천만 / 2.7억", () => {
    const r = single(["2020-01-01", 10 * E, 4 * E]);
    expect(r.threshold).toBe(7 * E);
    expect(amounts(r)).toEqual([3 * E, 30 * M, 270 * M]);
  });

  it("A2 ㉯ 당해 미달 36백만보다 5년 평균 4백만이 작다 → 0.4백만 / 이월 3.6백만", () => {
    const r = five(TEXTBOOK_NA);
    expect(r.currentShortfall).toBe(36 * M);
    expect(r.fiveYear).toMatchObject({ thresholdTotal: 315 * M, usedTotal: 295 * M, averageShortfall: 4 * M });
    expect(r.basis).toBe("fiveYearAverage");
    expect(amounts(r)).toEqual([4 * M, 400_000, 3_600_000]);
  });

  it("A3 ② 다음 해 — 이월 3.6백만을 더한 93.6백만", () => {
    const r = five(TEXTBOOK_2);
    expect(r.currentShortfall).toBe(35_520_000);
    expect(amounts(r)).toEqual([13_104_000, 1_310_400, 11_793_600]);
  });

  it("A4 그다음 해 사용기준액 — 교재 60.96백만은 이월액을 11.8로 반올림한 값", () => {
    const r = five(years(2015, [100 * M, 50 * M, 80 * M, 93_600_000, 111_793_600], [70, 40, 20, 30, 0].map((v) => v * M)));
    expect(r.threshold).toBe(78_255_520);
    expect(Math.floor(r.fiveYear!.thresholdTotal / 5)).toBe(60_955_104);
  });

  it("A5 개정연혁 사례 — 10억·사용 4.5억 → 2.5억 / 2,500만 / 2.25억", () => {
    expect(amounts(single(["2001-01-01", 10 * E, 450 * M]))).toEqual([250 * M, 25 * M, 225 * M]);
  });
});

describe("사용기준비율 — 2022.1.1. 이후 개시 사업연도부터 80%", () => {
  it("B1 2021-12-31 개시 70% · 2022-01-01 개시 80%", () => {
    const before = single(["2021-12-31", 10 * E, 7 * E]);
    const after = single(["2022-01-01", 10 * E, 7 * E]);
    expect([before.usePercent, before.shortfall]).toEqual([70, 0]);
    expect(after.usePercent).toBe(80);
    expect(amounts(after)).toEqual([E, 10 * M, 90 * M]);
  });

  it("B2 5년 평균은 연도마다 그해의 비율 (일괄 80%면 14백만 · 일괄 70%면 4백만)", () => {
    const r = five(FIVE_E(2019, [70, 70, 70, 70, 50].map((v) => v * M)));
    expect(r.fiveYear!.rows.map((x) => x.usePercent)).toEqual([70, 70, 70, 80, 80]);
    expect(amounts(r)).toEqual([8 * M, 800_000, 7_200_000]);
  });
});

describe("당해와 5년 평균이 모두 미달일 때만 위반, 작은 금액", () => {
  it("C1 당해가 평균보다 작으면 당해", () => {
    const r = five(FIVE_E(2019, [0, 0, 0, 0, 70 * M]));
    expect(r.fiveYear!.averageShortfall).toBe(60 * M);
    expect(r.basis).toBe("current");
    expect(amounts(r)).toEqual([10 * M, M, 9 * M]);
  });

  it("C2 5년 평균 충족 → 위반 아님", () => {
    const r = five(FIVE_E(2016, [90 * M, 90 * M, 90 * M, 90 * M, 40 * M]));
    expect(r.currentShortfall).toBe(30 * M);
    expect(r.basis).toBe("none");
    expect(amounts(r)).toEqual([0, 0, 0]);
  });

  it("C3 당해 충족 → 평균이 미달이어도 위반 아님", () => {
    const r = five(FIVE_E(2016, [0, 0, 0, 0, 70 * M]));
    expect([r.fiveYear!.averageShortfall, r.basis, r.shortfall]).toEqual([56 * M, "none", 0]);
  });

  it("C4 당해 결손 → 위반 아님 (사전-2019-법령해석재산-0157)", () => {
    const r = five(years(2016, [E, E, E, E, -50 * M], [0, 0, 0, 0, 0]));
    expect([r.threshold, r.shortfall]).toEqual([0, 0]);
  });

  it("C5 직전 결손연도는 0 — 음수를 통산하지 않는다 (재산세과-273)", () => {
    const r = five(years(2016, [-E, E, E, E, E], [0, 70 * M, 70 * M, 70 * M, 20 * M]));
    expect(amounts(r)).toEqual([10 * M, M, 9 * M]);
  });
});

describe("원 미만 — (5년 기준액 합계 − 사용실적 합계) ÷ 5 를 1회 절사", () => {
  const zero: Row[] = [["2016-01-01", 0, 0], ["2017-01-01", 0, 0], ["2018-01-01", 0, 0], ["2019-01-01", 0, 0]];
  it("R1", () => {
    expect(amounts(five([...zero, ["2020-01-01", 150 * M, 4]]))).toEqual([20_999_999, 2_099_999, 18_900_000]);
  });
  it("R2 차이 4원 → 0", () => {
    expect(five([...zero, ["2020-01-01", 10, 3]]).shortfall).toBe(0);
  });
});

describe("산출 근거", () => {
  it("1호 단계마다 조문 상수가 붙는다", () => {
    const r = calcPublicInterestPenalty({ operatingIncome: fiveInput(TEXTBOOK_NA) });
    expect(r.steps.slice(0, 5).map((x) => x.legalBasis)).toEqual(["상증령 §38⑤", "상증령 §38⑤", "상증령 §38⑥", "상증법 §78⑨", "상증령 §38⑤"]);
  });
});

describe("1호·3호 택일", () => {
  const MANDATORY = { fiscalYearStart: "2024-01-01", fiscalYearEnd: "2024-12-31", assetBase: 10_000_000_000, exceedsTenPercentHolding: false, isClauseGaCorp: false, usedAmount: 40 * M };

  it("T1 3호가 채택돼도 이월액은 1호 10%를 뺀 값 + 확인 안내", () => {
    const r = calcPublicInterestPenalty({
      operatingIncome: { incomeYearStart: "2023-01-01", income: E, usedAmount: 60 * M, fiveYearAverage: { applies: false } },
      mandatoryDistribution: MANDATORY,
    });
    expect(r.clause1And3Applied).toBe("clause3");
    expect(r.operatingIncome!.carryForward).toBe(18 * M);
    expect(r.warnings.some((w) => w.includes("택일") && w.includes("이월"))).toBe(true);
  });

  it("T2 5년 평균이 택일 결과를 뒤집는다", () => {
    const rows = years(2013, [100, 120, 100, 50, 80].map((v) => v * 10 * M), [80, 85, 70, 40, 20].map((v) => v * 10 * M));
    const avg = calcPublicInterestPenalty({ operatingIncome: fiveInput(rows), mandatoryDistribution: MANDATORY });
    expect([avg.operatingIncome!.penalty, avg.clause1And3Applied]).toEqual([4 * M, "clause3"]);
    const plain = calcPublicInterestPenalty({
      operatingIncome: { ...year(rows[4]), fiveYearAverage: { applies: false } },
      mandatoryDistribution: MANDATORY,
    });
    expect([plain.operatingIncome!.penalty, plain.clause1And3Applied]).toEqual([36 * M, "clause1"]);
  });
});

describe("E1 입력 오류는 계산하지 않는다", () => {
  const bad: [string, () => unknown][] = [
    ["날짜 없음", () => single(["", E, 0])],
    ["존재하지 않는 날짜", () => single(["2023-02-30", E, 0])],
    ["2001-01-01 전", () => single(["2000-12-31", E, 0])],
    ["5년 평균 당해가 2007-01-01 전", () => five(FIVE_E(2002, [0, 0, 0, 0, 0]))],
    ["개시일 순서 역전", () => five([...FIVE_E(2016, [0, 0, 0, 0, 0])].reverse())],
    [
      "직전 연도가 4개가 아님",
      () => {
        const [, b, c, d, cur] = FIVE_E(2016, [0, 0, 0, 0, 0]).map(year);
        return calcPublicInterestPenalty({ operatingIncome: { ...cur, fiveYearAverage: { applies: true, priorYears: [b, c, d] } } });
      },
    ],
  ];
  it.each(bad)("%s", (_label, run) => {
    expect(run).toThrow();
  });
});
