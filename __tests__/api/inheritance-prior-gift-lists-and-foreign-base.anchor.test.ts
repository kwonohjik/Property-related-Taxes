/**
 * 상속세 ⑫ — 화면을 거치지 않은 요청의 어긋난 입력 (2027-01-01 #4가 · #23)
 *
 *  - 과세가액에 더하는 사전증여 목록(preGiftsWithin10Years)과 세액공제용 목록(creditInput.priorGifts)이 다르면 400.
 *    화면은 한 배열을 두 곳에 싣는다(InheritanceTaxForm) — 종전에는 한쪽만 보내도 200으로 다른 세액이 나왔다.
 *  - 국외 과세표준만 있고 외국세액이 없으면 400(⑧과 같은 술어).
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
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS = [
  { id: "s1", relation: "child", name: "아들", birthDate: "1970-04-04" },
  { id: "s2", relation: "child", name: "딸", birthDate: "1973-07-07" },
];
const GIFT = {
  giftDate: "2022-05-01",
  isHeir: true,
  doneeId: "s1",
  giftAmount: 500_000_000,
  giftTaxBase: 450_000_000,
  giftTaxPaid: 80_000_000,
};
const GIFT2 = { ...GIFT, giftDate: "2023-05-01", doneeId: "s2" };
const body = (pre: object[], credit: object) => ({
  decedentType: "resident",
  deathDate: "2026-05-01",
  estateItems: [{ id: "x1", category: "cash", name: "예금", marketValue: 3_000_000_000 }],
  preGiftsWithin10Years: pre,
  heirs: HEIRS,
  deductionInput: { heirs: HEIRS },
  creditInput: { isFiledOnTime: true, ...credit },
});
async function post(b: object) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b),
    }),
  );
  const json = await res.json();
  return { status: res.status, issues: (json.issues ?? []) as { path: string[]; message: string }[] };
}

describe("#4가 — 사전증여 두 목록의 일치", () => {
  it.each<[string, object[], object]>([
    ["가산만", [GIFT], { priorGifts: [] }],
    ["가산만(공제용 목록 생략)", [GIFT], {}],
    ["공제만", [], { priorGifts: [GIFT] }],
    ["세액만 다름", [GIFT], { priorGifts: [{ ...GIFT, giftTaxPaid: 70_000_000 }] }],
    ["건수 다름", [GIFT, GIFT2], { priorGifts: [GIFT] }],
  ])("거절: %s", async (_n, pre, credit) => {
    const r = await post(body(pre, credit));
    expect(r.status).toBe(400);
    expect(r.issues.map((i) => i.path.join("."))).toContain("creditInput.priorGifts");
  });

  it.each<[string, object[], object]>([
    ["같은 목록", [GIFT, GIFT2], { priorGifts: [GIFT, GIFT2] }],
    ["순서·키 순서만 다름", [GIFT, GIFT2], { priorGifts: [GIFT2, Object.fromEntries(Object.entries(GIFT).reverse())] }],
    ["둘 다 없음", [], {}],
  ])("통과: %s", async (_n, pre, credit) => {
    expect((await post(body(pre, credit))).status).toBe(200);
  });
});

describe("#23 — 국외 과세표준만 있고 외국세액이 없는 입력", () => {
  it.each([[undefined], [0]])("⑧·⑫ 모두 막는다 (외국세액 %s)", async (foreignTaxPaid) => {
    const b = body([], { foreignInheritanceTaxBase: 500_000_000, foreignTaxPaid });
    const message = validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);
    expect(message).toContain("외국에서 납부한 상속세액도 입력해야 합니다");
    const r = await post(b);
    expect(r.status).toBe(400);
    expect(r.issues).toContainEqual(expect.objectContaining({ path: ["creditInput", "foreignTaxPaid"], message }));
  });

  it("두 값이 다 있으면 통과", async () => {
    expect((await post(body([], { foreignInheritanceTaxBase: 500_000_000, foreignTaxPaid: 100_000_000 }))).status).toBe(200);
  });
});
