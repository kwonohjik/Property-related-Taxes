import { describe, it, expect } from "vitest";
import { calcValueIncreaseGift } from "@/lib/tax-engine/gift-deemed/value-increase";
import { buildPhase3DeemedInput } from "@/lib/calc/gift-deemed-api-phase3";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";

/**
 * §42의3 과세요건 — 5년 기간과 §42의3③ (집행기준 42의3-32의3-2 ①·42의3-32의3-4 단서).
 *
 * 법 §42의3①: 「그 재산을 취득한 날부터 5년 이내에」 재산가치증가사유로 이익을 얻은 경우.
 * 법 §42의3③: 거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되는 경우에는
 *   특수관계인이 아닌 자 간의 증여에도 ①을 적용하고, ① 중 기간에 관한 규정은 없는 것으로 본다.
 *
 * 이익 산식은 그대로다: 2,000,000,000 − 100,000,000 − 10,000,000 − 20,000,000 = 1,870,000,000.
 */
const base = {
  currentValue: 2_000_000_000,
  acquisitionCost: 100_000_000,
  normalIncrease: 10_000_000,
  contribution: 20_000_000,
};

describe("§42의3 5년 기간·§42의3③ 부정한 방법 (집행기준 42의3-32의3-2·-4)", () => {
  it("[VI-P1] 5년 이내(3년) → 과세", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionDate: "2021-06-01", eventDate: "2024-06-01" });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_870_000_000);
  });

  it("[VI-P2] 5년 초과(6년)·부정한 방법 아님 → 과세 제외", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionDate: "2018-06-01", eventDate: "2024-06-01" });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("5년");
  });

  it("[VI-P3] 5년 초과(6년)·부정한 방법 → 기간 제한 없음 → 과세", () => {
    const r = calcValueIncreaseGift({
      ...base,
      acquisitionDate: "2018-06-01",
      eventDate: "2024-06-01",
      isFraudulent: true,
    });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_870_000_000);
    expect(r.valueIncreaseDetail?.isFraudulent).toBe(true);
  });

  it("[VI-P4] 정확히 5년(경계 포함) → 과세", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionDate: "2020-01-01", eventDate: "2025-01-01" });
    expect(r.applied).toBe(true);
  });

  it("[VI-P5] 5년 + 1일 → 과세 제외", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionDate: "2020-01-01", eventDate: "2025-01-02" });
    expect(r.applied).toBe(false);
  });

  it("[VI-P6] 특수관계인 아닌 자·부정한 방법 아님 → 과세 제외", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionCause: "non_related" });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("특수관계인");
  });

  it("[VI-P7] 특수관계인 아닌 자·부정한 방법 → 과세", () => {
    const r = calcValueIncreaseGift({ ...base, acquisitionCause: "non_related", isFraudulent: true });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_870_000_000);
  });

  it("[VI-P8] 날짜 미입력 → 기간 판정 없이 기존대로 과세", () => {
    const r = calcValueIncreaseGift({ ...base });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(1_870_000_000);
  });

  it("[VI-P9] 5년 초과여도 이익이 기준금액 미만이면 사유는 기준금액 미달이 아니라 기간", () => {
    const r = calcValueIncreaseGift({
      currentValue: 110_000_000,
      acquisitionCost: 100_000_000,
      normalIncrease: 0,
      contribution: 0,
      acquisitionDate: "2018-06-01",
      eventDate: "2024-06-01",
    });
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain("5년");
  });
});

// ── ④ 폼 → API 변환 · ⑫ Zod — 새 필드가 조용히 빠지지 않는지 ──
describe("§42의3③ 필드 배관 (④·⑫)", () => {
  const form = {
    ...INITIAL_DEEMED,
    type: "value_increase" as const,
    viCurrentValue: "2000000000",
    viAcqCost: "100000000",
    viNormalIncrease: "10000000",
    viContribution: "20000000",
    viAcqCause: "non_related" as const,
    viAcqDate: "2018-06-01",
    viEventDate: "2024-06-01",
    viFraud: true,
  };

  it("[VI-P10] 토글 ON → isFraudulent·non_related가 API body와 Zod 통과 후에도 남는다", () => {
    const body = buildPhase3DeemedInput(form);
    expect(body).toMatchObject({ acquisitionCause: "non_related", isFraudulent: true });
    const parsed = deemedGiftInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ acquisitionCause: "non_related", isFraudulent: true });
  });

  it("[VI-P11] 토글 OFF → isFraudulent 미전송", () => {
    const body = buildPhase3DeemedInput({ ...form, viFraud: false }) as { isFraudulent?: boolean } | null;
    expect(body).not.toBeNull();
    expect(body?.isFraudulent).toBeUndefined();
  });
});
