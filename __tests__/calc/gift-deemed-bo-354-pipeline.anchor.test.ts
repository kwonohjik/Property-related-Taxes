/**
 * 재산세제과-354 — 개시사업연도 이익이 0(또는 손실)이어도 정산 신고로 과세되는 경로가 화면(⑧) → API(④) → Zod(⑫) → 엔진을 막힘 없이 지난다.
 * 직접 입력 폼에서 0과 음수를 입력할 수 있다(`allowNegative`) — 둘 다 ⑧·⑫ 통과해야 안내가 가리키는 「정산 신고」를 실제로 할 수 있다.
 */
import { describe, expect, it } from "vitest";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

const yr = (endDate: string, profit: string, tax: string, income: string): DeemedFormState["boSettleYears"][number] => ({
  id: endDate,
  endDate,
  months: "12",
  divisionProfit: profit,
  totalOperatingProfit: "",
  divisionSales: "",
  totalSales: "",
  corpTaxComputed: tax,
  corpTaxCredits: "0",
  corpIncome: income,
  distributableProfit: "",
});

/** 개시사업연도 이익 `start` · 이후 두 해 이익 15억 — 당초 증여의제이익·납부세액 0원 */
const form = (start: string, income = "0"): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "business_opportunity",
  giftDate: "2024-12-31",
  boProviderRelated: true,
  boProvisionMethodMet: true,
  boDivisionProfit: start,
  boGroupRatioPct: "40",
  boDoneeRatioPct: "40",
  boCorpTaxComputed: "0",
  boCorpTaxCredits: "0",
  boCorpIncome: income,
  boCalcMode: "settlement",
  boProvisionDate: "2024-03-01",
  boSettleYears: [yr("2025-12-31", "1500000000", "200000000", "3000000000"), yr("2026-12-31", "1500000000", "200000000", "3000000000")],
  boInitialDeemedValue: "0",
  boInitialTaxPaid: "0",
  boSettleFiledOnTime: true,
});

describe("재산세제과-354 파이프라인 — 개시사업연도 이익 0·손실 × 정산 신고", () => {
  it("BP-Z1 개시사업연도 이익 0 · 당초 0원 → ⑧·⑫ 통과 → 정산증여의제이익 10억 · 추가 납부 232,800,000", () => {
    const f = form("0");
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(f));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_000_000_000);
    expect(r.businessOpportunityDetail?.settlement?.additionalTax).toBe(232_800_000);
  });

  it("BP-Z2 개시사업연도 손실(음수 입력)도 ⑧·⑫를 통과해 정산 계산에 들어간다", () => {
    const f = form("-100000000", "1000000000");
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(f));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBeGreaterThan(0);
  });

  it("BP-Z3 같은 입력을 당초 모드로 돌리면 증여세 미적용 + 354 안내(정산 신고 안내가 가리키는 경로가 있다)", () => {
    const f = { ...form("0"), boCalcMode: "initial" as const };
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(f));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain("재산세제과-354");
  });
});
