/**
 * §42③·§42의2② 비특수관계인 «거래관행상 정당한 사유» — 폼 → ④ → ⑫ → 엔진 배관.
 *
 * 법 §42③: 특수관계인이 아닌 자 간의 거래는 «거래의 관행상 정당한 사유가 없는 경우에 한정»해 §42①을 적용한다.
 * 법 §42의2②: 같은 취지(§42의2①). §35②·§37③·§41의4③은 이미 칸이 있다(`bargJustifiable`·`freeJustifiable`·`loanJustifiable`).
 * 기본값은 §35와 같다 — 특수관계인(true)·정당한 사유 없음(false) → 종전 과세 그대로(회귀 0).
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

const B: DeemedFormState = { ...INITIAL_DEEMED, giftDate: "2026-03-02" };
function endToEnd(form: DeemedFormState) {
  const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  const parsed = deemedGiftInputSchema.safeParse(body);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return calcDeemedGift(parsed.data as DeemedGiftInput)!;
}

const PSU_FREE: DeemedFormState = { ...B, type: "property_service_use", psuSubType: "free_use", psuMarketValue: "20,000,000" };
const PSU_LOW: DeemedFormState = { ...B, type: "property_service_use", psuSubType: "low_price", psuMarketValue: "100,000,000", psuConsideration: "50,000,000" };
const PSU_HIGH: DeemedFormState = { ...B, type: "property_service_use", psuSubType: "high_price", psuMarketValue: "100,000,000", psuConsideration: "150,000,000" };
const OC_SHARE: DeemedFormState = {
  ...B, type: "org_change", ocSubType: "share_change", ocBaseValue: "2,000,000,000",
  ocPreShares: "0", ocPostShares: "100", ocPostPerShare: "10,000,000",
};
const OC_VALUE: DeemedFormState = {
  ...B, type: "org_change", ocSubType: "value_change", ocBaseValue: "2,000,000,000",
  ocPreValue: "1,000,000,000", ocPostValue: "2,000,000,000",
};
const NON_REL = { psuRelated: false, ocRelated: false } as const;

describe("§42③ 재산사용·용역제공 — 정당한 사유", () => {
  it("[J-1] 🔴 무상: 비특수관계인 + 정당한 사유 → 과세 제외", () => {
    const r = endToEnd({ ...PSU_FREE, ...NON_REL, psuJustifiable: true });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("정당한 사유");
  });
  it("[J-2] 🔴 저가: 비특수관계인 + 정당한 사유 → 과세 제외 (짝 J-2b 사유 없으면 50,000,000)", () => {
    expect(endToEnd({ ...PSU_LOW, ...NON_REL, psuJustifiable: true }).deemedGiftValue).toBe(0);
    expect(endToEnd({ ...PSU_LOW, ...NON_REL, psuJustifiable: false }).deemedGiftValue).toBe(50_000_000);
  });
  it("[J-3] 🔴 고가: 비특수관계인 + 정당한 사유 → 과세 제외", () => {
    expect(endToEnd({ ...PSU_HIGH, ...NON_REL, psuJustifiable: true }).deemedGiftValue).toBe(0);
  });
  it("[J-4] 특수관계인이면 «정당한 사유» 칸 값은 무시 — 과세", () => {
    expect(endToEnd({ ...PSU_FREE, psuRelated: true, psuJustifiable: true }).deemedGiftValue).toBe(20_000_000);
  });
  it("[J-5] 기본 폼은 종전 그대로 과세 (회귀 0)", () => {
    expect(INITIAL_DEEMED.psuRelated).toBe(true);
    expect(INITIAL_DEEMED.psuJustifiable).toBe(false);
    expect(endToEnd(PSU_FREE).deemedGiftValue).toBe(20_000_000);
    expect(endToEnd(PSU_LOW).deemedGiftValue).toBe(50_000_000);
  });
});

describe("§42의2② 법인 조직변경 — 정당한 사유", () => {
  it("[J-6] 🔴 소유지분 변동: 비특수관계인 + 정당한 사유 → 과세 제외 (짝: 사유 없으면 1,000,000,000)", () => {
    expect(endToEnd({ ...OC_SHARE, ...NON_REL, ocJustifiable: false }).deemedGiftValue).toBe(1_000_000_000);
    const r = endToEnd({ ...OC_SHARE, ...NON_REL, ocJustifiable: true });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("정당한 사유");
  });
  it("[J-7] 🔴 평가액 변동: 비특수관계인 + 정당한 사유 → 과세 제외", () => {
    expect(endToEnd({ ...OC_VALUE, ...NON_REL, ocJustifiable: true }).deemedGiftValue).toBe(0);
  });
  it("[J-8] 특수관계인이면 칸 값 무시 · 기본 폼 회귀 0", () => {
    expect(endToEnd({ ...OC_SHARE, ocRelated: true, ocJustifiable: true }).deemedGiftValue).toBe(1_000_000_000);
    expect(INITIAL_DEEMED.ocRelated).toBe(true);
    expect(INITIAL_DEEMED.ocJustifiable).toBe(false);
    expect(endToEnd(OC_VALUE).deemedGiftValue).toBe(1_000_000_000);
  });
});
