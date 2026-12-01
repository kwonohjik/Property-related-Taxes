/**
 * anchor — 후속 PR-A (사용자 결정 2026-12-02): 「특수관계 없는 법인」 상대방 · 취득측 특수관계법인 시가 선택 입력
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md 「후속 PR-A」
 * 법령(KoreanLaw MCP 실독 2026-12-02): 소득세법 §96③2호 가목·나목(시행 2026.1.1. · MST 280405) ·
 *   소득세법 시행령 §161의3(시행 2026.10.1. · MST 290841)
 *
 * | # | 무엇을 고정하나 |
 * |---|---|
 * | N-1 | 2026.1.1. 이후 양도 + 특수관계 없는 법인 + 처분 «없음» → 비특수 개인과 같은 경로(교재 B 4억) |
 * | N-2 | 처분 «있음» → v1 미지원(범위 밖) — 영 §161의3 차감은 자동 반영하지 않음 |
 * | N-3 | 처분 «모름» → 가목 경로 그대로 계산 + 나목 차감 미반영 + 확인 필요 |
 * | N-3b | 대가 ≤ 시가 → 나목 질문·차단·확인 필요 없음(법문 「시가보다 높은 가격으로」) |
 * | N-4 | 2025.12.31. 이전 양도(2017.1.1.~) → 질문 없이 비특수 개인과 같은 경로, 경계 전날·당일 |
 * | N-5 | 취득측 특수관계 없는 법인 → 비특수 개인과 같은 경로(교재 D 2억) |
 * | N-6 | 취득측 특수관계법인 시가 미입력 + 처분금액 → 취득가액 = 대가 + 처분금액 |
 */
import { describe, it, expect } from "vitest";
import {
  adjustRelatedPartyPrice,
  asksUnrelatedCorpDisposition,
  isUnrelatedCounterparty,
  relatedPartyCounterpartyOf,
  RELATED_PARTY_SALE_CLAUSE2_NA_EFFECTIVE_FROM,
  type RelatedPartyPriceInput,
} from "@/lib/tax-engine/related-party-price-adjustment";

const sale = (o: Partial<RelatedPartyPriceInput>): RelatedPartyPriceInput => ({
  side: "sale",
  counterparty: "unrelated_corp",
  contractPrice: 500_000_000,
  marketValue: 100_000_000,
  justifiableReason: "none",
  tradeDate: new Date("2026-06-01"),
  ...o,
});
const buy = (o: Partial<RelatedPartyPriceInput>): RelatedPartyPriceInput => ({
  side: "purchase",
  counterparty: "unrelated_corp",
  contractPrice: 100_000_000,
  marketValue: 500_000_000,
  justifiableReason: "none",
  giftTaxed: "yes",
  tradeDate: new Date("2024-06-01"),
  ...o,
});

describe("상대방 값 정규화(3중 패턴 단일 소스)", () => {
  it("unrelated_corp를 인식하고 알 수 없는 값은 none", () => {
    expect(relatedPartyCounterpartyOf("unrelated_corp")).toBe("unrelated_corp");
    expect(relatedPartyCounterpartyOf("unrelated")).toBe("unrelated");
    expect(relatedPartyCounterpartyOf(undefined)).toBe("none");
    expect(relatedPartyCounterpartyOf("corp")).toBe("none");
    expect(isUnrelatedCounterparty("unrelated")).toBe(true);
    expect(isUnrelatedCounterparty("unrelated_corp")).toBe(true);
    expect(isUnrelatedCounterparty("related_corp")).toBe(false);
  });
  it("나목 질문 날짜 술어 — 2026-01-01 당일부터, 법인에만", () => {
    expect(RELATED_PARTY_SALE_CLAUSE2_NA_EFFECTIVE_FROM.toISOString().slice(0, 10)).toBe("2026-01-01");
    expect(asksUnrelatedCorpDisposition("unrelated_corp", new Date("2025-12-31"))).toBe(false);
    expect(asksUnrelatedCorpDisposition("unrelated_corp", new Date("2026-01-01"))).toBe(true);
    expect(asksUnrelatedCorpDisposition("unrelated", new Date("2026-06-01"))).toBe(false);
    expect(asksUnrelatedCorpDisposition("related_corp", new Date("2026-06-01"))).toBe(false);
  });
});

describe("N-1~3 양도측 — 특수관계 없는 법인 · 2026.1.1. 이후 양도(소득세법 §96③2호 나목)", () => {
  it("[N-1] 처분 없음 → 교재 B와 같다: 5억/시가 1억 → 양도가액 4억 · 증여 1억 · 가목", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: "no" }));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(400_000_000);
    expect(r.giftAmount).toBe(100_000_000);
    expect(r.basis).toBe("96_3_2_ga");
    expect(r.needsConfirmation).toBe(false);
  });

  it("[N-1] 처분 없음 + 정당한 사유 있음 → 비특수 개인과 같이 조정 없음(정당한 사유 포함 경로)", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: "no", justifiableReason: "exists" }));
    expect(r.notAppliedCode).toBe("justifiable_reason_exists");
    expect(r.adjustedPrice).toBe(500_000_000);
  });

  it("[N-2] 처분 있음 → 범위 밖(unrelated_corp_disposition_unsupported) — 조정값 누수 없음", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: "yes" }));
    expect(r.status).toBe("unsupported");
    expect(r.unsupportedCode).toBe("unrelated_corp_disposition_unsupported");
    expect(r.message).toContain("소득세법 시행령 §161의3");
    expect(r.message).toContain("자동 반영하지 않음");
    expect([r.adjustedPrice, r.giftAmount, r.applied]).toEqual([500_000_000, 0, false]);
  });

  it("처분 여부 미선택(undefined) → 범위 밖(corp_disposition_required) — 자동으로 «없음»을 채우지 않는다", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: undefined }));
    expect(r.unsupportedCode).toBe("corp_disposition_required");
  });

  it("[N-3] 처분 모름 → 가목 경로는 그대로(4억) + 나목 차감 미반영 + 확인 필요", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: "unknown" }));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(400_000_000);
    expect(r.needsConfirmation).toBe(true);
    expect(r.message).toContain("확인 필요");
    expect(r.message).toContain("소득세법 §96 ③ 2호 나목");
  });

  it("[N-3] 처분 모름 + 정당한 사유 모름 → 조정하지 않음, 두 확인 필요가 함께 담긴다", () => {
    const r = adjustRelatedPartyPrice(sale({ corpDisposition: "unknown", justifiableReason: "unknown" }));
    expect(r.status).toBe("not_applied");
    expect(r.adjustedPrice).toBe(500_000_000);
    expect(r.needsConfirmation).toBe(true);
    expect(r.message).toContain("정당한 사유 유무를 모름");
    expect(r.message).toContain("배당·기타소득 처분 여부를 모름");
  });

  // 법문(§96③2호) 「시가보다 높은 가격으로 양도한 경우로서 …」 — 대가가 시가 이하이면 가목·나목 모두 성립하지 않아 처분 질문·차단·확인 필요가 없다.
  it.each([
    ["시가 미만(1억/5억)", 100_000_000, 500_000_000],
    ["시가와 같음(5억/5억)", 500_000_000, 500_000_000],
  ])("[N-3b] %s → 처분 있음·미선택·모름 어느 쪽이든 not_above_market, 확인 필요 없음", (_n, price, market) => {
    for (const corpDisposition of ["yes", undefined, "unknown", "no"] as const) {
      const r = adjustRelatedPartyPrice(sale({ corpDisposition, contractPrice: price, marketValue: market }));
      expect(r.status, String(corpDisposition)).toBe("not_applied");
      expect(r.notAppliedCode).toBe("not_above_market");
      expect(r.needsConfirmation).toBe(false);
      expect(r.message).not.toContain("나목");
      expect(r.adjustedPrice).toBe(price);
    }
  });

  it("[N-3b] 시가를 1원 넘으면(5억+1원/5억) 처분 질문이 다시 필수 — 경계", () => {
    const over = { contractPrice: 500_000_001, marketValue: 500_000_000 };
    expect(adjustRelatedPartyPrice(sale({ ...over, corpDisposition: undefined })).unsupportedCode).toBe("corp_disposition_required");
    expect(adjustRelatedPartyPrice(sale({ ...over, corpDisposition: "yes" })).unsupportedCode).toBe("unrelated_corp_disposition_unsupported");
  });

  it("시가 미입력이 처분 질문보다 먼저 막는다(자동 채움 없음)", () => {
    const r = adjustRelatedPartyPrice(sale({ marketValue: 0, corpDisposition: "yes" }));
    expect(r.unsupportedCode).toBe("market_value_required");
  });
});

describe("N-4 양도측 — 2025.12.31. 이전 양도는 나목이 없다(처분 질문 없음)", () => {
  it("2025-12-31 양도: 처분 여부 없이 교재 B 4억", () => {
    const r = adjustRelatedPartyPrice(sale({ tradeDate: new Date("2025-12-31"), corpDisposition: undefined }));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(400_000_000);
    expect(r.needsConfirmation).toBe(false);
  });
  it("2025-12-31 양도: 남은 숨은 처분 «있음» 값도 무시한다(나목 시행 전)", () => {
    const r = adjustRelatedPartyPrice(sale({ tradeDate: new Date("2025-12-31"), corpDisposition: "yes" }));
    expect(r.adjustedPrice).toBe(400_000_000);
  });
  it("2026-01-01 양도(나목 시행 당일): 처분 여부를 요구한다", () => {
    expect(adjustRelatedPartyPrice(sale({ tradeDate: new Date("2026-01-01"), corpDisposition: undefined })).unsupportedCode).toBe(
      "corp_disposition_required",
    );
    expect(adjustRelatedPartyPrice(sale({ tradeDate: new Date("2026-01-01"), corpDisposition: "no" })).adjustedPrice).toBe(400_000_000);
  });
  it("2017-01-01 양도측 하한은 법인에도 같다 — 2016-12-31 양도는 범위 밖", () => {
    expect(adjustRelatedPartyPrice(sale({ tradeDate: new Date("2016-12-31") })).unsupportedCode).toBe("before_effective_date");
    expect(adjustRelatedPartyPrice(sale({ tradeDate: new Date("2017-01-01") })).adjustedPrice).toBe(400_000_000);
  });
  it("특수관계 없는 «개인»은 2026 이후에도 처분 질문이 없다(기존 경로 불변)", () => {
    const r = adjustRelatedPartyPrice(sale({ counterparty: "unrelated", corpDisposition: undefined }));
    expect(r.adjustedPrice).toBe(400_000_000);
  });
});

describe("N-5 취득측 — 특수관계 없는 법인은 비특수(영 §163⑩1호 · 상증법 §35②) 경로", () => {
  it("교재 D와 같다: 1억/시가 5억, 과세받음 → 취득가액 2억 · 증여 1억", () => {
    const r = adjustRelatedPartyPrice(buy({}));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(200_000_000);
    expect(r.giftAmount).toBe(100_000_000);
    expect(r.basis).toBe("163_10_1");
  });
  it("정당한 사유 필수 · 증여세 과세 여부 필수(개인과 같다) · 처분 질문 없음", () => {
    expect(adjustRelatedPartyPrice(buy({ justifiableReason: undefined })).unsupportedCode).toBe("justifiable_reason_required");
    expect(adjustRelatedPartyPrice(buy({ giftTaxed: undefined })).unsupportedCode).toBe("gift_taxed_required");
    expect(adjustRelatedPartyPrice(buy({ tradeDate: new Date("2026-06-01") })).adjustedPrice).toBe(200_000_000);
  });
});

describe("N-6 취득측 특수관계법인(영 §163⑩2호) — 시가는 선택 입력", () => {
  const o = { counterparty: "related_corp" as const, contractPrice: 100_000_000, marketValue: 0, giftTaxed: undefined };
  it("시가 미입력 + 처분금액 2천만 → 취득가액 1억2천만(처분금액만으로 계산)", () => {
    const r = adjustRelatedPartyPrice(buy({ ...o, corpDisposition: "yes", corpDispositionAmount: 20_000_000 }));
    expect(r.status).toBe("applied");
    expect(r.basis).toBe("163_10_2");
    expect(r.adjustedPrice).toBe(120_000_000);
    expect(r.marketValue).toBe(0);
  });
  it("시가를 입력해도 계산은 같다(쓰이지 않는다)", () => {
    const r = adjustRelatedPartyPrice(buy({ ...o, marketValue: 900_000_000, corpDisposition: "yes", corpDispositionAmount: 20_000_000 }));
    expect(r.adjustedPrice).toBe(120_000_000);
  });
  it("처분 없음·모름도 시가 없이 판정(없음 → 조정 없음 · 모름 → 확인 필요)", () => {
    expect(adjustRelatedPartyPrice(buy({ ...o, corpDisposition: "no" })).notAppliedCode).toBe("corp_disposition_none");
    const u = adjustRelatedPartyPrice(buy({ ...o, corpDisposition: "unknown" }));
    expect(u.notAppliedCode).toBe("corp_disposition_unknown");
    expect(u.needsConfirmation).toBe(true);
  });
  it("처분 여부·처분금액 미입력은 여전히 범위 밖", () => {
    expect(adjustRelatedPartyPrice(buy({ ...o, corpDisposition: undefined })).unsupportedCode).toBe("corp_disposition_required");
    expect(adjustRelatedPartyPrice(buy({ ...o, corpDisposition: "yes" })).unsupportedCode).toBe("corp_disposition_amount_required");
  });
  it("시가 선택은 취득측 특수관계법인만 — 양도측 특수관계법인·취득측 개인은 시가 필수 유지", () => {
    expect(
      adjustRelatedPartyPrice(sale({ counterparty: "related_corp", contractPrice: 500_000_000, marketValue: 0, corpDisposition: "yes" }))
        .unsupportedCode,
    ).toBe("market_value_required");
    expect(adjustRelatedPartyPrice(buy({ counterparty: "related_person", marketValue: 0 })).unsupportedCode).toBe("market_value_required");
    expect(adjustRelatedPartyPrice(buy({ counterparty: "unrelated_corp", marketValue: 0 })).unsupportedCode).toBe("market_value_required");
  });
  it("연혁 게이트(취득측 2016-01-01)는 시가 선택과 무관하게 유지", () => {
    const r = adjustRelatedPartyPrice(
      buy({ ...o, tradeDate: new Date("2015-12-31"), corpDisposition: "yes", corpDispositionAmount: 20_000_000 }),
    );
    expect(r.unsupportedCode).toBe("before_effective_date");
  });
});
