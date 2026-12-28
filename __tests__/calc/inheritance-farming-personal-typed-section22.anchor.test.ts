/**
 * 영농 유형 «개인» — 직접 입력한 영농상속재산가액이 개인 자산 자동 합계를 넘고 법인 영농 분류 주식이 있으면
 * §22② 최대주주 답을 요구한다 (⑧·단계 진행·⑫ 같은 술어). 자동 계산만 쓴 입력에는 묻지 않는다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { section22FormIssues } from "@/lib/calc/financial-deduction-form";
import { suggestFarmingAssetValue, suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const DEATH = "2026-06-01";
const child = (id: string): Heir => ({ id, relation: "child", name: id, birthDate: "1980-01-01", isHeir: true });
const personal: FarmingInheritanceInput = {
  type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true,
  heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true,
};
const site: EstateItem = { id: "site", category: "real_estate_land", name: "대지", marketValue: 30 * E } as EstateItem;
const field = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "field", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 5 * E, ...over }) as EstateItem;
const stock = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "stock", category: "listed_stock", name: "영농법인", farmingCategory: "corporate_stock", marketValue: 10 * E, listedStockAvgPrice: 100_000, listedStockShares: 10_000, ...over }) as EstateItem;

interface Opt {
  /** 직접 입력 — 생략하면 ④처럼 자동 합계를 보낸다 */
  typed?: number;
  items?: EstateItem[];
  heirs?: Heir[];
  farming?: FarmingInheritanceInput;
}

function build({ typed, items = [site, field(), stock()], heirs = [child("A")], farming = personal }: Opt) {
  const auto = suggestFarmingAssetValue(items, farming, DEATH, heirs).value;
  const farmingAssetValue = typed ?? (auto > 0 ? auto : undefined);
  const input = {
    decedentType: "resident", deathDate: DEATH, estateItems: items, heirs, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, debtItems: [], preGiftsWithin10Years: [],
    deductionInput: { heirs, farming, farmingAssetValue, netFinancialAssets: suggestNetFinancialAssets(items, [], DEATH).value },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
  return { input, auto };
}

/** ⑧ · ⑫ · 단계 진행이 §22② 답을 요구하는가 */
function asks(o: Opt): [boolean, boolean, boolean] {
  const { input } = build(o);
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  const step = section22FormIssues({
    ...INITIAL_FORM,
    estateItems: input.estateItems, stockItems: [], heirs: input.heirs, debtItems: [], netFinancialAssets: "",
    deathDate: DEATH, decedentType: "resident", farming: input.deductionInput.farming,
    farmingAssetValue: o.typed === undefined ? "" : String(o.typed), 
  });
  const has = (m: string) => m.includes("§22②");
  return [
    has(validateInheritanceTaxInput(input) ?? ""),
    !parsed.success && parsed.error.issues.some((i) => has(i.message)),
    step.some(has),
  ];
}
const ALL = [true, true, true];
const NONE = [false, false, false];

describe("영농 «개인» + 직접 입력 > 개인 자산 자동 합계", () => {
  it("답이 없으면 ⑧·⑫·단계 진행이 함께 묻는다", () => {
    expect(build({}).auto).toBe(5 * E);
    expect(asks({ typed: 15 * E })).toEqual(ALL);
  });

  it("「해당」이면 금융재산공제에서 빠지고, 「해당 안 함」이면 넣고 결과에 적는다", () => {
    const yes: Opt = { typed: 15 * E, items: [site, field(), stock({ isSection22MajorShareholder: true })] };
    const no: Opt = { typed: 15 * E, items: [site, field(), stock({ isSection22NotMajorConfirmed: true })] };
    expect(asks(yes)).toEqual(NONE);
    expect(asks(no)).toEqual(NONE);
    expect(calcInheritanceTax(build(yes).input).finalTax).toBe(812_860_000);
    const result = calcInheritanceTax(build(no).input);
    expect(result.finalTax).toBe(735_260_000);
    expect(JSON.stringify(result)).toContain("「해당 안 함」");
  });

  it.each([
    ["자동 계산만", {}],
    ["자동 합계와 같은 금액을 직접", { typed: 5 * E }],
    ["자동 합계보다 작은 금액", { typed: 4 * E }],
    ["0원", { typed: 0 }],
    ["법인 영농 분류 주식이 없다", { typed: 15 * E, items: [site, field(), stock({ farmingCategory: undefined })] }],
  ] as [string, Opt][])("묻지 않는다 — %s", (_t, o) => {
    expect(asks(o)).toEqual(NONE);
  });

  // 자동 합계는 ④와 같은 계산이다 — 담보채무·자격자 법정상속분을 뺀 값을 그대로 보낸 입력에는 묻지 않는다
  const reduced: Opt = {
    heirs: [child("A"), child("B")],
    farming: { ...personal, qualifiedHeirIds: ["A"] },
    items: [site, field({ mortgageAmount: E }), stock()],
  };
  it("담보채무·자격자 몫으로 줄어든 자동 합계를 그대로 쓰면 묻지 않는다", () => {
    expect(build(reduced).auto).toBe(2 * E);
    expect(asks(reduced)).toEqual(NONE);
  });
  it("줄어든 자동 합계를 넘는 금액을 직접 넣으면 묻는다", () => {
    expect(asks({ ...reduced, typed: 3 * E })).toEqual(ALL);
  });
});
