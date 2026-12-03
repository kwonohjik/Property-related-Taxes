/**
 * 고가 나목(「상증령」§29②4호) 분모 하한(#3891)이 막는 혼합 사안 — 안내로 맞는 입력에 이르게 한다
 * (사용자 결정 2026-12-03: ① 일부 재배정 혼합 안내 추가 · ② 단주 그대로 · ③ 제3자 혼합은 문언대로 발행 예정 총수 + 확인 필요).
 *
 * ① 실측(scratchpad/denom): 증자 전 100,000주 × 10,000 · 인수가 30,000 · 균등 발행 예정 100,000.
 *    을(수증자) 30,000 전량 포기 → 갑(특수관계) 10,000 재배정 인수, 나머지 20,000 소멸. 실제 증가 80,000.
 *    가목(§29②3호) 111,120,000 + 나목(§29②4호, 소멸분 20,000) 88,896,000 = 200,016,000 (손계산 · 재산세과-60 「각각 산정하여 합산」).
 *    본인 실권주 전체 30,000을 넣으면 하한에 걸린다(맞다 — 재배정분 이중계산).
 */
import { describe, it, expect } from "vitest";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { HIGH_DANMOK_DENOM_FLOOR_MESSAGE } from "@/lib/validators/gift-deemed-required-gates";
import { calcCapitalIncreaseGift } from "@/lib/tax-engine/gift-deemed/capital-increase";
import { ciSharesHint, ciRatioDenomHint, ciRelatedPerDonorHint } from "@/components/calc/deemed-gift/capital-forms-shared";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

const leg = { direction: "high" as const, preIssuePrice: 10_000, preIssueShares: 100_000, newSharePrice: 30_000, issuedShares: 80_000, giftDate: new Date("2025-07-01") };
const form = (over: Partial<DeemedFormState>): DeemedFormState => ({
  ...INITIAL_DEEMED, type: "capital_increase", giftDate: "2025-07-01", ciDirection: "high", ciSubType: "no_realloc",
  ciPrePrice: "10000", ciPreShares: "100000", ciNewPrice: "30000", ciIssuedShares: "80000",
  ciForfeitedShares: "20000", ciRelatedAcquiredShares: "40000", ciRatioDenomShares: "100000", ...over,
});

describe("[MIX] 고가 혼합 증자 — 분모 하한과 안내", () => {
  it("[MIX-1] ① 안내대로(소멸분 20,000 · 재배정분 뺀 인수 40,000) → 통과 · 가목과 합쳐 200,016,000", () => {
    expect(validateDeemedInput(form({}))).toBeNull();
    const na = calcCapitalIncreaseGift({ ...leg, subType: "no_realloc", forfeitedShares: 20_000, relatedAcquiredShares: 40_000, ratioDenomShares: 100_000 });
    const ga = calcCapitalIncreaseGift({ ...leg, subType: "forfeited_realloc", forfeitedShares: 30_000, relatedAcquiredShares: 10_000, ratioDenomShares: 30_000 });
    expect(na.deemedGiftValue).toBe(88_896_000);
    expect(ga.deemedGiftValue).toBe(111_120_000);
    expect(na.deemedGiftValue + ga.deemedGiftValue).toBe(200_016_000);
  });

  it("[MIX-2] ① 본인 실권주 전체 30,000 → ⑧·⑫ 같은 문구로 차단 · 문구가 소멸분·가목 분리를 가리킨다", () => {
    expect(validateDeemedInput(form({ ciForfeitedShares: "30000" }))).toBe(HIGH_DANMOK_DENOM_FLOOR_MESSAGE);
    const z = deemedGiftInputSchema.safeParse({ type: "capital_increase", ...leg, giftDate: "2025-07-01", subType: "no_realloc", forfeitedShares: 30_000, relatedAcquiredShares: 40_000, ratioDenomShares: 100_000 });
    expect(z.success).toBe(false);
    expect(z.error?.issues.map((i) => i.message)).toContain(HIGH_DANMOK_DENOM_FLOOR_MESSAGE);
    expect(HIGH_DANMOK_DENOM_FLOOR_MESSAGE).toMatch(/소멸한 몫만/);
    expect(HIGH_DANMOK_DENOM_FLOOR_MESSAGE).toMatch(/실권주 재배정 \(가목\)/);
  });

  it("[MIX-3] 안내 문구 — ① 실권주수·인수 신주수 · ③ 제3자 혼합 분모(문언대로 · 확인 필요)", () => {
    expect(ciSharesHint("high", "no_realloc")).toMatch(/소멸한 몫\(본인 실권주수 × 소멸한 실권주를 실권주 총수로 나눈 비율\)만/);
    expect(ciRelatedPerDonorHint("high", "no_realloc")).toMatch(/재배정받아 인수한 신주는 빼세요/);
    expect(ciRatioDenomHint("no_realloc")).toMatch(/제3자에게 직접 배정한 신주가 섞여 있어도 그 몫을 포함한 발행 예정 총수/);
    expect(ciRatioDenomHint("no_realloc")).toMatch(/확인이 필요합니다/);
    // 저가 나목 안내에는 고가 재배정 문구가 새지 않는다
    expect(ciRelatedPerDonorHint("low", "no_realloc")).not.toMatch(/재배정받아/);
  });
});
