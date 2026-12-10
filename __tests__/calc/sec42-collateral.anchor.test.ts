/**
 * §42 재산사용 — 무상 담보 제공 차입 이익 (상증령 §32①1호 가목).
 *
 * 법 §42①1호는 «부동산과 금전은 제외»한 타인의 재산을 대상으로 하므로(부동산 담보는 §37②) 예금·주식 담보 등이 여기에 온다.
 * 이익 = 차입금 × 적정 이자율(영 §31의4① 본문) − 실제 지급이자. 기준금액 1천만원(영 §32②1호),
 * 같은 호 1년 합산(영 §32의4 10호) — 시가 상당액(나목) 경로와 다른 산식이라 따로 고정한다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import type { ScPriorTxRow } from "@/components/calc/deemed-gift/deemed-form-rows";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

function endToEnd(form: DeemedFormState) {
  const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  const parsed = deemedGiftInputSchema.safeParse(body);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return calcDeemedGift(parsed.data as DeemedGiftInput)!;
}
const COL = (giftDate: string, extra: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED, type: "property_service_use", giftDate, psuSubType: "collateral",
  psuLoanAmount: "500,000,000", psuInterest: "5,000,000", ...extra,
});
const row = (benefit: string, date = "2025-09-01"): ScPriorTxRow[] => [{ id: "p1", date, benefit, label: "" }];

describe("§42 무상 담보 제공 차입 (영 §32①1호 가목)", () => {
  it("[C-1] 🔴 차입금 5억 × 4.6% − 실제이자 5백만 = 18,000,000 — 시가 상당액(나목) 경로가 아니다", () => {
    const r = endToEnd(COL("2024-01-01"));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(18_000_000);
  });
  it("[C-2] 기준금액 1천만원 경계 — 9,999,999 제외 · 10,000,000 과세", () => {
    // 5억 × 4.6% = 23,000,000
    expect(endToEnd(COL("2024-01-01", { psuInterest: "13,000,001" })).applied).toBe(false);
    expect(endToEnd(COL("2024-01-01", { psuInterest: "13,000,000" })).deemedGiftValue).toBe(10_000_000);
  });
  it("[C-3] 실제이자가 적정이자 이상이면 이익 0 — 음수 과세 없음", () => {
    const r = endToEnd(COL("2024-01-01", { psuInterest: "30,000,000" }));
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
  it("[C-4] 적정 이자율은 담보 제공일 기준 — 2016-03-20 8.5% vs 2016-03-21 4.6%", () => {
    expect(endToEnd(COL("2016-03-20")).deemedGiftValue).toBe(37_500_000);
    expect(endToEnd(COL("2016-03-21")).deemedGiftValue).toBe(18_000_000);
  });
  it("[C-5] 🔴 2016-02-04 담보 제공 — 시행 전이라 막는다(⑧·엔진)", () => {
    expect(validateDeemedInput(COL("2016-02-04"))).toContain("2016.2.5. 전 증여");
    expect(() => endToEnd(COL("2016-02-04"))).toThrow(/2016\.2\.5\. 전 증여/);
  });
  it("[C-6] ⑧ — 차입금 필수, 시가 상당액은 묻지 않는다", () => {
    expect(validateDeemedInput(COL("2024-01-01", { psuLoanAmount: "" }))).toContain("차입금");
    expect(validateDeemedInput(COL("2024-01-01", { psuMarketValue: "" }))).toBeNull();
  });
  it("[C-7] §43② — 같은 호 1년 내 선행 이익 6백만 + 당해 6백만 = 12백만 ≥ 1천만 → 당해 6백만 과세", () => {
    // 5억 × 4.6% = 23,000,000 − 17,000,000 = 6,000,000
    const f = COL("2026-03-02", { psuInterest: "17,000,000" });
    expect(endToEnd(f).applied).toBe(false);
    const r = endToEnd({ ...f, psuPriorSameClauseRows: row("6,000,000") });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(6_000_000);
  });
  it("[C-8] §42③ — 비특수관계인 정당한 사유는 담보 경로에도 적용", () => {
    const r = endToEnd(COL("2024-01-01", { psuRelated: false, psuJustifiable: true }));
    expect(r.applied).toBe(false);
  });
  it("[C-9] 회귀 — 무상 사용(나목)은 그대로 시가 상당액", () => {
    const f: DeemedFormState = { ...INITIAL_DEEMED, type: "property_service_use", giftDate: "2024-01-01", psuSubType: "free_use", psuMarketValue: "20,000,000" };
    expect(endToEnd(f).deemedGiftValue).toBe(20_000_000);
  });
});
