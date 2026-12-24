/**
 * Anchor — 상속재산 0건, 추정상속재산(상증법 §15)만으로 계산 (Z1~Z6)
 * 계획서: docs/00-pm/inheritance-presumed-only-estate.plan.md §3·§4
 *
 * 단계 이동(collectStepErrors)·⑧(validateInheritanceTaxInput)·⑫(inheritanceTaxInputSchema)가 같은 술어·문구를 쓴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { EMPTY_ESTATE_MESSAGE } from "@/lib/tax-engine/presumed-inheritance";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, Heir, InheritanceTaxInput, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const DEATH = "2024-05-10";
const HEIRS = [
  { id: "c1", relation: "child", name: "자녀", isHeir: true, birthDate: "1980-01-01", residentNumber: "8001011000000" },
] as unknown as Heir[];
const presumed = (gross: number, over: Partial<PresumedInheritanceItem> = {}): PresumedInheritanceItem => ({
  id: "p1", category: "real_estate", amountWithin1Y: gross, amountWithin2Y: 0, verifiedUseAmount: 0, ...over,
});
const row = (amount: number) => ({ id: "r1", name: "상가", receivedDate: "2024-01-10", amount, verifiedUseAmount: 0 });

function input(presumedItems: PresumedInheritanceItem[], over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [], presumedItems, debtItems: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [], preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS }, creditInput: { priorGifts: [], isFiledOnTime: true }, ...over,
  })) as InheritanceTaxInput;
}

/** 세 곳의 「상속재산 없음」 판정 — 막으면 문구, 아니면 null */
function gates(presumedItems: PresumedInheritanceItem[], stockItems: EstateItem[] = []) {
  const step = collectStepErrors(1, { ...INITIAL_FORM, deathDate: DEATH, heirs: HEIRS, presumedItems, stockItems });
  const body = input(presumedItems, { estateItems: stockItems });
  const v8 = validateInheritanceTaxInput(body);
  const z12 = inheritanceTaxInputSchema.safeParse(body);
  return {
    step: step[0] ?? null,
    v8,
    z12: z12.success ? null : z12.error.issues[0].message,
  };
}
const PASS = { step: null, v8: null, z12: null };
const BLOCKED = { step: EMPTY_ESTATE_MESSAGE, v8: EMPTY_ESTATE_MESSAGE, z12: EMPTY_ESTATE_MESSAGE };

describe("상속재산 0건 — 단계 이동·⑧·⑫ 판정이 같다", () => {
  it("[Z1] 추정상속재산에 금액이 있으면 통과 — 합계 칸·재산별 명세 둘 다", () => {
    expect(gates([presumed(30 * E)])).toEqual(PASS);
    expect(gates([presumed(0, { rows: [row(30 * E)] })])).toEqual(PASS);
    expect(gates([presumed(0, { amountWithin2Y: 6 * E })])).toEqual(PASS);
  });
  it("[Z2] 추정상속재산이 없거나 빈 항목뿐이면 같은 문구로 막는다", () => {
    expect(gates([])).toEqual(BLOCKED);
    expect(gates([presumed(0)])).toEqual(BLOCKED);
    expect(gates([presumed(0, { rows: [] })])).toEqual(BLOCKED);
  });
  it("[Z3] 추정 기준(1년 2억)에 못 미쳐도 통과", () => {
    expect(gates([presumed(1.9 * E)])).toEqual(PASS);
  });
  it("[Z5] 주식만 1건이면 종전대로 통과", () => {
    const stock = { id: "s", category: "listed_stock", name: "상장", listedStockAvgPrice: 50_000, listedStockShares: 1_000 } as EstateItem;
    expect(gates([], [stock])).toEqual(PASS);
  });
  it("사전증여만 있으면 막는다 (사용자 결정 Q-1 (a))", () => {
    const body = input([], {
      preGiftsWithin10Years: [{ giftDate: "2020-05-01", isHeir: true, giftAmount: 5 * E, giftTaxBase: 4.5 * E, giftTaxPaid: 0.8 * E, doneeId: "c1", doneeRelation: "lineal_descendant", beneficiaryType: "heir" }] as InheritanceTaxInput["preGiftsWithin10Years"],
    });
    expect(validateInheritanceTaxInput(body)).toBe(EMPTY_ESTATE_MESSAGE);
    expect(inheritanceTaxInputSchema.safeParse(body).success).toBe(false);
  });
});

describe("상속재산 0건 — 세액", () => {
  it("[Z1] 추정 28억·자녀 1 → 735,260,000 (현금 28억만 있을 때와 같다)", () => {
    const only = calcInheritanceTax(input([presumed(30 * E)]));
    const cash = calcInheritanceTax(input([], { estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 28 * E }] as EstateItem[] }));
    expect(only.finalTax).toBe(735_260_000);
    expect(cash.finalTax).toBe(735_260_000);
  });
  it("[Z3] 기준 미달 → 0원, 결과에 판정 이유가 남는다", () => {
    const r = calcInheritanceTax(input([presumed(1.9 * E)]));
    expect(r.finalTax).toBe(0);
    expect(r.presumedInheritanceDetail?.items[0].outcome).toBe("below_threshold");
  });
  it("[Z4] 채무가 추정상속재산보다 크면 과세가액 0", () => {
    const r = calcInheritanceTax(input([presumed(30 * E)], { debts: 40 * E }));
    expect(r.taxableEstateValue).toBe(0);
    expect(r.finalTax).toBe(0);
  });
});

describe("[Z6] 상속재산 0건 결과 화면 — 화면과 출력 항목이 같다", () => {
  const props = (presumedItems: PresumedInheritanceItem[], estateItems: EstateItem[] = []) => ({
    result: calcInheritanceTax(input(presumedItems, { estateItems })),
    heirs: HEIRS, estateItems, priorGifts: [], presumedItems, deathDate: DEATH,
  });
  const printIds = (p: ReturnType<typeof props>) =>
    renderHook(() => useInheritanceResultDerived(p as unknown as Parameters<typeof useInheritanceResultDerived>[0])).result.current.availablePrintIds;

  it("추정상속재산이 있으면 부표 2가 화면·출력 항목에 있고 「재산 평가 내역」은 둘 다 없다", () => {
    const p = props([presumed(30 * E)]);
    const ids = printIds(p);
    expect(ids.has("besshi-buppyo-2")).toBe(true);
    expect(ids.has("besshi-buppyo-4")).toBe(true);
    expect(ids.has("valuation-detail")).toBe(false);
    render(<InheritanceTaxResultView {...(p as unknown as Parameters<typeof InheritanceTaxResultView>[0])} onReset={() => {}} />);
    expect(screen.getByTestId("buppyo2-root")).toBeTruthy();
    expect(screen.queryByText(/재산 평가 내역 \(/)).toBeNull();
  });
  it("더해진 추정상속재산이 없으면 부표 2도 화면·출력 항목 모두 없다", () => {
    const p = props([presumed(1.9 * E)]);
    expect(printIds(p).has("besshi-buppyo-2")).toBe(false);
    render(<InheritanceTaxResultView {...(p as unknown as Parameters<typeof InheritanceTaxResultView>[0])} onReset={() => {}} />);
    expect(screen.queryByTestId("buppyo2-root")).toBeNull();
  });
  it("[대조군] 상속재산이 있으면 종전대로 둘 다 있다", () => {
    const p = props([], [{ id: "e", category: "cash", name: "현금", marketValue: 10 * E }] as EstateItem[]);
    const ids = printIds(p);
    expect(ids.has("besshi-buppyo-2") && ids.has("valuation-detail")).toBe(true);
    render(<InheritanceTaxResultView {...(p as unknown as Parameters<typeof InheritanceTaxResultView>[0])} onReset={() => {}} />);
    expect(screen.getByTestId("buppyo2-root")).toBeTruthy();
    expect(screen.getByText("재산 평가 내역 (1건)")).toBeTruthy();
  });
});
