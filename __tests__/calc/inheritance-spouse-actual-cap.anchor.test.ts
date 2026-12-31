/**
 * 배우자 실제 상속액 직접 입력의 상한 (상속공제 리뷰 N-33 · 사용자 결정 2026-12-28).
 *
 * - 차단: 입력 > max(배우자 몫 + 나누지 않은 재산, 5억). 추정상속재산·사전증여는 넣지 않는다
 *   (상증법 §19① 「실제 상속받은 금액」 · 재산세제과-566 · 조심 2019서1884).
 * - 안내: 그 안이지만 공과금·채무·비과세를 뺀 금액(과 5억)보다 크다 — 누가 빚을 지는지에 따라 달라진다.
 * ⑧ validate · ⑫ Zod · 4단계 진행이 같은 술어를 쓴다.
 */
import { describe, expect, it } from "vitest";

import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { spouseActualOverCapIssue } from "@/lib/calc/spouse-actual-cap-issue";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  DebtItem, EstateItem, Heir, HeirAllocation, InheritanceTaxInput, PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const DEATH = "2026-06-10";
const SPOUSE: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-01-01", gender: "female" };
const C1: Heir = { id: "c", relation: "child", name: "자녀1", birthDate: "1985-01-01", gender: "male" };
const C2: Heir = { id: "d", relation: "child", name: "자녀2", birthDate: "1987-01-01", gender: "female" };
const FAMILY = [SPOUSE, C1, C2];

const cash = (id: string, amount: number, allocs?: HeirAllocation[]): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: amount, ...(allocs ? { heirAllocations: allocs } : {}) }) as EstateItem;
const to = (heirId: string, amount: number): HeirAllocation => ({ heirId, amount });
const debt = (amount: number, allocs?: HeirAllocation[]): DebtItem =>
  ({ id: "빚", category: "financial", name: "빚", amount, ...(allocs ? { heirAllocations: allocs } : {}) }) as DebtItem;
const PRESUMED = [
  { id: "p", category: "deposit", amountWithin1Y: 10 * E, amountWithin2Y: 0, verifiedUseAmount: 0 },
] as unknown as PresumedInheritanceItem[];

interface Case {
  heirs: Heir[];
  estateItems: EstateItem[];
  typed?: number;
  debtItems?: DebtItem[];
  presumedItems?: PresumedInheritanceItem[];
  legatee?: number;
  decedentType?: "resident" | "non_resident";
}

const body = (c: Case) => ({
  decedentType: c.decedentType ?? "resident", deathDate: DEATH, estateItems: c.estateItems, preGiftsWithin10Years: [],
  funeralExpense: 0, funeralIncludesBongan: false, debts: 0, heirs: c.heirs,
  ...(c.debtItems ? { debtItems: c.debtItems } : {}),
  ...(c.presumedItems ? { presumedItems: c.presumedItems } : {}),
  deductionInput: {
    heirs: c.heirs,
    ...(c.typed === undefined ? {} : { spouseActualAmount: c.typed }),
    ...(c.legatee === undefined ? {} : { legateeAmountNonHeir: c.legatee }),
  },
  creditInput: { isFiledOnTime: true },
});

const run = (c: Case) => calcInheritanceTax(body(c) as unknown as InheritanceTaxInput);
const issue = (c: Case) => spouseActualOverCapIssue(body(c) as unknown as InheritanceTaxInput);
const v8 = (c: Case) => validateInheritanceTaxInput(body(c) as unknown as InheritanceTaxInput);
const v12 = (c: Case) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(c))));
  return z.success ? [] : z.error.issues.map((i) => i.message);
};
const step = (c: Case) =>
  collectStepErrors(4, {
    ...INITIAL_FORM,
    deathDate: DEATH,
    decedentType: c.decedentType ?? "resident",
    heirs: c.heirs,
    estateItems: c.estateItems,
    debtItems: c.debtItems ?? [],
    presumedItems: c.presumedItems ?? [],
    spouseActualAmount: c.typed === undefined ? "" : String(c.typed),
    ...(c.legatee === undefined
      ? {}
      : { legateeAmountNonHeir: String(c.legatee) }),
  });
const warns = (c: Case) => run(c).warnings.filter((w) => w.includes("뺀 금액"));

/** A 배우자 단독 — 토지 10억 + 추정상속 8억 */
const A: Case = { heirs: [SPOUSE], estateItems: [cash("가", 10 * E)], presumedItems: PRESUMED };
/** B 분할 — 배우자 6억 */
const B: Case = { heirs: FAMILY, estateItems: [cash("가", 40 * E, [to("s", 6 * E), to("c", 17 * E), to("d", 17 * E)])] };
/** C 자녀가 전부 */
const C: Case = { heirs: FAMILY, estateItems: [cash("가", 40 * E, [to("c", 20 * E), to("d", 20 * E)])] };
/** D 일부 분할 — 배우자 최대 3억 + 미분할 5억 */
const D: Case = { heirs: FAMILY, estateItems: [cash("가", 10 * E, [to("s", 3 * E), to("c", 7 * E)]), cash("나", 5 * E)] };
/** 분할 없음 · 토지 20억 · 채무 4억 */
const DEBT: Case = { heirs: FAMILY, estateItems: [cash("가", 20 * E)], debtItems: [debt(4 * E)] };

describe("차단 — 배우자가 받을 수 있는 재산을 넘는 입력", () => {
  it.each([
    ["A 추정상속재산은 넣지 않는다", A, 18 * E, 10 * E],
    ["B 협의분할 6억", B, 20 * E, 6 * E],
    ["C 배우자 몫 없음", C, 40 * E, 0],
    ["D 배우자 몫 + 미분할", D, 9 * E, 8 * E],
    ["자녀가 받은 사람인 보험금", {
      heirs: FAMILY,
      estateItems: [cash("가", 10 * E, [to("s", 10 * E)]), { ...cash("보험", 5 * E, [to("c", 5 * E)]), deemedCategory: "insurance" } as EstateItem],
    }, 12 * E, 10 * E],
    ["금액만 직접 넣은 상속인 외 유증은 뺀다", { heirs: FAMILY, estateItems: [cash("가", 20 * E)], legatee: 8 * E }, 13 * E, 12 * E],
    ["상속을 포기한 배우자 — 나누지 않은 재산은 받지 못한다", { heirs: [{ ...SPOUSE, isHeir: false }, C1, C2], estateItems: [cash("가", 50 * E)] }, 20 * E, 0],
    ["상속을 포기한 배우자 — 유증받은 몫까지만", { heirs: [{ ...SPOUSE, isHeir: false }, C1, C2], estateItems: [cash("가", 8 * E, [to("s", 8 * E)]), cash("나", 40 * E)] }, 20 * E, 8 * E],
  ] as [string, Case, number, number][])("%s", (_name, base, typed, max) => {
    const c = { ...base, typed };
    const message = issue(c);
    expect(message).toContain(`${typed.toLocaleString("ko-KR")}원`);
    expect(message).toContain(`재산 ${max.toLocaleString("ko-KR")}원`);
    expect(v8(c)).toBe(message);
    expect(v12(c)).toContain(message);
    expect(step(c)).toContain(message);
  });
});

describe("통과 — 정당한 입력", () => {
  it.each([
    ["A 10억", { ...A, typed: 10 * E }],
    ["B 6억", { ...B, typed: 6 * E }],
    ["C 0원", { ...C, typed: 0 }],
    ["C 5억 (§19④ 최소액 — 결과가 같다)", { ...C, typed: 5 * E }],
    ["D 8억", { ...D, typed: 8 * E }],
    ["빈칸", { ...D }],
    ["보험금을 배우자가 받음", {
      heirs: FAMILY, typed: 15 * E,
      estateItems: [cash("가", 10 * E, [to("s", 10 * E)]), { ...cash("보험", 5 * E, [to("s", 5 * E)]), deemedCategory: "insurance" } as EstateItem],
    }],
    ["채무를 자녀가 맡음", { heirs: FAMILY, typed: 20 * E, estateItems: [cash("가", 20 * E, [to("s", 20 * E)])], debtItems: [debt(4 * E, [to("c", 4 * E)])] }],
    ["배우자 없음 — 남은 칸 값은 판정하지 않는다", { heirs: [C1, C2], estateItems: [cash("가", 10 * E)], typed: 30 * E }],
    ["비거주자 — 배우자공제가 없다", { ...A, decedentType: "non_resident" as const, typed: 30 * E }],
  ] as [string, Case][])("%s", (_name, c) => {
    expect(issue(c)).toBeNull();
    expect(v8(c)).toBeNull();
    expect(v12(c)).toEqual([]);
  });
});

describe("안내 — 공과금·채무·비과세를 뺀 금액을 넘는 구간", () => {
  it("분할 없음 토지 20억·채무 4억: 16억은 조용하고 20억은 안내 1건", () => {
    expect(warns({ ...DEBT, typed: 16 * E })).toEqual([]);
    const over = warns({ ...DEBT, typed: 20 * E });
    expect(over).toHaveLength(1);
    expect(over[0]).toContain("1,600,000,000원");
    expect(v8({ ...DEBT, typed: 20 * E })).toBeNull();
  });
  it("일부 분할 — 나누지 않은 몫의 채무를 뺀 금액이 기준", () => {
    const c: Case = { ...D, debtItems: [debt(2 * E)] };
    expect(warns({ ...c, typed: 6 * E })).toEqual([]);
    expect(warns({ ...c, typed: 7 * E })).toHaveLength(1);
  });
  it("채무를 자녀가 맡았다고 고르면 안내가 없다", () => {
    expect(warns({ heirs: FAMILY, typed: 20 * E, estateItems: [cash("가", 20 * E, [to("s", 20 * E)])], debtItems: [debt(4 * E, [to("c", 4 * E)])] })).toEqual([]);
  });
  it("자동값을 그대로 넣으면 뺀 금액을 넘어도 가정 안내만 낸다", () => {
    // 배우자 20억 전부 + 나누지 않은 채무 14억 — 자동값은 법정상속분(3/7)만 빼 14억이고, 전부 뺀 금액은 6억
    const c: Case = { heirs: FAMILY, estateItems: [cash("가", 20 * E, [to("s", 20 * E)])], debtItems: [debt(14 * E)] };
    expect(warns({ ...c, typed: 14 * E })).toEqual([]);
    expect(warns({ ...c, typed: 13 * E })).toHaveLength(1);
  });
  it("직접 입력이 없으면 안내가 없다", () => {
    expect(warns(DEBT)).toEqual([]);
  });
});

describe("안내 문구 — 원인이 채무가 아닌 경우에도 맞다", () => {
  it("담보채무 자동공제분만으로 넘어도 「채무 항목」만 가리키지 않는다", () => {
    const house = { ...cash("가", 30 * E), mortgageAmount: 10 * E, deductSecuredClaimAsDebt: true } as EstateItem;
    const [w] = warns({ heirs: FAMILY, estateItems: [house], typed: 30 * E });
    expect(w).toContain("담보채무 자동공제분은 그 재산을 받은 사람 몫");
    expect(w).not.toContain("비과세·장례비·채무");
  });
});

describe("막는 이유 — 종전에는 받을 수 없는 금액이 그대로 공제됐다", () => {
  it("A: 18억이면 결정세액 0, 10억이면 114,945,000", () => {
    expect(run({ ...A, typed: 18 * E }).finalTax).toBe(0);
    expect(run({ ...A, typed: 10 * E }).finalTax).toBe(114_945_000);
  });
});
