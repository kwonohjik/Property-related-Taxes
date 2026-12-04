/**
 * §78⑨3호(의무지출) — 직접 공익목적사업 사용실적의 5년 평균 (상증령 §38⑲, 2024.2.29. 신설)
 *
 * - 평균하는 것은 **사용실적뿐**이다. 기준금액은 해당 사업연도 값이다.
 * - 상증칙 별지 제31호서식 부표4 작성방법 2.라: 개시 후 5년이 지난 경우 「해당 사업연도 사용액」과
 *   「해당 + 직전 4개 사업연도의 평균금액」 중 **큰 금액**을 사용실적으로 적는다.
 * - 대통령령 제34267호 부칙 §3: 2024.1.1. 이후 개시하는 사업연도의 사용실적 계산부터.
 */
import { describe, it, expect } from "vitest";
import { calcPublicInterestPenalty } from "@/lib/tax-engine/deductions/public-interest-penalty";
import type { PublicInterestPenaltyInput } from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

type Mandatory = NonNullable<PublicInterestPenaltyInput["mandatoryDistribution"]>;

/** 100억 × 1% = 1억 기준 */
const run = (over: Partial<Mandatory> = {}) =>
  calcPublicInterestPenalty({
    mandatoryDistribution: {
      fiscalYearStart: "2024-01-01",
      fiscalYearEnd: "2024-12-31",
      assetBase: 10_000_000_000,
      exceedsTenPercentHolding: false,
      isClauseGaCorp: false,
      usedAmount: 40_000_000,
      ...over,
    },
  });

const fourOf = (v: number) => [v, v, v, v];

describe("3호 사용실적 5년 평균", () => {
  it("평균이 크면 평균을 사용실적으로 — (4천만 + 6천만×4) ÷ 5 = 5,600만", () => {
    const md = run({ priorUsedForAverage: fourOf(60_000_000) }).mandatoryDistribution!;
    expect(md.threshold).toBe(100_000_000);
    expect(md.fiveYear).toEqual({ currentUsed: 40_000_000, priorUsed: fourOf(60_000_000), average: 56_000_000 });
    expect(md.used).toBe(56_000_000);
    expect(md.shortfall).toBe(44_000_000);
    expect(md.penalty).toBe(4_400_000);
  });

  it("평균이 기준금액 이상이면 가산세가 없다", () => {
    const r = run({ priorUsedForAverage: fourOf(150_000_000) });
    expect(r.mandatoryDistribution?.penalty).toBe(0);
    expect(r.totalPenalty).toBe(0);
  });

  it("해당 사업연도 사용액이 크면 그 금액 — 평균을 골라도 불어나지 않는다", () => {
    const md = run({ usedAmount: 90_000_000, priorUsedForAverage: fourOf(0) }).mandatoryDistribution!;
    expect(md.fiveYear?.average).toBe(18_000_000);
    expect(md.used).toBe(90_000_000);
    expect(md.penalty).toBe(1_000_000);
  });

  it("평균은 원 미만을 버린다", () => {
    const md = run({ priorUsedForAverage: [60_000_003, 60_000_000, 60_000_000, 60_000_000] }).mandatoryDistribution!;
    expect(md.fiveYear?.average).toBe(56_000_000);
  });

  it("가목 200%는 평균 적용 뒤의 미달액에 곱한다", () => {
    const md = run({ isClauseGaCorp: true, priorUsedForAverage: fourOf(60_000_000) }).mandatoryDistribution!;
    expect(md.penalty).toBe(88_000_000);
  });

  it("산출 근거에 5년 평균 단계와 조문이 남는다", () => {
    const step = run({ priorUsedForAverage: fourOf(60_000_000) }).steps.find((s) => s.label.includes("5년 평균"));
    expect(step?.legalBasis).toBe("상증령 §38⑲");
    expect(step?.amount).toBe(56_000_000);
  });

  it("평균을 고르지 않으면 종전 결과 그대로", () => {
    const md = run().mandatoryDistribution!;
    expect(md.fiveYear).toBeUndefined();
    expect(md.penalty).toBe(6_000_000);
  });

  it("2024.1.1. 전에 개시한 사업연도에는 적용하지 않는다 (2024년에 끝나도)", () => {
    expect(() =>
      run({ fiscalYearStart: "2023-07-01", fiscalYearEnd: "2024-06-30", priorUsedForAverage: fourOf(60_000_000) }),
    ).toThrow(/2024\.1\.1\. 이후 개시/);
  });

  it("직전 4개 사업연도가 다 있어야 한다", () => {
    expect(() => run({ priorUsedForAverage: [1, 2, 3] })).toThrow(/4개/);
  });
});
