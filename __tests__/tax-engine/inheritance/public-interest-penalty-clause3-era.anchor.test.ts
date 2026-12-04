/**
 * §78⑨3호(의무지출) — 가산세율 200%의 적용 시점
 *
 * 200%(§48②7호 가목)는 법률 제19932호(2023.12.31.) 개정분이다. 같은 법 부칙 §4: 시행(2024.1.1.) 전에
 * 가산세 부과사유가 발생한 경우에는 §48②7호·§78⑨의 개정규정에도 불구하고 **종전의 규정**(10%)에 따른다.
 * 종전 §48②7호(2023.1.1. 시행본 MST 247439)는 가목·나목 구분 없이 1%(3%)였다.
 */
import { describe, it, expect } from "vitest";
import { calcPublicInterestPenalty } from "@/lib/tax-engine/deductions/public-interest-penalty";
import type { PublicInterestPenaltyInput } from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

type Mandatory = NonNullable<PublicInterestPenaltyInput["mandatoryDistribution"]>;

/** 100억 × 1% = 1억 기준, 사용 4천만 → 미달 6천만 */
const run = (fiscalYearStart: string, fiscalYearEnd: string, over: Partial<Mandatory> = {}) =>
  calcPublicInterestPenalty({
    mandatoryDistribution: {
      fiscalYearStart,
      fiscalYearEnd,
      assetBase: 10_000_000_000,
      exceedsTenPercentHolding: false,
      isClauseGaCorp: true,
      usedAmount: 40_000_000,
      ...over,
    },
  });

describe("3호 가산세율 — 부과사유 발생(사업연도 종료일) 시점", () => {
  it("2023 사업연도(2023.12.31. 종료)는 가목이어도 10% + 안내", () => {
    const r = run("2023-01-01", "2023-12-31");
    expect(r.mandatoryDistribution?.penaltyRatePercent).toBe(10);
    expect(r.mandatoryDistribution?.penalty).toBe(6_000_000);
    expect(r.warnings.some((w) => w.includes("종전 규정"))).toBe(true);
  });

  it("2024 사업연도의 가목은 200%", () => {
    const r = run("2024-01-01", "2024-12-31");
    expect(r.mandatoryDistribution?.penalty).toBe(120_000_000);
    expect(r.warnings.some((w) => w.includes("종전 규정"))).toBe(false);
  });

  it("2023년에 개시해 2024년에 끝나면 200% + 확인 안내", () => {
    const r = run("2023-04-01", "2024-03-31");
    expect(r.mandatoryDistribution?.penaltyRatePercent).toBe(200);
    expect(r.warnings.some((w) => w.includes("확인하지 못했습니다"))).toBe(true);
  });

  it("나목은 시점과 무관하게 10%이고 시점 안내가 붙지 않는다", () => {
    for (const [start, end] of [["2023-01-01", "2023-12-31"], ["2023-04-01", "2024-03-31"], ["2024-01-01", "2024-12-31"]]) {
      const r = run(start, end, { isClauseGaCorp: false });
      expect(r.mandatoryDistribution?.penalty).toBe(6_000_000);
      expect(r.warnings.some((w) => w.includes("종전 규정") || w.includes("확인하지 못했습니다"))).toBe(false);
    }
  });

  it("3% 기준(10% 초과 보유)은 종전 규정에도 있다", () => {
    expect(run("2022-01-01", "2022-12-31", { exceedsTenPercentHolding: true }).mandatoryDistribution?.threshold).toBe(300_000_000);
  });

  it("2023 사업연도는 1호가 3호보다 커질 수 있다 — 택일이 뒤집힌다", () => {
    const operatingIncome = { incomeYearStart: "2022-01-01", income: 1_000_000_000, usedAmount: 600_000_000, fiveYearAverage: { applies: false } as const }; // 1호 2천만
    const mandatory = (start: string, end: string) =>
      calcPublicInterestPenalty({
        operatingIncome,
        mandatoryDistribution: { fiscalYearStart: start, fiscalYearEnd: end, assetBase: 10_000_000_000, exceedsTenPercentHolding: false, isClauseGaCorp: true, usedAmount: 40_000_000 },
      });
    expect(mandatory("2023-01-01", "2023-12-31").clause1And3Applied).toBe("clause1");
    expect(mandatory("2024-01-01", "2024-12-31").clause1And3Applied).toBe("clause3");
  });
});

describe("3호 입력 오류는 계산하지 않는다", () => {
  it("2021.1.1. 개시는 계산, 그 전 개시는 거부", () => {
    expect(run("2021-01-01", "2021-12-31").mandatoryDistribution?.penaltyRatePercent).toBe(10);
    expect(() => run("2020-12-31", "2021-12-30")).toThrow(/2021\.1\.1\./);
  });
  it.each([
    ["", "2024-12-31"],
    ["2024-01-01", ""],
    ["2024-01-01", "2024-02-30"],
    ["2024-01-01", "2024-01-01"],
    ["2024-06-01", "2024-05-31"],
  ])("개시 %s · 종료 %s", (start, end) => {
    expect(() => run(start, end)).toThrow();
  });
});
