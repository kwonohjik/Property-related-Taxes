/**
 * 상증법 §29 외국납부세액공제 — 「거주자의 사망으로 상속세를 부과하는 경우에」 (세액공제 리뷰 2026-12-25 N-01)
 *
 * 비거주자의 상속은 국내에 있는 상속재산만 과세하므로(§3 2호) 외국에서 낸 상속세를 뺄 자리가 없다.
 * 종전에는 거주 구분을 보지 않아 비거주자에도 공제했다. 엔진은 0으로 두고, 입력이 남아 있으면 ⑧·⑫가 막는다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { foreignTaxResidencyIssue } from "@/lib/calc/inheritance-required-inputs";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const C = { id: "c", relation: "child", name: "자녀", birthDate: "1980-01-01", isHeir: true } as Heir;

function input(decedentType: "resident" | "non_resident", credit: object = {}) {
  return {
    decedentType,
    deathDate: "2025-07-01",
    estateItems: [{ id: "a", category: "real_estate_land", name: "토지", marketValue: 2_200_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: [C],
    deductionInput: { heirs: [C] },
    creditInput: { priorGifts: [], isFiledOnTime: true, ...credit },
  } as unknown as InheritanceTaxInput;
}
const FOREIGN = { foreignTaxPaid: 100_000_000, foreignInheritanceTaxBase: 1_000_000_000 };

describe("§29 — 피상속인이 비거주자면 공제하지 않는다", () => {
  it("엔진: 비거주자 22억 토지 — 공제 0, 결정세액은 입력하지 않았을 때와 같다", () => {
    // 과세표준 22억 − 기초공제 2억 = 20억 → 산출 640,000,000 → 신고 3% → 620,800,000
    const r = calcInheritanceTax(input("non_resident", FOREIGN));
    expect(r.creditDetail.foreignTaxCredit).toBe(0);
    expect(r.creditDetail.foreignCreditDetail).toBeUndefined();
    expect(r.finalTax).toBe(620_800_000);
    expect(calcInheritanceTax(input("non_resident")).finalTax).toBe(620_800_000);
  });

  it("엔진: 거주자는 그대로 공제한다", () => {
    expect(calcInheritanceTax(input("resident", FOREIGN)).creditDetail.foreignTaxCredit).toBe(100_000_000);
  });

  it("⑧: 비거주자인데 외국세액 또는 국외 과세표준이 남아 있으면 막는다", () => {
    expect(validateInheritanceTaxInput(input("non_resident", FOREIGN))).toMatch(/외국납부세액공제.*거주자가 사망한 경우에만/);
    expect(validateInheritanceTaxInput(input("non_resident", { foreignInheritanceTaxBase: 1 }))).toMatch(/거주자가 사망한 경우에만/);
    expect(validateInheritanceTaxInput(input("non_resident"))).toBeNull();
    expect(validateInheritanceTaxInput(input("resident", FOREIGN))).toBeNull();
  });

  it("⑫: 같은 술어로 막고 경로를 알려 준다", () => {
    const bad = inheritanceTaxInputSchema.safeParse(input("non_resident", FOREIGN));
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path.join("."))).toEqual(["creditInput.foreignTaxPaid"]);
    expect(inheritanceTaxInputSchema.safeParse(input("resident", FOREIGN)).success).toBe(true);
    expect(inheritanceTaxInputSchema.safeParse(input("non_resident")).success).toBe(true);
  });

  it("술어: 0·미입력은 문제가 아니다", () => {
    expect(foreignTaxResidencyIssue({ foreignTaxPaid: 0, foreignInheritanceTaxBase: 0 }, "non_resident")).toBeNull();
    expect(foreignTaxResidencyIssue(undefined, "non_resident")).toBeNull();
    expect(foreignTaxResidencyIssue(FOREIGN, undefined)).toBeNull();
  });
});
