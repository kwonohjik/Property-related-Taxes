/**
 * @vitest-environment jsdom
 *
 * 결과뷰 「가산세 분기 안내」 — 없는 위반을 인쇄하지 않는다 (리뷰 2026-08-28 #19 부수)
 *
 * 이 카드는 신고불성실가산세 **행**과 달리 무조건 렌더된다. 그래서 분기 문구를 만드는
 * 삼항 사슬이 `violation === "none"`을 「일반 과소신고 10%」로 떨어뜨리면,
 * 정상 신고 + 납부지연만 있는 결과에 **하지도 않은 과소신고가 인쇄된다**.
 * §47조의4는 §47조의2·§47조의3을 요건으로 하지 않으므로 이 조합은 정상적인 사안이다.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { StockTransferPenaltySection } from "@/components/calc/results/StockTransferPenaltySection";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

function result(o: Partial<StockTransferResult> = {}): StockTransferResult {
  return {
    underReportPenalty: 0,
    latePaymentPenalty: 68_200,
    electronicFilingCredit: 0,
    ...o,
  } as StockTransferResult;
}

describe("PR-BASIS 정상 신고 + 납부지연", () => {
  it("PR-BASIS-1: 「과소신고」 분기 문구가 인쇄되지 않는다", () => {
    render(
      <StockTransferPenaltySection
        result={result()}
        filingViolation="none"
        isFraudulent={false}
        isInternationalTransaction={false}
      />,
    );
    expect(screen.queryByText(/일반 과소신고 10%/)).toBeNull();
    expect(screen.getByText(/신고불성실가산세 해당 없음/)).toBeTruthy();
  });

  it("PR-BASIS-2: 납부지연 행은 그대로 표시된다", () => {
    render(
      <StockTransferPenaltySection
        result={result()}
        filingViolation="none"
        isFraudulent={false}
        isInternationalTransaction={false}
      />,
    );
    // 🔴 G-17: 「납부불성실」은 폐지된 조문 제목이다 — 현행 §47조의4의 제목은 「납부지연가산세」.
    expect(screen.getByText(/납부지연 가산세 \(국세기본법 §47조의4\)/)).toBeTruthy();
  });

  it("PR-BASIS-3: 실제 과소신고면 종전 문구 그대로 (회귀 가드)", () => {
    render(
      <StockTransferPenaltySection
        result={{ ...result(), underReportPenalty: 1_000_000 } as StockTransferResult}
        filingViolation="under_report"
        isFraudulent={false}
        isInternationalTransaction={false}
      />,
    );
    expect(screen.getByText(/일반 과소신고 10%/)).toBeTruthy();
  });
});

/**
 * ST-57 — 기한 후 신고 감면 표시. 39,500,000 × 20% = 7,900,000, 50% 감면 3,950,000 (§48②3호라목).
 */
describe("PR-LATE 단건 가산세 행의 감면 전·감면액", () => {
  const reduced = {
    latePaymentPenalty: 0,
    underReportPenalty: 3_950_000,
    penaltyBase: 39_500_000,
    grossFilingPenalty: 7_900_000,
    lateFilingReductionRate: 0.5,
    lateFilingReductionAmount: 3_950_000,
    lateFilingRuleRef: "국세기본법 §48②3호라목 (국세기본법 §45의3)",
  } as Partial<StockTransferResult>;

  const view = (o: Partial<StockTransferResult>) =>
    render(<StockTransferPenaltySection result={result(o)} filingViolation="non_report" />);

  it("PR-LATE-1: 감면 전 산식 · 감면 줄 · 감면 후 금액", () => {
    view(reduced);
    expect(screen.getByText("기준금액 39,500,000 × 20% = 7,900,000")).toBeTruthy();
    expect(screen.getByTestId("stock-late-filing-reduction").textContent).toBe(
      "기한 후 신고 감면 50% (국세기본법 §48②3호라목) −3,950,000",
    );
    expect(screen.getByText("3,950,000")).toBeTruthy();
    expect(screen.queryByTestId("stock-late-filing-notice")).toBeNull();
  });

  it("PR-LATE-2: 감면이 없으면 감면 줄도 「= 감면 전」도 없다", () => {
    view({ latePaymentPenalty: 0, underReportPenalty: 7_900_000, penaltyBase: 39_500_000 });
    expect(screen.getByText("기준금액 39,500,000 × 20%")).toBeTruthy();
    expect(screen.queryByTestId("stock-late-filing-reduction")).toBeNull();
    expect(screen.queryByTestId("stock-late-filing-notice")).toBeNull();
  });

  it("PR-LATE-3: 감면율 0 + 확인 필요 고지 → 고지만 보인다", () => {
    view({
      latePaymentPenalty: 0,
      underReportPenalty: 16_875_000,
      penaltyBase: 84_375_000,
      grossFilingPenalty: 16_875_000,
      lateFilingReductionRate: 0,
      lateFilingReductionAmount: 0,
      lateFilingNotice: "기한이 서로 다릅니다 — 확인 필요.",
    } as Partial<StockTransferResult>);
    expect(screen.queryByTestId("stock-late-filing-reduction")).toBeNull();
    expect(screen.getByTestId("stock-late-filing-notice").textContent).toContain("확인 필요");
  });
});
