/**
 * 상속세 사전증여 기납부 증여세 자동값 — §53의2 혼인·출산 공제 반영 (2026-12-14 사전증여 리뷰 확정 3번).
 *
 * §28① 공제 대상은 「증여 당시의 그 증여재산에 대한 증여세산출세액」이다. §53의2①②는 §53 공제와 별개로 과세가액에서
 * 1억원을 공제하고, ③은 수증자가 공제받았거나 받을 금액의 합계 1억원을 한도로 한다(KoreanLaw 본문 확인 2026-12-14).
 * 엔진 `derivePriorGiftTaxBase`는 행 과세표준에서 이 공제를 빼는데, 화면 자동 기납부는 §53만 빼 §28 공제가 과대했다.
 *   2024-06-01 父 → 자녀 2억 · 혼인 공제 1억 → 자동 20,000,000(→ 5,000,000이어야 함)
 */
import { describe, it, expect } from "vitest";
import { autoComputePriorGiftTax, autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { calcInheritanceGiftTax } from "@/lib/tax-engine/inheritance-gift-common";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1990-01-01" };
const row = (giftDate: string, giftAmount: number, marriageBirthDeduction?: number): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...(marriageBirthDeduction !== undefined ? { marriageBirthDeduction } : {}),
});

describe("단건 — 엔진 행 과세표준과 같은 기준", () => {
  it("2024-06-01 2억 · 혼인 1억 → (2억 − 5천만 − 1억) × 10% = 5,000,000", () => {
    const g = row("2024-06-01", 200_000_000, 100_000_000);
    expect(autoComputePriorGiftTaxInList([g], 0)).toBe(5_000_000);
    expect(autoComputePriorGiftTax(200_000_000, "lineal_descendant", "2024-06-01", 100_000_000)).toBe(5_000_000);
    // 엔진 행 과세표준 50,000,000 → 같은 세액
    const [derived] = derivePriorGiftTaxBase([g], [CHILD]);
    expect(derived.giftTaxBase).toBe(50_000_000);
    expect(calcInheritanceGiftTax(derived.giftTaxBase!)).toBe(5_000_000);
  });

  it("1억 초과 입력은 1억까지만 (§53의2③)", () => {
    expect(autoComputePriorGiftTaxInList([row("2024-06-01", 300_000_000, 150_000_000)], 0)).toBe(
      calcInheritanceGiftTax(300_000_000 - 50_000_000 - 100_000_000),
    );
  });

  it("2024.1.1. 전 증여일의 값은 공제하지 않는다(법률 제19932호 부칙 §3) — 종전 값", () => {
    expect(autoComputePriorGiftTaxInList([row("2023-06-01", 200_000_000, 100_000_000)], 0)).toBe(20_000_000);
  });

  it("혼인 공제 없으면 종전 값 그대로", () => {
    expect(autoComputePriorGiftTaxInList([row("2024-06-01", 200_000_000)], 0)).toBe(20_000_000);
  });
});

describe("§47② 합산 — 같은 수증자 앞 회차", () => {
  // 2024-03-01 1.5억(혼인 6천만) · 2025-03-01 2억(혼인 6천만 입력 → 합계 1억 한도라 4천만만)
  //   앞 회차 단독: 1.5억 − 5천만 − 6천만 = 4천만 → 4,000,000
  //   합산: 3.5억 − 5천만 − (6천만 + 4천만) = 2억 → 1억×10% + 1억×20% = 30,000,000
  //   앞 회차 공제 = Min(4,000,000, 30,000,000 × 4천만 ÷ 2억 = 6,000,000) → 뒤 회차 26,000,000
  const gifts = [row("2024-03-01", 150_000_000, 60_000_000), row("2025-03-01", 200_000_000, 60_000_000)];

  it("앞 회차 4,000,000 · 뒤 회차 26,000,000 (수증자 합산 1억 한도)", () => {
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(4_000_000);
    const withPrior = [{ ...gifts[0], giftTaxPaid: 4_000_000 }, gifts[1]];
    expect(autoComputePriorGiftTaxInList(withPrior, 1)).toBe(26_000_000);
  });

  it("엔진 행 과세표준 합(4천만 + 1.6억)과 합산 과세표준 2억이 같다", () => {
    const derived = derivePriorGiftTaxBase(gifts, [CHILD]).map((g) => g.giftTaxBase);
    expect(derived).toEqual([40_000_000, 160_000_000]);
  });
});
