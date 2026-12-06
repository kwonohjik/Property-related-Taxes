/**
 * anchor (MHS2612-MS-11 · P-04-V8) — 증여 부담부 양도 경로의 동거봉양 요양급여 갈래: §155④3호 2019.2.12. 시행일 게이트.
 * 세대 2주택 + 동거봉양 합가 2018-06-01 · 먼저 양도 — 증여일(=양도일)이 2019-02-12. 전이면 `care_benefit`은 비과세 불성립(과세),
 * 이후면 비과세. `over_60`은 날짜와 무관하게 비과세(양성 짝).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON } from "@/lib/tax-engine/one-house/parental-care-age";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import { gift, type Obj } from "./_gift-burdened-pr7-harness";

beforeEach(() => vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()));
afterEach(() => vi.unstubAllGlobals());

const base = (age: "over_60" | "care_benefit" | "none") =>
  ({
    acquisitionDate: new Date("2015-01-01"),
    householdHousingCount: 2,
    parentalCareMergeDate: "2018-06-01",
    parentalCareParentAge: age,
    isFirstTransferredInMerge: true,
  }) satisfies Partial<BurdenedGiftTransferTaxInput>;
const warnings = (r: Obj) => (r.warnings as string[] | undefined) ?? [];

describe("MHS2612-MS-11 증여 부담부 양도 — care_benefit × 2019.2.12.", () => {
  it("V8-1 care_benefit 증여 2018-12-01 — 비과세 불성립 · 새 사유 고지", async () => {
    const r = await gift("2018-12-01", base("care_benefit"));
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(10_883_400); // mock 세율표 실측
    expect(warnings(r).some((w) => w.includes(PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON))).toBe(true);
  });
  it("V8-2 care_benefit 증여 2019-02-11 — 경계 음성 · 과세", async () => {
    const r = await gift("2019-02-11", base("care_benefit"));
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(11_267_520); // mock 세율표 실측
    expect(warnings(r).some((w) => w.includes(PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON))).toBe(true);
  });
  it("V8-3 care_benefit 증여 2019-02-12 — 경계 양성 · 비과세 · 새 사유 없음", async () => {
    const r = await gift("2019-02-12", base("care_benefit"));
    expect(r).toMatchObject({ isExempt: true, totalTax: 0 });
    expect(warnings(r).some((w) => w.includes(PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON))).toBe(false);
  });
  it("V8-4 over_60 증여 2018-12-01 — 비과세(양성 짝)", async () => {
    expect(await gift("2018-12-01", base("over_60"))).toMatchObject({ isExempt: true, totalTax: 0 });
  });
});
