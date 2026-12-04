/**
 * 상증령 §38⑨ — 불법행위·분실·도난으로 직접 공익목적사업에 사용할 수 없게 된 금액의 차감
 *
 * 「…출연받은 재산ㆍ운용소득ㆍ출연받은 재산의 매각대금 … 중 일부가 … 사용할 수 없거나 … 경우에는
 *  해당 금액을 출연받은 재산등의 가액에서 뺀 금액을 기준으로 한다」 (§48②5호·7호 → §78⑨1~3호)
 * 부칙(대통령령 제18177호) §7: 2004.1.1. 이후 결정·경정분부터 — 지금 하는 계산에는 시점 분기가 없다.
 */
import { describe, it, expect } from "vitest";
import { calcPublicInterestPenalty } from "@/lib/tax-engine/deductions/public-interest-penalty";
import type { PublicInterestPenaltyInput } from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

const year = (incomeYearStart: string, excludedAmount?: number) => ({
  incomeYearStart,
  income: 100_000_000,
  usedAmount: 50_000_000,
  excludedAmount,
});

const operating = (excludedAmount?: number) =>
  calcPublicInterestPenalty({
    operatingIncome: { ...year("2023-01-01", excludedAmount), fiveYearAverage: { applies: false } },
  });

const sale = (excluded?: { within1y: number; within2y: number }) =>
  calcPublicInterestPenalty({
    saleProceeds: { proceeds: 1_000_000_000, usedWithin1y: 100_000_000, usedWithin2y: 400_000_000, excluded },
  });

type Mandatory = NonNullable<PublicInterestPenaltyInput["mandatoryDistribution"]>;
const mandatory = (over: Partial<Mandatory> = {}) =>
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

describe("§38⑨ — 1호 운용소득", () => {
  it("운용소득에서 뺀 금액에 비율을 곱한다 — (1억 − 2,000만) × 80%", () => {
    const op = operating(20_000_000).operatingIncome!;
    expect(op.income).toBe(100_000_000);
    expect(op.excluded).toBe(20_000_000);
    expect(op.threshold).toBe(64_000_000);
    expect(op.penalty).toBe(1_400_000);
    expect(op.carryForward).toBe(12_600_000);
  });

  it("5년 평균은 감소한 그 사업연도의 운용소득에서만 뺀다", () => {
    const r = calcPublicInterestPenalty({
      operatingIncome: {
        ...year("2026-01-01"),
        fiveYearAverage: {
          applies: true,
          priorYears: [year("2022-01-01", 50_000_000), year("2023-01-01"), year("2024-01-01"), year("2025-01-01")],
        },
      },
    });
    expect(r.operatingIncome?.fiveYear?.thresholdTotal).toBe(360_000_000);
    expect(r.operatingIncome?.shortfall).toBe(22_000_000);
    expect(r.totalPenalty).toBe(2_200_000);
  });

  it("운용소득보다 큰 차감액은 막는다 — 결손(0)에는 뺄 것이 없다", () => {
    expect(() => operating(100_000_001)).toThrow(/§38⑨/);
    expect(() =>
      calcPublicInterestPenalty({
        operatingIncome: { ...year("2023-01-01", 1), income: -5, fiveYearAverage: { applies: false } },
      }),
    ).toThrow(/§38⑨/);
  });
});

describe("§38⑨ — 2호 매각대금", () => {
  it("1년·2년 기준에서 각각의 차감액을 뺀다 — 1년 뒤에 발생한 2억은 2년 기준에만", () => {
    const sp = sale({ within1y: 0, within2y: 200_000_000 }).saleProceeds!;
    expect([sp.threshold1y, sp.threshold2y]).toEqual([300_000_000, 480_000_000]);
    expect(sp.penalty).toBe(28_000_000);
  });

  it("두 기준에 모두 해당하면 둘 다에서 뺀다", () => {
    const sp = sale({ within1y: 200_000_000, within2y: 200_000_000 }).saleProceeds!;
    expect([sp.threshold1y, sp.threshold2y]).toEqual([240_000_000, 480_000_000]);
    expect(sp.penalty).toBe(22_000_000);
  });

  it("2년(누계) 차감액이 1년 차감액보다 작거나 매각대금을 넘으면 막는다", () => {
    expect(() => sale({ within1y: 2, within2y: 1 })).toThrow(/누계/);
    expect(() => sale({ within1y: 0, within2y: 1_000_000_001 })).toThrow(/§38⑨/);
  });
});

describe("§38⑨ — 3호 의무지출", () => {
  it("출연받은 재산의 가액에서 뺀 뒤 1% — (100억 − 20억) × 1%", () => {
    const md = mandatory({ excludedAmount: 2_000_000_000 }).mandatoryDistribution!;
    expect(md.excluded).toBe(2_000_000_000);
    expect(md.threshold).toBe(80_000_000);
    expect(md.penalty).toBe(4_000_000);
  });

  it("가액 전부를 빼면 기준금액이 0이고, 가액을 넘으면 막는다", () => {
    expect(mandatory({ excludedAmount: 10_000_000_000 }).totalPenalty).toBe(0);
    expect(() => mandatory({ excludedAmount: 10_000_000_001 })).toThrow(/§38⑨/);
  });
});

describe("§38⑨ — 산출 근거와 안내", () => {
  it("차감 단계가 조문과 함께 남고, 요건을 판정하지 않는다고 알린다", () => {
    const r = mandatory({ excludedAmount: 2_000_000_000 });
    const step = r.steps.find((s) => s.label.includes("§38⑨"));
    expect(step?.legalBasis).toBe("상증령 §38⑨");
    expect(step?.amount).toBe(8_000_000_000);
    expect(r.warnings.filter((w) => w.includes("판정하지 않습니다"))).toHaveLength(1);
  });

  it("차감이 없으면 단계가 없고, 가산세가 있을 때 §38⑨를 안내한다", () => {
    for (const r of [operating(), sale(), mandatory()]) {
      expect(r.steps.some((s) => s.label.includes("§38⑨"))).toBe(false);
      expect(r.warnings.some((w) => w.includes("§38⑨"))).toBe(true);
      expect(r.warnings.some((w) => w.includes("반영하지 않았습니다"))).toBe(false);
    }
    expect(mandatory({ usedAmount: 100_000_000 }).warnings.some((w) => w.includes("§38⑨"))).toBe(false);
  });
});
