/**
 * anchor — 특수관계인 등과의 고가양도·저가양수 가격 조정 공용 leaf (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §2·§7.1
 * 교재 문제 03 정답(원 단위 고정) — X 3억 / Y 6.5억(증여 3.5억) / B 4억(증여 1억) / C 3.5억(증여 2.5억) / D 2억(증여 1억).
 *
 * | # | 무엇을 고정하나 |
 * |---|---|
 * | A-1~5 | 교재 X·Y·B·C·D |
 * | A-X′ | related_corp가 §35로 새면 1.1억 증여재산가액이 나오는 오답 — 새지 않는다 |
 * | A-6 | 표 2.2 경계(차액 기준금액 −1원/같음/+1원 · 30% · 3억 · 비특수 3억 공제) |
 * | A-7 | 연혁 게이트 — 양도측 2017-01-01 · 취득측 2016-01-01, 전날 차단·당일 허용 |
 * | A-R8 | 모름(3-state)은 조정하지 않는다 — hasJustifiableReason undefined 누수 없음 |
 * | A-14 | 100억대 시가 정수 경계 |
 */
import { describe, it, expect } from "vitest";
import {
  adjustRelatedPartyPrice,
  RELATED_PARTY_SALE_EFFECTIVE_FROM,
  RELATED_PARTY_PURCHASE_EFFECTIVE_FROM,
  type RelatedPartyPriceInput,
} from "@/lib/tax-engine/related-party-price-adjustment";
import { detectBargainTransfer } from "@/lib/tax-engine/bargain-transfer";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";

const D = new Date("2024-06-01");
const sale = (o: Partial<RelatedPartyPriceInput>): RelatedPartyPriceInput => ({
  side: "sale",
  counterparty: "related_person",
  contractPrice: 0,
  marketValue: 0,
  tradeDate: D,
  ...o,
});
const buy = (o: Partial<RelatedPartyPriceInput>): RelatedPartyPriceInput => ({
  side: "purchase",
  counterparty: "related_person",
  contractPrice: 0,
  marketValue: 0,
  giftTaxed: "yes",
  tradeDate: D,
  ...o,
});

describe("A-1~5 교재 문제 03", () => {
  it("[A-1 X] 특수관계법인(소득처분 있음) 5억/시가 3억 → 양도가액 3억 · 증여 0 · 1호", () => {
    const r = adjustRelatedPartyPrice(
      sale({ counterparty: "related_corp", contractPrice: 500_000_000, marketValue: 300_000_000, corpDisposition: "yes" }),
    );
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(300_000_000);
    expect(r.giftAmount).toBe(0);
    expect(r.basis).toBe("96_3_1");
  });

  it("[A-2 Y] 부친(특수관계인) 10억/시가 5억 → 양도가액 6.5억 · 증여 3.5억 · 공제 1.5억 · 2호 가목", () => {
    const r = adjustRelatedPartyPrice(sale({ contractPrice: 1_000_000_000, marketValue: 500_000_000 }));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(650_000_000);
    expect(r.giftAmount).toBe(350_000_000);
    expect(r.priceDifference).toBe(500_000_000);
    expect(r.deduction).toBe(150_000_000);
    expect(r.basis).toBe("96_3_2_ga");
  });

  it("[A-3 B] 친구(비특수, 정당한 사유 없음) 5억/시가 1억 → 양도가액 4억 · 증여 1억 · 공제 3억", () => {
    const r = adjustRelatedPartyPrice(
      sale({ counterparty: "unrelated", justifiableReason: "none", contractPrice: 500_000_000, marketValue: 100_000_000 }),
    );
    expect(r.adjustedPrice).toBe(400_000_000);
    expect(r.giftAmount).toBe(100_000_000);
    expect(r.deduction).toBe(300_000_000);
    expect(r.basis).toBe("96_3_2_ga");
  });

  it("[A-4 C] 조부(특수관계인) 1억/시가 5억 취득 → 취득가액 3.5억 · 증여 2.5억 · ⑩1호", () => {
    const r = adjustRelatedPartyPrice(buy({ contractPrice: 100_000_000, marketValue: 500_000_000 }));
    expect(r.status).toBe("applied");
    expect(r.adjustedPrice).toBe(350_000_000);
    expect(r.giftAmount).toBe(250_000_000);
    expect(r.basis).toBe("163_10_1");
  });

  it("[A-5 D] 친구(비특수) 1억/시가 5억 취득 → 취득가액 2억 · 증여 1억", () => {
    const r = adjustRelatedPartyPrice(
      buy({ counterparty: "unrelated", justifiableReason: "none", contractPrice: 100_000_000, marketValue: 500_000_000 }),
    );
    expect(r.adjustedPrice).toBe(200_000_000);
    expect(r.giftAmount).toBe(100_000_000);
    expect(r.basis).toBe("163_10_1");
  });

  it("[A-X′] related_corp가 §35로 새면 증여재산가액 1.1억 오답 — 새지 않는다(증여 0 · 조정 3억)", () => {
    const wrong = detectBargainTransfer({
      transactionPrice: 500_000_000,
      marketValue: 300_000_000,
      isRelatedParty: true,
      transactionType: "sale",
    });
    expect(wrong.deemedGiftAmount).toBe(110_000_000); // 오답 경로를 직접 호출하면 이 값 — 래퍼는 이 경로를 타지 않는다
    const r = adjustRelatedPartyPrice(
      sale({ counterparty: "related_corp", contractPrice: 500_000_000, marketValue: 300_000_000, corpDisposition: "yes" }),
    );
    expect(r.giftAmount).toBe(0);
    expect(r.adjustedPrice).toBe(300_000_000);
    expect(r.adjustedPrice).not.toBe(500_000_000 - 110_000_000);
  });
});

describe("A-6 경계 — 표 2.2 (조정 없음 또는 최소 조정)", () => {
  // [관계, 시가, 대가, 기대 증여재산가액]
  const rows: Array<["related_person" | "unrelated", number, number, number]> = [
    ["related_person", 1_000_000_000, 1_290_000_000, 0],
    ["related_person", 1_000_000_000, 1_300_000_000, 0],
    ["related_person", 2_000_000_000, 2_300_000_000, 0],
    ["related_person", 2_000_000_000, 2_299_999_999, 0],
    ["related_person", 2_000_000_000, 3_000_000_000, 700_000_000],
    ["related_person", 100_000_000, 130_000_000, 0],
    ["related_person", 100_000_000, 131_000_000, 1_000_000],
    ["related_person", 900_000_000, 1_000_000_000, 0],
    ["unrelated", 1_000_000_000, 1_300_000_000, 0],
    ["unrelated", 1_000_000_000, 1_299_999_999, 0],
    ["unrelated", 100_000_000, 130_000_000, 0],
    ["unrelated", 100_000_000, 150_000_000, 0],
    ["unrelated", 500_000_000, 700_000_000, 0],
    ["unrelated", 2_000_000_000, 2_700_000_000, 400_000_000],
  ];
  for (const [cp, mv, price, gift] of rows) {
    for (const side of ["sale", "purchase"] as const) {
      it(`[${side}] ${cp} 시가 ${mv} / 대가 ${side === "sale" ? price : 2 * mv - price} → 증여 ${gift}`, () => {
        // 저가양수는 시가를 사이에 두고 대칭인 대가로 같은 차액을 만든다
        const contractPrice = side === "sale" ? price : 2 * mv - price;
        const input =
          side === "sale"
            ? sale({ counterparty: cp, justifiableReason: "none", contractPrice, marketValue: mv })
            : buy({ counterparty: cp, justifiableReason: "none", contractPrice, marketValue: mv });
        const r = adjustRelatedPartyPrice(input);
        expect(r.giftAmount).toBe(gift);
        if (gift === 0) {
          expect(r.status).toBe("not_applied");
          expect(r.adjustedPrice).toBe(contractPrice);
          expect(r.notAppliedCode).toBe("below_threshold");
        } else {
          expect(r.adjustedPrice).toBe(side === "sale" ? contractPrice - gift : contractPrice + gift);
        }
      });
    }
  }

  it("차액 = 기준금액 + 1원 → 증여재산가액 1원 (특수관계 20억 / 23억 + 1원)", () => {
    const r = adjustRelatedPartyPrice(sale({ contractPrice: 2_300_000_001, marketValue: 2_000_000_000 }));
    expect(r.giftAmount).toBe(1);
    expect(r.adjustedPrice).toBe(2_300_000_000);
  });
});

describe("A-7 연혁 게이트", () => {
  it("[양도측] 2016-12-31 차단 · 2017-01-01 허용", () => {
    const o = { contractPrice: 1_000_000_000, marketValue: 500_000_000 };
    const before = adjustRelatedPartyPrice(sale({ ...o, tradeDate: new Date("2016-12-31") }));
    expect(before.status).toBe("unsupported");
    expect(before.unsupportedCode).toBe("before_effective_date");
    expect(before.adjustedPrice).toBe(1_000_000_000);
    expect(adjustRelatedPartyPrice(sale({ ...o, tradeDate: RELATED_PARTY_SALE_EFFECTIVE_FROM })).status).toBe("applied");
  });

  it("[취득측] 2015-12-31 차단 · 2016-01-01 허용", () => {
    const o = { contractPrice: 100_000_000, marketValue: 500_000_000 };
    expect(adjustRelatedPartyPrice(buy({ ...o, tradeDate: new Date("2015-12-31") })).unsupportedCode).toBe("before_effective_date");
    expect(adjustRelatedPartyPrice(buy({ ...o, tradeDate: RELATED_PARTY_PURCHASE_EFFECTIVE_FROM })).status).toBe("applied");
  });

  it("해당 없음은 구 거래도 게이트에 걸리지 않는다", () => {
    const r = adjustRelatedPartyPrice(sale({ counterparty: "none", tradeDate: new Date("2010-01-01"), contractPrice: 1, marketValue: 0 }));
    expect(r.status).toBe("not_applied");
    expect(r.notAppliedCode).toBe("counterparty_none");
  });

  it("게이트 상수 — 양도측 2017-01-01 · 취득측 2016-01-01", () => {
    expect(RELATED_PARTY_SALE_EFFECTIVE_FROM.toISOString().slice(0, 10)).toBe("2017-01-01");
    expect(RELATED_PARTY_PURCHASE_EFFECTIVE_FROM.toISOString().slice(0, 10)).toBe("2016-01-01");
  });
});

describe("A-R8 모름(3-state) — 조정하지 않고 확인 필요", () => {
  it("비특수 정당한 사유 모름 → 미적용 + 확인 필요 (undefined 누수 시 과세로 계산되는 경로 차단)", () => {
    const o = { counterparty: "unrelated" as const, contractPrice: 500_000_000, marketValue: 100_000_000 };
    const unk = adjustRelatedPartyPrice(sale({ ...o, justifiableReason: "unknown" }));
    expect(unk.status).toBe("not_applied");
    expect(unk.needsConfirmation).toBe(true);
    expect(unk.adjustedPrice).toBe(500_000_000);
    // 대조: 누수 경로(hasJustifiableReason 미지정)는 과세로 계산한다 — 래퍼가 막는 대상
    expect(
      detectBargainTransfer({ transactionPrice: 500_000_000, marketValue: 100_000_000, isRelatedParty: false, transactionType: "sale" })
        .deemedGiftAmount,
    ).toBe(100_000_000);
    const exists = adjustRelatedPartyPrice(sale({ ...o, justifiableReason: "exists" }));
    expect(exists.status).toBe("not_applied");
    expect(exists.needsConfirmation).toBe(false);
  });

  it("소득처분(양도 1호) 없음·모름 → 조정 없음, 모름만 확인 필요", () => {
    const o = { counterparty: "related_corp" as const, contractPrice: 500_000_000, marketValue: 300_000_000 };
    const no = adjustRelatedPartyPrice(sale({ ...o, corpDisposition: "no" }));
    const unk = adjustRelatedPartyPrice(sale({ ...o, corpDisposition: "unknown" }));
    expect([no.status, no.needsConfirmation]).toEqual(["not_applied", false]);
    expect([unk.status, unk.needsConfirmation]).toEqual(["not_applied", true]);
    expect(no.adjustedPrice).toBe(500_000_000);
    expect(unk.adjustedPrice).toBe(500_000_000);
  });

  it("증여세 과세받음(취득 ⑩1호) 없음·모름 → 조정 없음, 모름만 확인 필요", () => {
    const o = { contractPrice: 100_000_000, marketValue: 500_000_000 };
    const no = adjustRelatedPartyPrice(buy({ ...o, giftTaxed: "no" }));
    const unk = adjustRelatedPartyPrice(buy({ ...o, giftTaxed: "unknown" }));
    expect([no.notAppliedCode, no.needsConfirmation]).toEqual(["gift_not_taxed", false]);
    expect([unk.notAppliedCode, unk.needsConfirmation]).toEqual(["gift_taxed_unknown", true]);
    expect(no.adjustedPrice).toBe(100_000_000);
    expect(unk.adjustedPrice).toBe(100_000_000);
  });

  it("미선택(undefined)은 모름과 달리 범위 밖 — ⑧이 막는다(자동 fallback 없음)", () => {
    expect(
      adjustRelatedPartyPrice(sale({ counterparty: "unrelated", contractPrice: 500_000_000, marketValue: 100_000_000 })).unsupportedCode,
    ).toBe("justifiable_reason_required");
    expect(
      adjustRelatedPartyPrice(sale({ counterparty: "related_corp", contractPrice: 500_000_000, marketValue: 300_000_000 })).unsupportedCode,
    ).toBe("corp_disposition_required");
    expect(
      adjustRelatedPartyPrice(buy({ giftTaxed: undefined, contractPrice: 100_000_000, marketValue: 500_000_000 })).unsupportedCode,
    ).toBe("gift_taxed_required");
  });
});

describe("범위 밖·기타 분기", () => {
  it("시가 미입력(0) → 자동 채움 없이 범위 밖", () => {
    const r = adjustRelatedPartyPrice(sale({ contractPrice: 1_000_000_000, marketValue: 0 }));
    expect(r.status).toBe("unsupported");
    expect(r.unsupportedCode).toBe("market_value_required");
  });

  it("특수관계법인에 시가 이하로 양도 → 1호 비해당, 범위 밖(R-9)", () => {
    for (const price of [300_000_000, 200_000_000]) {
      const r = adjustRelatedPartyPrice(
        sale({ counterparty: "related_corp", contractPrice: price, marketValue: 300_000_000, corpDisposition: "yes" }),
      );
      expect(r.unsupportedCode).toBe("related_corp_not_above_market");
      expect(r.adjustedPrice).toBe(price);
    }
  });

  it("특수관계인에 저가양도(대가 < 시가) → 조정 없음 + §101① 확인 필요 고지(세액 불변)", () => {
    const r = adjustRelatedPartyPrice(sale({ contractPrice: 400_000_000, marketValue: 500_000_000 }));
    expect(r.status).toBe("not_applied");
    expect(r.notAppliedCode).toBe("not_above_market");
    expect(r.reverseDirectionNotice).toBe(true);
    expect(r.adjustedPrice).toBe(400_000_000);
    // 시가와 같으면 반대 방향 고지도 없다 · 비특수관계인은 §101① 대상이 아니다
    expect(adjustRelatedPartyPrice(sale({ contractPrice: 500_000_000, marketValue: 500_000_000 })).reverseDirectionNotice).toBe(false);
    expect(
      adjustRelatedPartyPrice(sale({ counterparty: "unrelated", justifiableReason: "none", contractPrice: 400_000_000, marketValue: 500_000_000 }))
        .reverseDirectionNotice,
    ).toBe(false);
  });

  it("특수관계인에 고가양수(대가 > 시가, 취득측) → 조정 없음 + 확인 필요 고지", () => {
    const r = adjustRelatedPartyPrice(buy({ contractPrice: 600_000_000, marketValue: 500_000_000 }));
    expect(r.notAppliedCode).toBe("not_below_market");
    expect(r.reverseDirectionNotice).toBe(true);
    expect(r.adjustedPrice).toBe(600_000_000);
  });

  it("취득 ⑩2호 — 특수관계법인 소득처분 금액 사실 입력을 취득가액에 더한다 · 금액 미입력은 범위 밖", () => {
    const o = { counterparty: "related_corp" as const, contractPrice: 300_000_000, marketValue: 500_000_000, corpDisposition: "yes" as const };
    const r = adjustRelatedPartyPrice(buy({ ...o, giftTaxed: undefined, corpDispositionAmount: 200_000_000 }));
    expect(r.status).toBe("applied");
    expect(r.basis).toBe("163_10_2");
    expect(r.adjustedPrice).toBe(500_000_000);
    expect(r.giftAmount).toBe(0);
    expect(adjustRelatedPartyPrice(buy({ ...o, giftTaxed: undefined })).unsupportedCode).toBe("corp_disposition_amount_required");
    expect(adjustRelatedPartyPrice(buy({ ...o, giftTaxed: undefined, corpDisposition: "no" })).status).toBe("not_applied");
  });

  it("정당한 사유 있음(비특수) → 취득측도 조정 없음", () => {
    const r = adjustRelatedPartyPrice(
      buy({ counterparty: "unrelated", justifiableReason: "exists", contractPrice: 100_000_000, marketValue: 500_000_000 }),
    );
    expect(r.notAppliedCode).toBe("justifiable_reason_exists");
    expect(r.adjustedPrice).toBe(100_000_000);
  });

  it("미적용·범위 밖은 거래대가를 그대로 돌려준다(조정값 누수 없음)", () => {
    const r = adjustRelatedPartyPrice(sale({ counterparty: "unrelated", justifiableReason: "unknown", contractPrice: 777, marketValue: 1 }));
    expect([r.adjustedPrice, r.giftAmount, r.deduction, r.basis]).toEqual([777, 0, 0, null]);
  });

  it("음수·소수·비Date 입력은 TaxCalculationError", () => {
    expect(() => adjustRelatedPartyPrice(sale({ contractPrice: -1, marketValue: 1 }))).toThrow(TaxCalculationError);
    expect(() => adjustRelatedPartyPrice(sale({ contractPrice: 1.5, marketValue: 1 }))).toThrow(TaxCalculationError);
    expect(() => adjustRelatedPartyPrice(sale({ tradeDate: new Date("x"), contractPrice: 1, marketValue: 1 }))).toThrow(TaxCalculationError);
  });
});

describe("A-14 100억대 시가 — 정수 경계(1원 오차 없음)", () => {
  it("특수관계 시가 100억 · 대가 143억 → 차액 43억 · 공제 3억 · 증여 40억 · 양도가액 103억", () => {
    const r = adjustRelatedPartyPrice(sale({ contractPrice: 14_300_000_000, marketValue: 10_000_000_000 }));
    expect(r.priceDifference).toBe(4_300_000_000);
    expect(r.deduction).toBe(300_000_000);
    expect(r.giftAmount).toBe(4_000_000_000);
    expect(r.adjustedPrice).toBe(10_300_000_000);
  });

  it("비특수 시가 100억 · 대가 130억 − 1원 → 30% 미달(조정 없음) · 130억 → 차액 30억 − 3억 = 증여 27억", () => {
    const o = { counterparty: "unrelated" as const, justifiableReason: "none" as const, marketValue: 10_000_000_000 };
    expect(adjustRelatedPartyPrice(sale({ ...o, contractPrice: 12_999_999_999 })).status).toBe("not_applied");
    const r = adjustRelatedPartyPrice(sale({ ...o, contractPrice: 13_000_000_000 }));
    expect(r.giftAmount).toBe(2_700_000_000);
    expect(r.adjustedPrice).toBe(10_300_000_000);
  });

  it("비특수 시가 100억 · 대가 130억 + 1원 → 차액 30억+1원 · 증여 27억+1원(1원 단위 보존)", () => {
    const r = adjustRelatedPartyPrice(sale({ counterparty: "unrelated", justifiableReason: "none", contractPrice: 13_000_000_001, marketValue: 10_000_000_000 }));
    // 차액 3,000,000,001 − 3억 = 2,700,000,001
    expect(r.giftAmount).toBe(2_700_000_001);
    expect(r.adjustedPrice).toBe(13_000_000_001 - 2_700_000_001);
  });
});
