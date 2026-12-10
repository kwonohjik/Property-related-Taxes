import { describe, it, expect } from "vitest";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 교재 「(1) 저당권 등이 설정된 재산의 평가사례」(상증기준 66-63-5, 일부편집) — 평가기준일 2022.4.25.
 *   단독주택 · 공시가격 2021.4.29. 4억 / 2022.4.29. 4.5억 → 기준일 전 최근 고시분 4억
 *   임대보증금 3억 · 월세 300만 · 근저당 금융채무잔액 4.2억(채권최고액 5.04억 — 비교 대상 아님, 상증령 §63①3호)
 *   ① Max(보충적평가 4억, 임대료 환산가액) · ② Max(①, 담보채권액 3억 + 4.2억 = 7.2억) → 7.2억
 *
 * 교재 착오: 교재는 임대료 환산가액을 「3억 + (3,000천원 × 12) ÷ 12% = 660,000,000원」으로 적었으나
 *   36,000,000 ÷ 12% = 300,000,000이므로 3억 + 3억 = 600,000,000원이 맞다.
 *   담보채권액 7.2억이 더 커서 최종 평가액은 교재와 같다.
 * 법령: 상증법 §61⑤·상증령 §50⑦·상증칙 §15의2(12%) / 상증법 §66·상증령 §63①3호·②.
 */
const house = {
  id: "tb-66-63-5",
  name: "단독주택",
  category: "real_estate_building",
  standardPrice: 400_000_000,
  leaseDeposit: 300_000_000,
  monthlyRent: 3_000_000,
} as const;

const row = (r: ReturnType<typeof evaluateEstateItem>, label: string) =>
  r.breakdown.find((b) => b.label === label)?.amount;

describe("교재 저당권 등이 설정된 재산 (상증기준 66-63-5 · 평가기준일 2022.4.25.)", () => {
  it("근저당 잔액 4.2억 — 최종 720,000,000 · 환산가액 600,000,000(교재 660,000,000은 계산 착오)", () => {
    const r = evaluateEstateItem({ ...house, mortgageAmount: 420_000_000 } as EstateItem, "2022-04-25");
    expect(r.valuatedAmount).toBe(720_000_000);
    expect(row(r, "단독주택 평가액")).toBe(400_000_000);
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(600_000_000);
    expect(row(r, "§66·§63② 담보채권액(저당+임대보증금) 하한 적용")).toBe(720_000_000);
  });

  it("담보채권액이 없으면 임대료 환산가액 600,000,000이 평가액", () => {
    const r = evaluateEstateItem({ ...house } as EstateItem, "2022-04-25");
    expect(r.valuatedAmount).toBe(600_000_000);
  });
});

/**
 * 같은 사례 2009년판(집행기준 66-63-5) — 평가기준일 2009.4.25.
 *   연립주택(공동주택) · 공시가격 2008.4.30. 3억 / 2007.4.30. 3.5억 → 기준일 전 최근 고시분 3억
 *   임대보증금 2억 · 월세 300만 · 근저당 금융채무잔액 3.2억(채권최고액 4.5억 — 잔액보다 커서 잔액 적용)
 *   ① Max(3억, 2억 + 300만×12÷12% = 5억) = 5억 · ② Max(5억, 2억 + 3.2억 = 5.2억) → 5.2억
 */
const rowHouse = {
  id: "tb-66-63-5-2009",
  name: "연립주택",
  category: "real_estate_apartment",
  standardPrice: 300_000_000,
  leaseDeposit: 200_000_000,
  monthlyRent: 3_000_000,
} as const;

describe("교재 저당권 등이 설정된 재산 (집행기준 66-63-5 2009년판 · 평가기준일 2009.4.25.)", () => {
  it("근저당 잔액 3.2억 — 보충적 300,000,000 · 환산가액 500,000,000 · 최종 520,000,000", () => {
    const r = evaluateEstateItem({ ...rowHouse, mortgageAmount: 320_000_000 } as EstateItem, "2009-04-25");
    expect(r.breakdown[0].amount).toBe(300_000_000);
    expect(row(r, "§61⑤ 임대료환산가액 적용")).toBe(500_000_000);
    expect(row(r, "§66·§63② 담보채권액(저당+임대보증금) 하한 적용")).toBe(520_000_000);
    expect(r.valuatedAmount).toBe(520_000_000);
  });

  it("담보채권액이 없으면 임대료 환산가액 500,000,000이 평가액", () => {
    const r = evaluateEstateItem({ ...rowHouse } as EstateItem, "2009-04-25");
    expect(r.valuatedAmount).toBe(500_000_000);
  });
});
