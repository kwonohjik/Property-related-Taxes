/**
 * anchor: 증여의제 §39①3호 전환주식 — 집행기준 39-29-10·11 「이익규모 요건：해당없음」 확인 필요 고지 (사용자 결정 2026-12-09)
 * 엔진 산식은 그대로(§29②6호 → §29②2호·4호 기준금액 준용). 기준금액에 걸려 0원이 된 시점이 있을 때만 결과 화면에 표시.
 * 엔진 조건 anchor: `__tests__/tax-engine/gift-deemed/convertible-stock-exec-39-29-10-notice.anchor.test.ts`.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DeemedGiftResultView } from "../../../../components/calc/results/DeemedGiftResultView";
import { calcDeemedGift } from "../../../../lib/tax-engine/gift-deemed/router";
import type { CapitalIncreaseInput } from "../../../../lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

const leg = (newSharePrice: number, giftDate: Date): CapitalIncreaseInput => ({
  direction: "high",
  subType: "no_realloc",
  preIssuePrice: 10_000,
  preIssueShares: 100_000,
  newSharePrice,
  issuedShares: 60_000,
  forfeitedShares: 1_000,
  relatedAcquiredShares: 1_000,
  ratioDenomShares: 100_000,
  giftDate,
});

const run = (conversionPrice: number) =>
  calcDeemedGift({
    type: "convertible_stock",
    atConversion: leg(conversionPrice, new Date(Date.UTC(2020, 5, 1))),
    atIssuance: { ...leg(10_000, new Date(Date.UTC(2018, 0, 10))), direction: "low", subType: "forfeited_realloc" },
  });

describe("전환주식 — 집행기준 39-29-10·11 고지 표시", () => {
  it("전환 시점 이익이 기준금액에 걸려 0원 — 고지 문장 표시", () => {
    render(<DeemedGiftResultView result={run(12_000)} onToGiftTax={() => {}} />);
    const el = screen.getByTestId("deemed-convertible-gate-notice");
    expect(el.textContent).toContain("집행기준 39-29-10·11");
    expect(el.textContent).toContain("전환 시점 12,500원");
  });

  it("기준금액을 충족하면 고지 칸이 없다", () => {
    render(<DeemedGiftResultView result={run(20_000)} onToGiftTax={() => {}} />);
    expect(screen.queryByTestId("deemed-convertible-gate-notice")).toBeNull();
  });
});
