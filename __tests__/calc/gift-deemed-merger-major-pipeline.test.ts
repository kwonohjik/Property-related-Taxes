/**
 * 합병 §38 매트릭스 대주주등 판정(「상증령」§28②) — 폼 → ④ → JSON → ⑫ Zod → 엔진 파이프라인 + ⑧ 차단.
 * 교재 문제06: Z(을 12주 · 0.8% · 액면 50,000)는 대주주등이 아니라 과세에서 빠진다.
 * 1% 미만 수증자가 있는데 액면가가 비면 엔진이 판정하지 못하고 과세에 남긴다 ⇒ ⑧·⑫가 함께 막는다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

const Q06_FORM: DeemedFormState = {
  ...INITIAL_DEEMED,
  type: "merger",
  giftDate: "2026-06-05",
  mrgUseShareholders: true,
  mrgOvervaluedPrice: "100000",
  mrgUnderSharePrice: "500000",
  mrgPostMergerTotalShares: "2500",
  mrgExchangeNumer: "1",
  mrgExchangeDenom: "3",
  mrgOverFaceValuePerShare: "50000",
  mrgOverShareholders: [
    { name: "X", shares: "1125" },
    { name: "Y", shares: "363" },
    { name: "Z", shares: "12" },
  ],
  mrgUnderShareholders: [
    { name: "A", shares: "1400" },
    { name: "B", shares: "600" },
  ],
};

function pipeline(form: DeemedFormState) {
  const wire = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  return deemedGiftInputSchema.safeParse(wire);
}

describe("§28② 대주주등 판정 — 폼부터 엔진까지", () => {
  it("[PIPE-1] 액면가 입력 → ⑧ 통과 · ⑫ 통과 · Z 제외 · 합계 79,360,000", () => {
    expect(validateDeemedInput(Q06_FORM)).toBeNull();
    const parsed = pipeline(Q06_FORM);
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as Parameters<typeof calcDeemedGift>[0]);
    expect(r.deemedGiftValue).toBe(79_360_000);
    const z = r.mergerMatrix!.recipients.find((x) => x.id === "Z")!;
    expect(z.applied).toBe(false);
    expect(z.excludedReason).toContain("대주주등 아님");
  });

  it("[PIPE-2] 특수관계인 주식수는 ④→⑫를 지나 엔진 판정에 닿는다 (Z + 3주 = 1% → 과세 80,000,000)", () => {
    const form: DeemedFormState = {
      ...Q06_FORM,
      mrgOverShareholders: [
        { name: "X", shares: "1125" },
        { name: "Y", shares: "363" },
        { name: "Z", shares: "12", relatedShares: "3" },
      ],
    };
    const parsed = pipeline(form);
    expect(parsed.success).toBe(true);
    expect(calcDeemedGift(parsed.data as Parameters<typeof calcDeemedGift>[0]).deemedGiftValue).toBe(80_000_000);
  });

  it("[PIPE-3] 1% 미만 수증자 + 액면가 미입력 → ⑧ 차단 · ⑫ 400 (같은 문구)", () => {
    const form: DeemedFormState = { ...Q06_FORM, mrgOverFaceValuePerShare: "" };
    const msg = validateDeemedInput(form);
    expect(msg).toContain("Z는");
    expect(msg).toContain("1주당 액면가액을 입력하세요");
    const parsed = pipeline(form);
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map((i) => i.message)).toContain(msg);
  });

  it("[PIPE-4] 수증자가 전원 1% 이상이면 액면가 없이 통과 (교재 사례2 등 기존 입력 회귀 없음)", () => {
    const form: DeemedFormState = {
      ...Q06_FORM,
      mrgOverFaceValuePerShare: "",
      mrgOverShareholders: [
        { name: "X", shares: "1125" },
        { name: "Y", shares: "375" },
      ],
    };
    expect(validateDeemedInput(form)).toBeNull();
    expect(pipeline(form).success).toBe(true);
  });

  const NEWCO_FORM: DeemedFormState = {
    ...Q06_FORM,
    mrgIsNewCompanyMerger: true,
    mrgUnderExchangeNumer: "1",
    mrgUnderExchangeDenom: "1",
    mrgNewCompanyFaceValuePerShare: "50000",
    mrgOverShareholders: [
      { name: "X", shares: "1125" },
      { name: "Y", shares: "363" },
      { name: "Z", shares: "12", newCompanyRelatedShares: "21" },
    ],
  };

  it("[PIPE-5] 신설합병 칸은 ④→⑫를 지나 엔진에 닿는다 — Z 4 + 21 = 1% → 과세 80,000,000", () => {
    expect(validateDeemedInput(NEWCO_FORM)).toBeNull();
    const parsed = pipeline(NEWCO_FORM);
    expect(parsed.success).toBe(true);
    expect(calcDeemedGift(parsed.data as Parameters<typeof calcDeemedGift>[0]).deemedGiftValue).toBe(80_000_000);
  });

  it("[PIPE-6] 신설합병인데 과소평가법인 환산비가 비면 ⑧ 차단 · ⑫ 400 (같은 문구)", () => {
    const form: DeemedFormState = { ...NEWCO_FORM, mrgUnderExchangeDenom: "" };
    const msg = validateDeemedInput(form);
    expect(msg).toContain("과소평가법인 교부 환산비");
    const parsed = pipeline(form);
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map((i) => i.message)).toContain(msg);
  });

  it("[PIPE-7] 신설합병인데 신설법인 액면가가 비고 합병 후 1% 미만이면 ⑧ 차단 · ⑫ 400", () => {
    const form: DeemedFormState = {
      ...NEWCO_FORM,
      mrgNewCompanyFaceValuePerShare: "",
      mrgOverShareholders: [
        { name: "X", shares: "1125" },
        { name: "Y", shares: "363" },
        { name: "Z", shares: "12", newCompanyRelatedShares: "20" },
      ],
    };
    expect(validateDeemedInput(form)).toContain("Z는");
    expect(pipeline(form).success).toBe(false);
  });

  it("[PIPE-8] 신설합병 토글을 끄면 남은 신설법인 칸을 싣지 않는다 → Z 제외 · 79,360,000", () => {
    const form: DeemedFormState = { ...NEWCO_FORM, mrgIsNewCompanyMerger: false };
    const wire = buildDeemedGiftInput(form) as { shareholders?: Record<string, unknown> & { overvalued: Record<string, unknown>[] } };
    expect(wire.shareholders!.isNewCompanyMerger).toBeUndefined();
    expect(wire.shareholders!.overvalued[2].newCompanyRelatedShares).toBeUndefined();
    const parsed = pipeline(form);
    expect(calcDeemedGift(parsed.data as Parameters<typeof calcDeemedGift>[0]).deemedGiftValue).toBe(79_360_000);
  });
});
