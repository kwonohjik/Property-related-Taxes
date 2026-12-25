/**
 * anchor: 사전증여 합산기간의 「상속인」은 민법 순위로 정한다 (별지 제9호 리뷰 N-01 · N-30, 2026-12-25)
 *
 * 상증법 §13①1호 상속인 10년 · 2호 상속인이 아닌 자 5년. 상속인 = 민법 §1000·§1001·§1003의 상속인 + 상속을 포기한 사람(§2 4호).
 * 대습상속인은 상속개시 때 상속인이면 그 전 10년 이내 증여를 합산한다(대법원 2018.12.13. 2016두54275 [1]).
 * 경로: 화면이 만드는 행(`syncPriorGiftsToHeirs`) → ⑧ → JSON → ⑫ → route → 엔진.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { deriveBeneficiaryTypeFromHeir, deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { syncPriorGiftsToHeirs } from "@/lib/calc/prior-gift-heir-sync";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { clearSubstitutePatch, collectSubstituteGroups, toSubstituteHeir } from "@/lib/calc/substitute-group-id";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1952-04-01" };
const K1: Heir = { id: "k1", relation: "child", name: "장남", birthDate: "1978-07-01" };
const K2: Heir = { id: "k2", relation: "child", name: "차녀", birthDate: "1981-02-01" };
const SIS: Heir = { id: "sis", relation: "sibling", name: "누나", birthDate: "1949-01-01" };
const MOM: Heir = { id: "mom", relation: "lineal_ascendant", name: "모", birthDate: "1930-01-01" };
const COUSIN: Heir = { id: "co", relation: "other", name: "사촌", birthDate: "1950-01-01", isHeir: true };
const renounced = (h: Heir): Heir => ({ ...h, isHeir: false });
const substitute = (forRelation: "child" | "sibling"): Heir => ({
  id: "sub", relation: "other", name: "대습", birthDate: "1996-02-02",
  substituteGroupId: "g", substituteForRelation: forRelation, substituteRole: "descendant",
});
const SUB_LEGATEE: Heir = {
  id: "sub", relation: "legatee", name: "대습", birthDate: "1996-02-02", isGenerationSkipBeneficiary: true, isSubstituteInheritance: true,
};

describe("상속인 판정 격자", () => {
  it.each<[string, Heir, Heir[], boolean]>([
    ["형제 · 배우자와 자녀가 있음", SIS, [SP, K1, K2, SIS], false],
    ["형제 · 배우자만 있음(배우자 단독상속)", SIS, [SP, SIS], false],
    ["형제 · 직계존속이 있음", SIS, [MOM, SIS], false],
    ["형제 · 혼자", SIS, [SIS], true],
    ["형제 · 자녀가 모두 포기", SIS, [renounced(K1), SIS], true],
    ["직계존속 · 자녀가 있음", MOM, [SP, K1, MOM], false],
    ["직계존속 · 배우자와 공동상속", MOM, [SP, MOM], true],
    ["포기한 직계존속 · 자녀가 상속 — 처음부터 상속인이 아님", renounced(MOM), [K1, renounced(MOM)], false],
    ["포기한 직계존속 · 선순위 없음", renounced(MOM), [renounced(MOM), SIS], true],
    ["포기한 자녀(§2 4호)", renounced(K1), [SP, renounced(K1), K2], true],
    ["4촌(상속인 여부 켬) · 자녀가 있음", COUSIN, [K1, COUSIN], false],
    ["4촌(상속인 여부 켬) · 혼자", COUSIN, [COUSIN], true],
    ["대습 손자", substitute("child"), [SP, K1, substitute("child")], true],
    ["대습 조카 · 자녀가 있음", substitute("sibling"), [K1, substitute("sibling")], false],
    ["대습 조카 · 선순위 없음", substitute("sibling"), [substitute("sibling")], true],
    ["대습을 켜고 원래순위를 아직 안 고름(⑧ 차단 상태)", { ...substitute("child"), substituteForRelation: undefined }, [K1, { ...substitute("child"), substituteForRelation: undefined }], true],
    ["옛 이력 「수유자 + 대습상속」", SUB_LEGATEE, [K1, SUB_LEGATEE], true],
    ["세대생략 수유자", { ...SUB_LEGATEE, isSubstituteInheritance: undefined }, [K1, SUB_LEGATEE], false],
  ])("%s → %s", (_label, h, heirs, expected) => {
    expect(deriveIsHeirFromHeir(h, heirs)).toBe(expected);
    expect(deriveBeneficiaryTypeFromHeir(h, heirs)).toBe(expected ? "heir" : "legatee");
  });
});

const gift = (doneeId: string, over: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: "2018-12-01", giftAmount: 300_000_000, giftTaxPaid: 0, isHeir: true, doneeId, priorGiftTaxSource: "manual", ...over }) as PriorGift;

async function calc(heirs: Heir[], gifts: PriorGift[], over: Record<string, unknown> = {}) {
  const priorGifts = syncPriorGiftsToHeirs(gifts, heirs);
  const body = {
    decedentType: "resident", deathDate: "2025-09-10",
    estateItems: [{ id: "a1", category: "cash", name: "예금", marketValue: 3_000_000_000 }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: priorGifts, heirs, deductionInput: { heirs }, creditInput: { isFiledOnTime: true, priorGifts }, ...over,
  };
  expect(validateInheritanceTaxInput(body as never)).toBeNull();
  const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  expect(res.status).toBe(200);
  return (await res.json()).result;
}

describe("N-01 자녀가 있을 때 형제 카드에 준 6.8년 전 증여 3억", () => {
  it("과세가액에 넣지 않는다 — ⑱ 3,295,000,000 → 2,995,000,000 · ㉓ 323,714,286 · ㊲ 314,002,857", async () => {
    const r = await calc([SP, K1, K2, SIS], [gift("sis")]);
    expect([r.taxableEstateValue, r.computedTax, r.finalTax]).toEqual([2_995_000_000, 323_714_286, 314_002_857]);
  });

  it("5년 안이면 상속인이 아닌 자의 증여로 넣는다(2호)", async () => {
    const r = await calc([SP, K1, K2, SIS], [gift("sis", { giftDate: "2021-01-01" })]);
    expect(r.taxableEstateValue).toBe(3_295_000_000);
  });

  it("형제가 상속인이면 10년으로 넣는다(1호)", async () => {
    expect((await calc([SIS], [gift("sis")])).taxableEstateValue).toBe(3_295_000_000);
  });

  it("자녀 카드를 나중에 추가해도 형제에게 준 증여가 다시 판정된다 · 지우면 되돌아온다", () => {
    const alone = syncPriorGiftsToHeirs([gift("sis")], [SIS]);
    expect([alone[0].isHeir, alone[0].beneficiaryType]).toEqual([true, "heir"]);
    const withChild = syncPriorGiftsToHeirs(alone, [SIS, K1], [SIS]);
    expect([withChild[0].isHeir, withChild[0].beneficiaryType]).toEqual([false, "legatee"]);
    expect(syncPriorGiftsToHeirs(withChild, [SIS], [SIS, K1])[0].isHeir).toBe(true);
  });
});

describe("N-30 대습상속 손자녀에게 준 6.8년 전 증여 3억", () => {
  const estate = (heirs: Heir[]) => ({
    estateItems: [{
      id: "a1", category: "cash", name: "예금", marketValue: 3_000_000_000,
      heirAllocations: heirs.map((h) => ({ heirId: h.id, amount: 1_000_000_000 })),
    }],
  });

  it("바꾸기를 누르면 대습상속인 패널로 넣은 것과 세액까지 같다 · 이름·생년월일·식별자는 그대로다", async () => {
    const converted = toSubstituteHeir(SUB_LEGATEE);
    expect(converted).toMatchObject({ id: "sub", name: "대습", birthDate: "1996-02-02", relation: "other", substituteForRelation: "child", substituteRole: "descendant" });
    expect(converted.isGenerationSkipBeneficiary ?? converted.isSubstituteInheritance ?? converted.legateeKinship).toBeUndefined();
    const panel = [SP, K1, substitute("child")];
    const button = [SP, K1, converted];
    const a = await calc(panel, [gift("sub")], estate(panel));
    const b = await calc(button, [gift("sub")], estate(button));
    expect(a.taxableEstateValue).toBe(3_295_000_000);
    expect([b.taxableEstateValue, b.totalDeduction, b.computedTax, b.finalTax]).toEqual([a.taxableEstateValue, a.totalDeduction, a.computedTax, a.finalTax]);
  });

  it("옛 이력(수유자 + 대습상속)은 바꾸기 전에는 계산을 막는다 — 법정상속분이 없어 배우자공제 한도가 틀린다", () => {
    const heirs = [SP, K1, SUB_LEGATEE];
    const error = validateInheritanceTaxInput({
      decedentType: "resident", deathDate: "2025-09-10", ...estate(heirs), funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      preGiftsWithin10Years: [], heirs, deductionInput: { heirs }, creditInput: { isFiledOnTime: true, priorGifts: [] },
    } as never);
    expect(error).toContain("대습상속인으로 바꾸세요");
  });

  it("손자녀 2명 — 같은 사망 자녀의 그룹에 넣으면 그 자녀의 상속분을 나눈다(민법 §1010②) · 결정세액 314,002,857", async () => {
    const a = toSubstituteHeir({ ...SUB_LEGATEE, id: "g1", name: "손자" });
    const [group] = collectSubstituteGroups([a]);
    const b = toSubstituteHeir({ ...SUB_LEGATEE, id: "g2", name: "손녀" }, group);
    expect(b.substituteGroupId).toBe(a.substituteGroupId);
    expect(computeLegalShares([SP, K1, a, b])).toEqual({
      denominator: 7,
      shares: [{ heirId: "sp", numerator: 3 }, { heirId: "k1", numerator: 2 }, { heirId: "g1", numerator: 1 }, { heirId: "g2", numerator: 1 }],
    });
    expect((await calc([SP, K1, a, b], [])).finalTax).toBe(314_002_857);
    const other = toSubstituteHeir({ ...SUB_LEGATEE, id: "g2", name: "외손녀" }); // 다른 사망 자녀
    expect(computeLegalShares([SP, K1, a, other]).denominator).toBe(9);
  });

  it("대습상속인을 끄면 세대생략 수유자로 되돌아와 §27 할증 43,873,121이 그대로다 · 직접 추가한 대습상속인은 「기타」로 남는다", async () => {
    const origin: Heir = { ...SUB_LEGATEE, isSubstituteInheritance: undefined };
    const converted = toSubstituteHeir(origin);
    const restored = { ...converted, ...clearSubstitutePatch(converted) };
    expect(JSON.parse(JSON.stringify(restored))).toEqual(JSON.parse(JSON.stringify(origin)));
    const heirs = [SP, K1, restored];
    const r = await calc(heirs, [], estate(heirs));
    expect([r.generationSkipSurcharge, r.finalTax]).toEqual([43_873_121, 467_416_927]);
    const direct = substitute("child");
    expect({ ...direct, ...clearSubstitutePatch(direct) }.relation).toBe("other");
  });
});
