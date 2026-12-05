import { describe, it, expect } from "vitest";
import { evaluateLand } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 교재 「임대한 재산의 평가」·「저당권 등이 설정된 재산의 평가사례」 (평가기준일 2022.4.25.)
 *   토지 1,000㎡ · 개별공시지가 2021.5.31. 300,000원/㎡ (2022.4.29. 고시분은 기준일 뒤라 미적용)
 *   임대보증금 2억 · 월세 300만
 *   ① 보충적 평가 3억 · ② 임대료 등의 환산가액 = 2억 + (300만 × 12) ÷ 12% = 5억 → Max 5억
 *   저당 사례: 근저당 금융채무잔액 3.2억(채권최고액 4.5억) → 담보채권액 = 보증금 2억 + 3.2억 = 5.2억 → Max 5.2억
 * 법령: 상증법 §61⑤·상증령 §50⑦·상증칙 §15의2(12%) / 상증법 §66·상증령 §63①3호·②.
 */
const land: EstateItem = {
  id: "tb-land",
  name: "임대 토지",
  category: "real_estate_land",
  standardPrice: 300_000_000,
  leaseDeposit: 200_000_000,
  monthlyRent: 3_000_000,
};

const row = (r: ReturnType<typeof evaluateLand>, label: string) =>
  r.breakdown.find((b) => b.label === label)?.amount;

describe("교재 임대 토지 §61⑤ · §66", () => {
  it("임대한 재산 — Max(3억, 5억) = 500,000,000", () => {
    const r = evaluateLand(land);
    expect(r.valuatedAmount).toBe(500_000_000);
    expect(row(r, "토지 평가액")).toBe(300_000_000);
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(500_000_000);
  });

  it("저당권 설정 — Max(5억, 5.2억) = 520,000,000, 환산가액 행은 5억 그대로", () => {
    const r = evaluateLand({ ...land, mortgageAmount: 320_000_000 });
    expect(r.valuatedAmount).toBe(520_000_000);
    // 환산가액 행에 최종 평가액(5.2억)이 들어가면 환산가액이 담보채권액으로 둔갑한다
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(500_000_000);
    expect(row(r, "§66 담보채권액 하한 적용")).toBe(520_000_000);
  });
});
