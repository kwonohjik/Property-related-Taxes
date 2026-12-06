/**
 * 집합투자증권 평가 (상증령 §58③) — 교재 「집합투자증권의 평가방법」 대조.
 *
 * - 평가액 = 기준가격 × 보유 좌수 ÷ 기준가격 단위(1좌·1,000좌), 원 미만 버림
 * - 기준가격에서 원천징수세액 상당액을 빼지 않는다 (서일46014-10330, 2003.3.18.)
 *   → 종전에는 펀드를 금융재산 「§63④ 정밀평가」로 넣으면 원천징수세액이 빠졌다.
 * - 엔진(evaluateEstateItem)·§22 공제 base(resolveEstateItemValue)·화면 합계(computeEffectiveValuation)가 같은 값
 * - 기준가격·단위·좌수 미입력: Zod(⑫)와 ⑧이 같은 조건으로 막는다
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
import { POST as GIFT } from "@/app/api/calc/gift/route";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { validateFinancialSavingsFields } from "@/lib/calc/inheritance-validate";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const FUND: EstateItem = {
  id: "f1",
  category: "financial",
  name: "○○ 주식형 펀드",
  financialKind: "collective_investment",
  fundBasePrice: 1234.56,
  fundPriceUnitShares: 1000,
  fundUnits: 10_000_000,
};

describe("§58③ 평가액 — 기준가격 × 좌수 ÷ 단위", () => {
  it("1,000좌당 1,234.56원 × 1천만 좌 = 12,345,600", () => {
    const r = evaluateEstateItem(FUND);
    expect(r.valuatedAmount).toBe(12_345_600);
    expect(r.method).toBe("collective_investment_statutory");
    expect(r.breakdown[0].lawRef).toBe("상증령 §58 ③");
  });

  it("1좌(주)당 35,210.5원 × 123주 = 4,330,891 (원 미만 버림 — 4,330,891.5)", () => {
    const etf: EstateItem = { ...FUND, fundBasePrice: 35_210.5, fundPriceUnitShares: 1, fundUnits: 123 };
    expect(evaluateEstateItem(etf).valuatedAmount).toBe(4_330_891);
  });

  it("부동소수 곱 오차 없음 — 1좌당 4.35원 × 100좌 = 435 (JS 곱은 434.99999999999994 → 434)", () => {
    const it2: EstateItem = { ...FUND, fundBasePrice: 4.35, fundPriceUnitShares: 1, fundUnits: 100 };
    expect(evaluateEstateItem(it2).valuatedAmount).toBe(435);
  });

  it("1,000좌당 1,005.07원 × 3,333,333좌 = 3,350,232 (3,350,232.998… 원 미만 버림)", () => {
    const it3: EstateItem = { ...FUND, fundBasePrice: 1005.07, fundUnits: 3_333_333 };
    expect(evaluateEstateItem(it3).valuatedAmount).toBe(3_350_232);
  });

  it("🔴 원천징수세액을 빼지 않는다 — 예금 §63④ 정밀평가 값이 남아 있어도 무시", () => {
    const stale: EstateItem = {
      ...FUND,
      savingsValuationMode: "manual",
      savingsPrincipal: 10_000_000,
      savingsAccruedInterest: 2_500_000,
      savingsWithholdingTax: 385_000,
      marketValue: 99_999_999,
    };
    expect(evaluateEstateItem(stale).valuatedAmount).toBe(12_345_600);
    expect(resolveEstateItemValue(stale)).toBe(12_345_600);
    expect(computeEffectiveValuation(stale)).toBe(12_345_600);
  });

  it("예금(종류 미입력)은 종전 그대로 — §63④ 정밀평가는 원천징수세액을 뺀다", () => {
    const deposit: EstateItem = {
      id: "d1",
      category: "financial",
      name: "정기예금",
      savingsValuationMode: "manual",
      savingsPrincipal: 10_000_000,
      savingsAccruedInterest: 2_500_000,
      savingsWithholdingTax: 385_000,
    };
    expect(evaluateEstateItem(deposit).valuatedAmount).toBe(12_115_000);
  });
});

describe("세 경로가 같은 값 — 엔진 · §22 공제 base · 화면 합계", () => {
  it("resolveEstateItemValue·computeEffectiveValuation = 엔진", () => {
    expect(resolveEstateItemValue(FUND)).toBe(12_345_600);
    expect(computeEffectiveValuation(FUND)).toBe(12_345_600);
  });

  it("§22 순금융재산 자동 도출에 들어간다 (집합투자증권 = 수익증권, 상증령 §19①)", () => {
    expect(suggestNetFinancialAssets([FUND], []).value).toBe(12_345_600);
  });
});

describe("필수 입력 — ⑧ 검증", () => {
  it.each([
    ["기준가격", "fundBasePrice", "기준가격을 입력하세요"],
    ["단위", "fundPriceUnitShares", "1좌당인지 1,000좌당인지"],
    ["좌수", "fundUnits", "보유 좌수를 입력하세요"],
  ])("%s 미입력 → 차단", (_n, key, msg) => {
    const item = { ...FUND, [key]: undefined } as EstateItem;
    expect(validateFinancialSavingsFields(item)).toContain(msg);
  });

  it("모두 입력 → 통과 (예금 §63④ 필드가 비어 있어도)", () => {
    expect(validateFinancialSavingsFields({ ...FUND, savingsValuationMode: "auto" })).toBeNull();
  });
});

// ── 상속세 API (⑫ Zod → ⑭ 엔진) ──
type Handler = (req: NextRequest) => Promise<Response>;
async function post(h: Handler, body: unknown) {
  const res = await h(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}
const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const base = (estateItems: unknown[]) => ({
  decedentType: "resident",
  deathDate: "2024-06-01",
  estateItems,
  preGiftsWithin10Years: [],
  heirs: [H],
  deductionInput: { heirs: [H] },
  creditInput: { isFiledOnTime: true },
});

describe("상속세 API", () => {
  it("🟢 집합투자증권 30억(1,000좌당 1,500원 × 20억 좌) = 현금 30억과 같은 결정세액", async () => {
    const fund = { ...FUND, fundBasePrice: 1500, fundUnits: 2_000_000_000 };
    const cash = { id: "c1", category: "cash", name: "현금", marketValue: 3e9 };
    const a = await post(INH, base([fund]));
    const b = await post(INH, base([cash]));
    expect(a.status, JSON.stringify(a.json).slice(0, 300)).toBe(200);
    expect(b.status).toBe(200);
    expect(a.json.result.finalTax).toBeGreaterThan(0);
    expect(a.json.result.finalTax).toBe(b.json.result.finalTax);
  });

  it.each(["fundBasePrice", "fundPriceUnitShares", "fundUnits"])("🔴 %s 생략 → 400", async (key) => {
    const item: Record<string, unknown> = { ...FUND };
    delete item[key];
    const r = await post(INH, base([item]));
    expect(r.status).toBe(400);
    expect((r.json.issues ?? []).map((i: { path: string[] }) => i.path.join("."))).toContain(
      `estateItems.0.${key}`,
    );
  });
});

describe("증여세 API", () => {
  const giftBase = (giftItems: unknown[]) => ({
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "mother",
    giftItems,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: true },
  });

  it("🟢 집합투자증권 10억 = 현금 10억과 같은 결정세액 (원천징수 칸 값이 남아 있어도)", async () => {
    const fund = {
      ...FUND,
      fundBasePrice: 1000,
      fundUnits: 1_000_000_000,
      savingsValuationMode: "manual",
      savingsPrincipal: 1e9,
      savingsWithholdingTax: 5e7,
    };
    const cash = { id: "c1", category: "cash", name: "현금", marketValue: 1e9 };
    const a = await post(GIFT, giftBase([fund]));
    const b = await post(GIFT, giftBase([cash]));
    expect(a.status, JSON.stringify(a.json).slice(0, 300)).toBe(200);
    expect(b.status).toBe(200);
    expect(a.json.result.finalTax).toBeGreaterThan(0);
    expect(a.json.result.finalTax).toBe(b.json.result.finalTax);
  });

  it("🔴 단위 생략 → 400", async () => {
    const item: Record<string, unknown> = { ...FUND };
    delete item.fundPriceUnitShares;
    const r = await post(GIFT, giftBase([item]));
    expect(r.status).toBe(400);
    expect((r.json.issues ?? []).map((i: { path: string[] }) => i.path.join("."))).toContain(
      "giftItems.0.fundPriceUnitShares",
    );
  });
});
