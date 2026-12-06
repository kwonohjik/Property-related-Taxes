/**
 * ⑤ 부담부증여 평가 미리보기 — 시가 모드는 임대평가 줄을 내지 않고, 안내도 «시가·담보 중 큰 금액»이다.
 * 엔진(`computeSangjeungbeopValuation` rentalEligible · `assertBurdenedGiftEligible`)·⑧과 같은 규칙(상증법 §61⑤는 보충적 평가액과만 비교).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { BurdenedGiftBlock } from "@/components/calc/transfer/BurdenedGiftBlock";

afterEach(cleanup);

const asset = (mode: "sangjeungbeop_market" | "sangjeungbeop_standard") =>
  ({
    ...makeDefaultAsset(1), assetId: "h", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase",
    acquisitionDate: "2015-03-01", transferType: "burdened_gift", bgValuationMode: mode, bgMarketValueAtTransfer: "300000000",
    bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "150000000",
    standardPriceAtAcq: "100000000", standardPriceAtTransfer: "280000000",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "150000000", bgMortgageSetAmount: "50000000", bgAnnualRentTotal: "36000000",
  }) as AssetForm;

const text = (mode: "sangjeungbeop_market" | "sangjeungbeop_standard") =>
  render(<BurdenedGiftBlock asset={asset(mode)} onChange={() => {}} transferDate="2024-05-01" />).container.textContent ?? "";

describe("부담부증여 평가 미리보기 — 시가 모드 임대평가 제외", () => {
  it("시가 모드: 「임대평가:」 줄 없음 · 「시가·담보 평가액 중 큰 금액」 안내", () => {
    const t = text("sangjeungbeop_market");
    expect(t).not.toContain("임대평가:");
    expect(t).toContain("시가·담보 평가액 중 큰 금액이 증여가액");
    expect(t).not.toContain("·담보·임대 평가액 중 가장 큰 금액");
  });

  it("기준시가 모드: 「임대평가: 500,000,000원」 줄과 「보충적·담보·임대」 안내 유지", () => {
    const t = text("sangjeungbeop_standard");
    expect(t).toContain("임대평가: 500,000,000원");
    expect(t).toContain("보충적·담보·임대 평가액 중 가장 큰 금액이 증여가액");
  });
});
