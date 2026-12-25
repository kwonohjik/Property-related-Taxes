/**
 * 상속세 과소신고 — 신고한 과세표준(creditInput.reportedTaxBase)·빠뜨린 사전증여(filedGiftTaxBase)가 ⑫ Zod strip 없이 엔진에 닿는다.
 * 세액공제 리뷰 N-02 · 기대값은 엔진 anchor(filing-credit-reported-base.anchor.test.ts)와 같다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { reportedTaxBaseIssue } from "@/lib/calc/inheritance-reported-filing";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

beforeEach(() => vi.clearAllMocks());

const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1980-01-01" }];
const GIFT = { giftDate: "2020-05-01", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 500_000_000, giftTaxBase: 450_000_000, giftTaxPaid: 80_000_000 };
const UNDER = { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 424_860_000 };

const body = (cash: number, credit: object, filingPenalty: object | undefined, gifts: object[] = []) => ({
  decedentType: "resident", deathDate: "2024-03-15",
  estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: cash }],
  funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs: HEIRS,
  deductionInput: { heirs: HEIRS }, creditInput: { isFiledOnTime: true, priorGifts: gifts, ...credit },
  ...(filingPenalty ? { filingPenalty } : {}),
});
async function post(b: object) {
  const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }));
  return { status: res.status, json: (await res.json()) as { result?: InheritanceTaxResult; error?: unknown; details?: unknown } };
}

describe("⑫⑭ 신고한 과세표준이 route를 지나 신고세액공제를 줄인다", () => {
  it("RF-1 결정 30억·신고 20억 → 공제 15,063,848 · 결정세액 822,936,152 (키가 빠지면 25,140,000)", async () => {
    const { status, json } = await post(body(3_000_000_000, { reportedTaxBase: 1_495_000_000 }, UNDER));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(15_063_848);
    expect(json.result!.finalTax).toBe(822_936_152);
    expect(json.result!.underreportPenalty).toBe(39_807_615);
  });

  it("RF-2 빠뜨린 사전증여(filedGiftTaxBase 0) → 14,343,008 (키가 빠지면 11,943,008)", async () => {
    const { status, json } = await post(body(2_000_000_000, { reportedTaxBase: 1_495_000_000 }, UNDER, [{ ...GIFT, filedGiftTaxBase: 0 }]));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(14_343_008);
    const all = await post(body(2_000_000_000, { reportedTaxBase: 1_495_000_000 }, UNDER, [GIFT]));
    expect(all.json.result!.creditDetail.filingCredit).toBe(11_943_008);
  });

  it("RF-3 과소신고인데 신고한 과세표준이 없으면 400 — ⑧과 같은 문구", async () => {
    const b = body(3_000_000_000, {}, UNDER);
    const { status, json } = await post(b);
    expect(status).toBe(400);
    const issue = reportedTaxBaseIssue(b as unknown as Parameters<typeof reportedTaxBaseIssue>[0]);
    expect(issue).toContain("신고한 과세표준을 입력하세요");
    expect(issue).toContain("(상증령 §65의2)");
    expect(reportedTaxBaseIssue({ ...b, deathDate: "2002-12-31" } as unknown as Parameters<typeof reportedTaxBaseIssue>[0])).toContain("(상증법 §69)");
    expect(JSON.stringify(json)).toContain(issue!);
  });

  it("RF-4 신고한 과세표준 0원은 유효한 값 — 공제 0", async () => {
    const { status, json } = await post(body(3_000_000_000, { reportedTaxBase: 0 }, UNDER));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(0);
  });

  it("RF-5 결정 과세표준보다 크면 422 — 과다신고분을 빼라는 문구", async () => {
    const { status, json } = await post(body(3_000_000_000, { reportedTaxBase: 2_600_000_000 }, UNDER));
    expect(status).toBe(422);
    expect(String(json.error)).toContain("많이 신고한 금액을 뺀 과세표준을 넣으세요");
  });

  it("RF-6 과소신고가 아니면 필수가 아니다 — 정확히 신고·무신고", async () => {
    expect((await post(body(3_000_000_000, {}, undefined))).json.result!.creditDetail.filingCredit).toBe(25_140_000);
    const none = await post(body(3_000_000_000, { isFiledOnTime: false }, { filingStatus: "none" }));
    expect(none.status, JSON.stringify(none.json)).toBe(200);
  });
});
