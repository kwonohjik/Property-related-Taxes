/**
 * §27 세대생략 할증 분모 × 1단계 카드로 고른 「상속인·수유자가 아닌」 수증자 — 2026-12-17
 *
 * §27 괄호 「제13조에 따라 상속재산에 가산한 증여재산 중 상속인이나 수유자가 받은 증여재산을 포함」 — 그 밖의 사람(며느리·후순위 형제 등)이
 * 받은 가산 증여재산은 분모에서 뺀다(서면4팀-1447 2008.6.17.). 종전: 수증자를 고르지 않은 행만 뺐고, 같은 며느리를 1단계 카드로 고르면
 * 분모에 남아 할증이 과소였다(수동 행과 결과가 달랐다). 상속인·수유자 판정은 배부 엔진과 같은 `isInheritanceTaxPayer`.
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
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  return { status: res.status, json } as { status: number; json: { result: ReturnType<typeof calcInheritanceTax> } };
}

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
const GRAND: Heir = { id: "g", name: "손자", relation: "legatee", birthDate: "2000-01-01", isGenerationSkipBeneficiary: true };
const grandGift: PriorGift = {
  giftDate: "2023-03-01", giftAmount: 200_000_000, giftTaxPaid: 0,
  doneeId: "g", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant",
};
/** 며느리 1억(2024-03-01) — 수동 행 */
const manualDil: PriorGift = {
  giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 0,
  isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", manualDoneeName: "며느리",
};
/** 같은 증여를 1단계 카드로 고른 행 */
const cardGift = (doneeId: string, isHeir = false): PriorGift => ({
  ...manualDil, manualDoneeName: undefined, doneeId, isHeir, beneficiaryType: isHeir ? "heir" : "legatee",
});

function body(heirs: Heir[], gifts: PriorGift[]) {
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

/** §27 per-heir 산식(정수 단일 floor) */
const surchargeOf = (computedTax: number, numerator: number, denominator: number) =>
  Math.floor((computedTax * 3 * numerator) / (denominator * 10));

describe("§27 분모 — 카드로 고른 상속인·수유자 아닌 수증자의 사전증여도 뺀다", () => {
  it("술어: 비납부 카드 id 집합에 든 수증자 행만 추가로 뺀다", () => {
    const nonPayer = new Set(["dil"]);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "legatee", doneeId: "dil", isHeir: false }, nonPayer)).toBe(true);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "legatee", doneeId: "g", isHeir: false }, nonPayer)).toBe(false);
    expect(isGiftToNonHeirNonLegatee({ beneficiaryType: "legatee", doneeId: "dil", isHeir: false })).toBe(false);
  });

  it("며느리(기타) 카드 — 분모·할증이 수동 행과 같다", async () => {
    const DIL: Heir = { id: "dil", name: "며느리", relation: "other", birthDate: "1977-01-01" };
    const manual = (await post(body([SPOUSE, CHILD, GRAND], [grandGift, manualDil]))).json.result;
    const { status, json } = await post(body([SPOUSE, CHILD, GRAND, DIL], [grandGift, cardGift("dil")]));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    const d = json.result.generationSkipDetail!;
    expect(d.excludedGifts).toBe(100_000_000);
    expect(d.denominator).toBe(manual.generationSkipDetail!.denominator);
    expect(d.denominator).toBe(json.result.taxableEstateValue - 100_000_000);
    expect(d.rows[0].surcharge).toBe(surchargeOf(d.computedTax, 300_000_000, d.denominator));
    expect(json.result.summaryTable?.surchargeTargetTaxableValue).toBe(d.denominator);
    expect([d.denominator, d.computedTax, d.rows[0].surcharge]).toEqual(MEASURED_DIL);
  });

  it("후순위 형제 카드(자녀가 있음) — 상속인 아님 → 뺀다", async () => {
    const SIB: Heir = { id: "sib", name: "형제", relation: "sibling", birthDate: "1955-01-01" };
    const { json } = await post(body([SPOUSE, CHILD, GRAND, SIB], [grandGift, cardGift("sib")]));
    const d = json.result.generationSkipDetail!;
    expect(d.excludedGifts).toBe(100_000_000);
    expect(d.denominator).toBe(json.result.taxableEstateValue - 100_000_000);
  });

  it("남는 경우: 상속인(자녀) · 상속포기 자녀(§2 4호 상속인) · 유증받은 수유자·비영리법인 — 유증이 없으면 뺀다(사용자 결정 2026-12-28)", async () => {
    const RENOUNCED: Heir = { id: "rc", name: "포기 자녀", relation: "child", birthDate: "1978-01-01", isHeir: false };
    const LEG: Heir = { id: "leg", name: "사위", relation: "legatee", birthDate: "1975-01-01", legateeKinship: "other_relative" };
    const NPO: Heir = { id: "npo", name: "재단", relation: "corporate", isForProfit: false };
    for (const [heir, isHeir] of [[CHILD, true], [RENOUNCED, true], [LEG, false], [NPO, false]] as const) {
      const heirs = heir === CHILD ? [SPOUSE, CHILD, GRAND] : [SPOUSE, CHILD, GRAND, heir];
      const plain = body(heirs, [grandGift, cardGift(heir.id, isHeir)]);
      const needsBequest = heir === LEG || heir === NPO;
      if (needsBequest) {
        const without = (await post(plain)).json.result;
        expect(without.generationSkipDetail!.excludedGifts, heir.name).toBe(100_000_000);
      }
      const { status, json } = await post(
        needsBequest
          ? { ...plain, estateItems: [...plain.estateItems, { id: "e3", category: "cash", name: "유증2", marketValue: 10_000_000, heirAllocations: [{ heirId: heir.id, amount: 10_000_000 }] }] }
          : plain,
      );
      expect(status, `${heir.name} ${JSON.stringify(json).slice(0, 300)}`).toBe(200);
      const d = json.result.generationSkipDetail!;
      expect(d.excludedGifts, heir.name).toBeUndefined();
      expect(d.denominator, heir.name).toBe(json.result.taxableEstateValue);
    }
  });
});

// [분모, 산출세액, 할증] — 분모 = 과세가액 1,295,000,000 − 며느리 1억. 종전(분모에 남음)은 1,295,000,000.
const MEASURED_DIL = [1_195_000_000, 58_000_000, 4_368_200];
