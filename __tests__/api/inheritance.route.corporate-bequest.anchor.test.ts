/**
 * anchor: 영리법인 유증 §3의2② — 영리법인 `heirAllocations`·`shareholders`가 ⑫ Zod·⑭ route를 통과해 엔진에 닿는다.
 *
 * 계획서 docs/00-pm/inheritance-corporate-bequest-exemption.plan.md V-2.
 * 엔진 leaf anchor(corporate-bequest-exemption.test.ts)는 Zod strip·route 매핑 누락을 못 잡는다 —
 * 주주 명세가 strip되면 ⑪이 빈 배열, 배분이 strip되면 면제가 사라진다.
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

import { POST } from "@/app/api/calc/inheritance/route";

const DEATH = "2026-06-01";
const heirs = [
  { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true },
  {
    id: "daehan",
    relation: "corporate",
    name: "(주)대한",
    isHeir: false,
    isForProfit: true,
    shareholders: [
      { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
      { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
    ],
  },
];

const BODY = {
  decedentType: "resident",
  deathDate: DEATH,
  estateItems: [
    {
      id: "e1",
      category: "real_estate_land",
      name: "토지",
      marketValue: 500_000_000,
      heirAllocations: [{ heirId: "daehan", amount: 500_000_000 }],
    },
  ],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs,
  deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 },
  creditInput: { isFiledOnTime: true },
};

interface Res {
  finalTax: number;
  computedTax: number;
  corporateExemption?: {
    amount: number;
    perCorporateBreakdown?: {
      corporateId: string;
      shareholderPayments: { shareholderId: string; paymentAmount: number }[];
    }[];
  };
}

describe("영리법인 유증 — route ⑫⑭ 통과 (V-2)", () => {
  it("교재 사례: 면제 89,000,000 · 결정세액 0 · ⑪ 갑 15,600,000 / 을 11,700,000", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(BODY),
      }),
    );
    const json = (await res.json()) as { result?: Res; error?: unknown; details?: unknown };
    expect(res.status, JSON.stringify(json.error ?? json.details)).toBe(200);
    const r = json.result!;
    expect(r.computedTax).toBe(89_000_000);
    expect(r.corporateExemption?.amount).toBe(89_000_000);
    expect(r.finalTax).toBe(0);
    const pay = Object.fromEntries(
      (r.corporateExemption?.perCorporateBreakdown?.[0]?.shareholderPayments ?? []).map((p) => [
        p.shareholderId,
        p.paymentAmount,
      ]),
    );
    expect(pay).toEqual({ gap: 15_600_000, eul: 11_700_000 });
  });
});
