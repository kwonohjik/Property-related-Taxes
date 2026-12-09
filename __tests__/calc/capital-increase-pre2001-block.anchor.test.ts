/**
 * anchor: §39 증자 — 증여일 2001.1.1. 전은 ⑧·⑫ 모두 차단 (사용자 결정 2026-12-09)
 *
 * 당시 「상증령」§29(대통령령 제17039호 전문개정 전, MST 60435 실독)는 저가 초과배정·실권주 재배정만 두고
 * 고가 증자 규정이 없었다 ⇒ 현행 산식으로 계산하면 당시 법에 없던 세금이 나온다.
 * 단건(`capital_increase`)·cap-table(`capital_increase_allocation`) 두 경로, ⑧ ↔ ⑫ 같은 경계.
 */
import { describe, it, expect } from "vitest";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { CI_PRE2001_BLOCK_MESSAGE } from "@/lib/tax-engine/gift-deemed/capital-increase";

const ci = (giftDate: string): DeemedFormState =>
  ({
    ...INITIAL_DEEMED,
    giftDate,
    type: "capital_increase",
    ciDirection: "low",
    ciSubType: "forfeited_realloc",
    ciPrePrice: "10000",
    ciPreShares: "100000",
    ciNewPrice: "5000",
    ciIssuedShares: "50000",
    ciForfeitedShares: "10000",
  }) as DeemedFormState;

const zodMessages = (input: unknown) => {
  const r = deemedGiftInputSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("단건 증자", () => {
  it("[B-1] ⑧ 2000.12.31. → 차단 메시지", () => {
    expect(validateDeemedInput(ci("2000-12-31"))).toBe(CI_PRE2001_BLOCK_MESSAGE);
  });
  it("[B-2] ⑧ 2001.1.1. → 통과(null)", () => {
    expect(validateDeemedInput(ci("2001-01-01"))).toBeNull();
  });
  it("[B-3] ⑫ 같은 경계 — 2000.12.31. 차단 · 2001.1.1. 통과", () => {
    expect(zodMessages(buildDeemedGiftInput(ci("2000-12-31")))).toContain(CI_PRE2001_BLOCK_MESSAGE);
    expect(zodMessages(buildDeemedGiftInput(ci("2001-01-01")))).not.toContain(CI_PRE2001_BLOCK_MESSAGE);
  });
});

describe("cap-table", () => {
  const alloc = (giftDate: string) => ({
    type: "capital_increase_allocation",
    direction: "low",
    giftDate,
    preIssuePrice: 10_000,
    newSharePrice: 9_000,
    shareholders: [
      { id: "갑", name: "갑", preShares: 1_000, entitledShares: 100, subscribedShares: 0, reallocatedShares: 0, relatedTo: ["을"] },
      { id: "을", name: "을", preShares: 1_000, entitledShares: 100, subscribedShares: 100, reallocatedShares: 0, relatedTo: [] },
    ],
  });
  it("[B-4] ⑫ 2000.12.31. 차단 · 2001.1.1. 통과", () => {
    expect(zodMessages(alloc("2000-12-31"))).toContain(CI_PRE2001_BLOCK_MESSAGE);
    expect(zodMessages(alloc("2001-01-01"))).not.toContain(CI_PRE2001_BLOCK_MESSAGE);
  });
  it("[B-5] ⑧ 2000.12.31. → 차단 메시지", () => {
    const form = { ...INITIAL_DEEMED, giftDate: "2000-12-31", type: "capital_increase_allocation" } as DeemedFormState;
    expect(validateDeemedInput(form)).toBe(CI_PRE2001_BLOCK_MESSAGE);
  });
});
