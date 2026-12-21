/**
 * 영리법인 사전증여 × §28① 단서 전단(증여세 부과제척기간 만료) — 영리법인 행에도 적용(사용자 결정 2026-12-13).
 *
 * 근거: 집행기준 28-0-2 ② — 제척기간이 만료된 사전증여재산은 증여세액공제를 하지 않는다(사전증여재산 전체 문장·
 * 영리법인 제외 서술 없음). §13 가산(상속세 과세가액·간접배부 분모)은 그대로 둔다.
 * 종전(2026-12-12 실측): giftTaxTimeBarred=true여도 영리법인 공제가 줄지 않았다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };
const NSA: Heir = { id: "nsa", relation: "corporate", name: "N사", isHeir: false, isForProfit: true, shareholders: [] };

function gift(extra: Partial<PriorGift> = {}): PriorGift {
  return {
    giftDate: "2024-05-21",
    giftAmount: 300_000_000,
    giftTaxPaid: 0,
    isHeir: false,
    beneficiaryType: "corporate",
    doneeId: "msa",
    corporateGiftComputedTax: 40_000_000,
    ...extra,
  };
}

function inp(cash: number, gifts: PriorGift[], heirs: Heir[] = [CHILD, MSA]): InheritanceTaxInput {
  const death = "2026-05-21";
  return {
    decedentType: "resident",
    deathDate: death,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: cash }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: death },
    creditInput: { isFiledOnTime: true },
  };
}

describe("영리법인 사전증여 — 제척기간 만료 회차는 §28 공제에서 뺀다", () => {
  const normal = calcInheritanceTax(inp(2_000_000_000, [gift()]));
  const barred = calcInheritanceTax(inp(2_000_000_000, [gift({ giftTaxTimeBarred: true })]));

  it("T-1 기준선: 만료 아님 — 공제 40,000,000", () => {
    expect(normal.corporateExemption?.amount).toBe(40_000_000);
  });

  it("T-2 만료 — 공제 0·결정세액이 공제만큼 늘어난다(§13 가산은 유지)", () => {
    expect(barred.corporateExemption).toBeUndefined();
    // 가산은 유지 — 산출세액·과세표준은 같고, 배부대상 산출세액만 공제만큼 커진다.
    expect(barred.taxBase).toBe(normal.taxBase);
    expect(barred.computedTax).toBe(normal.computedTax);
    expect(barred.finalTax).toBeGreaterThan(normal.finalTax);
  });

  it("T-3 만료 사유를 breakdown에 남긴다(근거 §28① 단서)", () => {
    const step = barred.breakdown.find((s) => s.label.includes("부과제척기간 만료분"));
    expect(step?.lawRef).toBe("상증법 §28 ① 단서");
    expect(step?.label).toContain("40,000,000");
  });

  // 2026-12-21: §28② 한도 분자는 「가산한 증여재산의 과세표준」 — 만료 증여도 가산되므로 분자에 남는다(공제할 세액만 0).
  it("T-4 배부 echo — 영리법인 행에 만료 증여세 echo · 한도 분자는 만료 과세표준 그대로", () => {
    const row = barred.heirAllocationResult?.perHeir["msa"];
    expect(row?.priorGiftTimeBarredTax).toBe(40_000_000);
    expect(row).not.toHaveProperty("priorGiftTimeBarredTaxBase");
    // floor(산출세액 × 300,000,000 / 과세표준)
    expect(barred.computedTax).toBe(558_000_000);
    expect(barred.taxBase).toBe(1_795_000_000);
    expect(row?.priorGiftCreditLimit).toBe(93_259_052);
    expect(row?.priorGiftComputedTax).toBe(40_000_000); // ⑩a는 만료분 포함(서식 칸)
  });

  it("T-5 두 회차 중 하나만 만료 — 만료 아닌 회차만 공제", () => {
    const r = calcInheritanceTax(
      inp(2_000_000_000, [
        gift(),
        gift({ giftDate: "2025-05-21", giftAmount: 200_000_000, corporateGiftComputedTax: 20_000_000, giftTaxTimeBarred: true }),
      ]),
    );
    expect(r.corporateExemption?.amount).toBe(40_000_000);
    expect(r.heirAllocationResult?.perHeir["msa"]?.priorGiftTimeBarredTax).toBe(20_000_000);
  });

  it("T-6 두 법인 중 한 법인만 만료 — 법인별 공제가 따로 나온다", () => {
    const r = calcInheritanceTax(
      inp(
        2_000_000_000,
        [gift(), gift({ doneeId: "nsa", giftTaxTimeBarred: true })],
        [CHILD, MSA, NSA],
      ),
    );
    expect(r.corporateExemption?.priorGiftCreditByCorporate).toEqual({ msa: 40_000_000 });
  });

  // 2026-12-14 회귀: 결과 요약표 ⑩b 합계(영리법인 한도)가 §13 기간 밖 증여를 빼지 않아 법인 열과 어긋났다.
  //   2026-12-21: 만료 증여는 한도 분자에 남는다(§28② 「가산한 증여재산」) — 요약표·법인 열·공제 단계가 함께 넣는다.
  const columnLimitSum = (r: ReturnType<typeof calcInheritanceTax>) =>
    Object.values(r.heirAllocationResult?.perHeir ?? {}).reduce(
      (s, row) => s + ((row as { priorGiftCreditLimit?: number }).priorGiftCreditLimit ?? 0),
      0,
    );

  it("T-7 요약표 ⑩b 합계 — 만료 증여만 있어도 그 과세표준으로 한도를 낸다 (법인 열과 같다)", () => {
    expect(barred.summaryTable?.corporateExemptionLimitDisplay).toBe(93_259_052);
    expect(barred.summaryTable?.corporateExemptionLimitDisplay).toBe(columnLimitSum(barred));
    expect(normal.summaryTable?.corporateExemptionLimitDisplay).toBe(columnLimitSum(normal));
    expect(normal.summaryTable?.corporateExemptionLimitDisplay).toBeGreaterThan(0);
  });

  it("T-8 요약표 ⑩b 합계 — 일부만 만료여도 두 회차 과세표준 합 (법인 열·공제 단계와 같다)", () => {
    const r = calcInheritanceTax(
      inp(2_000_000_000, [
        gift(),
        gift({ giftDate: "2025-05-21", giftAmount: 200_000_000, corporateGiftComputedTax: 20_000_000, giftTaxTimeBarred: true }),
      ]),
    );
    expect(r.summaryTable?.corporateExemptionLimitDisplay).toBe(columnLimitSum(r));
    expect(r.summaryTable?.corporateExemptionLimitDisplay).toBe(r.corporateExemption?.limit);
  });

  it("T-9 요약표 ⑩b 합계 — §13 가산 기간(영리법인 5년) 밖 증여는 넣지 않는다", () => {
    const r = calcInheritanceTax(inp(2_000_000_000, [gift({ giftDate: "2020-05-20" })]));
    expect(columnLimitSum(r)).toBe(0);
    expect(r.summaryTable?.corporateExemptionLimitDisplay).toBe(0);
  });
});
