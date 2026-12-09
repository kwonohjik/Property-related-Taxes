/**
 * anchor: §45의5 행위시법 — 거래상대방 「지배주주 본인」(A)과 3의2호 자본거래(B)의 시기 게이트
 * (집행기준 45의5 대조 2026-12-10 · 사용자 결정: 둘 다 차단)
 *
 * ── 무엇이 잘못돼 있었나 (실측: 거래이익 1,000,000,000 · 지배주주등 100%) ─────────
 * A. 2024-06-01 지배주주 본인 무상제공 → 증여재산가액 1,000,000,000 산출.
 *    그 시점 법 §45의5① 문언은 「특정법인이 지배주주**의** 특수관계인과」(법률 제19932호·제20777호
 *    시행본 verbatim)였고, 「지배주주 **및 그** 특수관계인과」는 법률 제21219호(2025.12.23. 공포,
 *    2026.1.1. 시행)부터다. 그 부칙(제1조~제5조)에 §45의5 소급 적용례가 없다.
 * B. 2024-06-01·2025-04-01 3의2호 자본거래 → 각 1,000,000,000 산출.
 *    3의2호는 법률 제20777호(2025.3.14.) 신설 — 부칙 §2 「이 법 시행 이후 같은 개정규정에 따른
 *    거래를 하는 경우부터 적용」. 자본거래 범위(영 §34의5②)·이익 계산(④1호나목)은 대통령령
 *    제35490호(2025.5.7.) 신설 — 그 사이는 위임 시행령이 없다.
 */
import { describe, it, expect } from "vitest";
import { calcSpecificCorpGift } from "@/lib/tax-engine/gift-deemed/specific-corp";
import {
  isRulingSelfCounterpartyInForce,
  resolveScCapitalTxEraExclusion,
  SC_CAPITAL_TX_DECREE_FROM,
  SC_CAPITAL_TX_LAW_FROM,
  SC_RULING_SELF_COUNTERPARTY_FROM,
} from "@/lib/tax-engine/gift-deemed/specific-corp-era";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { SpecificCorpInput } from "@/lib/tax-engine/gift-deemed/types";

const single = (extra: Record<string, unknown>) =>
  ({
    type: "specific_corp",
    transactionBenefit: 1_000_000_000,
    corporateTax: 0,
    ownershipRatio: { numer: 10_000, denom: 10_000 },
    controllingGroupRatio: { numer: 10_000, denom: 10_000 },
    ...extra,
  }) as unknown as SpecificCorpInput;

const self = (date?: string) =>
  calcSpecificCorpGift(single({ counterparty: "ruling_shareholder", transactionType: "gratuitous", transactionDate: date }));
const related = (date?: string) =>
  calcSpecificCorpGift(single({ counterparty: "ruling_related", transactionType: "gratuitous", transactionDate: date }));
const capital = (date?: string) =>
  calcSpecificCorpGift(single({ counterparty: "ruling_related", transactionType: "capital_transaction", transactionDate: date }));

describe("상수 — 부칙·공포본 날짜", () => {
  it("[E-0] 시행일 상수", () => {
    expect(SC_RULING_SELF_COUNTERPARTY_FROM).toBe("2026-01-01"); // 법률 제21219호
    expect(SC_CAPITAL_TX_LAW_FROM).toBe("2025-03-14"); // 법률 제20777호 부칙 §2
    expect(SC_CAPITAL_TX_DECREE_FROM).toBe("2025-05-07"); // 대통령령 제35490호
  });
});

describe("A. 거래상대방 「지배주주 본인」 — 2026-01-01부터", () => {
  it("[A-1] 2025-12-31 본인 거래는 계산하지 않는다 (종전 1,000,000,000)", () => {
    const r = self("2025-12-31");
    expect(r.deemedGiftValue).toBe(0);
    expect(r.specificCorpTransaction?.counterpartyMet).toBe("no");
    expect(r.specificCorpTransaction?.exclusionReason).toContain("법률 제21219호");
    expect(r.specificCorpTransaction?.exclusionReason).toContain("확인이 필요");
  });
  it("[A-2] 경계 짝 — 2026-01-01 본인 거래는 계산된다", () => {
    expect(self("2026-01-01").deemedGiftValue).toBe(1_000_000_000);
  });
  it("[A-3] 같은 날 특수관계인 거래는 그대로 계산된다 (본인만 빠진다)", () => {
    expect(related("2025-12-31").deemedGiftValue).toBe(1_000_000_000);
    expect(related("2021-06-01").deemedGiftValue).toBe(1_000_000_000);
  });
  it("[A-4] 거래일 미전달은 현행(본인 포함) — 무회귀 안전판", () => {
    expect(isRulingSelfCounterpartyInForce(undefined)).toBe(true);
    expect(self(undefined).deemedGiftValue).toBe(1_000_000_000);
  });
});

describe("B. 3의2호 자본거래 — 2025-03-14 신설 · 영 ② 2025-05-07", () => {
  it("[B-1] 2025-03-13 자본거래는 3의2호 적용 전이다 (종전 1,000,000,000)", () => {
    const r = capital("2025-03-13");
    expect(r.deemedGiftValue).toBe(0);
    expect(r.specificCorpTransaction?.exclusionReason).toContain("부칙 §2");
  });
  it("[B-2] 2025-03-14~2025-05-06은 위임 시행령 공백 — 계산하지 않는다", () => {
    expect(capital("2025-03-14").deemedGiftValue).toBe(0);
    expect(capital("2025-05-06").deemedGiftValue).toBe(0);
    expect(resolveScCapitalTxEraExclusion("2025-05-06")).toContain("대통령령 제35490호");
  });
  it("[B-3] 경계 짝 — 2025-05-07 자본거래는 계산된다", () => {
    expect(capital("2025-05-07").deemedGiftValue).toBe(1_000_000_000);
  });
  it("[B-4] 자본거래가 아니면 이 게이트를 타지 않는다 (2024 무상제공 계산)", () => {
    expect(related("2024-06-01").deemedGiftValue).toBe(1_000_000_000);
  });
});

// ── ⑧ — 엔진과 같은 술어로 먼저 막는다 ──
const FORM = {
  ...INITIAL_DEEMED,
  type: "specific_corp",
  giftDate: "2026-03-02",
  scMode: "single",
  scCorporateTaxMode: "auto",
  scCounterparty: "ruling_shareholder",
  scTransactionType: "gratuitous",
  scTransactionBenefit: "1000000000",
  scCorpTaxAssessed: "500000000",
  scCorpIncome: "5000000000",
  scRatioPct: "100",
  scGroupRatioPct: "100",
} as unknown as DeemedFormState;

describe("⑧ validate", () => {
  it("[V-1] 긍정 짝 — 2026-03-02 본인 거래는 통과", () => {
    expect(validateDeemedInput(FORM)).toBeNull();
  });
  it("[V-2] 2025-12-31 본인 거래는 차단", () => {
    expect(validateDeemedInput({ ...FORM, giftDate: "2025-12-31" })).toContain("법률 제21219호");
  });
  it("[V-3] 2025-05-06 자본거래는 차단 · 2025-05-07은 통과", () => {
    const cap = { ...FORM, scCounterparty: "ruling_related", scTransactionType: "capital_transaction" } as DeemedFormState;
    expect(validateDeemedInput({ ...cap, giftDate: "2025-05-06" })).toContain("상증령 §34의5②");
    expect(validateDeemedInput({ ...cap, giftDate: "2025-05-07" })).toBeNull();
  });
});
