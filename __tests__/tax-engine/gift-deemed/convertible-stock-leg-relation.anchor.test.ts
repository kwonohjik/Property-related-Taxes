/**
 * 전환주식(§39①3호) 시점별 특수관계 판정 — `relatedAtConversion` / `relatedAtIssuance`
 *
 * 사용자 결정(2026-12-03): 특수관계를 시점마다 따로 판정한다. 계획서
 * `docs/00-pm/convertible-stock-leg-relation-toggle.plan.md` §6 A1~A13.
 * 기대 금액은 토글 도입 전 엔진에 특수관계인 칸 0을 넣어 잰 값이다(같은 계획서 §6).
 *   - OFF는 `=== false`만. 미입력은 ON(하위호환).
 *   - 특수관계 인자가 있는 갈래만 OFF가 듣는다: 저가 나목(§29②2호 다목)·고가 전부(§29②3호 다목·4호·5호).
 *     저가 가·다·라목(§29②1호)은 OFF를 무시한다(Q-5).
 *   - 공모 제외 사유가 특수관계 OFF 사유보다 먼저다(Q-7).
 */
import { describe, it, expect } from "vitest";
import { calcConvertibleStockGift } from "@/lib/tax-engine/gift-deemed/convertible-stock";
import { capitalBranchNeedsRelatedParty } from "@/lib/tax-engine/gift-deemed/capital-helpers";
import type { ConvertibleStockInput, CapitalIncreaseInput } from "@/lib/tax-engine/gift-deemed/types";

const D = (s: string) => new Date(`${s}T00:00:00Z`);
type Leg = Omit<CapitalIncreaseInput, "giftDate">;
const run = (conv: Leg, iss: Leg, flags: Partial<Pick<ConvertibleStockInput, "relatedAtConversion" | "relatedAtIssuance">> = {}) =>
  calcConvertibleStockGift({
    atConversion: { ...conv, giftDate: D("2025-03-15") },
    atIssuance: { ...iss, giftDate: D("2017-03-02") },
    ...flags,
  });
const convRow = (r: ReturnType<typeof run>) => r.breakdown[1];
const issRow = (r: ReturnType<typeof run>) => r.breakdown[2];

const hn: Leg = { direction: "high", subType: "no_realloc", preIssuePrice: 10000, preIssueShares: 100000, issuedShares: 50000, forfeitedShares: 10000, ratioDenomShares: 60000, newSharePrice: 0 };
const ln: Leg = { direction: "low", subType: "no_realloc", preIssuePrice: 20000, preIssueShares: 100000, issuedShares: 100000, forfeitedShares: 100000, equalIssueShares: 100000, postIssueSubscriberRatio: { numer: 1, denom: 2 }, newSharePrice: 0 };
const hg: Leg = { direction: "high", subType: "forfeited_realloc", preIssuePrice: 10000, preIssueShares: 100000, issuedShares: 50000, forfeitedShares: 10000, ratioDenomShares: 50000, newSharePrice: 0 };
const lg: Leg = { direction: "low", subType: "forfeited_realloc", preIssuePrice: 20000, preIssueShares: 100000, issuedShares: 100000, forfeitedShares: 100000, newSharePrice: 0 };
const ht: Leg = { ...hg, subType: "third_party" };

const ISS_OFF = /발행 시점 특수관계 없음/;
const CONV_OFF = /전환 시점 특수관계 없음/;

describe("[CS-REL] 전환주식 시점별 특수관계", () => {
  it("[A1] 고가 나목 두 시점 ON — 플래그 미입력 = true 명시 (하위호환)", () => {
    const c = { ...hn, newSharePrice: 20000, relatedAcquiredShares: 6000 };
    const i = { ...hn, newSharePrice: 16000, relatedAcquiredShares: 6000 };
    const none = run(c, i);
    expect(none.deemedGiftValue).toBe(2_667_000);
    expect(run(c, i, { relatedAtConversion: true, relatedAtIssuance: true })).toEqual(none);
  });

  it("[A2] 고가 나목 발행 OFF — 6,667,000 · 발행 행 사유", () => {
    const r = run({ ...hn, newSharePrice: 20000, relatedAcquiredShares: 6000 }, { ...hn, newSharePrice: 16000 }, { relatedAtIssuance: false });
    expect(r.deemedGiftValue).toBe(6_667_000);
    expect(issRow(r).amount).toBe(0);
    expect(issRow(r).note).toMatch(ISS_OFF);
    expect(r.exclusionReason).toBeUndefined();
  });

  it("[A3] 고가 나목 전환 OFF — 0 · 전환 행·최상위 사유 (Q-4)", () => {
    const r = run({ ...hn, newSharePrice: 20000 }, { ...hn, newSharePrice: 16000, relatedAcquiredShares: 6000 }, { relatedAtConversion: false });
    expect(r.deemedGiftValue).toBe(0);
    expect(convRow(r).note).toMatch(CONV_OFF);
    expect(r.exclusionReason).toMatch(CONV_OFF);
    expect(issRow(r).amount).toBe(4_000_000);
  });

  it("[A4] 저가 나목 — 125,000 / 발행 OFF 2,500,000 / 전환 OFF 0", () => {
    const c = { ...ln, newSharePrice: 10000, relatedAcquiredShares: 1000 };
    const i = { ...ln, newSharePrice: 10500, relatedAcquiredShares: 1000 };
    expect(run(c, i).deemedGiftValue).toBe(125_000);
    expect(run(c, i, { relatedAtIssuance: false }).deemedGiftValue).toBe(2_500_000);
    expect(run(c, i, { relatedAtConversion: false }).deemedGiftValue).toBe(0);
  });

  it("[A5] 고가 가목 — 1,333,000 / 발행 OFF 2,667,000 / 전환 OFF 0", () => {
    const c = { ...hg, newSharePrice: 14000, relatedAcquiredShares: 5000 };
    const i = { ...hg, newSharePrice: 12000, relatedAcquiredShares: 5000 };
    expect(run(c, i).deemedGiftValue).toBe(1_333_000);
    const off = run(c, i, { relatedAtIssuance: false });
    expect(off.deemedGiftValue).toBe(2_667_000);
    expect(issRow(off).note).toMatch(ISS_OFF);
    expect(run(c, i, { relatedAtConversion: false }).deemedGiftValue).toBe(0);
  });

  it("[A6] 저가 가목(특수관계 인자 없음) — OFF 무시, 250,000,000 불변 (Q-5)", () => {
    const c = { ...lg, newSharePrice: 10000 };
    const i = { ...lg, newSharePrice: 15000 };
    const on = run(c, i);
    expect(on.deemedGiftValue).toBe(250_000_000);
    expect(run(c, i, { relatedAtConversion: false, relatedAtIssuance: false })).toEqual(on);
  });

  it("[A7] 고가 나목 두 시점 OFF — 0 · 두 행 모두 사유", () => {
    const r = run({ ...hn, newSharePrice: 20000 }, { ...hn, newSharePrice: 16000 }, { relatedAtConversion: false, relatedAtIssuance: false });
    expect(r.deemedGiftValue).toBe(0);
    expect(convRow(r).note).toMatch(CONV_OFF);
    expect(issRow(r).note).toMatch(ISS_OFF);
  });

  it("[A8] 저가 나목 발행 OFF + 지분비율 없음 — 플래그 방식은 차감항 부풀림이 없다 (rel=0이면 0)", () => {
    const { postIssueSubscriberRatio: _r, ...noRatio } = ln;
    const r = run({ ...ln, newSharePrice: 10000, relatedAcquiredShares: 1000 }, { ...noRatio, newSharePrice: 10500 }, { relatedAtIssuance: false });
    expect(r.deemedGiftValue).toBe(2_500_000);
  });

  it("[A9] 고가 가목 발행 OFF + 분모 없음 — 2,667,000 (rel=0이면 0)", () => {
    const { ratioDenomShares: _d, ...noDenom } = hg;
    const r = run({ ...hg, newSharePrice: 14000, relatedAcquiredShares: 5000 }, { ...noDenom, newSharePrice: 12000 }, { relatedAtIssuance: false });
    expect(r.deemedGiftValue).toBe(2_667_000);
  });

  it("[A10] 고가 다목 — 3,334,000 / 발행 OFF 13,334,000 / 전환 OFF 0", () => {
    const c = { ...ht, newSharePrice: 30000, relatedAcquiredShares: 5000 };
    const i = { ...ht, newSharePrice: 25000, relatedAcquiredShares: 5000 };
    expect(run(c, i).deemedGiftValue).toBe(3_334_000);
    expect(run(c, i, { relatedAtIssuance: false }).deemedGiftValue).toBe(13_334_000);
    expect(run(c, i, { relatedAtConversion: false }).deemedGiftValue).toBe(0);
  });

  it("[A11] 상장 + 전환 시점 공모 배정 + 전환 OFF — 공모 제외 사유가 먼저 (Q-7)", () => {
    const c = { ...ht, newSharePrice: 30000, isListed: true, allocationMethod: "public_offering" as const };
    const r = run(c, { ...ht, newSharePrice: 25000, relatedAcquiredShares: 5000 }, { relatedAtConversion: false });
    expect(r.deemedGiftValue).toBe(0);
    expect(convRow(r).note).toMatch(/모집방법 배정/);
    expect(convRow(r).note).not.toMatch(CONV_OFF);
  });

  it("[A12] 영리법인 수증자 + 발행 OFF — 제외 경로 · thresholdEcho.gain은 발행 0 반영", () => {
    const r = run(
      { ...ht, newSharePrice: 30000, relatedAcquiredShares: 5000, doneeIsForProfitCorp: true },
      { ...ht, newSharePrice: 25000 },
      { relatedAtIssuance: false },
    );
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toMatch(/영리법인/);
    expect(r.thresholdEcho?.gain).toBe(13_334_000);
  });

  it("[A13] 시점별 subType 혼합(직접 API) — 각 leg를 자기 갈래로 판정", () => {
    const base = run({ ...hn, newSharePrice: 20000, relatedAcquiredShares: 6000 }, { ...ht, newSharePrice: 16000, relatedAcquiredShares: 5000 });
    expect(base.deemedGiftValue).toBe(2_667_000);
    // 발행 leg는 저가 가목(인자 없음) — OFF가 와도 무시
    const mixLow = run({ ...hn, newSharePrice: 20000, relatedAcquiredShares: 6000 }, { ...lg, direction: "low", newSharePrice: 15000 }, { relatedAtIssuance: false });
    const mixLowOn = run({ ...hn, newSharePrice: 20000, relatedAcquiredShares: 6000 }, { ...lg, direction: "low", newSharePrice: 15000 });
    expect(mixLow).toEqual(mixLowOn);
  });

  it("[H1] 술어 8조합 — 저가 나목·고가 전부만 true", () => {
    const subs = ["forfeited_realloc", "no_realloc", "third_party", "excess"] as const;
    for (const s of subs) {
      expect(capitalBranchNeedsRelatedParty("high", s)).toBe(true);
      expect(capitalBranchNeedsRelatedParty("low", s)).toBe(s === "no_realloc");
    }
    expect(capitalBranchNeedsRelatedParty(undefined, undefined)).toBe(false);
  });
});
