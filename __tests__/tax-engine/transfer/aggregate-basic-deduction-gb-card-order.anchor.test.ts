/**
 * §103② 세액 동순위 — 일반건물 카드 묶음(`orderByPartIncome`)의 순서 비교자.
 * 인수 채무분 카드(`…__purchased`)는 목록 끝에 붙어 묶음이 끊긴다. 비교자가 추이적이지 않으면 나열 순서에 따라 결과가 갈린다.
 */
import { pickBasicUnitOrder } from "@/lib/tax-engine/transfer-tax-aggregate-basic-units";
import { describe, expect, it } from "vitest";

type Args = Parameters<typeof pickBasicUnitOrder>[0];

const card = (propertyId: string, orderGroup: string) => ({ item: { propertyId, orderGroup, ...(orderGroup === "gb" ? { orderByPartIncome: true } : {}) }, result: { appliedRate: 0.35 } });

describe("일반건물 카드 묶음이 끊겨도 순서가 하나로 정해진다", () => {
  // 0 = 일반건물 카드(소득 1백만) · 1 = 다른 자산(5백만) · 2 = 같은 일반건물의 끝에 붙은 카드(2백만)
  const records = [card("building", "gb"), card("other", "other"), card("building__purchased", "gb")] as unknown as Args["records"];
  const units = { eligible: [1_000_000, 5_000_000, 2_000_000].map((income, idx) => ({ idx, income })), partOf: new Map() } as unknown as Args["units"];

  it.each([[[0, 1, 2]], [[2, 1, 0]], [[1, 2, 0]], [[1, 0, 2]]])("나열 %j", (group) => {
    const picked = pickBasicUnitOrder({ records, units, tieGroups: [group], reducibleGroups: [], rateFirst: true, available: 2_500_000, strategy: "EARLIEST_TRANSFER", evaluate: () => ({}) as never });
    const order = [...(picked.tieRank ?? new Map())].sort((a, b) => a[1] - b[1]).map(([idx]) => idx);
    expect(order).toEqual([2, 0, 1]);
  });
});
