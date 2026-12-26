/**
 * 비과세·과세가액 불산입 인정액 합(구 문화재 포함)이 ⑩ 상속재산가액보다 크면 계산 전에 차단 (부표 1 Q4, 2026-12-26).
 * ⑧ validate · ⑫ Zod · 마법사 단계 진행이 같은 헬퍼를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { exemptionOverEstateIssue } from "@/lib/calc/inheritance-validate-exemption";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c", relation: "child", name: "자녀", birthDate: "1975-01-01", gender: "male" };
const cash = (value: number): EstateItem => ({ id: "e", category: "cash", name: "현금", marketValue: value });
const state = (claimedAmount: number): ExemptionCheckedItem => ({ ruleId: "inh_state_bequest", claimedAmount });
const MONUMENT: EstateItem = {
  id: "m", category: "real_estate_building", name: "지정문화재", marketValue: 100_000_000, culturalHeritageType: "designated",
};

interface Case {
  deathDate?: string;
  estateItems: EstateItem[];
  exemptions: ExemptionCheckedItem[];
}

const body = ({ deathDate = "2026-03-10", estateItems, exemptions }: Case) => ({
  decedentType: "resident",
  deathDate,
  estateItems,
  exemptions,
  preGiftsWithin10Years: [],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  heirs: [CHILD],
  deductionInput: { heirs: [CHILD] },
  creditInput: { isFiledOnTime: true },
});

const issue = (c: Case) => exemptionOverEstateIssue({ deathDate: "2026-03-10", decedentType: "resident", ...c });
const v8 = (c: Case) => validateInheritanceTaxInput(body(c) as unknown as InheritanceTaxInput);
const v12 = (c: Case) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(c))));
  return z.success ? [] : z.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const step = (c: Case) =>
  collectStepErrors(2, {
    ...INITIAL_FORM, deathDate: c.deathDate ?? "2026-03-10", heirs: [CHILD],
    estateItems: c.estateItems, exemptionItems: c.exemptions,
  });

const OVER: [string, Case, string][] = [
  ["재산 1억, 국가 유증 5억", { estateItems: [cash(100_000_000)], exemptions: [state(500_000_000)] }, "500,000,000원"],
  [
    "구 문화재 1억 + 국가 유증 1억 (재산 1억)",
    { deathDate: "2022-05-01", estateItems: [MONUMENT], exemptions: [state(100_000_000)] },
    "200,000,000원",
  ],
  [
    "불산입(§16)도 합에 든다",
    { estateItems: [cash(100_000_000)], exemptions: [state(60_000_000), { ruleId: "inh_public_interest", claimedAmount: 60_000_000 }] },
    "120,000,000원",
  ],
];

const WITHIN: [string, Case][] = [
  ["재산과 같은 금액", { estateItems: [cash(100_000_000)], exemptions: [state(100_000_000)] }],
  ["비과세 없음", { estateItems: [cash(100_000_000)], exemptions: [] }],
  [
    "입력액은 넘지만 인정액(금양임야 2억 한도)은 이내",
    { estateItems: [cash(250_000_000)], exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 300_000_000, claimedAreaM2: 100 }] },
  ],
  [
    "구 문화재만 — 평가액 이내",
    { deathDate: "2022-05-01", estateItems: [MONUMENT], exemptions: [] },
  ],
];

describe("비과세 인정액 합 > 상속재산가액", () => {
  it.each(OVER)("차단 — %s (헬퍼 = ⑧ = ⑫ = 단계 진행)", (_, c, total) => {
    const message = issue(c)!;
    expect(message).toContain(total);
    expect(message).toContain("상속재산가액");
    expect(message).not.toMatch(/유리|불리|절감|절세/);
    expect(v8(c)).toBe(message);
    expect(v12(c)).toEqual([{ path: "exemptions", message }]);
    expect(step(c)).toContain(message);
  });

  it.each(WITHIN)("통과 — %s", (_, c) => {
    expect(issue(c)).toBeNull();
    expect(v8(c)).toBeNull();
    expect(v12(c)).toEqual([]);
    expect(step(c)).toEqual([]);
  });

  it("주식 카드(stockItems)도 상속재산가액에 든다 — 단계 진행", () => {
    const stock = { id: "s", category: "listed_stock", name: "상장", listedStockAvgPrice: 100_000, listedStockShares: 1_000 } as EstateItem;
    const errors = collectStepErrors(2, {
      ...INITIAL_FORM, deathDate: "2026-03-10", heirs: [CHILD], stockItems: [stock], exemptionItems: [state(100_000_000)],
    });
    expect(errors).toEqual([]);
  });
});
