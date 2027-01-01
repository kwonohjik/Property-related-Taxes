/**
 * ㊹ — 2016.1.1.~2.4. 상속: 영농 분류 자산 없이 영농상속재산가액을 직접 입력하면 누가 받았는지 알 수 없다.
 * 구 상증령 §16①(대통령령 제26302호 시행본) 「영농상속재산의 전부를 상속인 중 영농에 종사하는 상속인이 상속받는 것」.
 * 확인 칸을 켜지 않으면 공제에 반영하지 않는다(2016 중견 규모 확대 확인 칸과 같은 방식). 옛 저장 이력(칸 없음)도 0원.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { farmingWholeReceiptConfirmApplies } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const A: Heir = { id: "a", relation: "child", name: "A", birthDate: "1975-03-03", gender: "male" };
const B: Heir = { id: "b", relation: "child", name: "B", birthDate: "1978-03-03", gender: "male" };
const CASH: EstateItem = { id: "e1", category: "cash", name: "예금", marketValue: 4_000_000_000 };
const LAND = {
  id: "e2",
  category: "real_estate_land",
  name: "농지",
  marketValue: 500_000_000,
  farmingCategory: "farmland",
  heirAllocations: [{ heirId: "a", amount: 500_000_000 }],
} as EstateItem;

function inputOf(
  deathDate: string,
  deduction: Record<string, unknown>,
  items: EstateItem[] = [CASH],
  decedentType: "resident" | "non_resident" = "resident",
): InheritanceTaxInput {
  const heirs = [A, B];
  return {
    decedentType,
    deathDate,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    estateItems: items,
    heirs,
    deductionInput: { heirs, farmingAssetValue: 1_000_000_000, ...deduction },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  } as unknown as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof inputOf>) => calcInheritanceTax(inputOf(...args));
const reasons = (r: ReturnType<typeof run>) => r.deductionDetail.farmingDetail?.ineligibleReasons ?? [];

describe("2016.1.1.~2.4. 분류 자산 없는 직접 입력", () => {
  it.each(["2016-01-01", "2016-02-04"])("%s 확인 없으면 0원 + 사유, 켜면 종전대로", (date) => {
    const off = run(date, {});
    expect(off.deductionDetail.farmingDeduction).toBe(0);
    expect(reasons(off).join()).toContain("확인");
    const on = run(date, { farmingWholeReceiptConfirmed: true });
    expect(on.deductionDetail.farmingDeduction).toBe(1_000_000_000); // 당시 한도 15억 안
    expect(on.finalTax).toBeLessThan(off.finalTax);
  });

  it("요건 입력을 켠 경우에도 확인이 없으면 0원", () => {
    const farming = {
      type: "personal",
      decedentEightYearFarming: true,
      decedentResidenceMet: true,
      heirIsAdult: true,
      heirTwoYearFarming: true,
      heirResidenceMet: true,
    };
    expect(run("2016-01-15", { farming }).deductionDetail.farmingDeduction).toBe(0);
    expect(run("2016-01-15", { farming, farmingWholeReceiptConfirmed: true }).deductionDetail.farmingDeduction).toBe(1_000_000_000);
  });

  it("2016.2.5.부터는 묻지 않는다", () => {
    expect(run("2016-02-05", {}).deductionDetail.farmingDeduction).toBe(1_000_000_000);
  });

  it("영농 분류 자산이 있으면 협의분할로 판정한다 — 확인 칸을 보지 않는다", () => {
    expect(run("2016-01-15", { farmingAssetValue: 500_000_000 }, [CASH, LAND]).deductionDetail.farmingDeduction).toBe(500_000_000);
  });

  it("분류 자산의 평가액을 넘게 직접 입력하면 초과분을 누가 받았는지 알 수 없다 — 확인해야 공제한다", () => {
    const over = { farmingAssetValue: 1_500_000_000 };
    const off = run("2016-01-15", over, [CASH, LAND]);
    expect(off.deductionDetail.farmingDeduction).toBe(0);
    expect(reasons(off).join()).toContain("확인");
    const on = run("2016-01-15", { ...over, farmingWholeReceiptConfirmed: true }, [CASH, LAND]);
    expect(on.deductionDetail.farmingDeduction).toBe(1_500_000_000);
    expect(on.warnings.join("\n")).toContain("확인에 따라 계산");
    expect(run("2016-02-05", over, [CASH, LAND]).deductionDetail.farmingDeduction).toBe(1_500_000_000);
  });

  it("담보채권액 하한(§66)으로 평가가 오른 분류 자산은 그 평가액까지 묻지 않는다", () => {
    const mortgaged = { ...LAND, mortgageAmount: 800_000_000, heirAllocations: [{ heirId: "a", amount: 800_000_000 }] } as EstateItem;
    const r = run("2016-01-15", { farmingAssetValue: 800_000_000 }, [CASH, mortgaged]);
    expect(r.deductionDetail.farmingDeduction).toBe(800_000_000);
  });

  it.each([
    ["취득 2년 안 된 자산만", { farmingAcquisitionDate: "2015-06-01" }, {}],
    ["고른 유형과 다른 자산만", {}, { farming: { type: "corporate", decedentCorporateMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirCorporateOfficer: true } }],
  ])("분류 자산이 있어도 모두 합산에서 빠지면(%s) 확인해야 공제한다", (_, asset, extraInput) => {
    const items = [CASH, { ...LAND, ...asset } as EstateItem];
    const off = run("2016-01-15", extraInput, items);
    expect(off.deductionDetail.farmingDeduction).toBe(0);
    expect(reasons(off).join()).toContain("확인");
    const on = run("2016-01-15", { ...extraInput, farmingWholeReceiptConfirmed: true }, items);
    expect(on.deductionDetail.farmingDeduction).toBe(1_000_000_000);
    expect(on.warnings.join("\n")).toContain("확인에 따라 계산");
    expect(on.warnings.join("\n")).not.toContain("분류한 재산이 없습니다");
  });

  it("금액이 0이면 사유를 만들지 않는다 · 비거주자는 거주자 전용이라 사유가 없다", () => {
    expect(reasons(run("2016-01-15", { farmingAssetValue: 0 }))).toEqual([]);
    expect(reasons(run("2016-01-15", {}, [CASH], "non_resident"))).toEqual([]);
  });

  it("⑧은 막지 않고 ⑫는 확인 값을 지우지 않는다", () => {
    const input = inputOf("2016-01-15", { farmingWholeReceiptConfirmed: true });
    expect(validateInheritanceTaxInput(input)).toBeNull();
    const parsed = inheritanceTaxInputSchema.parse(input);
    expect((parsed.deductionInput as { farmingWholeReceiptConfirmed?: boolean }).farmingWholeReceiptConfirmed).toBe(true);
  });

  it("「주의 사항」 — 확인에 따라 계산했다고 적는다", () => {
    const warnings = run("2016-01-15", { farmingWholeReceiptConfirmed: true }).warnings.join("\n");
    expect(warnings).toContain("확인에 따라 계산");
    expect(warnings).not.toContain("누가 받는지 확인하지 못합니다");
  });
});

describe("다른 요건이 미충족이면 「전부」 확인을 요구하지 않는다", () => {
  const farming = {
    type: "personal",
    decedentEightYearFarming: false,
    decedentResidenceMet: true,
    heirIsAdult: true,
    heirTwoYearFarming: true,
    heirResidenceMet: true,
  };

  it("사유에 확인 칸 문장 없이 원래 사유만 남고, 확인 칸도 적용되지 않는다", () => {
    const off = run("2016-01-15", { farming });
    const on = run("2016-01-15", { farming, farmingWholeReceiptConfirmed: true });
    expect(off.deductionDetail.farmingDeduction).toBe(0);
    expect(reasons(off)).toEqual(reasons(on));
    expect(reasons(off).length).toBeGreaterThan(0);
    const applies = (f: Record<string, unknown>) =>
      farmingWholeReceiptConfirmApplies(1_000_000_000, f as never, [CASH], "2016-01-15", [A, B]);
    expect(applies(farming)).toBe(false);
    expect(applies({ ...farming, decedentEightYearFarming: true })).toBe(true);
  });
});
