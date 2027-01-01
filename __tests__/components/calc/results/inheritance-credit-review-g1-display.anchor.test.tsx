/**
 * 상속·증여 세액공제 리뷰 남은 항목 — 결과 화면 표시(세액 불변, 사용자 결정 2027-01-01).
 *
 * | # | 주장 |
 * |---|---|
 * | 10 | 유증받은 영리법인 칸에 *1·*2 금액 — 칸 합 = 합계(표·카드 2개). 사전증여만 받은 법인·비상속인은 빈칸 |
 * | 12 | 상속세 공제 카드의 조문은 §28·§29(§59 없음) |
 * | 13 | 증여세 공제 카드는 「납부세액공제 §58」·「외국납부 §59」, 산식·인쇄 항목 이름도 같다 |
 * | 15 | 사전증여재산 명세의 특례 행 산출세액 = 입력한 특례 증여세액(요약표와 같은 값) |
 * | 21 | 배분 없는 영리법인 + 직접 넣은 유증 금액 → 입력 화면·「주의 사항」 안내, 결정세액 불변 |
 * | 22 | 외국납부세액공제를 적용했을 때만 「주의 사항」에 대조하지 않았다는 한 줄 |
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import { GIFT_PRINT_SECTIONS } from "@/lib/print/gift-print-sections";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2026-05-01";
const GAP = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01" } as Heir;
const EUL = { id: "eul", relation: "child", name: "을", birthDate: "1972-01-01" } as Heir;
const CORP = { id: "z", relation: "corporate", name: "법인z", isHeir: false, isForProfit: true } as unknown as Heir;
const NEPHEW = { id: "n", relation: "other", name: "조카", isHeir: false } as unknown as Heir;
const cash = (id: string, v: number, to?: string) =>
  ({ id, category: "cash", name: `현금${id}`, marketValue: v, ...(to ? { heirAllocations: [{ heirId: to, amount: v }] } : {}) }) as EstateItem;
const corpGift = {
  giftDate: "2024-02-01", giftAmount: 3e8, giftTaxBase: 3e8, giftTaxPaid: 0, isHeir: false, doneeId: "z",
  beneficiaryType: "corporate", corporateGiftComputedTax: 5e7,
} as unknown as PriorGift;
const nephewGift = { giftDate: "2024-02-01", giftAmount: 1e8, giftTaxBase: 9e7, giftTaxPaid: 9e6, isHeir: false, doneeId: "n" } as unknown as PriorGift;

function inherit(
  heirs: Heir[],
  estateItems: EstateItem[],
  gifts: PriorGift[] = [],
  ded: Record<string, unknown> = {},
  credit: Record<string, unknown> = {},
) {
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems, heirs, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, deductionInput: { heirs, deathDate: DEATH, ...ded },
    creditInput: { priorGifts: gifts, isFiledOnTime: true, ...credit },
  } as unknown as InheritanceTaxInput);
  const { container } = render(
    <InheritanceTaxResultView result={result} onReset={() => {}} onBack={() => {}} heirs={heirs} estateItems={estateItems} priorGifts={gifts} deathDate={DEATH} />,
  );
  return { result, container };
}
const won = (n: number) => n.toLocaleString("ko-KR");
const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ");
/** 집계표 행 — 라벨로 찾아 금액 칸(빈칸 포함)을 순서대로 */
function summaryRow(container: HTMLElement, label: string) {
  const row = [...container.querySelectorAll('[data-print-id="heir-allocation-summary"] tr')].find((tr) => text(tr).includes(label));
  return [...row!.querySelectorAll("td")].map((td) => text(td).trim());
}
const warningsOf = (c: HTMLElement) => text(c.querySelector('[data-print-id="warnings"]'));

describe("10 — 유증받은 영리법인의 배부대상·할증 대상 과세가액", () => {
  it.each([
    ["유증만", [] as PriorGift[], 541_454_324, 2_995_000_000, 1_000_000_000],
    ["유증 + 사전증여 3억", [corpGift], 552_550_599, 3_295_000_000, 1_300_000_000],
  ])("%s — 표와 카드의 칸 합 = 합계, 결정세액 불변", (_, gifts, finalTax, star2, corpStar2) => {
    const { result, container } = inherit([GAP, CORP], [cash("1", 20e8, "gap"), cash("2", 10e8, "z")], gifts);
    expect(result.finalTax).toBe(finalTax);
    const base = summaryRow(container, "과세표준 배부대상 과세가액");
    for (const v of [1_995_000_000, 1_000_000_000, 2_995_000_000]) expect(base).toContain(won(v));
    const surcharge = summaryRow(container, "할증과세 대상 과세가액");
    for (const v of [1_995_000_000, corpStar2, star2]) expect(surcharge).toContain(won(v));
    const c1 = text(container.querySelector('[data-testid="calc-basis-card-distributable-base"]'));
    expect(c1).toMatch(new RegExp(`법인z = 과세가액상당액 ${won(corpStar2)}원? − 사전증여 ${won(corpStar2 - 1e9)}원? ?${won(1e9)}`));
    const c2 = text(container.querySelector('[data-testid="calc-basis-card-surcharge-target"]'));
    expect(c2).toMatch(new RegExp(`법인z 과세가액상당액 ?${won(corpStar2)}`));
  });

  it("사전증여만 받은 영리법인·비상속인은 종전대로 빈칸 — 카드에도 줄이 없다", () => {
    const { container } = inherit([GAP, CORP, NEPHEW], [cash("1", 20e8, "gap")], [corpGift, nephewGift]);
    for (const label of ["과세표준 배부대상 과세가액", "할증과세 대상 과세가액"]) {
      const cells = summaryRow(container, label);
      expect(cells.filter((c) => c === won(1_995_000_000)), label).toHaveLength(2); // 합계 · 갑
      expect(cells.filter((c) => c === ""), label).toHaveLength(2); // 법인z · 조카
    }
    for (const id of ["calc-basis-card-distributable-base", "calc-basis-card-surcharge-target"]) {
      expect(text(container.querySelector(`[data-testid="${id}"]`))).not.toMatch(/법인z|조카/);
    }
  });
});

describe("12·22 — 상속세 외국납부세액공제", () => {
  const NOTE =
    "외국납부세액공제는 입력한 국외 과세표준과 외국세액으로 계산했습니다. 상속재산 중 국외 재산이 있는지는 대조하지 않았습니다.";
  it("공제 카드는 §29만, 「주의 사항」에 대조하지 않았다는 한 줄(세액 715,860,000 그대로)", () => {
    const { result, container } = inherit([GAP, EUL], [cash("1", 30e8)], [], {}, { foreignTaxPaid: 1e8, foreignInheritanceTaxBase: 5e8 });
    expect(result.finalTax).toBe(715_860_000);
    const card = text(container.querySelector('[data-print-id="tax-credit"]'));
    expect(card).toContain("외국납부세액공제§29");
    expect(card).not.toContain("§59");
    expect(result.warnings.filter((w) => w === NOTE)).toHaveLength(1);
    expect(warningsOf(container).split(NOTE)).toHaveLength(2);
  });
  it("공제가 없으면 안내도 없다", () => {
    const { result, container } = inherit([GAP, EUL], [cash("1", 30e8)]);
    expect(result.finalTax).toBe(812_860_000);
    expect(container.textContent).not.toContain("대조하지 않았습니다");
  });
  it("상속세 카드의 증여세액공제는 §28 그대로", () => {
    const g = { giftDate: "2024-02-01", giftAmount: 2e8, giftTaxBase: 1.5e8, giftTaxPaid: 2e7, isHeir: true, doneeId: "gap" } as unknown as PriorGift;
    const { container } = inherit([GAP, EUL], [cash("1", 30e8)], [g]);
    expect(text(container.querySelector('[data-print-id="tax-credit"]'))).toContain("증여세액공제§28");
  });
});

describe("13 — 증여세 공제 카드의 조문", () => {
  it("납부세액공제 §58 · 외국납부세액공제 §59 — 산식과 인쇄 항목 이름까지", () => {
    const giftItems = [{ id: "c", category: "cash", name: "현금", marketValue: 5e8 }] as EstateItem[];
    const prior = [{ giftDate: "2024-01-01", giftAmount: 1e8, donor: "father", giftTaxBase: 5e7, computedTax: 5e6, giftTaxPaid: 5e6, isHeir: true }] as unknown as PriorGift[];
    const r = calcGiftTax({
      giftDate: "2026-05-01", donorRelation: "lineal_ascendant_adult", donor: "father", giftItems, priorGiftsWithin10Years: prior,
      isGenerationSkip: false, isMinorDonee: false, deductionInput: { donorRelation: "lineal_ascendant_adult" },
      creditInput: { isFiledOnTime: true, foreignTaxPaid: 5e6, priorGifts: prior },
    } as unknown as GiftTaxInput);
    expect(r.creditDetail.giftTaxCredit).toBe(5_000_000);
    expect(r.creditDetail.foreignTaxCredit).toBe(5_000_000);
    const { container } = render(
      <GiftTaxResultView result={r} estateItems={giftItems} priorGifts={prior} giftDate="2026-05-01" onReset={() => {}} onBack={() => {}} />,
    );
    const card = text(container.querySelector('[data-print-id="tax-credit"]'));
    expect(card).toContain("납부세액공제§58");
    expect(card).toContain("외국납부세액공제§59");
    expect(card).toContain("납부세액공제 = Min(");
    expect(card).toContain("(산출세액 + 세대생략 할증) − 납부세액공제");
    expect(card).not.toMatch(/증여세액공제|§28|§29/);
    const node = GIFT_PRINT_SECTIONS.flatMap((g) => g.children).find((c) => c.id === "tax-credit")!;
    expect(node.label).toBe("세액공제 상세 (§58·§69)");
  });
  it("상속세 카드의 신고세액공제 산식은 「증여세액공제」 그대로", () => {
    const credit = calcInheritanceTax({
      decedentType: "resident", deathDate: DEATH, estateItems: [cash("1", 30e8)], heirs: [GAP], funeralExpense: 0, funeralIncludesBongan: false,
      debts: 0, preGiftsWithin10Years: [], deductionInput: { heirs: [GAP] }, creditInput: { isFiledOnTime: true },
    } as unknown as InheritanceTaxInput).creditDetail;
    const { container } = render(createElement(TaxCreditBreakdownCard, { credit, taxBeforeCredit: 1, isInheritance: true }));
    expect(text(container)).toContain("(산출세액 + 세대생략 할증) − 증여세액공제");
  });
});

describe("15 — 사전증여재산 명세의 특례 행 산출세액", () => {
  it.each(["startup", "family_business"] as const)("%s — 입력한 특례 증여세액", (specialTreatmentType) => {
    const g = {
      giftDate: "2024-03-01", giftAmount: 1e9, giftTaxBase: 5e8, giftTaxPaid: 50_000_000, isHeir: true, doneeId: "gap",
      doneeRelation: "lineal_descendant", propertyCategory: "cash", specialTreatmentType,
    } as unknown as PriorGift;
    const { container } = inherit([GAP, EUL], [cash("1", 30e8)], [g]);
    const row = [...container.querySelectorAll('[data-print-id="prior-gift-filing"] tbody tr')].find((tr) => text(tr).includes("2024-03-01"))!;
    const cells = [...row.querySelectorAll("td")].map((td) => text(td).trim());
    expect(cells[5]).toContain("50,000,000");
    const sum = [...container.querySelectorAll('[data-testid="prior-gift-summary-table"] tbody tr')].find((tr) => text(tr).includes("50,000,000"))!;
    expect(text(sum)).toContain("50,000,000");
  });
});

describe("21 — 배분하지 않은 영리법인 유증", () => {
  const PART = "재산 배분(협의분할)에서 그 법인의 몫을 입력해야";
  it("결과 「주의 사항」에 안내하고 결정세액은 그대로", () => {
    const { result, container } = inherit([GAP, EUL, CORP], [cash("1", 30e8)], [], { legateeAmountNonHeir: 1e9 });
    expect(result.finalTax).toBe(812_860_000);
    expect(result.corporateExemption?.amount ?? 0).toBe(0);
    expect(warningsOf(container)).toContain(PART);
    expect(warningsOf(container)).toContain("법인z");
  });
  it.each([
    ["법인에 배분했으면", [GAP, EUL, CORP], [cash("1", 20e8, "gap"), cash("2", 10e8, "z")], { legateeAmountNonHeir: 1e9 }],
    ["영리법인이 없으면", [GAP, EUL], [cash("1", 30e8)], { legateeAmountNonHeir: 1e9 }],
    ["금액을 넣지 않았으면", [GAP, EUL, CORP], [cash("1", 30e8)], {}],
    ["넣은 금액이 다른 수유자에게 배분한 금액이면", [GAP, CORP, NEPHEW], [cash("1", 20e8, "gap"), cash("2", 10e8, "n")], { legateeAmountNonHeir: 1e9 }],
  ])("%s 안내 없음", (_, heirs, items, ded) => {
    const { result } = inherit(heirs, items, [], ded);
    expect(result.warnings.filter((w) => w.includes(PART))).toEqual([]);
  });

  const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
  const AUTOS: Step4Autos = { spouse: SUGGEST, netFin: SUGGEST, cohabit: { ...SUGGEST, securedDebt: 0 }, farming: SUGGEST, legatee: SUGGEST };
  const step4 = (over: Partial<FormState>) =>
    render(
      <Step4
        form={{ ...INITIAL_FORM, deathDate: DEATH, heirs: [GAP, CORP], estateItems: [cash("1", 30e8)], legateeAmountNonHeir: "1,000,000,000", ...over } as FormState}
        set={() => {}}
        autos={AUTOS}
      />,
    );
  it("상속포기 금액도 직접 넣었을 때 — 넣은 유증 금액이 손녀에게 배분한 금액이면 입력 화면·결과 모두 안내 없음", () => {
    const heirs = [GAP, { ...NEPHEW, name: "손녀", isGenerationSkipBeneficiary: true } as Heir, CORP];
    const estateItems = [cash("1", 10e8, "gap"), cash("2", 10e8, "n")];
    const { result } = inherit(heirs, estateItems, [], { legateeAmountNonHeir: 1e9, heirWaiverAmount: 15e8 });
    expect(result.warnings.filter((w) => w.includes(PART))).toEqual([]);
    cleanup();
    const auto = suggestSection24Amounts(estateItems, heirs, undefined, { deathDate: DEATH }, 15e8);
    expect(auto.legatee.value).toBe(5e8); // 1호 칸의 자동값은 2호와 겹치는 5억을 뺀 금액
    const view = (autos: Step4Autos, typed: string) =>
      render(
        <Step4
          form={{ ...INITIAL_FORM, deathDate: DEATH, heirs, estateItems, legateeAmountNonHeir: typed, heirWaiverAmount: "1,500,000,000" } as FormState}
          set={() => {}}
          autos={autos}
        />,
      );
    const autos = { ...AUTOS, legatee: auto.legatee, legateeAllocated: auto.legateeAllocated };
    expect(view(autos, "1,000,000,000").queryByTestId("corporate-bequest-unallocated-notice")).toBeNull();
    cleanup();
    expect(text(view(autos, "1,500,000,000").getByTestId("corporate-bequest-unallocated-notice"))).toContain(PART);
  });
  it("입력 화면 — 유증 금액 칸 아래에 같은 안내, 배분하거나 금액을 비우면 사라진다", () => {
    expect(text(step4({}).getByTestId("corporate-bequest-unallocated-notice"))).toContain(PART);
    cleanup();
    expect(step4({ estateItems: [cash("1", 30e8, "z")] }).queryByTestId("corporate-bequest-unallocated-notice")).toBeNull();
    cleanup();
    expect(step4({ legateeAmountNonHeir: "", deductionChecklistOverrides: { legatee: true } }).queryByTestId("corporate-bequest-unallocated-notice")).toBeNull();
  });
});
