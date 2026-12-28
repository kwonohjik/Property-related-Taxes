/**
 * §27 세대생략 할증 × 수증자를 고르지 않은 사전증여 행 — 사용자 결정 2026-12-16
 *
 * 법령(KoreanLaw MCP 현행 본문): §27 「상속인이나 수유자가 피상속인의 자녀를 제외한 직계비속인 경우 … 상속재산(제13조에 따라
 * 상속재산에 가산한 증여재산 중 상속인이나 수유자가 받은 증여재산을 포함한다. 이하 이 조에서 같다) 중 그 상속인 또는 수유자가
 * 받았거나 받을 재산이 차지하는 비율」 — 상속인·수유자가 아닌 자가 받은 가산 증여재산은 분모에서 뺀다(서면4팀-1447 2008.6.17.).
 *
 * D1 종전: 분모에서 영리법인 행만 뺐다 — 수증자를 고르지 않고 「상속인에게 증여」를 끈 행(비상속인)은 분모에 남아 할증이 과소.
 * D2 종전: 세대생략 수유자 카드 본인 증여를 수동 행으로 넣으면 분자에서 빠졌다(doneeId 없음) → 이제 같은 이름이면 ⑧·⑫·단계 오류가 막는다.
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
import { isGiftToNonHeirNonLegatee } from "@/lib/tax-engine/inheritance-generation-skip";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { manualNameGenSkipCardMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualNameCardExcludedMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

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
// 세대생략 수유자 카드(성년) — 사전증여 2억은 카드로 고른다(§13①2호 5년 안)
const GRAND: Heir = { id: "g", name: "손자 김민준", relation: "legatee", birthDate: "2000-01-01", isGenerationSkipBeneficiary: true };
const grandGift: PriorGift = {
  giftDate: "2023-03-01", giftAmount: 200_000_000, giftTaxPaid: 0,
  doneeId: "g", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant",
};
// 수증자를 고르지 않은 비상속인 행 — 며느리 1억(2024-03-01, 4호 기타 친족)
const manualNonHeir: PriorGift = {
  giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 0,
  isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", manualDoneeName: "며느리",
};

function body(gifts: PriorGift[]) {
  const heirs = [SPOUSE, CHILD, GRAND];
  return {
    decedentType: "resident",
    deathDate: "2026-05-21",
    // 손자는 1억을 유증받는다 — 상속받은 재산이 없으면 할증하지 않는다(재산세과-149)
    estateItems: [
      { id: "e1", category: "cash", name: "현금", marketValue: 900_000_000 },
      { id: "e2", category: "cash", name: "유증", marketValue: 100_000_000, heirAllocations: [{ heirId: "g", amount: 100_000_000 }] },
    ],
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, spouseActualAmount: 0 },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

describe("D1 — §27 분모에서 상속인·수유자가 아닌 자의 사전증여를 뺀다", () => {
  it("술어: 영리법인 · 수증자 미선택 비상속인 행만 — 카드로 고른 행·「상속인에게 증여」 켠 수동 행은 분모에 남는다", () => {
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "corporate", doneeId: "x", isHeir: false })).toBe(true);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "legatee", isHeir: false })).toBe(true);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "legatee", doneeId: "g", isHeir: false })).toBe(false);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "heir", isHeir: true })).toBe(false);
  });

  it("손자 수유자 2억(카드) + 며느리 1억(수동 비상속인) — 분모 = 과세가액 − 1억 · 할증 = 산출세액 × (유증 1억 + 증여 2억) × 30% / 분모", async () => {
    const { status, json } = await post(body([grandGift, manualNonHeir]));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    const r = json.result;
    const d = r.generationSkipDetail!;
    const taxable = r.taxableEstateValue;
    expect(d.excludedGifts).toBe(100_000_000);
    expect(d.denominator).toBe(taxable - 100_000_000);
    expect(d.rows[0].numerator).toBe(300_000_000);
    expect(d.rows[0].priorGiftPart).toBe(200_000_000);
    // §27 산식(정수 단일 floor) — 분모가 과세가액이었으면 더 작다
    const expected = Math.floor((d.computedTax * 3 * 300_000_000) / ((taxable - 100_000_000) * 10));
    expect(d.rows[0].surcharge).toBe(expected);
    expect(Math.floor((d.computedTax * 3 * 300_000_000) / (taxable * 10))).toBeLessThan(expected);
    // 요약표 할증 대상 과세가액(§27 분모 표시)도 같은 값
    expect(r.summaryTable?.surchargeTargetTaxableValue).toBe(taxable - 100_000_000);
    expect([taxable, d.computedTax, d.rows[0].surcharge, r.finalTax]).toEqual(MEASURED_D1);
  });

  it("며느리 행 「상속인에게 증여」를 켜면 — 2026-12-17부터 수증자를 고를 때까지 막는다(받은 상속인을 정할 수 없다)", async () => {
    const { status } = await post(body([grandGift, { ...manualNonHeir, isHeir: true, beneficiaryType: "heir" }]));
    expect(status).toBe(400);
  });
});

// ── D2 — 세대생략 수유자 카드 이름과 같은 수동 행은 ⑧·⑫가 막는다 ──
const input = (gifts: PriorGift[]) => body(gifts) as unknown as InheritanceTaxInput;
const zodIssues = (b: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(b)));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};

describe("D2 — 세대생략 수유자 카드와 같은 이름의 수동 행 차단(⑧ ↔ ⑫ 같은 술어)", () => {
  const sameNameManual: PriorGift = {
    giftDate: "2023-03-01", giftAmount: 200_000_000, giftTaxPaid: 0,
    isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant", doneeWasMinorAtGift: false,
    manualDoneeName: "손자김민준", // 공백 차이는 같은 이름
  };

  it("⑧ 「사전증여 1: …」 · ⑫ 경로 preGiftsWithin10Years.0.doneeId · route 400", async () => {
    const msg = manualNameGenSkipCardMessage("손자김민준");
    expect(validateInheritanceTaxInput(input([sameNameManual]))).toBe(`사전증여 1: ${msg}`);
    expect(zodIssues(body([sameNameManual]))).toContainEqual({ path: "preGiftsWithin10Years.0.doneeId", message: msg });
    const { status } = await post(body([sameNameManual]));
    expect(status).toBe(400);
  });

  it("⑧ — 상속세 사전증여 목록(preGiftsWithin10Years)에만 있어도 막는다(세액공제 목록이 비어도)", () => {
    const b = body([sameNameManual]);
    const only = { ...b, creditInput: { ...b.creditInput, priorGifts: [] } } as unknown as InheritanceTaxInput;
    expect(validateInheritanceTaxInput(only)).toBe(`사전증여 1: ${manualNameGenSkipCardMessage("손자김민준")}`);
  });

  it("다른 이름이면 막지 않는다", () => {
    expect(validateInheritanceTaxInput(input([{ ...sameNameManual, manualDoneeName: "외손자" }])) ?? "").not.toContain("세대생략");
  });

  it("카드로 고르면 분자에 들어간다(종전 수동 입력은 분자 0)", async () => {
    const { json } = await post(body([grandGift]));
    expect(json.result.generationSkipDetail!.rows[0].priorGiftPart).toBe(200_000_000);
  });
});

// [과세가액, 산출세액, 할증, 결정세액] — 과세가액 = 현금 10억 + 사전증여 3억 − 장례비 최소 500만.
// 산출세액 = (1,295,000,000 − 공제 한도 955,000,000) × 20% − 1천만 = 58,000,000 (한도 = 과세가액 − 유증 1억 − 증여 과세표준 2.4억).
// 할증 = 58,000,000 × 3 × 300,000,000 / (1,195,000,000 × 10) = 4,368,200 (종전 분모 1,295,000,000이면 4,030,888)
// ── 같은 이름 일반 카드 — 「상속인에게 증여」를 끈 수동 행은 분모에서 빠지므로 카드를 고르게 한다(사용자 결정 2026-12-16, 독립 검토) ──
describe("세대생략 카드가 있는 사건 — 「상속인에게 증여」 끈 수동 행이 다른 카드와 같은 이름이면 차단", () => {
  const SON_IN_LAW: Heir = { id: "sil", name: "사위", relation: "legatee", birthDate: "1975-01-01", legateeKinship: "other_relative" };
  const silManual: PriorGift = { ...manualNonHeir, manualDoneeName: "사위" };
  const withSil = (gifts: PriorGift[], heirs: Heir[] = [SPOUSE, CHILD, GRAND, SON_IN_LAW]) => {
    const b = body(gifts);
    return { ...b, heirs, deductionInput: { ...b.deductionInput, heirs } };
  };

  it("⑧ ↔ ⑫ 같은 문구·경로 doneeId", () => {
    const msg = manualNameCardExcludedMessage("사위");
    const b = withSil([grandGift, silManual]);
    expect(validateInheritanceTaxInput(b as unknown as InheritanceTaxInput)).toBe(`사전증여 2: ${msg}`);
    expect(zodIssues(b)).toContainEqual({ path: "preGiftsWithin10Years.1.doneeId", message: msg });
  });

  it("카드로 골라도 유증이 없으면 수유자가 아니라 분모에서 뺀다 — 할증 4,368,200(사용자 결정 2026-12-28, 종전 4,030,888) · 유증이 있으면 남는다", async () => {
    const viaCard: PriorGift = { ...manualNonHeir, manualDoneeName: undefined, doneeId: "sil" };
    const b = withSil([grandGift, viaCard]);
    const { status, json } = await post(b);
    expect(status).toBe(200);
    const d = json.result.generationSkipDetail!;
    expect(d.excludedGifts).toBe(100_000_000);
    expect(d.rows[0].surcharge).toBe(4_368_200);
    const bequest = { id: "e-sil", category: "cash", name: "사위 유증", marketValue: 10_000_000, heirAllocations: [{ heirId: "sil", amount: 10_000_000 }] };
    const withBequest = await post({ ...b, estateItems: [...b.estateItems, bequest] });
    expect(withBequest.status).toBe(200);
    expect(withBequest.json.result.generationSkipDetail!.excludedGifts).toBeUndefined();
  });

  it("「상속인에게 증여」 켠 행은 이름 대신 켠 행 차단 문구 · 세대생략 카드가 없는 사건도 같은 이름이면 막는다(2026-12-17)", () => {
    expect(validateInheritanceTaxInput(withSil([grandGift, { ...silManual, isHeir: true, beneficiaryType: "heir" }]) as unknown as InheritanceTaxInput) ?? "").not.toContain("1단계 카드와 같습니다");
    const noGenSkip = withSil([silManual], [SPOUSE, CHILD, SON_IN_LAW]);
    expect(validateInheritanceTaxInput(noGenSkip as unknown as InheritanceTaxInput)).toBe(`사전증여 1: ${manualNameCardExcludedMessage("사위")}`);
  });
});

const MEASURED_D1 = [1_295_000_000, 58_000_000, 4_368_200, 60_497_154];
