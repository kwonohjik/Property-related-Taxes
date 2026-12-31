/**
 * 수유자·대습 손자녀 수증자의 사전증여 증여재산공제(상증법 §53) — 사용자 결정 2026-12-16
 *
 * 법령(KoreanLaw MCP 원문, 현행 MST 276123): §53은 「거주자가 다음 각 호의 어느 하나에 해당하는 사람으로부터 증여를 받은 경우」로
 * 증여자와 수증자의 관계만 묻는다 — 수증자가 상속인인지 수유자인지는 요건이 아니다. 2호 직계존속 5천만(미성년 2천만),
 * 3호 직계비속 5천만, 4호 4촌 이내 혈족·3촌 이내 인척 1천만(2025.3.14. 전 증여는 6촌·4촌 — 법률 제20777호 부칙 제4조).
 *
 * 종전 결함: 수유자는 관계를 도출하지 못해(deriveDoneeRelationFromHeir("legatee") → undefined) 공제 0으로 계산됐고,
 * 대습상속 손자녀(relation "other")는 기타 친족 1천만으로 계산됐다. §24 한도·자동 기납부(§28)·상속인별 배부가 모두 틀렸다.
 * 고친 뒤: 세대생략 수유자 → 직계비속(§53 2호) · 그 밖의 수유자 → legateeKinship · 대습 손자녀 → 직계비속.
 * 관계 미입력 수유자를 수증자로 고르면 ⑧·⑫가 같은 술어로 막는다(자동 fallback 금지).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import type { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { deriveDoneeRelationFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { deriveBeneficiaryTypeFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { legateeKinshipMissingMessage } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { legateeStepKinshipBefore2010Message } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

// 수증자 X 후보 — 화면이 만드는 형태(HeirComposition·SubstituteHeirPanel)
const X: Record<string, Heir> = {
  grandAdult: { id: "x", name: "손자", relation: "legatee", birthDate: "2000-01-01", isGenerationSkipBeneficiary: true },
  grandMinor: { id: "x", name: "손녀", relation: "legatee", birthDate: "2015-01-01", isGenerationSkipBeneficiary: true },
  sonInLaw: { id: "x", name: "사위", relation: "legatee", birthDate: "1975-01-01", legateeKinship: "other_relative" },
  parent: { id: "x", name: "부친", relation: "legatee", birthDate: "1935-01-01", legateeKinship: "lineal_ascendant" },
  stranger: { id: "x", name: "지인", relation: "legatee", birthDate: "1975-01-01", legateeKinship: "none" },
  stepchild: { id: "x", name: "의붓딸", relation: "legatee", birthDate: "2000-01-01", legateeKinship: "stepchild" },
  stepchildMinor: { id: "x", name: "의붓아들", relation: "legatee", birthDate: "2015-01-01", legateeKinship: "stepchild" },
  stepparent: { id: "x", name: "계모", relation: "legatee", birthDate: "1950-01-01", legateeKinship: "stepparent" },
  missing: { id: "x", name: "수유자", relation: "legatee", birthDate: "1975-01-01" },
  subGrand: {
    id: "x", name: "대습 손자", relation: "other", birthDate: "2000-01-01",
    substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "descendant", substituteAncestorName: "장남",
  },
  subNephew: {
    id: "x", name: "대습 조카", relation: "other", birthDate: "2000-01-01",
    substituteGroupId: "g2", substituteForRelation: "sibling", substituteRole: "descendant", substituteAncestorName: "동생",
  },
};

/** 화면이 수증자를 고를 때 쓰는 patch(GiftRowEditor handleDoneeSelect)와 같은 행 */
const giftTo = (h: Heir, giftAmount: number, giftDate = "2023-03-01"): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  doneeId: h.id,
  isHeir: deriveIsHeirFromHeir(h, [h]),
  beneficiaryType: deriveBeneficiaryTypeFromHeir(h, [h]),
  doneeRelation: deriveDoneeRelationFromHeir(h),
});

describe("행 과세표준(엔진 derivePriorGiftTaxBase)·화면 자동 기납부 — 1억 증여(2023-03-01)", () => {
  it.each([
    // [수증자, 과세표준, 자동 기납부(§56 10%)]
    ["세대생략 수유자 성년 — §53 2호 5천만", "grandAdult", 50_000_000, 5_000_000],
    ["세대생략 수유자 미성년(증여 당시 8세) — §53 2호 단서 2천만", "grandMinor", 80_000_000, 8_000_000],
    ["수유자 사위(기타 친족) — §53 4호 1천만", "sonInLaw", 90_000_000, 9_000_000],
    ["수유자 부친(피상속인의 직계존속) — 수증자 관점 §53 3호 5천만", "parent", 50_000_000, 5_000_000],
    ["수유자 친족 아님 — 공제 없음", "stranger", 100_000_000, 10_000_000],
    ["수유자 의붓자녀 성년 — §53 2호 괄호 5천만", "stepchild", 50_000_000, 5_000_000],
    ["수유자 의붓자녀 미성년 — §53 2호 괄호·단서 2천만", "stepchildMinor", 80_000_000, 8_000_000],
    ["수유자 계모 — §53 3호 괄호 5천만", "stepparent", 50_000_000, 5_000_000],
    ["대습 손자녀 — §53 2호 5천만(종전 기타 친족 1천만 → 90,000,000)", "subGrand", 50_000_000, 5_000_000],
    ["대습 조카 — 기타 친족 1천만 그대로", "subNephew", 90_000_000, 9_000_000],
  ])("%s", (_d, key, taxBase, autoTax) => {
    const h = X[key];
    const gifts = [giftTo(h, 100_000_000)];
    expect(derivePriorGiftTaxBase(gifts, [h])[0].giftTaxBase).toBe(taxBase);
    expect(autoComputePriorGiftTaxInList(gifts, 0, [h])).toBe(autoTax);
  });

  it("관계 미입력 수유자 — 도출하지 않는다(과세표준 미설정 · 자동 기납부는 공제 없이) → ⑧·⑫가 막는다", () => {
    const h = X.missing;
    const gifts = [giftTo(h, 100_000_000)];
    expect(gifts[0].doneeRelation).toBeUndefined();
    expect(derivePriorGiftTaxBase(gifts, [h])[0].giftTaxBase).toBeUndefined();
  });

  it("행에 관계가 없는 옛 저장분도 엔진은 상속인에서 같은 값을 도출(세대생략 수유자 1억 → 50,000,000)", () => {
    const { doneeRelation: _drop, ...row } = giftTo(X.grandAdult, 100_000_000);
    expect(derivePriorGiftTaxBase([row], [X.grandAdult])[0].giftTaxBase).toBe(50_000_000);
  });
});

// ── route 관통 — §24 한도(3호 「공제받은 금액을 뺀 가액」) · ⑫ legateeKinship strip 방지 ──
async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  return { status: res.status, json } as { status: number; json: { result: ReturnType<typeof calcInheritanceTax>; error?: unknown } };
}
const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
// 현금 5억 + X에게 2023-03-01 10억(기납부 0), 상속개시 2026-05-21 — 공제(일괄 5억 + 배우자 5억)가 §24 한도를 넘어 한도가 과세표준을 정한다
function body(x: Heir, over: Partial<PriorGift> = {}) {
  const heirs = [SPOUSE, CHILD, x];
  const gifts = [{ ...giftTo(x, 1_000_000_000), ...over }];
  return {
    decedentType: "resident",
    deathDate: "2026-05-21",
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 500_000_000 }],
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, spouseActualAmount: 0 },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

describe("route — §24 한도·결정세액 (과세가액 1,495,000,000 = 현금 5억 + 사전증여 10억 − 장례비 최소 500만)", () => {
  it.each([
    // 한도 = 과세가액 − (10억 − §53 공제) → 과세표준 = 과세가액 − 한도 = 10억 − §53 공제 → 산출 × 97%(신고세액공제 3%)
    ["수유자 부친(§53 3호 5천만)", "parent", 545_000_000, 950_000_000, 218_250_000],
    ["대습 손자녀(§53 2호 5천만 — 종전 1천만이면 229,890,000)", "subGrand", 545_000_000, 950_000_000, 218_250_000],
    ["수유자 사위(§53 4호 1천만)", "sonInLaw", 505_000_000, 990_000_000, 229_890_000],
    ["수유자 친족 아님(공제 없음)", "stranger", 495_000_000, 1_000_000_000, 232_800_000],
  ])("%s", async (_d, key, ceiling, taxBase, finalTax) => {
    const { status, json } = await post(body(X[key]));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    const r = json.result;
    expect(r.deductionDetail?.deductionLimitDetail?.ceiling).toBe(ceiling);
    expect(r.taxBase).toBe(taxBase);
    expect(r.finalTax).toBe(finalTax);
  });

  it("⑫ legateeKinship을 Zod가 지우지 않는다 — 행 관계를 비워 보내도 엔진이 heirs에서 같은 공제를 도출(부친 218,250,000)", async () => {
    const { status, json } = await post(body(X.parent, { doneeRelation: undefined }));
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(218_250_000);
  });

  it("⑫ 관계 미입력 수유자를 수증자로 고른 요청은 400", async () => {
    const { status, json } = await post(body(X.missing));
    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain(legateeKinshipMissingMessage("수유자"));
  });
});

// ── ⑧ ↔ ⑫ 같은 술어 ──
const inhInput = (x: Heir) =>
  ({ ...body(x), funeralExpense: 0, funeralIncludesBongan: false, debts: 0 }) as unknown as InheritanceTaxInput;
const zodIssues = (i: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};

describe("⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema", () => {
  const MSG = legateeKinshipMissingMessage("수유자");
  it("차단: 세대생략 OFF·관계 미입력 수유자가 수증자", () => {
    const i = inhInput(X.missing);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MSG}`);
    expect(zodIssues(i)).toContainEqual({ path: "preGiftsWithin10Years.0.doneeId", message: MSG });
    expect(zodIssues(i)).toContainEqual({ path: "creditInput.priorGifts.0.doneeId", message: MSG });
  });

  it.each(["grandAdult", "sonInLaw", "parent", "stranger", "subGrand", "stepchild", "stepparent"])("통과: %s", (key) => {
    const i = inhInput(X[key]);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain("피상속인과의 관계");
    expect(zodIssues(i).map((e) => e.message).join("\n")).not.toContain("피상속인과의 관계");
  });

  it("통과: 관계 미입력 수유자라도 사전증여 수증자가 아니면 막지 않는다", () => {
    const i = { ...inhInput(X.missing), preGiftsWithin10Years: [], creditInput: { isFiledOnTime: true, priorGifts: [] } };
    expect(validateInheritanceTaxInput(i as InheritanceTaxInput) ?? "").not.toContain("피상속인과의 관계");
    expect(zodIssues(i).map((e) => e.message).join("\n")).not.toContain("피상속인과의 관계");
  });

  // §53 2호·3호 괄호는 2010.1.1. 이후 증여분부터(2010.1.1. 시행 개정 부칙 제2조) — 그 전 증여의 계부모·의붓자녀는 인척(기타 친족)
  it.each(["stepchild", "stepparent"])("차단: %s의 2010.1.1. 전 증여(상속개시 2016-06-01 · 증여 2009-12-31)", (key) => {
    const MSG2010 = legateeStepKinshipBefore2010Message(X[key].name);
    const base = inhInput(X[key]);
    const gifts = [{ ...giftTo(X[key], 100_000_000, "2009-12-31") }];
    const i = { ...base, deathDate: "2016-06-01", preGiftsWithin10Years: gifts, creditInput: { isFiledOnTime: true, priorGifts: gifts } };
    expect(validateInheritanceTaxInput(i as InheritanceTaxInput)).toBe(`사전증여 1: ${MSG2010}`);
    expect(zodIssues(i)).toContainEqual({ path: "preGiftsWithin10Years.0.doneeId", message: MSG2010 });
    // 2010-01-01 증여는 통과(경계)
    const onDay = [{ ...giftTo(X[key], 100_000_000, "2010-01-01") }];
    const j = { ...i, preGiftsWithin10Years: onDay, creditInput: { isFiledOnTime: true, priorGifts: onDay } };
    expect(validateInheritanceTaxInput(j as InheritanceTaxInput) ?? "").not.toContain("2010. 1. 1. 전 증여");
    expect(zodIssues(j).map((e) => e.message).join("\n")).not.toContain("2010. 1. 1. 전 증여");
  });
});
