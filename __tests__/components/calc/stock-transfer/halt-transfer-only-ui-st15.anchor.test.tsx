/**
 * @vitest-environment jsdom
 *
 * ST-15 ⑤·⑦ — 「양도일만 거래정지」 화면 (영 §165③·⑤ 시점별 판정)
 *
 * 손계산: 코스닥 대주주 10,000주, 양도 300,000,000, 취득일 1개월 평균 10,000(분자),
 * 양도 당시 보충평가 (20,000×3 + 20,000×2)/5 = 20,000(분모) → 환산취득가액 150,000,000.
 */

import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { EstimatedValuationBreakdown } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "예제코스닥",
  marketType: "kosdaq",
  selfShareRatio: "5",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-01-02",
  transferDate: "2026-06-01",
  shareCount: "10000",
  totalIssuedShares: "200000",
  transferTotalPrice: "300000000",
  acquisitionMode: "estimated",
  acquisitionStdMode: "halt_transfer_only",
  acquisitionDatePriceAvg1Month: "10000",
  transferYearNetIncomePerShare: "20000",
  transferYearNetAssetPerShare: "20000",
  filingDate: "2026-08-31",
  ...o,
});

const renderStep2 = (o: Partial<StockTransferFormData> = {}) =>
  render(<Step2 form={form(o)} onChange={() => {}} />);

const bodyText = () => document.body.textContent ?? "";
const radio = (name: string, value: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);

describe("ST-15 ⑤ — Step2 블록 구성", () => {
  it("라디오 5개 · 「양도일만」은 양도 당시 보충평가 → 취득일 종가평균 순서", () => {
    renderStep2();
    expect(document.querySelectorAll('input[name="acquisitionStdMode"]')).toHaveLength(5);
    expect(radio("acquisitionStdMode", "halt_transfer_only")?.checked).toBe(true);

    const text = bodyText();
    expect(text).toContain("아래 양도 당시 보충 평가에서 산정합니다");
    const radioAt = text.indexOf("기준시가 산정 방식");
    const transferAt = text.indexOf("양도 당시 기준시가 — 비상장 보충 평가");
    const acquisitionAt = text.indexOf("취득 당시 기준시가 (환산비율의 분자)");
    expect(radioAt).toBeGreaterThan(-1);
    expect(transferAt).toBeGreaterThan(radioAt);
    expect(acquisitionAt).toBeGreaterThan(transferAt);

    // 분자는 1개월 평균 칸, 취득 당시 보충평가 입력은 없다
    expect(radio("acquisitionStdInputMode", "direct")).not.toBeNull();
    expect(text).toContain("양도일 직전 사업연도 평가");
    expect(text).not.toContain("취득일 직전 사업연도");
    expect(radio("unlistedValuationMode", "full")).toBeNull();
  });

  it("「양·취 모두」는 종전 구성 — 취득일 종가평균 칸이 없다 (짝)", () => {
    renderStep2({ acquisitionStdMode: "halt_transfer" });
    expect(radio("acquisitionStdInputMode", "direct")).toBeNull();
    expect(bodyText()).toContain("양도·취득 당시 기준시가 — 비상장 보충 평가");
    expect(bodyText()).toContain("양도 당시 기준시가도 함께 산정합니다");
  });

  it("키움 거래정지 배너 — 두 거래정지 값에서는 숨고, 그 밖에는 「양도일만」도 안내한다", () => {
    renderStep2({ kiwoomTradingHalt: true });
    expect(bodyText()).not.toContain("거래정지·관리종목이 감지");
    cleanup();
    renderStep2({ kiwoomTradingHalt: true, acquisitionStdMode: "monthly_avg" });
    expect(bodyText()).toContain("양도일만 정지였다면 「양도일만 거래정지」를 고르세요");
  });
});

describe("ST-15 ⑦ — 결과 산식", () => {
  it("분자 10,000 · 분모 20,000 · 환산취득가액 150,000,000", async () => {
    const req = new Request("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildStockTransferApiBody(form())),
    });
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: StockTransferResult };

    render(<EstimatedValuationBreakdown result={result} />);
    const text = bodyText();
    expect(text).toContain("양도 당시 기준시가만 비상장 보충 평가(§165④)로 산정했습니다");
    expect(text).not.toContain("1개월 종가평균 대신 비상장 보충 평가");
    expect(text).toContain("취득 당시 1개월 종가평균 (1주당) = 10,000");
    expect(text).toContain("양도 당시 보충평가액 (1주당) = ");
    expect(text).toContain("= 20,000");
    expect(text).toContain("150,000,000");
    // 개산공제 = 10,000 × 10,000주 × 1%
    expect(text).toContain("개산공제 (취득기준시가 × 1%) = 1,000,000");
  });
});
