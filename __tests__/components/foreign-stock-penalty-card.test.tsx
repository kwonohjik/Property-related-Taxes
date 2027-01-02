/**
 * @vitest-environment jsdom
 *
 * ⑦ 국외주식 결과 카드 — 가산세 행
 *
 * 계획서: docs/00-pm/stock-transfer-pr3-followup-closeout.plan.md (§11.6 잔여-1)
 *
 * 엔진이 가산세를 계산해도 카드가 그리지 않으면 사용자는 최종세액이 왜 그 금액인지 알 수 없다
 * (Phase D 의 증권거래세와 같은 실패 모드 — 계산은 맞는데 **표시 누락**).
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import type { ForeignStockResult } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";

afterEach(cleanup);

function res(over: Partial<ForeignStockResult> = {}): ForeignStockResult {
  return {
    taxCategory: "foreign_stock",
    isLiable: true,
    transferPriceKrw: 101_000_000,
    acquisitionPriceKrw: 1_000_000,
    necessaryExpensesKrw: 0,
    transferGain: 100_000_000,
    basicDeduction: 2_500_000,
    taxBase: 97_500_000,
    appliedRate: 0.2,
    progressiveDeduction: 0,
    incomeTax: 19_500_000,
    localIncomeTax: 1_950_000,
    finalTax: 19_500_000,
    finalLocalTax: 1_950_000,
    totalTax: 21_450_000,
    transferExchangeRate: 1,
    acquisitionExchangeRate: 1,
    // 필요경비 적용 환율 echo (영 §178의5①) — 결과 카드가 필요경비 행에서 읽는다.
    capitalExpenditureExchangeRateApplied: 1,
    transferCostExchangeRateApplied: 1,
    warnings: [],
    appliedRules: [],
    ...over,
    // ⚠️ `as unknown as` 는 **키 커버리지 가드를 죽인다** — 엔진 result 에 필수 필드가
    //   늘어도 컴파일러가 여기를 지적하지 않아, 런타임에 `undefined.toLocaleString()` 으로
    //   터진 뒤에야 안다(2026-09-17 실제로 4건이 그렇게 깨졌다).
    //   필수 필드를 전부 채우면 `satisfies ForeignStockResult` 로 바꿀 수 있다.
  } as unknown as ForeignStockResult;
}

describe("FC-1 가산세 행", () => {
  it("FC-1-1: 가산세가 0이면 행이 없다 (종전 화면과 같다)", () => {
    render(<ForeignStockResultCard result={res()} />);
    expect(screen.queryByText(/신고불성실 가산세/)).toBeNull();
    expect(screen.queryByText(/납부지연 가산세/)).toBeNull();
  });

  /**
   * 🔴 G-36: **금액을 단언한다.**
   *
   * 종전 FC-1-2~4는 라벨·문구 존재만 봐서 카드가 가산세를 0원으로 그려도 통과했다
   * (뮤테이션 실측: `value={0}`으로 바꿔도 498파일 4,424테스트 전건 GREEN).
   * 이 파일 헤더가 스스로 막겠다고 선언한 실패 모드 —「계산은 맞는데 표시 누락」— 를
   * 정작 잡지 못했던 것이다. 라벨이 아니라 **숫자**를 본다.
   */
  it("FC-1-2: 신고불성실 가산세 금액과 **기준금액**이 화면에 있다", () => {
    render(
      <ForeignStockResultCard
        result={res({
          underReportPenalty: 7_800_000,
          penaltyBase: 19_500_000,
          finalTax: 27_300_000,
        })}
      />,
    );
    expect(screen.getByText(/신고불성실 가산세/)).toBeTruthy();
    expect(screen.getByText(/기준금액 19,500,000 \(과소신고납부세액등\)/)).toBeTruthy();
    // 🔑 금액 자체 — 종전에는 이 줄이 없어 0원으로 그려도 통과했다
    expect(screen.getByText("7,800,000")).toBeTruthy();
  });

  it("FC-1-3: 납부지연 가산세 금액과 산식이 화면에 있다", () => {
    render(
      <ForeignStockResultCard
        result={res({ latePaymentPenalty: 68_200, finalTax: 19_568_200 })}
      />,
    );
    expect(screen.getByText(/납부지연 가산세/)).toBeTruthy();
    // 산정 끝일은 시기별로 납부일 또는 그 전날이다(국세기본법 §47의4①1호 — late-payment-period.ts).
    expect(screen.getByText(/산정일수\(법정납부기한 다음 날 ~ 납부일\. 2026\.7\.1\. 이후 납부했고 기한이 2026년까지면 그 전날\)/)).toBeTruthy();
    expect(screen.getByText(/1일 10만분의 22/)).toBeTruthy();
    // RO2612 view-stock-18 — 고정 이자율 단정이 아니라 기간별 이자율(국기령 §27조의4①)
    expect(screen.getByText(/이자율 개정 전 기간은 당시 이자율로 나눠 계산 — 국기령 §27조의4①/)).toBeTruthy();
    expect(screen.getByText("68,200")).toBeTruthy();
  });

  it("FC-1-4: 가산세가 있으면 최종 소득세가 산출세액 + 가산세다 (문구가 아니라 값)", () => {
    render(
      <ForeignStockResultCard
        result={res({ underReportPenalty: 7_800_000, finalTax: 27_300_000 })}
      />,
    );
    expect(screen.getByText(/\+ 가산세/)).toBeTruthy();
    // 19,500,000(산출세액) + 7,800,000(가산세) = 27,300,000 이 실제로 인쇄된다
    expect(screen.getByText("27,300,000")).toBeTruthy();
    expect(screen.getByText("7,800,000")).toBeTruthy();
  });
});

/** ST-57 — 산출 9,500,000 × 20% = 1,900,000, 75% 감면 1,425,000 → 475,000 (§48②2호) */
describe("FC-2 국외 기한 후 신고 감면", () => {
  it("FC-2-1: 감면 전 산식과 감면 줄", () => {
    render(
      <ForeignStockResultCard
        result={res({
          underReportPenalty: 475_000,
          penaltyBase: 9_500_000,
          grossFilingPenalty: 1_900_000,
          lateFilingReductionRate: 0.75,
          lateFilingReductionAmount: 1_425_000,
          lateFilingRuleRef: "국세기본법 §48②2호 (국세기본법 §45의3)",
        })}
      />,
    );
    expect(screen.getByText("기준금액 9,500,000 (무신고납부세액) × 가산세율 = 1,900,000")).toBeTruthy();
    expect(screen.getByTestId("stock-late-filing-reduction").textContent).toBe(
      "기한 후 신고 감면 75% (국세기본법 §48②2호) −1,425,000",
    );
    expect(screen.getByText("475,000")).toBeTruthy();
  });

  it("FC-2-2: 감면이 없으면 감면 줄이 없다", () => {
    render(<ForeignStockResultCard result={res({ underReportPenalty: 1_900_000, penaltyBase: 9_500_000 })} />);
    expect(screen.queryByTestId("stock-late-filing-reduction")).toBeNull();
  });
});
