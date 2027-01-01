/**
 * 법정상속인 없이 수유자만 있는 신고의 부담자 미지정 채무 (2027-01-01 사용자 결정 #7)
 *
 * 세대생략 수유자나 가산하는 사전증여가 있으면 누가 채무를 맡는지에 따라 §27 할증·§24 공제한도·§28② 한도가 달라진다.
 * 비율로 나누라는 직접 근거가 없어 부담자를 고르게 한다(⑧·⑫·단계 진행 같은 술어). 그 밖의 수유자만 구성은 종전대로 받은 재산 비율.
 * 넣지 않은 최소 장례비 500만원은 고를 칸이 없으므로 받은 재산 비율로 나눈다.
 * 재산을 받은 사람이 한 명뿐이면 막지 않고 그 사람이 전부 맡는 것으로 배부표·§27·§24를 맞춘다.
 * 상속을 포기한 상속인(배우자 제외)만 받았으면 누가 맡아도 결정세액이 같아 막지 않는다.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import type { DebtItem, EstateItem, Heir, InheritanceTaxInput, InheritanceTaxResult, PresumedInheritanceItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const DEATH = "2026-05-01";
const G = { id: "g", relation: "legatee", name: "손녀", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "1995-09-09" } as unknown as Heir;
const G2 = { ...G, id: "g2", name: "손자", birthDate: "1997-09-09" } as Heir;
const L = { id: "l", relation: "legatee", name: "지인", isHeir: false, legateeKinship: "none", birthDate: "1980-01-01" } as unknown as Heir;
const L2 = { ...L, id: "l2", name: "친구" } as Heir;
const KID = { id: "k", relation: "child", name: "자녀", birthDate: "1970-01-01" } as Heir;
const CO = { id: "co", relation: "corporate", name: "주식회사 갑", isHeir: false, isForProfit: true } as Heir;

type Shares = Record<string, number>;
const alloc = (s: Shares) => Object.entries(s).map(([heirId, amount]) => ({ heirId, amount }));
const sum = (s: Shares) => Object.values(s).reduce((a, b) => a + b, 0);
const cash = (s: Shares) => [{ id: "x", category: "cash", name: "예금", marketValue: sum(s), heirAllocations: alloc(s) }] as EstateItem[];
const debt = (amount: number, s?: Shares, over: Partial<DebtItem> = {}) =>
  ({ id: `d${amount}`, category: "personal", name: "은행 대출", amount, ...(s ? { heirAllocations: alloc(s) } : {}), ...over }) as DebtItem;
const gift = (doneeId: string | undefined, over: Partial<PriorGift> = {}) =>
  ({ giftDate: "2023-05-01", isHeir: false, beneficiaryType: "legatee", doneeId, doneeRelation: "lineal_descendant", giftAmount: 2 * E, giftTaxBase: 150_000_000, giftTaxPaid: 20_000_000, ...over }) as PriorGift;

function input(heirs: Heir[], estate: Shares, over: Partial<InheritanceTaxInput> = {}, gifts: PriorGift[] = []): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: cash(estate),
    preGiftsWithin10Years: gifts,
    heirs,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
    ...over,
  } as unknown as InheritanceTaxInput;
}
async function run(i: InheritanceTaxInput) {
  const v8 = validateInheritanceTaxInput(i);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(i) }),
  );
  const json = await res.json();
  return { v8, status: res.status, r: json.result as InheritanceTaxResult, issues: (json.issues ?? []) as { path: string[]; message: string }[] };
}
const sum15 = (r: InheritanceTaxResult) => Object.values(r.heirAllocationResult!.perHeir).reduce((s, h) => s + h.finalTax, 0);
/** 단계 진행 — 폼으로 같은 입력 */
const step = (n: number, i: InheritanceTaxInput) =>
  collectStepErrors(n, {
    ...INITIAL_FORM,
    deathDate: DEATH,
    heirs: i.heirs,
    estateItems: i.estateItems,
    debtItems: i.debtItems,
    debts: i.debts ? String(i.debts) : "",
    funeralExpense: i.funeralExpense ? String(i.funeralExpense) : "",
    priorGifts: i.preGiftsWithin10Years,
  }).filter((m) => m.includes("부담할 사람을 고르세요"));

async function expectBlocked(i: InheritanceTaxInput, path: string) {
  const { v8, status, issues } = await run(i);
  expect(v8).toContain("부담할 사람을 고르세요");
  expect(status).toBe(400);
  expect(issues).toContainEqual(expect.objectContaining({ path: path.split("."), message: v8 }));
  expect(step(2, i)).toEqual([v8]);
}

describe("막는 구성 — 부담자를 비우면 ⑧·⑫·단계 진행이 같은 문구로 막는다", () => {
  it("시료 1 — 손녀·수유자 각 10억, 채무 4억", async () => {
    await expectBlocked(input([G, L], { g: 10 * E, l: 10 * E }, { debtItems: [debt(4 * E)] }), "debtItems.0.heirAllocations");
  });

  it.each<[string, Partial<DebtItem>]>([["공과금", { category: "tax", name: "종합소득세" }], ["장례비", { category: "funeral", name: "장례식장", isBongan: false }]])("%s 항목도 같다", async (_n, over) => {
    const items = [debt(2 * E, { g: E, l: E }), debt(8_000_000, undefined, over)];
    await expectBlocked(input([G, L], { g: 10 * E, l: 10 * E }, { debtItems: items }), "debtItems.1.heirAllocations");
  });

  it.each<[string, Partial<InheritanceTaxInput>]>([["공과금+채무 합계", { debts: 4 * E }], ["장례비 합계", { funeralExpense: 8_000_000 }]])("간편 입력(%s)이면 항목별 입력으로 바꾸라고 안내한다", async (_n, over) => {
    const i = input([G, L], { g: 10 * E, l: 10 * E }, over);
    await expectBlocked(i, over.debts ? "debts" : "funeralExpense");
    expect((await run(i)).v8).toContain("「채무·공과·장례비 협의분할 입력」을 켜");
  });

  it("수증자를 고른 사전증여가 있는 수유자만 구성 — 사전증여 단계에서도 알린다", async () => {
    const i = input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E)] }, [gift("l", { doneeRelation: "none", giftTaxBase: 2 * E, giftTaxPaid: 30_000_000 })]);
    await expectBlocked(i, "debtItems.0.heirAllocations");
    expect(step(3, i)).toHaveLength(1);
  });

  it("수증자 카드를 고르지 않은 사전증여도 같다 — 나눠 맡으면 배부표와 같은 금액이 §24 한도에 쓰인다", async () => {
    const gifts = [gift(undefined, { giftDate: "2024-05-01" })];
    const i = input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E)] }, gifts);
    await expectBlocked(i, "debtItems.0.heirAllocations");
    // §24 한도 = 과세가액 17.95억 − 유증 15.95억 − 증여 과세표준 1.5억 = 0.5억 · 과세표준 17.45억 → 산출 538,000,000
    //   증여세 2천만은 비상속인 몫 공제 · 518,000,000 × 97%
    const { v8, r } = await run(input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E, { l: 2 * E, l2: 2 * E })] }, gifts));
    expect([v8, r.totalDeduction, r.finalTax]).toEqual([null, 50_000_000, 502_460_000]);
  });

  it("4단계 1호 자동값은 엔진이 빼는 유증 금액과 같다 — 사전증여가 요인인 구성의 최소 장례비", () => {
    const extra = { deathDate: DEATH, priorGifts: [gift(undefined, { giftDate: "2024-05-01" })] };
    expect(suggestSection24Amounts(cash({ l: 10 * E, l2: 10 * E }), [L, L2], undefined, extra).legatee.value).toBe(1_995_000_000);
  });

  it("가액이 없는 빈 사전증여 행은 요인이 아니다", () => {
    const i = input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E)] }, [gift(undefined, { giftAmount: 0, giftDate: "" })]);
    expect(step(2, i)).toEqual([]);
  });
});

describe("부담자를 고르면 계산한다 — 최소 장례비 500만원은 받은 재산 비율", () => {
  it.each<[string, Shares, number, number]>([
    // 산출 15.95억 × 40% − 1.6억 = 478,000,000 · 할증 143,400,000 × 7.975/15.95 = 71,700,000 · × 97%
    ["2억씩", { g: 2 * E, l: 2 * E }, 533_209_000, 2 * E + 2_500_000],
    // 할증 143,400,000 × 597,500,000/1,595,000,000 = 53,718,808
    ["손녀가 전부", { g: 4 * E }, 515_767_244, 4 * E + 2_500_000],
    // 할증 143,400,000 × 997,500,000/1,595,000,000 = 89,681,191
    ["수유자가 전부", { l: 4 * E }, 550_650_755, 2_500_000],
  ])("시료 1 — %s", async (_n, shares, finalTax, granddaughterDebt) => {
    const { v8, status, r } = await run(input([G, L], { g: 10 * E, l: 10 * E }, { debtItems: [debt(4 * E, shares)] }));
    expect([v8, status]).toEqual([null, 200]);
    expect(r.finalTax).toBe(finalTax);
    expect(sum15(r)).toBe(finalTax);
    expect(r.heirAllocationResult!.perHeir.g.debtShare).toBe(granddaughterDebt);
  });

  it("똑같이 맡으면 두 사람의 산출세액이 같고 카드 순서를 바꿔도 같다", async () => {
    const shares = { g: 2 * E, l: 2 * E };
    for (const heirs of [[G, L], [L, G]]) {
      const { r } = await run(input(heirs, { g: 10 * E, l: 10 * E }, { debtItems: [debt(4 * E, shares)] }));
      const { g, l } = r.heirAllocationResult!.perHeir;
      expect(g.computedTaxShare).toBe(l.computedTaxShare);
    }
  });

  it("시료 2 — 손자 2명 20억·10억, 채무 25억을 2:1, 한 명에게 증여 2억: 상속인별 합계가 결정세액과 같다", async () => {
    const d = 25 * E;
    const g = Math.floor((d * 2) / 3);
    const { v8, r } = await run(input([G, G2], { g: 20 * E, g2: 10 * E }, { debtItems: [debt(d, { g, g2: d - g })] }, [gift("g")]));
    expect(v8).toBeNull();
    // 받은 재산 비율(2:1)로 맡은 값 = 선택지 (나)의 실행값
    expect(r.finalTax).toBe(137_764_074);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("막지 않는 구성", () => {
  it("요인 없는 수유자만 구성 — 종전대로 받은 재산 비율(463,660,000)", async () => {
    const i = input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E)] });
    const { v8, status, r } = await run(i);
    expect([v8, status, step(2, i)]).toEqual([null, 200, []]);
    expect(r.finalTax).toBe(463_660_000);
    expect(r.heirAllocationResult!.debtsByReceivedTotal).toBe(4 * E + 5_000_000);
  });

  // 추정상속재산은 수유자에게 배분할 수 없어 §24 한도에 남는다 — 맡은 채무를 유증 금액에서 빼지 않으면 한도가 그만큼 준다
  const presumed = (amountWithin1Y: number) =>
    [{ id: "p", category: "deposit", amountWithin1Y, amountWithin2Y: 0, verifiedUseAmount: 0 }] as PresumedInheritanceItem[];
  it.each<[string, number, number, number, number]>([
    // 과세가액 12억 + 추정 4억 − 채무 3억 − 최소 장례비 5백만 = 12.95억 · §24 한도 = 12.95억 − 유증 8.95억 = 4억
    //   과세표준 8.95억 → 산출 208,500,000 × 97%
    ["받은 재산 6억씩·추정 5억·채무 3억", 6 * E, 5 * E, 3 * E, 202_245_000],
    ["받은 재산 6억씩·추정 3억·채무 3억", 6 * E, 3 * E, 3 * E, 202_245_000],
    ["받은 재산 6억씩·추정 10억·채무 3억", 6 * E, 10 * E, 3 * E, 308_460_000],
    ["받은 재산 10억씩·추정 10억·채무 4억", 10 * E, 10 * E, 4 * E, 580_060_000],
  ])("추정상속재산이 있어도 비움·합계 칸·지정이 같은 값 — %s", async (_n, each, p, d, finalTax) => {
    const estate = { l: each, l2: each };
    const presumedItems = presumed(p);
    const funeral = debt(5_000_000, { l: 5_000_000 }, { category: "funeral", name: "장례식장", isBongan: false });
    const forms: Partial<InheritanceTaxInput>[] = [
      { debtItems: [debt(d, { l: d / 2, l2: d / 2 }), funeral] },
      { debtItems: [debt(d, { l: d / 2, l2: d / 2 })] },
      { debtItems: [debt(d, { l: d })] },
      { debtItems: [debt(d)] },
      { debts: d },
    ];
    const out: unknown[] = [];
    for (const over of forms) {
      const { v8, status, r } = await run(input([L, L2], estate, { ...over, presumedItems }));
      out.push([v8, status, r.finalTax]);
    }
    expect(out).toEqual(forms.map(() => [null, 200, finalTax]));
    // 4단계 1호 자동값도 맡은 채무·최소 장례비를 뺀 금액
    const auto = suggestSection24Amounts(cash(estate), [L, L2], [debt(d)], { deathDate: DEATH, presumedItems });
    expect(auto.legatee.value).toBe(2 * each - d - 5_000_000);
  });

  const waived = (id: string, relation = "child") => ({ id, relation, name: id, isHeir: false, birthDate: "1970-01-01" }) as Heir;
  const toChild = gift("c1", { isHeir: true, beneficiaryType: "heir" });
  it("상속을 포기한 자녀만 받았으면 사전증여가 있어도 막지 않는다 — 누가 맡아도 결정세액이 같다", async () => {
    const heirs = [waived("c1"), waived("c2")];
    const estate = { c1: 5 * E, c2: 5 * E };
    for (const shares of [undefined, { c1: E, c2: E }, { c1: 2 * E }, { c2: 2 * E }] as (Shares | undefined)[]) {
      const i = input(heirs, estate, { debtItems: [debt(2 * E, shares)] }, [toChild]);
      const { v8, status, r } = await run(i);
      expect([v8, status, step(2, i), r.finalTax]).toEqual([null, 200, [], 66_930_000]);
      expect(sum15(r)).toBe(r.finalTax);
    }
  });

  it("상속을 포기한 배우자나 상속인 아닌 사람도 받았으면 사전증여가 있을 때 고르게 한다 — 배우자는 공제액이 달라진다", async () => {
    await expectBlocked(input([waived("s", "spouse"), waived("c1")], { s: 20 * E, c1: 20 * E }, { debtItems: [debt(10 * E)] }, [toChild]), "debtItems.0.heirAllocations");
    await expectBlocked(input([waived("c1"), L], { c1: 5 * E, l: 5 * E }, { debtItems: [debt(2 * E)] }, [toChild]), "debtItems.0.heirAllocations");
    const tax = async (shares: Shares) =>
      (await run(input([waived("s", "spouse"), waived("c1")], { s: 20 * E, c1: 20 * E }, { debtItems: [debt(10 * E, shares)] }, [toChild]))).r.finalTax;
    expect([await tax({ s: 10 * E }), await tax({ c1: 10 * E })]).toEqual([483_060_000, 147_925_000]);
  });

  it("상속을 포기한 자녀와 포기한 손녀(세대생략)가 받았으면 고르게 한다 — 누가 맡는지에 따라 할증이 달라진다", async () => {
    const kid = { ...KID, isHeir: false, renounced: true } as unknown as Heir;
    const granddaughter = { id: "gk", relation: "child", name: "손녀", isHeir: false, renounced: true, isGenerationSkipBeneficiary: true, birthDate: "1995-09-09" } as unknown as Heir;
    const make = (s?: Shares) => input([kid, granddaughter], { k: 10 * E, gk: 10 * E }, { debtItems: [debt(4 * E, s)] });
    await expectBlocked(make(), "debtItems.0.heirAllocations");
    const taxes = await Promise.all(([{ k: 4 * E }, { gk: 4 * E }] as Shares[]).map(async (s) => (await run(make(s))).r.finalTax));
    expect(taxes[0]).toBeGreaterThan(taxes[1]);
  });

  it("상속을 포기한 배우자가 받았으면 정하지 않은 채무도 배부표와 같은 금액을 배우자공제에서 뺀다", async () => {
    const spouse = { id: "s", relation: "spouse", name: "배우자", isHeir: false, renounced: true, birthDate: "1950-01-01" } as unknown as Heir;
    const kid = { ...KID, isHeir: false, renounced: true } as unknown as Heir;
    const presumedItems = [{ id: "p1", category: "deposit", name: "예금 인출", amountWithin1Y: 12 * E, amountWithin2Y: 0, verifiedUseAmount: 0 }] as unknown as PresumedInheritanceItem[];
    for (const [heirs, estate, amount, assigned, over] of [
      [[spouse], { s: 20 * E }, 9 * E, { s: 9 * E }, { presumedItems }],
      [[spouse], { s: 30 * E }, 4 * E, { s: 4 * E }, {}],
      [[spouse, kid], { s: 20 * E, k: 20 * E }, 10 * E, { s: 5 * E, k: 5 * E }, {}],
    ] as [Heir[], Shares, number, Shares, Partial<InheritanceTaxInput>][]) {
      const blank = await run(input(heirs, estate, { debtItems: [debt(amount)], ...over }));
      const total = await run(input(heirs, estate, { debts: amount, ...over }));
      const typed = await run(input(heirs, estate, { debtItems: [debt(amount, assigned)], ...over }));
      expect([blank.v8, blank.issues, typed.v8, typed.issues, total.issues]).toEqual([null, [], null, [], []]);
      expect([blank.r.finalTax, total.r.finalTax]).toEqual([typed.r.finalTax, typed.r.finalTax]);
    }
  });

  it("합산기간이 지난 사전증여는 요인이 아니다", async () => {
    const { v8, r } = await run(input([L, L2], { l: 10 * E, l2: 10 * E }, { debtItems: [debt(4 * E)] }, [gift("l", { giftDate: "2015-05-01", doneeRelation: "none" })]));
    expect([v8, r.finalTax]).toEqual([null, 463_660_000]);
  });

  const LG = [gift("l", { doneeRelation: "none" })];
  const NO_CARD = [gift(undefined, { giftDate: "2024-05-01" })];
  it.each<[string, Heir, Shares, number, PriorGift[], number | undefined]>([
    ["손녀 10억·증여 없음", G, { g: 10 * E }, 4 * E, [], undefined],
    // 과세가액 27.95억 · §24 한도 2억(증여) − 1.5억 = 0.5억 · 과세표준 27.45억 → 산출 938,000,000
    //   할증 281,400,000 × 2,595,000,000/2,795,000,000 = 261,264,042 · (합 − 증여세 2천만) × 97%
    ["손녀 30억·채무 4억·증여 2억", G, { g: 30 * E }, 4 * E, [gift("g")], 1_143_886_121],
    ["손녀 30억·채무 25억·증여 2억", G, { g: 30 * E }, 25 * E, [gift("g")], undefined],
    // 산출 938,000,000 − 증여세 2천만 = 918,000,000 × 97%
    ["일반 수유자 30억·채무 4억·증여 2억", L, { l: 30 * E }, 4 * E, LG, 890_460_000],
    // 받은 재산보다 채무가 많으면 §24 1호에서 뺄 유증이 없다 — 한도 1천만원이 과세가액 1천만원을 모두 덮는다
    ["손녀 5천만·채무 6억·증여 1천만", G, { g: E / 2 }, 6 * E, [gift("g", { giftAmount: E / 10, giftTaxBase: 0, giftTaxPaid: 0 })], 0],
    ["손녀 30억·수증자 카드 없는 증여", G, { g: 30 * E }, 4 * E, NO_CARD, undefined],
  ])("재산을 받은 사람이 한 명뿐이면 그 사람이 전부 맡는다 — 비움·합계 칸·지정이 같은 값: %s", async (_n, heir, estate, d, gifts, finalTax) => {
    const pay = { [heir.id]: d };
    const funeral = debt(5_000_000, { [heir.id]: 5_000_000 }, { category: "funeral", name: "장례식장", isBongan: false });
    const forms: Partial<InheritanceTaxInput>[] = [
      { debtItems: [debt(d, pay), funeral] },
      { debtItems: [debt(d, pay)] },
      { debtItems: [debt(d)] },
      { debts: d },
    ];
    const out: (number | undefined)[][] = [];
    for (const over of forms) {
      const i = input([heir], estate, over, gifts);
      const { v8, status, r } = await run(i);
      expect([v8, status, step(2, i)]).toEqual([null, 200, []]);
      expect(sum15(r)).toBe(r.finalTax);
      expect(r.heirAllocationResult!.perHeir[heir.id].debtShare).toBe(d + 5_000_000);
      out.push([r.finalTax, r.generationSkipSurcharge, r.totalDeduction]);
    }
    expect(out).toEqual(forms.map(() => out[0]));
    if (finalTax !== undefined) expect(out[0][0]).toBe(finalTax);
  });

  it("재산을 받은 사람이 한 명뿐 — 채무 없이 최소 장례비만 있어도 그 사람이 맡은 것과 같다", async () => {
    const { r } = await run(input([G], { g: 30 * E }, {}, [gift("g")]));
    expect(r.finalTax).toBe(1_363_197_242);
  });

  it("법정상속인이 있으면 세대생략 수유자가 있어도 종전대로 법정상속분", async () => {
    const { v8, r } = await run(input([KID, G], { k: 10 * E, g: 10 * E }, { debtItems: [debt(4 * E)] }));
    expect(v8).toBeNull();
    expect(r.finalTax).toBe(320_379_749);
  });

  it.each<[string, Heir, string, number, number]>([
    ["수유자", L, "l", 646_396_660, 517_117_328],
    ["손녀", G, "g", 840_315_657, 672_252_526],
  ])("영리법인 유증이 있으면 막지 않고 경고를 유지한다 — 개인 %s에게 부담자를 고르라고 안내", async (_n, heir, id, unassigned, assigned) => {
    const i = input([heir, CO], { [id]: 20 * E, co: 8 * E }, { debtItems: [debt(4 * E)] });
    const a = await run(i);
    expect([a.v8, a.status, a.r.finalTax, step(2, i)]).toEqual([null, 200, unassigned, []]);
    expect(a.r.warnings.filter((w) => w.includes("영리법인 유증 몫을"))).toHaveLength(1);
    expect(a.r.warnings.filter((w) => w.includes("부담할 사람을 고르세요"))).toHaveLength(1);
    const b = await run(input([heir, CO], { [id]: 20 * E, co: 8 * E }, { debtItems: [debt(4 * E, { [id]: 4 * E })] }));
    expect(b.r.finalTax).toBe(assigned);
    expect(b.r.warnings.filter((w) => w.includes("부담할 사람을 고르세요"))).toEqual([]);
  });

  const unassignedNotice = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("부담할 사람을 정하지 않은"));
  const funeralItem = (amount: number, s?: Shares) => debt(amount, s, { category: "funeral", name: "장례식장", isBongan: false });
  it("영리법인 유증 안내의 장례비 — 비거주자는 빼지 않으므로 안내하지 않고, 거주자는 공제한 금액으로 적는다", async () => {
    const estate = { g: 20 * E, co: 8 * E };
    const nr = await run(input([G, CO], estate, { decedentType: "non_resident", debtItems: [funeralItem(8_000_000)] }));
    expect([nr.r.finalTax, unassignedNotice(nr.r)]).toEqual([864_685_714, []]);
    const over = await run(input([G, CO], estate, { debtItems: [funeralItem(30_000_000)] }));
    expect(unassignedNotice(over.r)).toEqual([expect.stringContaining("장례비 10,000,000원은")]);
    const picked = await run(input([G, CO], estate, { debtItems: [funeralItem(30_000_000, { g: 30_000_000 })] }));
    expect(unassignedNotice(picked.r)).toEqual([]);
  });

  it("영리법인 유증 안내 — 합계 칸에 넣은 장례비도 알리고, 넣지 않은 최소 장례비는 알리지 않는다", async () => {
    const estate = { l: 20 * E, co: 8 * E };
    const typed = await run(input([L, CO], estate, { funeralExpense: 10_000_000, funeralBonganExpense: 5_000_000 }));
    expect([typed.r.finalTax, unassignedNotice(typed.r)]).toEqual([664_545_781, [expect.stringContaining("장례비 15,000,000원은")]]);
    const withDebt = await run(input([L, CO], estate, { debts: 4 * E, funeralExpense: 10_000_000 }));
    expect(unassignedNotice(withDebt.r)).toEqual([expect.stringContaining("장례비 410,000,000원은")]);
    expect(unassignedNotice((await run(input([L, CO], estate))).r)).toEqual([]);
  });

  it("영리법인만 유증받았으면 고를 사람이 없어 안내하지 않는다", async () => {
    const { v8, r } = await run(input([CO], { co: 20 * E }, { debtItems: [debt(4 * E)] }));
    expect(v8).toBeNull();
    expect(r.warnings.filter((w) => w.includes("부담할 사람을 고르세요"))).toEqual([]);
  });

  it("비거주자의 빼지 않는 무담보 채무는 고르지 않아도 된다", async () => {
    const i = input([G, L], { g: 10 * E, l: 10 * E }, { decedentType: "non_resident", debtItems: [debt(4 * E)] });
    expect((await run(i)).v8).toBeNull();
  });
});

describe("채무 배분 합계 ≠ 채무액 — ⑧·⑫가 같은 문구로 막는다", () => {
  it.each<[string, Heir[], Shares, Shares]>([
    ["손녀 1명, 0원 행", [G], { g: 30 * E }, { g: 0 }],
    ["손녀 1명, 일부만", [G], { g: 30 * E }, { g: E }],
    ["손녀·수유자, 일부만", [G, L], { g: 10 * E, l: 10 * E }, { g: E }],
    ["법정상속인이 있는 신고", [KID], { k: 10 * E }, { k: E }],
  ])("%s", async (_n, heirs, estate, shares) => {
    const { v8, status, issues } = await run(input(heirs, estate, { debtItems: [debt(4 * E, shares)] }));
    expect(v8).toContain("≠ 금액 400,000,000원");
    expect(status).toBe(400);
    expect(issues).toContainEqual(expect.objectContaining({ path: ["debtItems", "0", "heirAllocations"], message: v8 }));
  });

  it("장례비는 한도를 적용한 금액과 견줄 수 없어 막지 않는다", async () => {
    const funeral = debt(30_000_000, { g: 10_000_000 }, { category: "funeral", name: "장례식장", isBongan: false });
    const { v8, status } = await run(input([G], { g: 30 * E }, { debtItems: [funeral] }));
    expect([v8, status]).toEqual([null, 200]);
  });
});
