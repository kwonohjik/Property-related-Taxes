/**
 * §42의3 증여세 통합 anchor — 증여재산가액 → calcGiftTax 합산배제 스트림 산출세액.
 *
 * §42의3 이익은 합산배제증여재산(「상증법」§47①)이라 과세표준이 §55①3호 「증여재산가액 − 3천만원」이다.
 * §53 증여재산공제(2천만·5천만)는 적용되지 않는다. 화면 경로는 증여의제 결과의 `aggregationExcluded`를
 * 이관(`lib/calc/gift-deemed-prefill.ts`)이 `isAggregationExcludedGift: true`로 옮겨 이 스트림을 탄다 — 그 표지를 그대로 준다.
 * (종전 anchor는 표지 없이 일반 스트림 §53 공제를 빼 580M·832M·4,015M·1,930M을 고정했다 — 화면이 쓰지 않는 경로.)
 *
 * 교재 계산사례(국세청 2004 개정세법 해설) 세액은 「정도」 표기의 대략값 — 아래 값과 모두 맞는다:
 *   사례1 18.7억 → 5.8억 · 사례2 25억 → 8.3억 · 사례3 90억 → 40억 · 사례4 48억 → 19.3억
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type DonorRel = "lineal_ascendant_minor" | "lineal_ascendant_adult";

// 부모(직계존속) → 자녀(수증자). §42의3 가치증가이익을 합산배제증여재산으로 주입(이관과 같은 표지).
function mkInput(marketValue: number, donorRelation: DonorRel): GiftTaxInput {
  return {
    giftDate: "2025-01-01",
    donorRelation,
    donor: "father",
    giftItems: [{ id: "vi", category: "other", name: "§42의3 가치증가이익", marketValue, isAggregationExcludedGift: true }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation },
    creditInput: { isFiledOnTime: true },
  };
}

const aggExcl = (v: number, rel: DonorRel) => calcGiftTax(mkInput(v, rel)).aggregationExcludedDetail!;

describe("§42의3 증여세 통합 anchor (§55①3호 합산배제 스트림)", () => {
  it("[VI-GT-CASE1] 18.7억 → 과세표준 18.4억 → 산출세액 576,000,000 (교재 5.8억)", () => {
    const d = aggExcl(1_870_000_000, "lineal_ascendant_minor");
    expect(d.grossValue).toBe(1_870_000_000);
    expect(d.taxBase).toBe(1_840_000_000); // − 3천만(§55①3호)
    expect(d.computedTax).toBe(576_000_000); // 18.4억×40% − 1.6억
  });

  it("[VI-GT-CASE2] 25억 → 24.7억 → 828,000,000 (교재 8.3억)", () => {
    const d = aggExcl(2_500_000_000, "lineal_ascendant_minor");
    expect(d.taxBase).toBe(2_470_000_000);
    expect(d.computedTax).toBe(828_000_000); // 24.7억×40% − 1.6억
  });

  it("[VI-GT-CASE3] 90억 → 89.7억 → 4,025,000,000 (교재 40억)", () => {
    const d = aggExcl(9_000_000_000, "lineal_ascendant_adult");
    expect(d.taxBase).toBe(8_970_000_000);
    expect(d.computedTax).toBe(4_025_000_000); // 89.7억×50% − 4.6억
  });

  it("[VI-GT-CASE4] 48억 → 47.7억 → 1,925,000,000 (교재 19.3억)", () => {
    const d = aggExcl(4_800_000_000, "lineal_ascendant_minor");
    expect(d.taxBase).toBe(4_770_000_000);
    expect(d.computedTax).toBe(1_925_000_000); // 47.7억×50% − 4.6억
  });

  it("§53 증여재산공제는 수증자 성년·미성년과 무관하게 적용되지 않는다 — 같은 25억이면 같은 과세표준", () => {
    expect(aggExcl(2_500_000_000, "lineal_ascendant_adult").taxBase).toBe(aggExcl(2_500_000_000, "lineal_ascendant_minor").taxBase);
  });
});
