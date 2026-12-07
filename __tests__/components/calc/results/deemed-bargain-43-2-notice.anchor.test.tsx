/**
 * anchor: 증여의제 §35 — 상증법 §43② 1년 합산 «확인 필요» 고지 (사용자 결정 2026-12-07 «문구 고쳐 고지»)
 *
 * 계산은 그대로 1건 기준이다 — §35 합산은 2026-09-29 A안 «대상 없음(대수적 무효)»으로 닫혀 있다
 * (`docs/review/gift-39/README.md` · `__tests__/tax-engine/gift-deemed/sec43-2-sec35-no-op.anchor.test.ts`).
 * 합산 차액에서 기준금액을 빼는 산식의 해석례가 없다는 사실만 결과에 알린다. 가격 조정(RP-2 #4044)과 같은 문구.
 * 고지 조건: 차액을 계산한 경우(과세·기준 미달·공제 후 0) · 고지 안 함: 시가 0 · §35③ 과세제외 · 정당한 사유 · 차액 없음.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DeemedGiftResultView } from "../../../../components/calc/results/DeemedGiftResultView";
import { calcDeemedGift } from "../../../../lib/tax-engine/gift-deemed/router";
import type { DeemedGiftInput } from "../../../../lib/tax-engine/gift-deemed/gift-deemed-input-types";
import { relatedPartyAnnualAggregationNotice } from "../../../../lib/tax-engine/related-party-price-notices";

afterEach(cleanup);

const base = (o: Partial<Extract<DeemedGiftInput, { type: "bargain_transfer" }>>): DeemedGiftInput => ({
  type: "bargain_transfer",
  transactionPrice: 750_000_000,
  marketValue: 1_000_000_000,
  isRelatedParty: true,
  transactionType: "purchase",
  ...o,
});

describe("증여의제 §35 — §43② 확인 필요 고지", () => {
  it("문구: 합산 대상·해석례 없음·1건 기준을 말하고 결과가 바뀐다고 단정하지 않는다", () => {
    const t = relatedPartyAnnualAggregationNotice("purchase");
    expect(t).toContain("상증법 §43② · 상증령 §32의4");
    expect(t).toContain("해석례가 없어");
    expect(t).toContain("거래 1건 기준");
    expect(t).not.toContain("판정하므로");
  });

  it("차액을 계산한 경우 — 기준 미달(분할 예: 차액 2.5억 0원)·과세·고가양도 모두 고지, 세액은 그대로", () => {
    const below = calcDeemedGift(base({}));
    expect(below.deemedGiftValue).toBe(0);
    expect(below.annualAggregationNotice).toBe(relatedPartyAnnualAggregationNotice("purchase"));

    const taxed = calcDeemedGift(base({ transactionPrice: 500_000_000 }));
    expect(taxed.deemedGiftValue).toBe(200_000_000); // 5억 − min(3억, 3억)
    expect(taxed.annualAggregationNotice).toBe(relatedPartyAnnualAggregationNotice("purchase"));

    const sale = calcDeemedGift(base({ transactionType: "sale", transactionPrice: 1_500_000_000, isRelatedParty: false }));
    expect(sale.annualAggregationNotice).toBe(relatedPartyAnnualAggregationNotice("sale"));
  });

  it("차액을 계산하지 않은 경우는 고지하지 않는다", () => {
    const cases: DeemedGiftInput[] = [
      base({ transactionPrice: 1_000_000_000 }), // 차액 없음
      base({ isRelatedParty: false, hasJustifiableReason: true }), // §35② 정당한 사유
      base({ isExcludedTransaction: true }), // §35③
      base({ marketValue: 0 }),
    ];
    for (const c of cases) expect(calcDeemedGift(c).annualAggregationNotice).toBeUndefined();
  });

  it("결과 화면 — 고지 문장을 표시하고, 고지가 없으면 칸도 없다", () => {
    render(<DeemedGiftResultView result={calcDeemedGift(base({}))} onToGiftTax={() => {}} />);
    expect(screen.getByTestId("deemed-annual-aggregation-notice").textContent).toBe(relatedPartyAnnualAggregationNotice("purchase"));
    cleanup();
    render(<DeemedGiftResultView result={calcDeemedGift(base({ isExcludedTransaction: true }))} onToGiftTax={() => {}} />);
    expect(screen.queryByTestId("deemed-annual-aggregation-notice")).toBeNull();
  });
});
