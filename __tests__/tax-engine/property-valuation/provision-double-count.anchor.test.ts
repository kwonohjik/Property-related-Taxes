/**
 * ⑮·⑰ 충당금 이중 계상 anchor — docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.1 P-1~P-4 · §3.1
 *
 * 상증칙 §17의2 4호 단서 가 「그렇지 않다」 = 부채에서 차감하지 않는다(가산이 아니다).
 * 산식은 그대로이고, 화면 설명대로 넣었을 때의 값을 고정한다.
 */
import { describe, it, expect } from "vitest";
import { calcNetAssetTotal } from "@/lib/tax-engine/property-valuation/net-asset-calc";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const ZERO: UnlistedNetAssetCalculation = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
  otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0,
  corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
  otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
};
const net = (p: Partial<UnlistedNetAssetCalculation>) =>
  calcNetAssetTotal({ ...ZERO, bsTotalAssets: 2_000_000_000, ...p }).netAssetBeforeGoodwill;

// 충당금 3억 = 비용 확정분 1억 + 그 밖 2억. 그 밖의 부채 9억.
const CONFIRMED = 100_000_000;
const REST = 200_000_000;
const OTHER_LIABILITIES = 900_000_000;

describe("비용 확정 충당금 — 순자산 10억이 맞는 값", () => {
  it("P-1: ⑨에 있고 ⑰에서 확정분을 제외 → ⑮ 0", () => {
    expect(net({ bsTotalLiabilities: OTHER_LIABILITIES + CONFIRMED + REST, allowanceExcluded: REST })).toBe(1_000_000_000);
  });
  it("P-2: ⑨에 있고 ⑰에서 전액 차감 → ⑮에 확정분을 넣어 P-1과 같다", () => {
    expect(
      net({
        bsTotalLiabilities: OTHER_LIABILITIES + CONFIRMED + REST,
        allowanceExcluded: CONFIRMED + REST,
        otherProvision: CONFIRMED,
      }),
    ).toBe(1_000_000_000);
  });
  it("P-3: ⑨에 없음(장부 누락) → ⑮에 확정분", () => {
    expect(net({ bsTotalLiabilities: OTHER_LIABILITIES, otherProvision: CONFIRMED })).toBe(1_000_000_000);
  });
  it("P-4: ⑨에 있고 ⑰에서 빼지 않았는데 ⑮에 또 넣으면 1억이 두 번 빠진다 — 화면 설명이 막아야 하는 입력", () => {
    expect(
      net({
        bsTotalLiabilities: OTHER_LIABILITIES + CONFIRMED + REST,
        allowanceExcluded: REST,
        otherProvision: CONFIRMED,
      }),
    ).toBe(900_000_000);
  });
});

describe("퇴직급여충당금 — 서면4팀-785(2004.6.3.) 숫자", () => {
  const liabilities = (allowanceExcluded: number) =>
    calcNetAssetTotal({
      ...ZERO,
      bsTotalLiabilities: 4_000, // 충당금 10,000 − 퇴직보험예치금 등 6,000
      retirementProvision: 10_000,
      allowanceExcluded,
    }).totalLiabilities;
  it("⑰에 예치금 차감 전 10,000 → 부채 4,000", () => expect(liabilities(10_000)).toBe(4_000));
  it("⑰에 재무상태표 순액 4,000만 넣으면 예치금 등 6,000이 빠진 10,000", () => expect(liabilities(4_000)).toBe(10_000));
});
