/**
 * §30 단기재상속 — 구 §30③(2차 상속개시일 2003.1.1.~2019.12.31.) 5단 파이프라인 anchor
 *
 * ⑫ Zod 입력 객체 — shortTermReinheritPriorTaxEquivalent 누락 시 strip → 엔진 미도달(차감 없음)
 * ⑭ Route → 엔진 — creditInput 그대로 전달
 * ⑧↔⑫ 같은 leaf(shortTermReinheritIssue) — 2002 이전 차단·2019 이전 상당액 필수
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
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { shortTermReinheritIssue } from "@/lib/calc/inheritance-required-inputs";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const body = (deathDate: string, credit: object) => ({
  decedentType: "resident",
  deathDate,
  estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3e9 }],
  preGiftsWithin10Years: [],
  heirs: [H],
  deductionInput: { heirs: [H] },
  creditInput: {
    isFiledOnTime: true,
    shortTermReinheritPriorDeathDate: "2011-06-01",
    shortTermReinheritTaxPaid: 2e8,
    shortTermReinheritAssets: [{ name: "토지", priorValue: 1e9 }],
    shortTermReinheritPriorEstateValue: 4e9,
    ...credit,
  },
});

describe("구 §30③ — 라우트 파이프라인", () => {
  it("🟢 2016.6.1. 상속개시 — 상당액 1억 차감: 2억 × (10억 − 1억)/40억 × 60% = 27,000,000", async () => {
    const r = await post(body("2016-06-01", { shortTermReinheritPriorTaxEquivalent: 1e8 }));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.creditDetail.shortTermReinheritCredit).toBe(27_000_000);
    expect(r.json.result.creditDetail.shortTermReinheritDetail.pre2020Deduction).toEqual({
      grossValue: 1e9,
      priorTaxEquivalent: 1e8,
      netValue: 9e8,
    });
  });

  it("🟢 2016.6.1. — 상당액 0(물납 등)도 통과: 2억 × 10억/40억 × 60% = 30,000,000", async () => {
    const r = await post(body("2016-06-01", { shortTermReinheritPriorTaxEquivalent: 0 }));
    expect(r.status).toBe(200);
    expect(r.json.result.creditDetail.shortTermReinheritCredit).toBe(30_000_000);
  });

  it("🔴 2016.6.1. — 상당액 미입력 → 400 (차감 없이 계산되지 않게)", async () => {
    const r = await post(body("2016-06-01", {}));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("shortTermReinheritPriorTaxEquivalent");
  });

  it("🟢 2020.1.1. 상속개시 — 현행: 상당액 무시 → 30,000,000", async () => {
    const r = await post(
      body("2020-01-01", {
        shortTermReinheritPriorDeathDate: "2015-06-01",
        shortTermReinheritPriorTaxEquivalent: 1e8,
      }),
    );
    expect(r.status).toBe(200);
    // 2015.6.1.→2020.1.1. = 5년 이내 60%
    expect(r.json.result.creditDetail.shortTermReinheritCredit).toBe(30_000_000);
    expect(r.json.result.creditDetail.shortTermReinheritDetail.pre2020Deduction).toBeUndefined();
  });

  // 2016.1.1. 전 상속은 ⑧·⑫가 하한으로 먼저 막는다 — 2002 경계는 술어 직접 호출로 고정한다
  it("🔴 2002.12.31. 상속개시 — §30 술어는 범위 밖", () => {
    const { creditInput } = body("2002-12-31", {
      shortTermReinheritPriorDeathDate: "1998-06-01",
      shortTermReinheritPriorTaxEquivalent: 0,
    });
    expect(shortTermReinheritIssue(creditInput, "2002-12-31")?.message).toMatch(/2002\.12\.31\./);
  });

  it("⑧ 짝 — 같은 메시지", () => {
    const v = (b: object) => validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);
    expect(v(body("2016-06-01", {}))).toMatch(/전의 상속세 상당액/);
    expect(v(body("2016-06-01", { shortTermReinheritPriorTaxEquivalent: 0 }))).toBeNull();
  });
});
