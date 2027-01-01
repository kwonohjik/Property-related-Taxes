/**
 * 세액을 자동 계산하지 않는 특례 증여 행에 사용자가 직접 친 0 (2027-01-01 사용자 결정 #26)
 *
 *  - 직접 친 0(manual 표지)은 ⑧·⑫ 모두 통과하고, 빈칸과 표지 없는 0은 종전대로 막는다.
 *  - 산출세액이 0원인 회차의 근거: 상증법 §55②(과세표준 50만원 미만이면 부과하지 않음)·§54(재해손실공제). 특례 증여에 적용하는지
 *    직접 다룬 해석례는 찾지 못해 결과 「주의 사항」에서 신고서 확인을 안내한다.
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
import type { InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const HEIRS = [
  { id: "a", relation: "child", name: "첫째", birthDate: "1970-04-04" },
  { id: "b", relation: "child", name: "둘째", birthDate: "1973-07-07" },
];
const fb = (doneeId: string, tax: number, manual = true) => ({
  giftDate: "2021-06-01",
  isHeir: true,
  doneeId,
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  giftAmount: 30 * E,
  giftTaxBase: 2_750_000_000, // §30의6② 1인 의제 (60억 − 5억) ÷ 2 — 다수 수증자는 과세표준을 직접 넣는다
  specialTreatmentType: "family_business",
  giftTaxPaid: tax,
  ...(manual ? { priorGiftTaxSource: "manual" } : {}),
});
async function run(gifts: object[]) {
  const body = {
    decedentType: "resident",
    deathDate: "2026-05-01",
    estateItems: [{ id: "x", category: "cash", name: "예금", marketValue: 100 * E }],
    preGiftsWithin10Years: gifts,
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  };
  const v8 = validateInheritanceTaxInput(body as unknown as InheritanceTaxInput);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = await res.json();
  return { v8, status: res.status, r: json.result as InheritanceTaxResult, issues: (json.issues ?? []) as { message: string }[] };
}
const zeroNotes = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("산출세액이 0원인지 확인하세요"));

describe("가업승계 특례 수증자 2명 — 직접 친 0", () => {
  it.each([
    [0, 0, 7_068_875_000, 2],
    [0, 2 * E, 6_874_875_000, 1],
    [2 * E, 2 * E, 6_680_875_000, 0],
  ])("첫째 %i · 둘째 %i → 결정세액 %i, 안내 %i건", async (a, b, finalTax, notes) => {
    const { v8, status, r } = await run([fb("a", a), { ...fb("b", b), giftDate: "2021-07-01" }]);
    expect([v8, status]).toEqual([null, 200]);
    expect(r.finalTax).toBe(finalTax);
    expect(zeroNotes(r)).toHaveLength(notes);
    for (const w of zeroNotes(r)) expect(w).toContain("확인 필요");
  });

  it("표지 없는 0과 지운 칸(auto)은 ⑧·⑫ 모두 막는다", async () => {
    for (const row of [fb("a", 0, false), { ...fb("a", 0, false), priorGiftTaxSource: "auto" }]) {
      const { v8, status, issues } = await run([row, fb("b", 2 * E)]);
      expect(v8).toContain("직접 입력하세요");
      expect(status).toBe(400);
      expect(issues.some((i) => i.message.includes("직접 입력하세요"))).toBe(true);
    }
  });
});

describe("수증자를 고르지 않은 특례 행(상속인이 아닌 사람)", () => {
  it("창업자금 5억 40만원(과세표준 40만원) — 직접 친 0을 받는다", async () => {
    const row: Partial<PriorGift> = {
      giftDate: "2021-06-01",
      isHeir: false,
      beneficiaryType: "legatee",
      manualDoneeName: "사위",
      doneeRelation: "other_relative",
      doneeWasMinorAtGift: false,
      giftAmount: 500_400_000,
      specialTreatmentType: "startup",
      giftTaxPaid: 0,
    };
    const manual = await run([{ ...row, priorGiftTaxSource: "manual" }]);
    expect([manual.v8, manual.status]).toEqual([null, 200]);
    expect(zeroNotes(manual.r)).toHaveLength(1);
    const blank = await run([row]);
    expect(blank.status).toBe(400);
    expect(blank.v8).toContain("직접 입력하세요");
  });
});
