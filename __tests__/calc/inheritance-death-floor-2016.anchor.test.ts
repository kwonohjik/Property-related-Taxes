/**
 * anchor: 상속세 계산 지원 범위 = 상속개시일 2016.1.1. 이후 (사용자 결정 2026-12-26)
 *
 * 2015.12.31. 이전 상속은 ⑧·⑫·1단계 진행·route가 같은 술어·문구로 막는다. 지원 범위이며 법문이 정하는 하한이 아니므로
 * 문구에 법적 근거를 적지 않는다. 엔진의 옛 시기 분기는 남긴다(직접 호출은 종전 값 그대로).
 * 증여세 하한(GIFT_TAX_MIN_DATE 2000.1.1.)은 바꾸지 않는다.
 *
 * 손계산: 현금 20억, 자녀 1명 — 19.95억(장례비 최소 500만) − 일괄공제 5억 = 과세표준 14.95억
 *   → 산출 4.38억 × (1 − 신고세액공제 10%) = 394,200,000 (2016년 당시 10%, 2015년도 10%)
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { INITIAL_FORM as GIFT_INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { PRE_2016_INHERITANCE_TAX_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD = { id: "c1", name: "자녀", relation: "child", birthDate: "1980-01-01" } as Heir;

function input(deathDate: string): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
    heirs: [CHILD],
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [CHILD], deathDate },
    creditInput: { isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

describe("2015.12.31. 상속 — 차단", () => {
  it("문구 — 지원 범위만 적고 법적 근거를 적지 않는다", () => {
    expect(PRE_2016_INHERITANCE_TAX_MESSAGE).toBe(
      "상속개시일이 2016.1.1. 전인 상속세 계산은 지원하지 않습니다. 이 계산기는 2016.1.1. 이후 상속개시분만 계산합니다.",
    );
  });

  it("⑧ 최종 검증", () => {
    expect(validateInheritanceTaxInput(input("2015-12-31"))).toBe(PRE_2016_INHERITANCE_TAX_MESSAGE);
  });

  it("⑫ Zod — path deathDate", () => {
    const z = inheritanceTaxInputSchema.safeParse(input("2015-12-31"));
    expect(z.success).toBe(false);
    const hit = z.success ? [] : z.error.issues.filter((i) => i.path.join(".") === "deathDate");
    expect(hit.map((i) => i.message)).toContain(PRE_2016_INHERITANCE_TAX_MESSAGE);
  });

  it("route 400", async () => {
    const r = await post(input("2015-12-31"));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(PRE_2016_INHERITANCE_TAX_MESSAGE);
  });

  it("1단계 진행", () => {
    const errors = collectStepErrors(0, { ...INITIAL_FORM, deathDate: "2015-12-31", heirs: [CHILD] });
    expect(errors).toContain(PRE_2016_INHERITANCE_TAX_MESSAGE);
  });
});

describe("2016.1.1. 상속 — 통과", () => {
  it("⑧ null · ⑫ 성공 · route 결정세액 394,200,000 (과세표준 1,495,000,000)", async () => {
    expect(validateInheritanceTaxInput(input("2016-01-01"))).toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(input("2016-01-01")).success).toBe(true);
    const r = await post(input("2016-01-01"));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.taxBase).toBe(1_495_000_000);
    expect(r.json.result.finalTax).toBe(394_200_000);
    expect(
      collectStepErrors(0, { ...INITIAL_FORM, deathDate: "2016-01-01", heirs: [CHILD] }),
    ).not.toContain(PRE_2016_INHERITANCE_TAX_MESSAGE);
  });
});

describe("엔진 분기 보존 · 증여세 대조군", () => {
  it("엔진 직접 호출 2015-12-31 — 394,200,000", () => {
    expect(calcInheritanceTax(input("2015-12-31")).finalTax).toBe(394_200_000);
  });

  it("증여 2000-01-01(증여세 하한 당일) — 하한 문구 없이 통과", () => {
    const form = {
      ...GIFT_INITIAL_FORM,
      giftDate: "2000-01-01",
      donor: "father" as const,
      giftItems: [{ id: "c", category: "cash" as const, name: "현금", marketValue: 1_000_000_000 }],
    };
    expect([0, 1, 2, 3].map((s) => validateStep(s, form))).not.toContain(PRE_2000_GIFT_TAX_MESSAGE);
    const [first] = buildSimultaneousGiftInputs(form);
    const z = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify(first)));
    expect(z.success ? [] : z.error.issues.map((i) => i.message)).not.toContain(PRE_2000_GIFT_TAX_MESSAGE);
  });
});
