/**
 * Anchor — 교재 「배우자상속공제 계산사례」 (상증법 §19① 한도 (A − B + C) × D − E)
 *
 * - 사례 1 (2003.1.1. 이후 열): 본래 45억 + 배우자 사전증여 15억(2002.5.1.), 법정지분 1/3
 *     → 60억 × 1/3 − 증여세 과세표준 10억(15억 − 2002년 배우자 증여공제 5억) = 10억
 * - 사례 2 (2003.1.1. 이후): (50억 − 금양임야 2억 − 채무 13억) × 3/7 = 15억 (실제 20억보다 작음)
 * - 사례 3 (2016.5.30. 사망, 단위 백만원): 분자 5,460 × 3/7 − 400 = 1,940 (실제 2,000보다 작음)
 *     분자 = 5,910(부동산·예금·주식 + 추정 120) + 1,000(배우자 사전증여) − 650(비과세·불산입) − 800(채무·공과금)
 *     · 장례비는 분자에서 빼지 않는다 · 상속인 외(동생) 사전증여 250은 분자에 넣지 않는다
 *
 * 2002.12.31. 이전 열(구법)은 대조하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const M = 1_000_000;
const E = 100_000_000;

const spouse: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const child = (n: number): Heir => ({ id: `c${n}`, relation: "child", name: `자녀${n}`, isHeir: true });

function makeInput(over: Partial<InheritanceTaxInput> & Pick<InheritanceTaxInput, "heirs" | "deathDate" | "estateItems">, spouseActualAmount?: number): InheritanceTaxInput {
  return {
    decedentType: "resident",
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
    ...over,
    deductionInput: {
      heirs: over.heirs,
      spouseActualAmount,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
      legateeAmountNonHeir: 0,
    },
  } as InheritanceTaxInput;
}

describe("교재 배우자상속공제 계산사례 (§19①)", () => {
  it("[SP-TB-1] 사례 1 (2003 이후) — 60억 × 1/3 − 증여세 과세표준 10억 = 10억", () => {
    const heirs = [spouse, child(1), child(2), child(3)];
    const r = calcInheritanceTax(
      makeInput({
        heirs,
        deathDate: "2003-06-01",
        estateItems: [{ id: "e", category: "real_estate_land", name: "본래의 상속재산", marketValue: 45 * E }],
        preGiftsWithin10Years: [
          { giftDate: "2002-05-01", isHeir: true, giftAmount: 15 * E, giftTaxPaid: 2.4 * E, doneeId: "sp", doneeRelation: "spouse", beneficiaryType: "heir" },
        ],
      }),
    );
    const t = r.deductionDetail.spouseDeductionDetail?.legalShareTable;
    expect(t?.numerator).toBe(60 * E);
    expect(t?.spouseGiftTaxBaseDeducted).toBe(10 * E);
    expect(r.deductionDetail.spouseDeduction).toBe(10 * E);
  });

  it("[SP-TB-2] 사례 2 (2003 이후) — (50 − 2 − 13)억 × 3/7 = 15억 < 실제 20억", () => {
    const heirs = [spouse, child(1), child(2)];
    const r = calcInheritanceTax(
      makeInput(
        {
          heirs,
          deathDate: "2024-06-01",
          estateItems: [{ id: "e", category: "real_estate_land", name: "상속재산", marketValue: 50 * E }],
          exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 2 * E }],
          debtItems: [{ id: "d", category: "financial", name: "부채", amount: 13 * E }],
        },
        20 * E,
      ),
    );
    expect(r.deductionDetail.spouseDeductionDetail?.legalShareTable?.numerator).toBe(35 * E);
    expect(r.deductionDetail.spouseDeduction).toBe(15 * E);
  });

  it("[SP-TB-3] 사례 3 (2016.5.30.) — 5,460 × 3/7 − 400 = 1,940백만원 < 실제 2,000", () => {
    const heirs = [spouse, child(1), child(2)];
    const r = calcInheritanceTax(
      makeInput(
        {
          heirs,
          deathDate: "2016-05-30",
          estateItems: [
            { id: "re", category: "real_estate_land", name: "부동산", marketValue: 4300 * M },
            { id: "dp", category: "real_estate_land", name: "예금", marketValue: 1000 * M },
            { id: "st", category: "real_estate_land", name: "주식", marketValue: 490 * M },
          ],
          presumedItems: [
            { id: "p", category: "deposit", amountWithin1Y: 0, amountWithin2Y: 900 * M, verifiedUseAmount: 600 * M },
          ],
          exemptions: [
            { ruleId: "inh_forest_burial", claimedAmount: 150 * M },
            { ruleId: "inh_public_interest", claimedAmount: 500 * M },
          ],
          debtItems: [
            { id: "d1", category: "tax", name: "공과금", amount: 150 * M },
            { id: "d2", category: "financial", name: "은행채무", amount: 650 * M },
            { id: "d3", category: "funeral", name: "장례비용", amount: 15 * M },
          ],
          preGiftsWithin10Years: [
            { giftDate: "2016-02-10", isHeir: true, giftAmount: 1000 * M, giftTaxPaid: 0, doneeId: "sp", doneeRelation: "spouse", beneficiaryType: "heir" },
            { giftDate: "2012-05-02", isHeir: false, giftAmount: 250 * M, giftTaxPaid: 0, doneeRelation: "other_relative" },
          ],
        },
        2000 * M,
      ),
    );
    const t = r.deductionDetail.spouseDeductionDetail?.legalShareTable;
    expect(t?.grossPlusPresumed).toBe(5910 * M);
    expect(t?.heirPriorGiftAdded).toBe(1000 * M);
    expect(t?.exemptDeducted).toBe(650 * M);
    expect(t?.debtDeducted).toBe(800 * M);
    expect(t?.numerator).toBe(5460 * M);
    expect(t?.spouseGiftTaxBaseDeducted).toBe(400 * M);
    expect(r.deductionDetail.spouseDeduction).toBe(1940 * M);

    // §24 종합한도 라벨 = 실제 차감액 — 사전증여 3호는 증여세 과세표준 합계
    //   배우자 1,000 − 배우자공제 6억 = 400 · 동생(2012) 250 − 기타친족 500만 = 245 → 645
    //   (종전 라벨은 「사전증여 1,000,000,000」(상속인 사전증여 가액)이라 5,700 − 1,000 ≠ 한도 5,055)
    const limitStep = r.deductionDetail.breakdown.find((s) => s.label?.startsWith("§24 종합한도"));
    expect(limitStep?.amount).toBe(5055 * M);
    expect(limitStep?.label).toBe(
      "§24 종합한도 (과세가액 5,700,000,000 - 사전증여(증여재산공제 등 차감 후) 645,000,000)",
    );
  });
});
