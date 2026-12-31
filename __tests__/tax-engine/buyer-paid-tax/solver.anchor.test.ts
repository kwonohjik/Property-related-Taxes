/**
 * 매수자 부담세액 풀이 — 회신 예시와 끝수·답이 둘인 경우 (계획서 docs/00-pm/transfer-buyer-paid-tax.plan.md §5 S3·S4)
 */
import { describe, it, expect, vi } from "vitest";
import { createBuyerPaidTaxSolver } from "@/app/api/calc/transfer/buyer-paid-tax-substitution";
import { resolveBuyerPaidTax } from "@/lib/tax-engine/transfer-buyer-paid-tax";

// 「정하지 못함」 문구만 본다 — 합산 뒤 세액이 도로 줄어드는 가짜 엔진
vi.mock("@/lib/tax-engine/transfer-tax", () => ({
  calculateTransferTax: ({ transferPrice }: { transferPrice: number }) => ({ penaltyTax: 0, determinedTax: transferPrice === 1_000 ? 500 : 100 }),
}));

const BEFORE = new Date("2024-11-06");
const FROM = new Date("2024-11-07");
/** 과세표준 = 양도가액 − 공제합계, 세율 하나 */
const flat = (deduct: number, percent: number) => (price: number) => Math.floor((Math.max(0, price - deduct) * percent) / 100);
const solve = (transferDate: Date, contractPrice: number, taxAt: (p: number) => number) =>
  resolveBuyerPaidTax({ transferDate, contractPrice, scope: "with_surtaxes", taxAt });

describe("회신 예시", () => {
  // 조세정책과-2048 — 차익 2,000만 · 기본공제 250만 · 세율 44%
  const taxAt = flat(102_500_000, 44);
  it("2024.11.7. 이후 양도는 전부 — 13,750,000", () => {
    const r = solve(FROM, 120_000_000, taxAt);
    expect(r).toMatchObject({ mode: "full", taxBeforeAddition: 7_700_000, buyerPaidTax: 13_750_000, adjustedTransferPrice: 133_750_000 });
    expect(r.largerSolution).toBeUndefined();
    expect(taxAt(r.adjustedTransferPrice)).toBe(13_750_000);
  });
  it("그 전 양도는 1회 — 합산 뒤 세액 11,088,000", () => {
    const r = solve(BEFORE, 120_000_000, taxAt);
    expect(r).toMatchObject({ mode: "once", buyerPaidTax: 7_700_000 });
    expect(taxAt(r.adjustedTransferPrice)).toBe(11_088_000);
  });
  // 재일46014-3077 — 16억 양도 · 6억 취득 · 60%
  it("재일46014-3077 — 1회 9.6억 · 전부 15억", () => {
    const t = flat(600_000_000, 60);
    expect(t(solve(BEFORE, 1_600_000_000, t).adjustedTransferPrice)).toBe(960_000_000);
    expect(solve(FROM, 1_600_000_000, t).buyerPaidTax).toBe(1_500_000_000);
  });
});

describe("풀이 규칙", () => {
  it("세액 0이면 더하지 않는다", () => {
    expect(solve(FROM, 1_000, () => 0)).toMatchObject({ buyerPaidTax: 0, adjustedTransferPrice: 1_000 });
  });
  it("82.5% — 100회로는 못 닿는 값까지 간다", () => {
    const t = flat(502_500_000, 82.5);
    const r = solve(FROM, 3_000_000_000, t);
    expect(Math.abs(t(r.adjustedTransferPrice) - r.buyerPaidTax)).toBeLessThanOrEqual(20);
    expect(r.buyerPaidTax).toBe(Math.floor((2_497_500_000 * 0.825) / 0.175));
  });
  it("문턱에서 세액이 뛰어 답이 둘이면 작은 답 + 큰 답 echo", () => {
    const t = (p: number) => (p <= 1_000 ? 100 : 400);
    expect(solve(FROM, 800, t)).toMatchObject({ buyerPaidTax: 100, largerSolution: 400 });
  });
  it("세액이 줄었다 늘었다 하면 값을 내지 않는다", () => {
    expect(() => solve(FROM, 1_000, (p) => (p === 1_000 ? 500 : 100))).toThrow(/부담세액을 정하지 못했습니다/);
  });
});

describe("정하지 못할 때의 안내 — 고른 감면 수", () => {
  const messageOf = (types: string[]) => {
    const solve = createBuyerPaidTaxSolver(
      { propertyType: "housing", buyerPaysTransferTax: true, buyerPaidTaxScope: "income_only", reductions: types.map((type) => ({ type })) },
      { contractPrice: 1_000, transferDate: FROM, rates: new Map(), buildInput: (transferPrice) => ({ transferPrice }) as never },
    )!;
    try {
      solve();
    } catch (e) {
      return (e as Error).message;
    }
    return undefined;
  };
  const DIRECT = "매수자 부담세액을 정하지 못했습니다 — 토글을 끄고, 부담세액을 더한 금액을 양도가액에 직접 입력하세요";

  it("하나 이하는 종전 문구 — 명부 행 §99의4·§98의9 선언은 감면으로 세지 않는다", () => {
    for (const types of [[], ["self_farming"], ["self_farming", "new_99_4_rural"], ["unsold_98_9", "new_99_4_hometown"]])
      expect(messageOf(types), types.join()).toBe(DIRECT);
  });
  it("둘 이상이면 하나만 고르라고 안내한다", () => {
    expect(messageOf(["self_farming", "public_rental_land"])).toBe("매수자 부담세액을 정하지 못했습니다 — 적용할 감면을 하나만 고르면 계산됩니다");
  });
});
