/**
 * anchor — 증여세 계산기의 부담부증여 양도세 요청은 수증자 증여세를 다시 계산하지 않는다 (2027-01-02).
 *
 * 종전에는 양도 엔진이 같은 증여세를 한 번 더 계산했다. 그 값은 화면에 나오지 않았지만
 *   - 조부모 증여 행이 빠진 목록으로 계산해 증여세 계산기와 세액이 갈렸고
 *   - 증여 쪽이 통과시킨 앞 증여를 양도 ⑫가 막아 양도소득세까지 계산하지 못했고
 *   - 증여자가 타인이면 §53 공제 구분이 없어(⑫ enum에 없는 값) 항상 400이었다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { giftItem, run } from "./_gift-burdened-pr7-harness";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const apt = giftItem({ acquisitionDate: new Date("2015-01-01"), isOneHousehold: false, householdHousingCount: 2 });
const form = (over: Record<string, unknown>) =>
  ({
    ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [apt],
    priorUsedDeduction: "50000000", priorUsedMarriageBirthDeduction: "100000000", ...over,
  }) as unknown as FormState;
const prior = (over: Record<string, unknown>) => ({
  giftDate: "2024-03-01", isHeir: false, giftAmount: 300_000_000, giftTaxPaid: 0, giftTaxBase: 220_000_000, computedTax: 34_000_000,
  donor: "mother", roundMarriageBirthDeduction: 0, ...over,
});
const transferOf = async (f: FormState) => {
  expect([0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean)).toBeUndefined();
  return run(buildGiftBurdenedTransferBody(apt, f));
};

describe("증여세 계산기 → 양도세 요청", () => {
  it("요청에 사전증여·기사용 공제가 없고 ⑫를 지나도 표식이 남는다", () => {
    const body = buildGiftBurdenedTransferBody(apt, form({ priorGifts: [prior({})] }));
    const info = burdenedGiftInfoSchema.parse(JSON.parse(JSON.stringify(body.burdenedGiftInfo)));
    expect([info.giftTaxCalculatedByCaller, info.priorGiftsWithin10Years, info.priorUsedDeduction]).toEqual([true, undefined, undefined]);
  });

  it("양도 결과에 증여세 명세가 없고, 앞 증여·증여자 관계와 무관하게 양도세가 같다", async () => {
    const base = await transferOf(form({}));
    expect((base.transferBurdenedGiftBreakdown as { giftTax?: unknown }).giftTax).toBeUndefined();
    expect(base.totalTax).toBeGreaterThan(0);
    const cases: Record<string, unknown>[] = [
      // 사망한 모의 회차에 혼인·출산 공제가 있으면 종전 양도 ⑫가 「쓰이지 않는 값」으로 막았다
      { priorGifts: [prior({ roundMarriageBirthDeduction: 30_000_000, donorDeceasedDate: "2024-08-15" })] },
      { priorGifts: [prior({ donor: "grandparent" })] },
      // 타인 — 종전 400(「none」이 ⑫ enum에 없다)
      { donor: "other", donorRelation: "none", priorUsedDeduction: "" },
      { donor: "sibling", donorRelation: "other_relative", priorUsedDeduction: "" },
    ];
    for (const c of cases) expect((await transferOf(form(c))).totalTax).toBe(base.totalTax);
  });
});
