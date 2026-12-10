/**
 * 무체재산권 연도별 확정 수입 — 상증령 §59⑤ 전단 · 상증규 §19②③ (집행기준 64-59-4 (2) 「미래의 수입금액이 확정된 경우」)
 * fixed_yearly: 인덱스 i = 평가기준일부터 (i+1)번째 1년간(n=i+1). 길이 = 잔존연수 N 정확히.
 *
 * 손계산 (각 항 floor(income / 1.1ⁿ)):
 *   [10M,20M,30M] → 9,090,909 + 16,528,925 + 22,539,444 = 48,159,278
 *   [30M,20M,10M] → 27,272,727 + 16,528,925 + 7,513,148 = 51,314,800
 *   [10M,0,10M]   → 9,090,909 + 0 + 7,513,148            = 16,604,057
 */
import { describe, it, expect } from "vitest";
import {
  evaluateIntangibleIp,
  intangibleYearlyIncomesIssue,
} from "@/lib/tax-engine/property-valuation-special-rights";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const yearly = (incomes: (number | null)[], years: number, p: Partial<EstateItem> = {}): EstateItem => ({
  id: "ip-y",
  category: "intangible_ip",
  name: "특허권",
  intangibleIpType: "patent",
  intangibleIncomeMode: "fixed_yearly",
  intangibleYearlyIncomes: incomes,
  intangibleRemainingYears: years,
  ...p,
});

describe("fixed_yearly 회귀 — 균등 배열은 기존 fixed 결과와 정확히 일치", () => {
  it("IPY-R1 15M × 13년 → 106,550,336 (IP-1 교재 anchor)", () => {
    expect(evaluateIntangibleIp(yearly(Array(13).fill(15_000_000), 13)).valuatedAmount).toBe(106_550_336);
  });
  it("IPY-R2 15M × 20년 → 127,703,445 (IP-2 20년 한도)", () => {
    expect(evaluateIntangibleIp(yearly(Array(20).fill(15_000_000), 20)).valuatedAmount).toBe(127_703_445);
  });
});

describe("fixed_yearly — 연도별 상이 수입 (손계산 anchor)", () => {
  it("IPY-A [10M,20M,30M] → 48,159,278", () => {
    expect(evaluateIntangibleIp(yearly([10_000_000, 20_000_000, 30_000_000], 3)).valuatedAmount).toBe(48_159_278);
  });
  it("IPY-A′ 순서 뒤집기 [30M,20M,10M] → 51,314,800 (인덱스 방향 검증)", () => {
    expect(evaluateIntangibleIp(yearly([30_000_000, 20_000_000, 10_000_000], 3)).valuatedAmount).toBe(51_314_800);
  });
  it("IPY-C 중간 0원 연도 [10M,0,10M] → 16,604,057", () => {
    expect(evaluateIntangibleIp(yearly([10_000_000, 0, 10_000_000], 3)).valuatedAmount).toBe(16_604_057);
  });
});

describe("fixed_yearly — §64 1호 취득가액 MAX", () => {
  it("IPY-M1 환산액 < 취득가액 → 취득가액 채택", () => {
    const r = evaluateIntangibleIp(
      yearly([10_000_000, 20_000_000, 30_000_000], 3, { intangibleAcquisitionCost: 60_000_000 }),
    );
    expect(r.valuatedAmount).toBe(60_000_000);
    expect(r.method).toBe("acquisition_cost");
  });
  it("IPY-M2 환산액 > 취득가액 → 환산액 채택", () => {
    const r = evaluateIntangibleIp(
      yearly([10_000_000, 20_000_000, 30_000_000], 3, { intangibleAcquisitionCost: 10_000_000 }),
    );
    expect(r.valuatedAmount).toBe(48_159_278);
    expect(r.method).toBe("standard_price");
  });
});

describe("fixed_yearly — 입력 위반은 엔진도 던진다 (자동 보정 금지)", () => {
  it("IPY-E1 길이 < N", () => {
    expect(() => evaluateIntangibleIp(yearly([1_000_000, 2_000_000], 5))).toThrow(/3년차/);
  });
  it("IPY-E2 길이 > N", () => {
    expect(() => evaluateIntangibleIp(yearly([1, 2, 3, 4], 3))).toThrow(/4년차 이후/);
  });
  it("IPY-E3 중간 null", () => {
    expect(() => evaluateIntangibleIp(yearly([1_000_000, null, 3_000_000], 3))).toThrow(/2년차/);
  });
  it("IPY-E4 전부 0원", () => {
    expect(() => evaluateIntangibleIp(yearly([0, 0, 0], 3))).toThrow(/모두 0원/);
  });
  it("IPY-E5 소수·음수", () => {
    expect(() => evaluateIntangibleIp(yearly([1.5], 1))).toThrow(/정수/);
    expect(() => evaluateIntangibleIp(yearly([-1], 1))).toThrow(/정수/);
  });
  it("IPY-E6 배열 없음", () => {
    expect(() => evaluateIntangibleIp(yearly([], 3, { intangibleYearlyIncomes: undefined }))).toThrow(/1년차/);
  });
});

describe("fixed_yearly — 잔존연수 0 (만료)", () => {
  it("IPY-Z 빈 배열 → 평가액 0 + 만료 경고", () => {
    const r = evaluateIntangibleIp(yearly([], 0));
    expect(r.valuatedAmount).toBe(0);
    expect(r.warnings.some((w) => w.includes("만료"))).toBe(true);
    expect(r.intangibleSchedule?.rows).toEqual([]);
  });
  it("IPY-Z2 잔존 0인데 값이 있으면 차단", () => {
    expect(() => evaluateIntangibleIp(yearly([1_000_000], 0))).toThrow(/0년/);
  });
});

describe("intangibleYearlyIncomesIssue — 코어 판정", () => {
  it("통과: 정상·중간 0원·N=0 빈 배열", () => {
    expect(intangibleYearlyIncomesIssue([1, 2, 3], 3)).toBeNull();
    expect(intangibleYearlyIncomesIssue([1, 0, 3], 3)).toBeNull();
    expect(intangibleYearlyIncomesIssue([], 0)).toBeNull();
    expect(intangibleYearlyIncomesIssue(undefined, 0)).toBeNull();
  });
  it("차단: 빈 칸 순서대로 첫 위반 연차를 지목", () => {
    expect(intangibleYearlyIncomesIssue([1, null, null], 3)).toBe("2년차 수입금액을 입력하세요.");
    expect(intangibleYearlyIncomesIssue([null], 3)).toBe("1년차 수입금액을 입력하세요.");
  });
});

describe("intangibleSchedule echo — 표시용 연도별 현가", () => {
  it("IPY-S 자기일관: Σ현가 = 환산액, 행 수입 = 입력, 할인계수 정확 소수", () => {
    const r = evaluateIntangibleIp(yearly([10_000_000, 20_000_000, 30_000_000], 3));
    const s = r.intangibleSchedule!;
    expect(s.mode).toBe("fixed_yearly");
    expect(s.years).toBe(3);
    expect(s.rows.map((x) => x.income)).toEqual([10_000_000, 20_000_000, 30_000_000]);
    expect(s.rows.map((x) => x.presentValue)).toEqual([9_090_909, 16_528_925, 22_539_444]);
    expect(s.rows.map((x) => x.discountFactor)).toEqual(["1.1", "1.21", "1.331"]);
    expect(s.presentValueTotal).toBe(48_159_278);
    expect(s.incomeTotal).toBe(60_000_000);
    expect(s.rows.reduce((a, x) => a + x.presentValue, 0)).toBe(s.presentValueTotal);
  });
  it("IPY-S2 기존 fixed 경로도 echo 채움 (IP-1 값 동일)", () => {
    const r = evaluateIntangibleIp({
      id: "ip-f",
      category: "intangible_ip",
      name: "특허권",
      intangibleIpType: "patent",
      intangibleIncomeMode: "fixed",
      intangibleAnnualIncome: 15_000_000,
      intangibleRemainingYears: 13,
    });
    expect(r.valuatedAmount).toBe(106_550_336);
    expect(r.intangibleSchedule?.presentValueTotal).toBe(106_550_336);
    expect(r.intangibleSchedule?.rows).toHaveLength(13);
    expect(r.intangibleSchedule?.rows[12].discountFactor).toBe("3.4522712143931");
  });
  it("IPY-S3 JSON 왕복 후에도 보존 (Map/Set 없음)", () => {
    const r = evaluateIntangibleIp(yearly([10_000_000, 20_000_000, 30_000_000], 3));
    expect(JSON.parse(JSON.stringify(r)).intangibleSchedule).toEqual(r.intangibleSchedule);
  });
});
