/**
 * N-07 — 상속인·수유자가 아닌 사람에게 배분하면 막는다 (사용자 결정 2026-12-25)
 *
 * 배부 엔진은 비납부 자연인(며느리·사위·후순위 혈족)에게 배분한 재산·채무·추정상속재산·비과세를 0으로 두고, 그 몫의
 * 세액이 다른 상속인에게 간다. ⑧·단계 진행·⑫가 같은 술어(`nonPayerAllocationIssues`)로 막는다.
 * 기대 표(blocked)는 상증법 §2 4호·5호, 민법 §1000·§1001·§1003으로 손으로 적은 것이다 — 술어를 불러 만들지 않는다.
 * 후순위 혈족(junior)은 선순위가 모두 상속을 포기하면 상속인이 된다 — 선순위 카드의 「상속포기」(isHeir: false)로만 풀린다.
 * 배우자가 포기하지 않았으면 자녀가 모두 포기해도 배우자가 단독상속인이라(대법원 2020그42) 그대로 막는다.
 */
import { describe, it, expect } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import { changeHeirRelation } from "@/components/calc/HeirEditor";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-03-04";
const H = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1975-03-03",
  gender: "male",
  ...over,
});
const CHILDREN = [H("자녀1", "child"), H("자녀2", "child")];
const renounce = (h: Heir): Heir => ({ ...h, isHeir: false });

/** 대상 카드 X — 자녀 2명이 함께 있을 때 배분을 막아야 하는가 */
const CARDS: { title: string; heir: Heir; blocked: boolean; junior?: true }[] = [
  { title: "배우자", heir: H("엑스", "spouse"), blocked: false },
  { title: "자녀", heir: H("엑스", "child"), blocked: false },
  { title: "직계존속(자녀가 있어 후순위)", heir: H("엑스", "lineal_ascendant"), blocked: true, junior: true },
  { title: "형제자매(자녀가 있어 후순위)", heir: H("엑스", "sibling"), blocked: true, junior: true },
  { title: "기타(며느리·사위)", heir: H("엑스", "other", { isHeir: false }), blocked: true },
  { title: "기타 + 상속인 여부 켬(자녀가 있어 후순위)", heir: H("엑스", "other", { isHeir: true }), blocked: true, junior: true },
  { title: "수유자", heir: H("엑스", "legatee"), blocked: false },
  { title: "영리법인", heir: { id: "엑스", name: "엑스", relation: "corporate" }, blocked: false },
  { title: "비영리법인", heir: { id: "엑스", name: "엑스", relation: "corporate", isForProfit: false }, blocked: false },
  { title: "상속포기 자녀", heir: H("엑스", "child", { isHeir: false }), blocked: false },
  // 자녀가 있으면 포기와 관계없이 상속인이 아니다 — 종전에는 포기 표시만으로 납부의무자로 보아 배부세액이 달라졌다
  { title: "상속포기 직계존속(자녀가 있어 후순위)", heir: H("엑스", "lineal_ascendant", { isHeir: false }), blocked: true },
  {
    title: "대습상속인(사망한 자녀의 배우자, isHeir:false 잔재)",
    heir: H("엑스", "other", {
      isHeir: false,
      substituteGroupId: "subst-1",
      substituteForRelation: "child",
      substituteRole: "spouse",
    }),
    blocked: false,
  },
  {
    title: "대습상속인(사망한 형제자매 갈음 — 자녀가 있어 후순위)",
    heir: H("엑스", "other", {
      substituteGroupId: "subst-1",
      substituteForRelation: "sibling",
      substituteRole: "descendant",
    }),
    blocked: true,
    junior: true,
  },
];

const to = (heirId: string, amount: number) => [{ heirId, amount }];
type Alloc = Pick<InheritanceTaxInput, "estateItems" | "debtItems" | "presumedItems" | "exemptions">;
const ESTATE = [{ id: "e1", category: "cash" as const, name: "예금", marketValue: 2_400_000_000 }];

/** 배분 4종 — 각각 X에게만 배분한다. 이름 = 차단 문구에 나오는 항목 */
const KINDS: { title: string; step: number; path: string; label: string; make: (id: string, amount: number) => Alloc }[] = [
  {
    title: "상속재산",
    step: 1,
    path: "estateItems.0.heirAllocations",
    label: "자산 「예금」",
    make: (id, amount) => ({ estateItems: [{ ...ESTATE[0], marketValue: amount || 2_400_000_000, heirAllocations: to(id, amount) }] }),
  },
  {
    title: "채무",
    step: 2,
    path: "debtItems.0.heirAllocations",
    label: "채무 「은행대출」",
    make: (id, amount) => ({
      estateItems: ESTATE,
      debtItems: [{ id: "d1", category: "financial", name: "은행대출", amount, heirAllocations: to(id, amount) }],
    }),
  },
  {
    title: "추정상속재산",
    step: 1,
    path: "presumedItems.0.heirAllocations",
    label: "추정상속재산 「현금·예금·유가증권 인출·처분액」",
    make: (id, amount) => ({
      estateItems: ESTATE,
      // 1년 이내 10억 인출·사용처 확인 0 → 가산액 = 10억 − min(10억 × 20%, 2억) = 8억
      presumedItems: [
        { id: "p1", category: "deposit", amountWithin1Y: 1_000_000_000, amountWithin2Y: 0, verifiedUseAmount: 0, heirAllocations: to(id, amount) },
      ],
    }),
  },
  {
    title: "비과세",
    step: 2,
    path: "exemptions.0.heirAllocations",
    label: "비과세·불산입 「",
    make: (id, amount) => ({
      estateItems: ESTATE,
      exemptions: [{ ruleId: "inh_disaster_relief", claimedAmount: amount, heirAllocations: to(id, amount) }],
    }),
  },
];

const inputOf = (heirs: Heir[], alloc: Alloc): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    funeralExpense: 0,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
    ...alloc,
  }) as unknown as InheritanceTaxInput;
const formOf = (heirs: Heir[], alloc: Alloc): FormState => ({
  ...INITIAL_FORM,
  deathDate: DEATH,
  heirs,
  estateItems: alloc.estateItems,
  debtItems: alloc.debtItems,
  presumedItems: alloc.presumedItems ?? [],
  exemptionItems: alloc.exemptions ?? [],
});
/** ⑫ 배분 경로 오류만 */
const zodAllocationIssues = (input: InheritanceTaxInput) => {
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};

const NOT_PAYER = "이 상속의 상속인·수유자가 아닙니다";

describe("[N-07] 관계 × 배분 4종 — ⑧·단계 진행·⑫가 같이 막는다", () => {
  for (const card of CARDS) {
    for (const kind of KINDS) {
      // 영리법인·수유자·비영리법인 × 추정상속재산은 다른 술어(N-20 · Q-19)가 ⑧·단계 진행·⑫에서 막는다 — 2단계에 해제 버튼이 있다
      const presumedKind = ["영리법인", "수유자", "비영리법인"].includes(card.title) ? card.title : null;
      const nonHeirPresumed = presumedKind !== null && kind.title === "추정상속재산";
      it(`${card.title} × ${kind.title} → ${card.blocked || nonHeirPresumed ? "차단" : "통과"}`, () => {
        const heirs = [...CHILDREN, card.heir];
        const made = kind.make(card.heir.id, 800_000_000);
        // 배분을 받는 사람의 비과세는 받은 재산 범위 안이어야 한다(받은 재산 초과는 별도 차단)
        const alloc =
          kind.title === "비과세" && !card.blocked
            ? { ...made, estateItems: [{ ...ESTATE[0], heirAllocations: [...to(card.heir.id, 800_000_000), ...to("자녀1", 1_600_000_000)] }] }
            : made;
        const input = inputOf(heirs, alloc);
        const fe = validateInheritanceTaxInput(input);
        const zod = zodAllocationIssues(input);
        const step = collectStepErrors(kind.step, formOf(heirs, alloc));
        if (nonHeirPresumed) {
          expect(fe).toContain(`「엑스」(${presumedKind})에게는 배분할 수 없습니다`);
          expect(zod).toEqual([{ path: kind.path, message: fe }]);
          expect(step).toEqual([fe]);
          return;
        }
        if (!card.blocked) {
          expect(fe).toBeNull();
          expect(zod).toEqual([]);
          expect(step).toEqual([]);
          return;
        }
        expect(fe).toContain(NOT_PAYER);
        expect(fe).toContain(kind.label);
        expect(fe).toContain("「엑스」");
        // 추정상속재산은 수유자에게도 배분할 수 없어(Q-19) 「수유자로 바꾸세요」를 말하지 않는다
        if (kind.title === "추정상속재산") expect(fe).not.toContain("「관계 변경」에서 수유자로 바꾸세요");
        else expect(fe).toContain("「관계 변경」에서 수유자로 바꾸세요");
        expect(step).toEqual([fe]);
        expect(zod).toEqual([{ path: kind.path, message: fe }]);

        // 「상속포기 후순위 상속」 금액(§24 2호)만으로는 풀리지 않는다
        const waived = { ...input, deductionInput: { ...input.deductionInput, heirWaiverAmount: 800_000_000 } };
        expect(validateInheritanceTaxInput(waived)).toBe(fe);
        expect(zodAllocationIssues(waived)).toEqual([{ path: kind.path, message: fe }]);
        if (!card.junior) return;

        // 자녀 전원의 「상속포기」를 켜면 풀린다
        const renounced = [...CHILDREN.map(renounce), card.heir];
        expect(validateInheritanceTaxInput(inputOf(renounced, alloc))).toBeNull();
        expect(zodAllocationIssues(inputOf(renounced, alloc))).toEqual([]);
        expect(collectStepErrors(kind.step, formOf(renounced, alloc))).toEqual([]);
        // 한 명이라도 남으면 막는다
        const partly = [renounce(CHILDREN[0]), CHILDREN[1], card.heir];
        expect(validateInheritanceTaxInput(inputOf(partly, alloc))).toContain(NOT_PAYER);

        // 배우자가 남아 있으면 막고, 배우자도 포기하면 풀린다
        const SPOUSE = H("배우자", "spouse");
        const withSpouse = [...renounced, SPOUSE];
        const spouseFe = validateInheritanceTaxInput(inputOf(withSpouse, alloc));
        expect(spouseFe).toContain(
          card.heir.relation === "lineal_ascendant"
            ? "자녀가 모두 포기해도 배우자가 상속하면 배우자가 단독상속인입니다(대법원 2020그42)."
            : "배우자가 상속하면 후순위는 상속인이 되지 않습니다(민법 §1003①).",
        );
        expect(collectStepErrors(kind.step, formOf(withSpouse, alloc))).toEqual([spouseFe]);
        expect(zodAllocationIssues(inputOf(withSpouse, alloc))).toEqual([{ path: kind.path, message: spouseFe }]);
        expect(validateInheritanceTaxInput(inputOf([...renounced, renounce(SPOUSE)], alloc))).toBeNull();
      });
    }
  }
});

describe("[N-07] 막지 않는 입력", () => {
  const SON_IN_LAW = H("사위", "other", { isHeir: false });
  const heirs = [...CHILDREN, SON_IN_LAW];

  it("금액 0 배분은 계산에 쓰이지 않으므로 막지 않는다(상속재산)", () => {
    const alloc: Alloc = {
      estateItems: [{ ...ESTATE[0], heirAllocations: [{ heirId: "자녀1", amount: 2_400_000_000 }, { heirId: "사위", amount: 0 }] }],
    };
    expect(validateInheritanceTaxInput(inputOf(heirs, alloc))).toBeNull();
    expect(collectStepErrors(1, formOf(heirs, alloc))).toEqual([]);
  });

  it("추정상속재산 가산액이 0이면 막지 않는다 — 배분 칸이 화면에 없고 엔진도 읽지 않는다", () => {
    // 1년 이내 1억 < 2억 → 소명대상 아님
    const alloc: Alloc = {
      estateItems: ESTATE,
      presumedItems: [
        { id: "p1", category: "deposit", amountWithin1Y: 100_000_000, amountWithin2Y: 0, verifiedUseAmount: 0, heirAllocations: to("사위", 50_000_000) },
      ],
    };
    expect(validateInheritanceTaxInput(inputOf(heirs, alloc))).toBeNull();
    expect(zodAllocationIssues(inputOf(heirs, alloc))).toEqual([]);
    expect(collectStepErrors(1, formOf(heirs, alloc))).toEqual([]);
  });

  it("사전증여만 받은 사위 카드는 그대로 계산할 수 있다", () => {
    const gift = {
      giftDate: "2022-06-01",
      isHeir: false,
      beneficiaryType: "legatee" as const,
      doneeRelation: "other_relative" as const,
      doneeId: "사위",
      giftAmount: 100_000_000,
      giftTaxPaid: 9_000_000,
      giftTaxBase: 90_000_000,
    };
    const base = inputOf(heirs, { estateItems: ESTATE });
    const input = { ...base, preGiftsWithin10Years: [gift], creditInput: { ...base.creditInput, priorGifts: [gift] } } as InheritanceTaxInput;
    expect(validateInheritanceTaxInput(input)).toBeNull();
    expect(zodAllocationIssues(input)).toEqual([]);
  });

  it("자녀·배우자가 없으면 형제자매는 상속인이라 통과한다", () => {
    const sib = [H("형", "sibling")];
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("형", 2_400_000_000) }] };
    expect(validateInheritanceTaxInput(inputOf(sib, alloc))).toBeNull();
    expect(collectStepErrors(1, formOf(sib, alloc))).toEqual([]);
  });

  it("혼자인 기타 카드 — 상속인 여부를 끄면 막고 켜면 통과한다", () => {
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("조카", 2_400_000_000) }] };
    const off = validateInheritanceTaxInput(inputOf([H("조카", "other", { isHeir: false })], alloc));
    expect(off).toContain("「상속인 여부」나 「대습상속인」을 켜세요");
    expect(validateInheritanceTaxInput(inputOf([H("조카", "other", { isHeir: true })], alloc))).toBeNull();
  });
});

describe("[N-07] 단계·문구", () => {
  const SON_IN_LAW = H("사위", "other", { isHeir: false });
  const heirs = [...CHILDREN, SON_IN_LAW];

  it("주식(stockItems)에 배분한 것도 상속재산 단계에서 막는다", () => {
    const stock = {
      id: "s1",
      category: "listed_stock" as const,
      name: "상장주식",
      listedStockAvgPrice: 1_000,
      listedStockShares: 1_000,
      heirAllocations: to("사위", 1_000_000),
    };
    const form = { ...formOf(heirs, { estateItems: ESTATE }), stockItems: [stock] };
    expect(collectStepErrors(1, form)).toEqual([expect.stringContaining("자산 「상장주식」")]);
  });

  it("한 단계의 항목을 모두 알린다", () => {
    const alloc: Alloc = {
      estateItems: ESTATE,
      exemptions: [{ ruleId: "inh_disaster_relief", claimedAmount: 1_000_000, heirAllocations: to("사위", 1_000_000) }],
      debtItems: [
        { id: "d1", category: "funeral", name: "장례식장", amount: 5_000_000, heirAllocations: to("사위", 5_000_000) },
        { id: "d2", category: "tax", name: "재산세", amount: 2_000_000, heirAllocations: to("사위", 2_000_000) },
      ],
    };
    const step = collectStepErrors(2, formOf(heirs, alloc));
    expect(step).toHaveLength(3);
    expect(step[1]).toContain("장례비 「장례식장」");
    expect(step[2]).toContain("공과금 「재산세」");
    // 상속재산 단계에는 나오지 않는다(고칠 칸이 있는 단계에서만)
    expect(collectStepErrors(1, formOf(heirs, alloc))).toEqual([]);
  });

  it("상속재산 문구 전문 — 사위(기타)", () => {
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("사위", 2_400_000_000) }] };
    expect(validateInheritanceTaxInput(inputOf(heirs, alloc))).toBe(
      "자산 「예금」: 배분받은 「사위」(기타)은(는) 이 상속의 상속인·수유자가 아닙니다. " +
        "유증·사인증여 등을 받은 사람이면 1단계 「상속인 편집」의 「관계 변경」에서 수유자로 바꾸세요. " +
        "손자녀이면 수유자로 바꾼 뒤 「세대생략 할증 대상」도 켜세요. " +
        "상속인이면 같은 창에서 「상속인 여부」나 「대습상속인」을 켜세요. " +
        "상속인이 받은 재산을 넘겨준 것이면 그 상속인에게 배분하세요. (상증법 §2 5호 · 상증법 §3의2①)",
    );
  });

  it("상속재산 문구 전문 — 선순위가 있는 모(직계존속): 선순위의 상속포기로 상속인이 된 경우를 함께 안내한다", () => {
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("모", 2_400_000_000) }] };
    expect(validateInheritanceTaxInput(inputOf([...CHILDREN, H("모", "lineal_ascendant")], alloc))).toBe(
      "자산 「예금」: 배분받은 「모」(직계존속)은(는) 이 상속의 상속인·수유자가 아닙니다. " +
        "유증·사인증여 등을 받은 사람이면 1단계 「상속인 편집」의 「관계 변경」에서 수유자로 바꾸세요. " +
        "선순위 상속인이 모두 상속을 포기해 상속인이 됐으면 1단계 「상속인 편집」에서 선순위 상속인의 「상속포기」를 켜세요. " +
        "상속인이 받은 재산을 넘겨준 것이면 그 상속인에게 배분하세요. (상증법 §2 5호 · 상증법 §3의2①)",
    );
  });

  it("「상속포기」 칸이 없는 선순위(형제자매·대습상속인)는 카드를 지우고 §24 2호 금액을 넣으라고 안내한다", () => {
    const COUSIN = H("사촌", "other", { isHeir: true });
    const SUB = H("손녀", "other", { substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant" });
    const TOGGLE = "1단계 「상속인 편집」에서 선순위 상속인의 「상속포기」를 켜세요.";
    const REMOVE =
      "「상속포기」 칸이 없는 선순위 상속인은 1단계에서 카드를 지우고, 5단계 「상속포기 후순위 상속」에 자동 반영 금액이 없으면 후순위가 상속받은 재산가액을 넣으세요.";
    const SPOUSE_NOTE = "배우자가 상속하면 배우자가 단독상속인입니다(대법원 2020그42)";
    const SUB_NOTE = "대습상속인이 포기한 경우도 같은지는 확인 필요입니다.";
    const shown = (seniors: Heir[], h: Heir) => {
      const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to(h.id, 2_400_000_000) }] };
      const [message] = collectStepErrors(1, formOf([...seniors, h], alloc));
      return [TOGGLE, REMOVE, SPOUSE_NOTE, SUB_NOTE].map((x) => message.includes(x));
    };
    expect(shown([H("형", "sibling")], COUSIN)).toEqual([false, true, false, false]);
    expect(shown([SUB], H("모", "lineal_ascendant"))).toEqual([false, true, false, false]);
    expect(shown([CHILDREN[0], SUB], H("모", "lineal_ascendant"))).toEqual([true, true, false, false]);
    expect(shown([H("처", "spouse"), CHILDREN[0]], H("모", "lineal_ascendant"))).toEqual([true, false, true, false]);
    // 2020그42는 자녀 전부의 포기만 다뤘다 — 대습상속인이 앞 순위이면 단정하지 않는다
    expect(shown([H("처", "spouse"), SUB], H("모", "lineal_ascendant"))).toEqual([true, true, true, true]);
    // 자녀가 포기한 뒤에는 다음 선순위를 안내한다
    expect(shown([renounce(CHILDREN[0]), H("형", "sibling")], COUSIN)).toEqual([false, true, false, false]);
  });

  it("상속포기 안내는 선순위가 없으면 상속인이 되는 사람에게만 나온다 — 상속인 여부를 끈 기타(사위)에는 나오지 않는다", () => {
    const shown = CARDS.filter((c) => c.blocked).map((c) => {
      const message = validateInheritanceTaxInput(inputOf([...CHILDREN, c.heir], KINDS[0].make(c.heir.id, 800_000_000)));
      return [c.title, message!.includes("상속을 포기해 상속인이 됐으면")];
    });
    expect(shown).toEqual([
      ["직계존속(자녀가 있어 후순위)", true],
      ["형제자매(자녀가 있어 후순위)", true],
      ["기타(며느리·사위)", false],
      ["기타 + 상속인 여부 켬(자녀가 있어 후순위)", true],
      ["상속포기 직계존속(자녀가 있어 후순위)", false],
      ["대습상속인(사망한 형제자매 갈음 — 자녀가 있어 후순위)", true],
    ]);
  });

  it("원래 상속순위를 고르지 않은 대습상속인 — 수유자가 아니라 순위를 고르라고 안내한다(⑧은 대습 검증 문구가 먼저)", () => {
    const sub = H("손녀", "other", { substituteGroupId: "subst-1" });
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("손녀", 2_400_000_000) }] };
    const [step] = collectStepErrors(1, formOf([...CHILDREN, sub], alloc));
    expect(step).toContain("대습상속인의 원래 상속순위를 고르지 않아");
    expect(step).not.toContain("수유자로 바꾸세요");
    expect(validateInheritanceTaxInput(inputOf([...CHILDREN, sub], alloc))).toBe(
      "손녀 — 대습상속인의 원래순위(사망 자녀/형제)를 선택하세요",
    );
  });

  it("사전증여도 받은 사위 — 수유자로 바꾸면 피상속인과의 관계를 고르라고 하고, 고르면 통과한다(막다른 길 없음)", () => {
    const gift: PriorGift = {
      giftDate: "2022-06-01",
      isHeir: false,
      beneficiaryType: "legatee",
      doneeRelation: "other_relative",
      doneeId: "사위",
      giftAmount: 100_000_000,
      giftTaxPaid: 9_000_000,
    };
    const alloc: Alloc = { estateItems: [{ ...ESTATE[0], heirAllocations: to("사위", 2_400_000_000) }] };
    const check = (legatee: Heir) => {
      const next = [...CHILDREN, legatee];
      const form = pruneOrphanHeirReferences({ ...formOf(next, alloc), priorGifts: [gift] }, heirs);
      const base = inputOf(next, { estateItems: form.estateItems });
      const input = { ...base, preGiftsWithin10Years: form.priorGifts, creditInput: { ...base.creditInput, priorGifts: form.priorGifts } };
      return { fe: validateInheritanceTaxInput(input as InheritanceTaxInput), step0: collectStepErrors(0, form) };
    };
    const legatee = changeHeirRelation(SON_IN_LAW, "legatee");
    const before = check(legatee);
    expect(before.fe).toContain("피상속인과의 관계를 1단계 「피상속인·상속인」의 수유자 카드에서 고르세요");
    expect(before.step0).toHaveLength(1);
    expect(check({ ...legatee, legateeKinship: "other_relative" })).toEqual({ fe: null, step0: [] });
  });

  it("목록에 없는 상속인 id는 이 규칙 밖이다(참조 검사가 막는다)", () => {
    expect(nonPayerAllocationIssues({ heirs, estateItems: [{ ...ESTATE[0], heirAllocations: to("없는사람", 1) }] })).toEqual([]);
  });
});
