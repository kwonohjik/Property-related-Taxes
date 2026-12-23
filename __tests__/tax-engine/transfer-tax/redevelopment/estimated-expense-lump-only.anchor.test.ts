/**
 * §166③ 환산 재개발 자산 — 필요경비는 개산공제만(「소득세법」 §97②2호 본문) + 같은 호 단서(2026-12-23 사용자 결정 B).
 * 계획서 `docs/02-design/features/redev-estimated-expense-lump-only.plan.md`.
 *
 * 교재 보광동 사례 44(2026판): 양도비 900만 원이 있어도 필요경비는 개산공제 2,551,049뿐이다 — 세액합계 61,420,275(교재 61,420,274 ±1원 · 인가 후 안분 끝수).
 * 단서: 가목 = 환산취득가액 141,221,534 + 개산공제 2,551,049 = 143,772,583. 나목이 이보다 크면 나목을 인가 전 분에서 빼고 환산취득가액은 빼지 않는다.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { RedevelopmentInfo } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { baseTransferInput, makeMockRates } from "../../_helpers/mock-rates";
import { case44RedevelopmentInfo } from "./_helpers";

const rates = makeMockRates();
const run44 = (over: Partial<RedevelopmentInfo>, estimated = true) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt",
      transferPrice: 525_000_000,
      transferDate: new Date("2026-02-16"),
      acquisitionDate: new Date("2005-04-09"),
      acquisitionPrice: estimated ? 0 : 141_221_534,
      expenses: 0,
      useEstimatedAcquisition: estimated,
      isOneHousehold: false,
      householdHousingCount: 2,
      residencePeriodMonths: 0,
      redevelopment: { ...case44RedevelopmentInfo(), ...over },
    }),
    rates,
  );

describe("환산 — 양도비·자본적지출은 공제하지 않는다", () => {
  it("🔑 사례 44 + 양도비 900만 — 필요경비 개산공제 2,551,049만 · 세액합계 61,420,275 (종전 59,886,475)", () => {
    const r = run44({ transferExpense: 9_000_000 });
    const d = r.redevelopmentDetail!;
    expect([d.preApproval.expenses, d.postApprovalExistingHouse.expenses, d.settlement.expenses]).toEqual([2_551_049, 0, 0]);
    expect([r.transferGain, r.totalTax]).toEqual([288_445_917, 61_420_275]);
    expect(d.conversionProvisoComparison).toEqual({ estimatedSide: 143_772_583, directSide: 9_000_000, chosen: "estimated" });
  });

  it("자본적지출(인가 후 칸)·인가 전 실비도 같다", () => {
    const r = run44({ postApprovalExpenses: 4_000_000, preApprovalExpenses: 3_000_000 });
    expect(r.totalTax).toBe(61_420_275);
    expect(r.redevelopmentDetail!.conversionProvisoComparison?.directSide).toBe(7_000_000);
  });

  it("대조 — 실가면 종전대로 인가 후 몫을 공제한다", () => {
    const base = run44({}, false);
    const withExpense = run44({ transferExpense: 9_000_000 }, false);
    expect(withExpense.transferGain).toBeLessThan(base.transferGain);
    expect(withExpense.redevelopmentDetail!.conversionProvisoComparison).toBeUndefined();
  });
});

describe("§97②2호 단서 — 나목 > 가목이면 나목", () => {
  it("🔑 나목 1.5억 — 인가 전 분 = 219,218,500 − 150,000,000 · 환산취득가액·개산공제 미차감", () => {
    const r = run44({ transferExpense: 150_000_000 });
    const d = r.redevelopmentDetail!;
    expect(d.conversionProvisoComparison).toEqual({ estimatedSide: 143_772_583, directSide: 150_000_000, chosen: "direct" });
    expect(d.preApproval.gain).toBe(69_218_500);
    expect(d.preApproval.apportionedAcquisition).toBe(0);
    expect(d.preApproval.expenses).toBe(150_000_000);
    expect([d.postApprovalExistingHouse.expenses, d.settlement.expenses]).toEqual([0, 0]);
    expect(r.transferGain).toBe(69_218_500 + 213_000_000);
    const step = r.steps.find((x) => x.label === "인가전 분 양도차익");
    expect(step?.formula).toBe("의제 양도가액 219,218,500 - 취득가 0 - 자본적지출·양도비 등(법 §97②2호 단서) 150,000,000");
  });

  it("경계 — 나목 = 가목이면 가목(단서는 「적은 경우」만)", () => {
    expect(run44({ transferExpense: 143_772_583 }).redevelopmentDetail!.conversionProvisoComparison?.chosen).toBe("estimated");
    expect(run44({ transferExpense: 143_772_584 }).redevelopmentDetail!.conversionProvisoComparison?.chosen).toBe("direct");
  });
});
