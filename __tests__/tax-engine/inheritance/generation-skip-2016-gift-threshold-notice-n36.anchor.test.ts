/**
 * Anchor — 별지9호 리뷰 2026-12 N-36: 2016년 상속의 20억원 판정 고지
 *
 * 2016.1.1.~12.31. 상속분은 사전증여를 더해야 20억원을 넘는 때에 「확인 필요」를 알린다.
 * 계산(40%)은 그대로다(Q-17 「지금대로」). 「이하 이 조에서 같다」는 법률 제14388호(2017.1.1. 이후 상속분)부터다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [
  { id: "g", relation: "legatee", name: "손자", birthDate: "2005-01-01", isGenerationSkipBeneficiary: true },
  { id: "c", relation: "child", name: "자녀", birthDate: "1970-01-01" },
];

function run(deathDate: string, bequest: number, gift: number) {
  const priorGifts = gift
    ? [{ giftDate: "2014-03-01", giftAmount: gift, giftTaxPaid: 0, doneeId: "g", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant" } as PriorGift]
    : [];
  return calcInheritanceTax({
    decedentType: "resident", deathDate, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{ id: "a", category: "real_estate_land", name: "토지", marketValue: bequest, heirAllocations: [{ heirId: "g", amount: bequest }] }],
    preGiftsWithin10Years: priorGifts, heirs: HEIRS, deductionInput: { heirs: HEIRS }, creditInput: { priorGifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}
const notice = (r: ReturnType<typeof run>) => r.warnings.filter((w) => w.includes("20억원 판정"));

describe("N-36 — 2016년 상속의 20억원 판정 고지", () => {
  it("사전증여를 더해야 20억원을 넘으면 알리고, 30%로 본 금액을 적는다(계산은 40% 그대로)", () => {
    const r = run("2016-06-01", 1_900_000_000, 200_000_000);
    expect(r.generationSkipDetail?.rows[0].rate).toBe(0.4);
    const [w] = notice(r);
    expect(w).toContain("손자");
    expect(w).toContain("30%");
    const d = r.generationSkipDetail!;
    expect(d.rows[0].numerator).toBe(1_900_000_000); // 사전증여 2억은 분자에서 빠지고 20억원 판정에만 든다
    expect(w).toContain(Math.floor((d.computedTax * 3 * 1_900_000_000) / (d.denominator * 10)).toLocaleString("ko-KR"));
    expect(w).toContain("확인 필요");
  });

  it.each([
    ["2017년 상속", "2017-06-01", 1_900_000_000, 200_000_000],
    ["상속받은 재산만으로 20억원 초과", "2016-06-01", 2_100_000_000, 200_000_000],
    ["합쳐도 20억원 이하", "2016-06-01", 1_700_000_000, 200_000_000],
    ["사전증여 없음", "2016-06-01", 1_900_000_000, 0],
  ])("%s — 고지 없음", (_, deathDate, bequest, gift) => {
    expect(notice(run(deathDate, bequest, gift))).toHaveLength(0);
  });
});
