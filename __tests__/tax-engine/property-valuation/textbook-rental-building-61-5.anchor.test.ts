import { describe, it, expect } from "vitest";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 교재 「(1) 임대한 재산의 평가」 계산사례 · 「2) 저당권 등이 설정된 재산의 평가사례」 (평가기준일 2022.10.1.)
 *   주택가격 2021.4.29. 3억 · 2022.4.29. 3.5억 → 기준일 전 최근 고시분 3.5억
 *   임대보증금 2억 · 월세 300만
 *   (1) 단독주택: ① 개별주택가격 3.5억 · ② 임대료 등의 환산가액 = 2억 + (300만 × 12) ÷ 12% = 5억 → Max 5억
 *   (2) 연립주택: 근저당 금융채무잔액 3.5억(채권최고액 4.5억 — 비교 대상 아님)
 *       ① Max(3.5억, 5억) = 5억 · ② 담보채권액 = 보증금 2억 + 3.5억 = 5.5억 → Max 5.5억
 * 법령: 상증법 §61⑤·상증령 §50⑦·상증칙 §15의2(12%) / 상증법 §66·상증령 §63①3호·②.
 */
const lease = { standardPrice: 350_000_000, leaseDeposit: 200_000_000, monthlyRent: 3_000_000 };

const row = (r: ReturnType<typeof evaluateEstateItem>, label: string) =>
  r.breakdown.find((b) => b.label === label)?.amount;

describe("교재 임대 주택 §61⑤ · §66 (평가기준일 2022.10.1.)", () => {
  it("(1) 단독주택 임대 — Max(3.5억, 5억) = 500,000,000", () => {
    const r = evaluateEstateItem({ id: "tb-house", name: "단독주택", category: "real_estate_building", ...lease } as EstateItem);
    expect(r.valuatedAmount).toBe(500_000_000);
    expect(row(r, "단독주택 평가액")).toBe(350_000_000);
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(500_000_000);
  });

  it("(2) 연립주택 임대 + 근저당 — Max(5억, 5.5억) = 550,000,000, 환산가액 행은 5억 그대로", () => {
    const r = evaluateEstateItem({
      id: "tb-rowhouse",
      name: "연립주택",
      category: "real_estate_apartment",
      ...lease,
      mortgageAmount: 350_000_000,
    } as EstateItem);
    expect(r.valuatedAmount).toBe(550_000_000);
    expect(row(r, "아파트 평가액")).toBe(350_000_000);
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(500_000_000);
    expect(row(r, "§66·§63② 담보채권액(저당+임대보증금) 하한 적용")).toBe(550_000_000);
  });
});
