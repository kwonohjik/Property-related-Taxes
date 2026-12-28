/**
 * ㊺ — 손자녀·4촌·대습상속인에게는 「상속포기」 칸이 없다. 카드를 지우지 말고 재산·채무·장례비를 다른 상속인에게 배분하면
 * 「상속포기」를 켠 것과 같다. 같은 순위가 모두 포기해 다음 순위가 상속하는 경우는 이 방법이 안 된다.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HeirEditor } from "@/components/calc/HeirEditor";
import { GiftRowManualDoneeBlock } from "@/components/calc/prior-gift/GiftRowManualDoneeBlock";
import { Step4DeductionChecklist } from "@/components/calc/inheritance/Step4DeductionChecklist";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { nonPayerFixGuide } from "@/lib/calc/inheritance-required-inputs";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const KEEP = "카드를 지우지 말고";
const H = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1975-03-03",
  gender: "male",
  ...over,
});
const CHILD = H("자녀", "child");
const GRAND = H("손자", "legatee", { birthDate: "2001-01-01", isGenerationSkipBeneficiary: true });
const COUSIN = H("사촌", "other", { isHeir: true });
const SUB = H("대습", "other", { substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant" });
const MOTHER = H("모", "lineal_ascendant", { birthDate: "1945-01-01", gender: "female" });

const editor = (heir: Heir, heirs: Heir[]) =>
  render(<HeirEditor heir={heir} index={0} allHeirs={heirs} deathDate="2025-03-04" onUpdate={() => {}} onRemove={() => {}} />);

describe("상속인 카드 안내", () => {
  it.each([
    ["손자녀(상속인)", GRAND, [H("자녀", "child", { isHeir: false }), GRAND]],
    ["4촌", COUSIN, [COUSIN]],
    ["대습상속인", SUB, [CHILD, SUB]],
  ])("%s — 「상속포기」 칸 대신 배분 방법을 안내한다", (_t, heir, heirs) => {
    editor(heir, heirs);
    expect(screen.getByTestId("heir-renounce-without-toggle-0").textContent).toContain(KEEP);
  });

  it.each([
    ["자녀(「상속포기」 칸이 있음)", CHILD, [CHILD]],
    ["상속인이 아닌 수유자", H("남", "legatee"), [CHILD]],
    ["상속인이 아닌 기타", H("사위", "other", { isHeir: false }), [CHILD]],
  ])("%s — 안내 없음", (_t, heir, heirs) => {
    editor(heir, [...heirs.filter((h) => h.id !== heir.id), heir]);
    expect(screen.queryByTestId("heir-renounce-without-toggle-0")).toBeNull();
  });
});

describe("사전증여·배분 차단·5단계 안내", () => {
  it("수증자를 안 고른 「상속인에게 증여」 행 — 계산할 수 없다고 하지 않고 배분 방법을 적는다", () => {
    const gift = { giftDate: "2020-01-01", isHeir: true, giftAmount: 100_000_000, giftTaxPaid: 0 } as PriorGift;
    render(
      <GiftRowManualDoneeBlock
        gift={gift}
        index={0}
        list={[gift]}
        heirs={[COUSIN]}
        deathDate="2025-03-04"
        onNameChange={() => {}}
        onIsHeirChange={() => {}}
        onRelationChange={() => {}}
      />,
    );
    const text = screen.getByTestId("gift-manual-heir-without-donee-block").textContent!;
    expect(text).toContain(KEEP);
    expect(text).toContain("다음 순위");
    expect(text).not.toContain("아직 계산할 수 없습니다");
  });

  it("배분 차단 — 칸 없는 선순위가 모두 포기해 후순위가 상속하는 경우는 카드를 남기고 배분하는 방법이 안 된다", () => {
    const guide = nonPayerFixGuide(MOTHER, [SUB, MOTHER]);
    expect(guide).toContain("사전증여·유증이 있으면 이 계산기로는 계산할 수 없습니다");
  });

  it("5단계 안내 — 같은 순위에 남는 사람이 있으면 카드를 지우지 않는다", () => {
    render(<Step4DeductionChecklist form={{ ...INITIAL_FORM, heirs: [COUSIN] }} set={() => {}} autoDetected={[] as never} onAutoChipClick={() => {}} onManualChipToggle={() => {}} />);
    expect(screen.getByTestId("heir-waiver-manual-note").textContent).toContain(KEEP);
  });
});

/** 안내의 근거 — 카드를 남기고 배분하면 「상속포기」를 켠 것과 같고, 같은 순위 전원 포기는 배분으로 안 된다 */
describe("안내한 입력법의 계산", () => {
  const E = 4_000_000_000;
  const input = (heirs: Heir[], to: string): InheritanceTaxInput =>
    ({
      decedentType: "resident",
      deathDate: "2025-03-04",
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs,
      deductionInput: { heirs },
      creditInput: { isFiledOnTime: true, priorGifts: [] },
      estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: E, heirAllocations: [{ heirId: to, amount: E }] }],
      debtItems: [
        { id: "d1", category: "financial", name: "대출", amount: 300_000_000, heirAllocations: [{ heirId: to, amount: 300_000_000 }] },
        { id: "d2", category: "funeral", name: "장례", amount: 10_000_000, heirAllocations: [{ heirId: to, amount: 10_000_000 }] },
      ],
    }) as unknown as InheritanceTaxInput;
  const run = (heirs: Heir[], to: string) => {
    const r = calcInheritanceTax(input(heirs, to));
    const per = Object.entries(r.heirAllocationResult!.perHeir).map(([id, v]) => [id, v.finalTax]);
    return { tax: r.finalTax, per };
  };
  const B = H("B", "child", { birthDate: "1978-01-01" });

  it.each([
    ["자녀만", []],
    ["배우자 포함", [H("처", "spouse", { gender: "female" })]],
  ])("%s — 카드 남기고 배분 0 = 「상속포기」", (_t, spouse) => {
    expect(run([...spouse, CHILD, B], "자녀")).toEqual(run([...spouse, CHILD, { ...B, isHeir: false }], "자녀"));
  });

  it("배분하지 않은 재산에는 남긴 카드의 법정상속분이 남는다 — 안내가 배분을 요구하는 이유", () => {
    const i = input([CHILD, B], "자녀");
    i.estateItems = [{ id: "e1", category: "cash", name: "예금", marketValue: E }];
    expect(calcInheritanceTax(i).heirAllocationResult!.perHeir.B.finalTax).toBeGreaterThan(0);
  });

  it.each([
    ["손자녀", [H("A", "child", { isHeir: false }), GRAND]],
    ["대습상속인", [SUB]],
  ])("%s 전원 포기 → 직계존속: 카드를 남기고 직계존속에게 배분하면 막힌다", (_t, seniors) => {
    expect(validateInheritanceTaxInput(input([...seniors, MOTHER], "모"))).toContain("상속인·수유자가 아닙니다");
  });
});
