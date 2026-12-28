/**
 * 상속인이 아닌 곳이 재산을 받은 사건에서 비과세·불산입 항목의 받은 사람 미선택 차단 (상속공제 리뷰 N-07).
 *
 * 미선택이면 그 금액을 법정상속분으로 상속인에게 나눠, 받은 재산이 §24 1호에서 다시 빠진다
 * (제도46014-10995 「불산입하는 출연재산가액은 차감하지 아니하는 것」).
 * ⑧ validate · ⑫ Zod · 마법사 단계 진행이 같은 술어를 쓴다.
 */
import { describe, expect, it } from "vitest";

import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { exemptRecipientUnassignedIssue } from "@/lib/calc/inheritance-validate-exemption";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem, ExemptionCheckedItem, Heir, InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const CHILD: Heir = { id: "c", relation: "child", name: "자녀", birthDate: "1975-01-01", gender: "male" };
const FOUNDATION: Heir = { id: "f", relation: "corporate", name: "행복재단", isForProfit: false };
const COMPANY: Heir = { id: "p", relation: "corporate", name: "주식회사", isForProfit: true, shareholders: [] };
/** 「법인」 카드를 더한 직후 — 「영리법인 여부」를 끄지 않은 공익재단 */
const DEFAULT_TOGGLE: Heir = { id: "f", relation: "corporate", name: "행복재단", shareholders: [] };
const NEIGHBOR: Heir = { id: "n", relation: "legatee", name: "이웃", birthDate: "1960-01-01", gender: "male" };
const GRANDCHILD: Heir = {
  id: "g", relation: "legatee", name: "손자", birthDate: "2000-01-01", gender: "male", isGenerationSkipBeneficiary: true,
};

const cash = (id: string, heirId: string, amount: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: amount, heirAllocations: [{ heirId, amount }] }) as EstateItem;
const exempt = (ruleId: string, claimedAmount: number, to?: string): ExemptionCheckedItem => ({
  ruleId, claimedAmount, ...(to ? { heirAllocations: [{ heirId: to, amount: claimedAmount }] } : {}),
});

interface Case { heirs: Heir[]; estateItems: EstateItem[]; exemptions: ExemptionCheckedItem[] }

const BASE: Case = {
  heirs: [CHILD, FOUNDATION],
  estateItems: [cash("가", "f", 4 * E), cash("나", "c", 6 * E)],
  exemptions: [exempt("inh_public_interest", 4 * E)],
};

const body = ({ heirs, estateItems, exemptions }: Case) => ({
  decedentType: "resident", deathDate: "2026-06-01", estateItems, exemptions, preGiftsWithin10Years: [],
  funeralExpense: 0, funeralIncludesBongan: false, debts: 0, heirs, deductionInput: { heirs },
  creditInput: { isFiledOnTime: true },
});

const issue = (c: Case) => exemptRecipientUnassignedIssue(c.exemptions, c.estateItems, c.heirs);
const v8 = (c: Case) => validateInheritanceTaxInput(body(c) as unknown as InheritanceTaxInput);
const v12 = (c: Case) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(c))));
  return z.success ? [] : z.error.issues.map((i) => i.message);
};
const step = (c: Case) =>
  collectStepErrors(2, {
    ...INITIAL_FORM, deathDate: "2026-06-01", heirs: c.heirs, estateItems: c.estateItems, exemptionItems: c.exemptions,
  });

const BLOCKED: [string, Case][] = [
  ["공익법인 출연 — 받은 사람 미선택", BASE],
  ["협의분할만 켜고 아무도 안 고름", { ...BASE, exemptions: [{ ...exempt("inh_public_interest", 4 * E), heirAllocations: [] }] }],
  ["공익신탁", { ...BASE, exemptions: [exempt("inh_public_trust", 4 * E)] }],
  ["국가 유증", { ...BASE, exemptions: [exempt("inh_state_bequest", 4 * E)] }],
  ["정당 유증", { ...BASE, exemptions: [exempt("inh_political_party", 4 * E)] }],
  ["근로복지기금 유증", { ...BASE, exemptions: [exempt("inh_welfare_fund_bequest", 4 * E)] }],
  ["「영리법인 여부」를 끄지 않은 공익재단", { ...BASE, heirs: [CHILD, DEFAULT_TOGGLE] }],
  ["불우한 자 유증 — 개인 수유자", {
    heirs: [CHILD, NEIGHBOR], estateItems: [cash("가", "n", 4 * E), cash("나", "c", 6 * E)],
    exemptions: [exempt("inh_disaster_relief", 4 * E)],
  }],
  ["불우한 자 유증 — 비영리법인", { ...BASE, exemptions: [exempt("inh_disaster_relief", 4 * E)] }],
  ["항목이 둘 — 앞 항목은 골랐고 뒤 항목만 미선택", {
    ...BASE, exemptions: [exempt("inh_public_interest", 3 * E, "f"), exempt("inh_state_bequest", 1 * E)],
  }],
];

const ALLOWED: [string, Case][] = [
  ["법인을 받은 사람으로 고름", { ...BASE, exemptions: [exempt("inh_public_interest", 4 * E, "f")] }],
  ["상속인 출연 — 상속인을 고름(법인은 따로 유증받음)", { ...BASE, exemptions: [exempt("inh_public_interest", 1 * E, "c")] }],
  ["비영리법인이 받은 재산 없음", { ...BASE, estateItems: [cash("나", "c", 10 * E)] }],
  ["영리법인 유증 + 상속인 출연 — 상속인을 고름", {
    heirs: [CHILD, COMPANY], estateItems: [cash("가", "p", 4 * E), cash("나", "c", 6 * E)],
    exemptions: [exempt("inh_public_interest", 1 * E, "c")],
  }],
  ["개인 수유자가 재산을 받았어도 단체가 받는 항목은 막지 않는다", {
    heirs: [CHILD, GRANDCHILD], estateItems: [cash("가", "g", 1 * E), cash("나", "c", 9 * E)],
    exemptions: [exempt("inh_state_bequest", 1 * E)],
  }],
  ["이재구호 — 상속인 아닌 곳이 받은 재산 없음", {
    ...BASE, estateItems: [cash("나", "c", 10 * E)], exemptions: [exempt("inh_disaster_relief", 1 * E)],
  }],
  ["상속인만 받을 수 있는 항목(족보·제구)", { ...BASE, exemptions: [exempt("inh_ritual_items", 10_000_000)] }],
  ["청구액 0", { ...BASE, exemptions: [exempt("inh_public_interest", 0)] }],
];

describe("N-07 — 받은 사람 미선택 차단", () => {
  it.each(BLOCKED)("%s → 술어·⑧·⑫·단계 진행이 같은 문구로 막는다", (_n, c) => {
    const message = issue(c)!;
    expect(message).toContain(c.heirs.some((h) => h.id === "n") ? "「이웃」" : "「행복재단」");
    expect(message).toContain("협의분할");
    expect(message.includes("「영리법인 여부」")).toBe(c.heirs.includes(DEFAULT_TOGGLE));
    expect(v8(c)).toBe(message);
    expect(v12(c)).toContain(message);
    expect(step(c)).toContain(message);
  });

  it.each(ALLOWED)("%s → 막지 않는다", (_n, c) => {
    expect(issue(c)).toBeNull();
    expect(v8(c)).toBeNull();
    expect(v12(c)).toEqual([]);
    expect(step(c).filter((m) => m.includes("받은 사람"))).toEqual([]);
  });

  it("금액 0원 배분만 있으면 미선택이다 (API 직접 요청)", () => {
    const c = { ...BASE, exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 4 * E, heirAllocations: [{ heirId: "f", amount: 0 }] }] };
    expect(v12(c)).toContain(issue(c)!);
  });

  it("막는 이유 — 미선택이면 출연재산이 종합한도에서 다시 빠진다", () => {
    const run = (c: Case) => calcInheritanceTax(body(c) as unknown as InheritanceTaxInput);
    expect(run(BASE).finalTax).toBe(67_900_000);
    expect(run(ALLOWED[0][1]).finalTax).toBe(9_215_000);
  });
});
