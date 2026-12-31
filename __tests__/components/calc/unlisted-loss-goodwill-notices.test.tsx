/**
 * @vitest-environment jsdom
 *
 * 비상장주식 — 3년 계속 결손 표시 어긋남 안내 · 「아」 매입 무체재산권 안내 (안내만, 계산은 버튼·입력으로만 바뀐다)
 * docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.4
 */
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContinuousLossNotice } from "@/components/calc/inheritance/unlisted-stock-v2/ContinuousLossNotice";
import { GoodwillInputsSection } from "@/components/calc/inheritance/unlisted-stock-v2/GoodwillInputsSection";
import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => cleanup());

function input(incomes: number[], patch: Partial<UnlistedStockValuationInput> = {}): UnlistedStockValuationInput {
  return {
    corpName: "x", businessStartDate: new Date("2000-01-01"), evaluationDate: new Date("2026-06-30"),
    faceValuePerShare: 5_000, totalShares: 10_000, ownedShares: 10_000, isRealEstateHeavy: false,
    fiscalYears: incomes.map((taxableIncome, i) => ({
      fiscalYearLabel: String(2025 - i), fiscalYearEndDate: new Date(`${2025 - i}-12-31`), taxableIncome,
    })) as UnlistedStockValuationInput["fiscalYears"],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 2_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 1_000_000_000,
      corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
      otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false, capitalizationRate: 0.1, isMaxShareholder: false, companySize: "small",
    ...patch,
  };
}

describe("결손 표시와 소득금액이 어긋날 때만 안내", () => {
  const cases: [string, number[], boolean, boolean][] = [
    ["모두 결손 · 표시 꺼짐", [-1, -1, -1], false, true],
    ["모두 결손 · 표시 켜짐", [-1, -1, -1], true, false],
    ["하나가 0(미입력과 구별 안 됨) · 꺼짐", [-1, 0, -1], false, false],
    ["하나가 0 · 켜짐", [-1, 0, -1], true, false],
    ["하나가 양수 · 켜짐", [-1, 1, -1], true, true],
    ["하나가 양수 · 꺼짐", [-1, 1, -1], false, false],
    ["모두 미입력 · 꺼짐", [0, 0, 0], false, false],
    ["모두 미입력 · 켜짐", [0, 0, 0], true, false],
  ];
  for (const [name, incomes, checked, shown] of cases)
    it(name, () => {
      render(<ContinuousLossNotice fiscalYears={input(incomes).fiscalYears} checked={checked} onChange={() => {}} />);
      expect(screen.queryByTestId("continuous-loss-notice") !== null).toBe(shown);
    });

  it("카드 안에서 버튼을 눌렀을 때만 표시가 바뀐다", () => {
    const seen: UnlistedStockValuationInput[] = [];
    function Harness() {
      const [value, setValue] = useState(input([-1_000, -1_000, -1_000]));
      return <UnlistedStockV2Card input={value} onChange={(next) => { seen.push(next); setValue(next); }} />;
    }
    render(<Harness />);
    expect(screen.getByTestId("continuous-loss-notice")).toBeTruthy();
    expect(seen.some((v) => v.isContinuousLossLastThreeYears)).toBe(false);
    fireEvent.click(screen.getByTestId("continuous-loss-apply"));
    expect(seen.at(-1)?.isContinuousLossLastThreeYears).toBe(true);
    expect(screen.queryByTestId("continuous-loss-notice")).toBeNull();
  });
});

describe("「아」 안내", () => {
  const withRow = (kind: "intangible" | "receivable", a?: number) => {
    const base = input([0, 0, 0]);
    const calc = kind === "intangible" ? { kind, acquisitionCost: 100, depreciation: 0 } : { kind, principal: 100 };
    return {
      ...base,
      goodwillInputs: a === undefined ? undefined : { purchasedIntangibleNet: a },
      netAssetValueRaw: {
        ...base.netAssetValueRaw,
        evaluationDeltaRows: [{ rowId: "r", category: "asset" as const, accountName: "권리", evaluationAmount: 0, bookAmount: 0, calc }],
      },
    };
  };
  it("무체재산권 계산 행이 있고 「아」가 비었을 때만", () => {
    const shown = (i: UnlistedStockValuationInput) => {
      render(<GoodwillInputsSection input={i} onChange={() => {}} />);
      const result = screen.queryByTestId("goodwill-intangible-notice") !== null;
      cleanup();
      return result;
    };
    expect(shown(withRow("intangible"))).toBe(true);
    expect(shown(withRow("intangible", 0))).toBe(false);
    expect(shown(withRow("intangible", 100))).toBe(false);
    expect(shown(withRow("receivable"))).toBe(false);
  });
});

it("표시가 평가액을 바꾼다 — 3년 모두 결손·최대주주: 꺼짐 96,000 · 켜짐 80,000", () => {
  const final = (on: boolean) =>
    evaluateUnlistedStockV2(
      input([-100_000_000, -100_000_000, -100_000_000], { isContinuousLossLastThreeYears: on, isMaxShareholder: true, companySize: "large" }),
    ).finalPerShareForReporting;
  expect(final(false)).toBe(96_000);
  expect(final(true)).toBe(80_000);
});
