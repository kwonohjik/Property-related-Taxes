/**
 * 받은 재산·상속재산을 넘는 입력과 대습 원래순위 입력의 차단 — ⑧ validate · ⑫ Zod · 마법사 단계 진행이 같은 술어를 쓴다.
 *
 *  - 협의분할로 배분한 비과세·불산입 > 그 사람이 받은 재산: 과세가액 상당액이 0에서 잘려 배부표 합계가 과세가액과 어긋났다.
 *  - 순 금융재산(§22)·영농상속재산(§18의3) 직접 입력 > 상속재산가액: 없는 재산이 공제됐다.
 *  - 대습 원래순위 빈칸(⑫·1단계) · 같은 피대습자를 두 그룹으로 나눠 적은 입력.
 */
import { describe, expect, it } from "vitest";

import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type {
  EstateItem, ExemptionCheckedItem, Heir, InheritanceTaxInput, PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const SPOUSE: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1950-01-01", gender: "female" };
const A: Heir = { id: "a", relation: "child", name: "자녀A", birthDate: "1975-01-01", gender: "male" };
const B: Heir = { id: "b", relation: "child", name: "자녀B", birthDate: "1977-01-01", gender: "male" };
const cash = (id: string, amount: number, to?: [string, number][]): EstateItem =>
  ({
    id, category: "cash", name: id, marketValue: amount,
    ...(to ? { heirAllocations: to.map(([heirId, v]) => ({ heirId, amount: v })) } : {}),
  }) as EstateItem;
const exempt = (ruleId: string, claimedAmount: number, to?: string): ExemptionCheckedItem => ({
  ruleId, claimedAmount, ...(to ? { heirAllocations: [{ heirId: to, amount: claimedAmount }] } : {}),
});

interface Case {
  heirs?: Heir[];
  decedentType?: "resident" | "non_resident";
  estateItems: EstateItem[];
  exemptions?: ExemptionCheckedItem[];
  presumedItems?: PresumedInheritanceItem[];
  netFinancialAssets?: number;
  farmingAssetValue?: number;
}

const body = (c: Case) => ({
  decedentType: c.decedentType ?? "resident", deathDate: "2026-06-01", estateItems: c.estateItems,
  exemptions: c.exemptions ?? [], preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
  ...(c.presumedItems ? { presumedItems: c.presumedItems } : {}),
  heirs: c.heirs ?? [A, B],
  deductionInput: {
    heirs: c.heirs ?? [A, B], netFinancialAssets: c.netFinancialAssets, farmingAssetValue: c.farmingAssetValue,
  },
  creditInput: { isFiledOnTime: true },
});

const v8 = (c: Case) => validateInheritanceTaxInput(body(c) as unknown as InheritanceTaxInput);
const v12 = (c: Case) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(c))));
  return z.success ? [] : z.error.issues.map((i) => i.message);
};
const step = (index: number, c: Case) =>
  collectStepErrors(index, {
    ...INITIAL_FORM, deathDate: "2026-06-01", decedentType: c.decedentType ?? "resident",
    heirs: c.heirs ?? [A, B], estateItems: c.estateItems, exemptionItems: c.exemptions ?? [],
    presumedItems: c.presumedItems ?? [],
    netFinancialAssets: c.netFinancialAssets === undefined ? "" : String(c.netFinancialAssets),
    farmingAssetValue: c.farmingAssetValue === undefined ? "" : String(c.farmingAssetValue),
  });

const SPLIT = [cash("현금", 20 * E, [["a", 1 * E], ["b", 19 * E]])];

describe("비과세·불산입의 상속인별 몫이 받은 재산보다 크면 차단", () => {
  const blocked: [string, Case][] = [
    ["협의분할로 A에게 3억 (A가 받은 재산 1억)", { estateItems: SPLIT, exemptions: [exempt("inh_state_bequest", 3 * E, "a")] }],
    ["받은 재산이 없는 B에게 협의분할로 1억", {
      estateItems: [cash("현금", 10 * E, [["a", 10 * E]])], exemptions: [exempt("inh_state_bequest", 1 * E, "b")],
    }],
    ["두 항목의 합이 받은 재산을 넘음 (불산입 포함)", {
      estateItems: SPLIT,
      exemptions: [exempt("inh_state_bequest", 0.6 * E, "a"), exempt("inh_public_interest", 0.6 * E, "a")],
    }],
  ];
  it.each(blocked)("%s", (_, c) => {
    expect(v8(c)).toContain("받은 재산");
    expect(v12(c).join()).toContain("받은 재산");
    expect(step(2, c).join()).toContain("받은 재산");
  });

  const allowed: [string, Case][] = [
    ["받은 재산과 같은 금액", { estateItems: SPLIT, exemptions: [exempt("inh_state_bequest", 1 * E, "a")] }],
    ["받은 사람에게 배분", { estateItems: SPLIT, exemptions: [exempt("inh_state_bequest", 3 * E, "b")] }],
    ["분할·비과세 모두 법정상속분 (끝수 포함)", {
      heirs: [SPOUSE, A, B],
      estateItems: [cash("현금1", 333_333_333), cash("현금2", 333_333_334), cash("현금3", 333_333_333)],
      exemptions: [exempt("inh_state_bequest", 1_000_000_000)],
    }],
    ["협의분할을 끈 비과세 — 받은 재산이 없는 상속인이 있어도 법정상속분", {
      heirs: [SPOUSE, A, B],
      estateItems: [cash("현금", 20 * E, [["sp", 20 * E]])],
      exemptions: [exempt("inh_state_bequest", 0.1 * E)],
    }],
  ];
  it.each(allowed)("%s → 통과", (_, c) => {
    expect(v8(c)).toBeNull();
    expect(v12(c)).toEqual([]);
    expect(step(2, c).join()).not.toContain("받은 재산");
  });
});

describe("순 금융재산·영농 직접 입력이 상속재산가액보다 크면 차단", () => {
  const estateItems = [cash("현금", 20 * E)];
  it.each([
    ["순 금융재산", { estateItems, netFinancialAssets: 100 * E }],
    ["영농상속재산", { estateItems, farmingAssetValue: 20 * E + 1 }],
  ] as [string, Case][])("%s 초과", (label, c) => {
    expect(v8(c)).toContain(`직접 입력한 ${label}`);
    expect(v12(c).join()).toContain(`직접 입력한 ${label}`);
    expect(step(4, c).join()).toContain(`직접 입력한 ${label}`);
  });

  it.each([
    ["상속재산가액과 같은 금액", { estateItems, netFinancialAssets: 20 * E, farmingAssetValue: 20 * E }],
    ["의제상속재산(보험금)까지 합한 금액", {
      estateItems: [
        cash("현금", 1 * E),
        { id: "i", category: "deposit", name: "보험금", marketValue: 5 * E, deemedCategory: "insurance" } as EstateItem,
      ],
      netFinancialAssets: 6 * E,
    }],
    ["추정상속재산 가산액까지 합한 범위", {
      estateItems: [cash("현금", 1 * E)],
      presumedItems: [{ id: "p", category: "deposit", amountWithin1Y: 10 * E, amountWithin2Y: 0, verifiedUseAmount: 0 } as PresumedInheritanceItem],
      netFinancialAssets: 2 * E,
    }],
    ["비거주자 — 두 공제가 없어 남은 값을 계산에 쓰지 않는다", {
      decedentType: "non_resident", estateItems, netFinancialAssets: 100 * E, farmingAssetValue: 100 * E,
    }],
  ] as [string, Case][])("%s → 막지 않는다", (_, c) => {
    for (const messages of [[v8(c) ?? ""], v12(c), step(4, c)]) expect(messages.join()).not.toContain("직접 입력한");
  });
});

describe("대습 원래순위 — 빈칸·같은 피대습자의 다른 순위", () => {
  const sub = (id: string, group: string, rank: "child" | "sibling" | undefined, ancestor?: string): Heir => ({
    id, relation: "other", isHeir: false, name: id, birthDate: "2000-01-01", gender: "male",
    substituteGroupId: group, substituteForRelation: rank, substituteRole: "descendant",
    ...(ancestor ? { substituteAncestorName: ancestor } : {}),
  });
  const of = (...subs: Heir[]): Case => ({ heirs: [SPOUSE, A, ...subs], estateItems: [cash("현금", 50 * E)] });

  it("원래순위 빈칸 — ⑧·⑫·1단계", () => {
    const c = of(sub("손자1", "s1", undefined));
    expect(v8(c)).toContain("원래순위");
    expect(v12(c).join()).toContain("원래순위");
    expect(step(0, c).join()).toContain("원래순위");
  });

  it.each([
    ["순위가 다른", "sibling"],
    ["순위가 같은", "child"],
  ] as ["순위가 다른" | "순위가 같은", "child" | "sibling"][])("같은 피대습자를 %s 두 그룹으로 — ⑧·⑫·1단계", (_, rank) => {
    const c = of(sub("손자1", "s1", "child", "김갑"), sub("손자2", "s2", rank, "故 김갑"));
    expect(v8(c)).toContain("대습 그룹이 둘 이상");
    expect(v12(c).join()).toContain("대습 그룹이 둘 이상");
    expect(step(0, c).join()).toContain("대습 그룹이 둘 이상");
  });

  it.each([
    ["한 그룹", of(sub("손자1", "s1", "child", "김갑"), sub("손자2", "s1", "child", "김갑"))],
    ["다른 피대습자", of(sub("손자1", "s1", "child", "김갑"), sub("조카", "s2", "sibling", "김을"))],
    ["성명을 적지 않은 두 그룹", of(sub("손자1", "s1", "child"), sub("조카", "s2", "sibling"))],
  ] as [string, Case][])("%s → 통과", (_, c) => {
    expect(v8(c)).toBeNull();
    expect(v12(c)).toEqual([]);
    expect(step(0, c)).toEqual([]);
  });
});
