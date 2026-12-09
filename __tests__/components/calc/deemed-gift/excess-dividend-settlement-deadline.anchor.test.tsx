/**
 * §41의2③ 정산 신고기한 안내 — 집행기준 41의2-0-1 ③.
 *
 * 정산증여재산가액의 증여세 과세표준 신고기한은 초과배당금액이 발생한 연도의 다음 연도 5월 1일부터 5월 31일
 * (「소득세법」 제70조의2제2항에 따라 성실신고확인서를 제출한 성실신고확인대상사업자는 6월 30일)까지다.
 * 정산(법 §41의2②③)은 2021.1.1. 이후 배당에만 있으므로 안내도 정산 카드 안에만 선다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ExcessDividendDetailSection } from "@/components/calc/results/ExcessDividendDetailSection";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { ExcessDividendInput } from "@/lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

const BASE: ExcessDividendInput = {
  shareholders: [
    { id: "A", name: "갑", role: "major_shareholder", ownershipRatio: { numer: 50, denom: 100 }, actualDividend: 0 },
    { id: "B", name: "을", role: "related_party", ownershipRatio: { numer: 50, denom: 100 }, actualDividend: 1_000_000_000 },
  ],
  dividendDate: new Date("2026-03-02"),
  incomeTaxMode: "undetermined",
  giftTaxContext: { donorRelationship: "other_relative" },
};

describe("§41의2③ 정산 신고기한 안내", () => {
  it("[ED-DL-1] 현행 정산 카드 — 다음 연도 5.1.~5.31. · 성실신고확인 6.30. · 조문 상수를 싣는다", () => {
    const r = calcExcessDividendGift({ ...BASE, actualIncomeTax: 100_000_000 });
    expect(r.excessDividendDetail!.settlement).toBeDefined();
    render(<ExcessDividendDetailSection detail={r.excessDividendDetail!} />);
    const text = screen.getByTestId("ed-settlement-deadline-notice").textContent ?? "";
    expect(text).toContain("초과배당금액이 발생한 연도의 다음 연도 5월 1일부터 5월 31일");
    expect(text).toContain("성실신고확인서를 제출한 성실신고확인대상사업자는 6월 30일");
    expect(text).toContain(GIFT.EXCESS_DIVIDEND_SETTLEMENT_FILING);
    expect(GIFT.EXCESS_DIVIDEND_SETTLEMENT_FILING).toBe("상증법 §41의2③");
  });

  it("[ED-DL-2] 안내는 정산 카드 안에 있다", () => {
    const r = calcExcessDividendGift({ ...BASE, actualIncomeTax: 100_000_000 });
    render(<ExcessDividendDetailSection detail={r.excessDividendDetail!} />);
    const card = screen.getByTestId("ed-settlement");
    expect(card.contains(screen.getByTestId("ed-settlement-deadline-notice"))).toBe(true);
  });

  it("[ED-DL-3] 긍정 짝: 실제 소득세액을 입력하지 않아 정산이 없으면 안내도 없다", () => {
    const r = calcExcessDividendGift(BASE);
    expect(r.excessDividendDetail!.settlement).toBeUndefined();
    render(<ExcessDividendDetailSection detail={r.excessDividendDetail!} />);
    expect(screen.queryByTestId("ed-settlement")).toBeNull();
    expect(screen.queryByTestId("ed-settlement-deadline-notice")).toBeNull();
  });

  it("[ED-DL-4] 긍정 짝: 2019년 배당(구법 산출세액공제)에는 정산이 없어 안내도 없다", () => {
    const r = calcExcessDividendGift({ ...BASE, dividendDate: new Date("2019-03-01") });
    expect(r.excessDividendDetail!.settlement).toBeUndefined();
    render(<ExcessDividendDetailSection detail={r.excessDividendDetail!} />);
    expect(screen.queryByTestId("ed-settlement-deadline-notice")).toBeNull();
  });
});
