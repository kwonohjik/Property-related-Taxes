/**
 * 상속세 API 직접 호출 — 영리법인 사전증여 행의 과세표준 정제 (RO2612 별건 Q 후속).
 *
 * 화면은 ④(`normalizeInheritancePriorGifts` → `applyCorporateGiftTaxBase`)가 영리법인 행의 giftTaxBase를 증여재산가액으로 맞춰 보낸다.
 * 라우트가 이를 거치지 않으면 API 직접 호출에서 giftTaxBase ≠ 가액인 영리법인 행이 §24 3호 공제·§28② 한도 분자를 바꿨다
 * (실측 2026-12-13: 가액 7억·giftTaxBase 3억 → 결정세액 999,771,714 · 정제본 957,875,000).
 * 영리법인 행의 corporateGiftComputedTax 누락은 종전부터 400이다(`prior-gift-corporate-rule`).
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
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CH = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true };
const CO = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };
const DEATH = "2024-06-10";

function body(gifts: unknown[]) {
  const heirs = [CH, CO];
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3e9 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

async function call(b: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.result as { finalTax: number; corporateExemption?: { amount: number } };
}

const corp = {
  giftDate: "2021-08-10",
  giftAmount: 7e8,
  giftTaxPaid: 0,
  isHeir: false,
  beneficiaryType: "corporate",
  doneeId: "msa",
  corporateGiftComputedTax: 150_000_000,
};

describe("상속세 라우트 — 영리법인 행 giftTaxBase = 증여재산가액", () => {
  it("R-1 화면 형태(giftTaxBase = 가액): 결정세액 957,875,000 · 영리법인 공제 150,000,000", async () => {
    const r = await call(body([{ ...corp, giftTaxBase: 7e8 }]));
    expect(r.finalTax).toBe(957_875_000);
    expect(r.corporateExemption?.amount).toBe(150_000_000);
  });

  it("R-2 직접 호출(giftTaxBase 3억 ≠ 가액 7억)도 같은 결과 — 종전 999,771,714", async () => {
    const r = await call(body([{ ...corp, giftTaxBase: 3e8 }]));
    expect(r.finalTax).toBe(957_875_000);
    expect(r.corporateExemption?.amount).toBe(150_000_000);
  });

  it("R-3 giftTaxBase 생략·직접 입력 모드 표지가 남은 행도 같은 결과", async () => {
    const a = await call(body([{ ...corp }]));
    const b = await call(body([{ ...corp, giftTaxBase: 3e8, priorGiftTaxBaseInputMode: "manual" }]));
    expect(a.finalTax).toBe(957_875_000);
    expect(b.finalTax).toBe(957_875_000);
  });

  it("R-4 영리법인이 아닌 행(상속인)의 giftTaxBase는 건드리지 않는다 — 엔진 직접 호출과 같다", async () => {
    const heirGift = {
      giftDate: "2022-01-10",
      giftAmount: 3e8,
      giftTaxPaid: 10_000_000,
      isHeir: true,
      beneficiaryType: "heir",
      doneeId: "c1",
      giftTaxBase: 2.5e8,
    };
    const viaRoute = await call(body([heirGift]));
    const heirs = [CH, CO] as unknown as InheritanceTaxInput["heirs"];
    const direct = calcInheritanceTax({
      decedentType: "resident",
      deathDate: DEATH,
      estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3e9 }],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [heirGift] as unknown as InheritanceTaxInput["preGiftsWithin10Years"],
      heirs,
      deductionInput: { heirs, deathDate: DEATH },
      creditInput: { isFiledOnTime: true, priorGifts: [heirGift] as unknown as NonNullable<InheritanceTaxInput["creditInput"]>["priorGifts"] },
    });
    expect(viaRoute.finalTax).toBe(direct.finalTax);
  });
});
