/**
 * @vitest-environment jsdom
 *
 * U-11 anchor — 평가차액 행 모드 OFF 「삭제하고 총액 모드로」가 계산된 평가차액을 총액 칸으로 실제 이월한다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-11」
 *
 * 종전: ValuationDeltaTable.discardRows()가 onFallbackChange(평가차액)와 onRowsChange([])를 연달아 불렀고,
 * 부모 UnlistedStockV2Card의 두 콜백은 같은 렌더의 `input`을 각자 펼쳐 썼다 → 두 번째 쓰기(행 []·옛 총액 0)가
 * 첫 번째(이월값)를 덮어 assetValuationDelta 0 · 총평가액 800,000,000.
 * 기존 anchor(ig-ui-g7 B-8)는 두 콜백을 독립 vi.fn으로 mock해 이 통합 결함을 못 잡았다 →
 * 여기서는 useState 하네스(onChange = setState)로 «실제 상태»까지 단언한다.
 *
 * 시나리오: 자산 5억·10,000주(전부 보유)·3년 소득 각 1억(순손익가치 100,000원/주)
 *   행 = 토지 장부 1억·평가 5억, 차입금 장부 5천만·평가 8천만 → 평가차액 370,000,000
 *   기대: assetValuationDelta 370,000,000 · 행 비움 · 총평가액 948,000,000 (종전 0 · 800,000,000)
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { useState } from "react";
import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { toDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const ROWS = [
  { rowId: "a1", category: "asset" as const, accountName: "토지", bookAmount: 100_000_000, evaluationAmount: 500_000_000 },
  { rowId: "l1", category: "liability" as const, accountName: "차입금", bookAmount: 50_000_000, evaluationAmount: 80_000_000 },
];

function makeInput(raw: Partial<UnlistedStockValuationInput["netAssetValueRaw"]>): UnlistedStockValuationInput {
  return {
    corpName: "㈜비상장",
    businessStartDate: toDate("2000-01-01", "businessStartDate"),
    evaluationDate: toDate("2025-12-01", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 10_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2024", fiscalYearEndDate: toDate("2024-12-31", "fiscalYearEndDate"), taxableIncome: 100_000_000 },
      { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 100_000_000 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 100_000_000 },
    ],
    capitalChanges: [],
    netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 500_000_000, ...raw },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
  };
}

const rowModeSwitch = () => {
  const sw = screen
    .getAllByRole("switch")
    .find((el) => el.getAttribute("aria-label") === "행 단위 입력 모드");
  if (!sw) throw new Error("행 단위 입력 모드 스위치 없음");
  return sw;
};

function discardViaDialog() {
  fireEvent.click(rowModeSwitch());
  fireEvent.click(screen.getByText("삭제하고 총액 모드로"));
}

describe("U-11 — UnlistedStockV2Card 실제 상태(useState 하네스)", () => {
  function Harness({ initial, onState }: { initial: UnlistedStockValuationInput; onState: (v: UnlistedStockValuationInput) => void }) {
    const [v, setV] = useState(initial);
    onState(v);
    return <UnlistedStockV2Card input={v} onChange={setV} />;
  }

  it("전제: 행 입력 상태의 총평가액 948,000,000 · 행 없는 총액 0이면 800,000,000", () => {
    expect(evaluateUnlistedStockV2(makeInput({ evaluationDeltaRows: ROWS })).totalValuation).toBe(948_000_000);
    expect(evaluateUnlistedStockV2(makeInput({})).totalValuation).toBe(800_000_000);
  });

  it("🔴 확인 → assetValuationDelta 370,000,000 · 행 비움 · 총평가액 948,000,000 (종전 0 · 800,000,000)", () => {
    let state = makeInput({ evaluationDeltaRows: ROWS });
    render(<Harness initial={state} onState={(v) => (state = v)} />);
    fireEvent.click(rowModeSwitch());
    // 확인 Dialog가 이월 금액을 보여 준다(바뀔 총액을 사용자가 확인할 수 있게)
    expect(screen.getByText(/총액 칸이 370,000,000원으로 바뀝니다/)).toBeTruthy();
    fireEvent.click(screen.getByText("삭제하고 총액 모드로"));
    expect(state.netAssetValueRaw.evaluationDeltaRows).toBeUndefined();
    expect(state.netAssetValueRaw.assetValuationDelta).toBe(370_000_000);
    expect(evaluateUnlistedStockV2(state).totalValuation).toBe(948_000_000);
    // 화면도 총액 모드로 돌아가 이월값을 보여 준다
    expect(rowModeSwitch().getAttribute("aria-checked")).toBe("false");
    const totalField = screen.getByPlaceholderText("평가차액 (자산 − 부채)") as HTMLInputElement;
    expect(totalField.value.replace(/,/g, "")).toBe("370000000");
  });

  it("대조군: ON이 만든 빈 행만 있으면 확인 없이 끄고, 행 모드 전 총액(30,000,000)을 그대로 둔다", () => {
    let state = makeInput({
      assetValuationDelta: 30_000_000,
      evaluationDeltaRows: [
        { rowId: "a1", category: "asset", accountName: "", bookAmount: 0, evaluationAmount: 0 },
        { rowId: "l1", category: "liability", accountName: "", bookAmount: 0, evaluationAmount: 0 },
      ],
    });
    render(<Harness initial={state} onState={(v) => (state = v)} />);
    fireEvent.click(rowModeSwitch());
    expect(screen.queryByText("행 단위 입력을 폐기할까요?")).toBeNull();
    expect(state.netAssetValueRaw.evaluationDeltaRows).toBeUndefined();
    expect(state.netAssetValueRaw.assetValuationDelta).toBe(30_000_000);
  });
});

describe("U-11 — 계정과목만 적은 행(금액 0) 폐기: Dialog가 총액이 0원으로 바뀜을 알린다", () => {
  function Harness({ initial, onState }: { initial: UnlistedStockValuationInput; onState: (v: UnlistedStockValuationInput) => void }) {
    const [v, setV] = useState(initial);
    onState(v);
    return <UnlistedStockV2Card input={v} onChange={setV} />;
  }

  it("행 모드 전 총액 30,000,000 → 「총액 칸이 0원으로 바뀝니다」 → 확인 뒤 0(행 합 그대로 이월)", () => {
    let state = makeInput({
      assetValuationDelta: 30_000_000,
      evaluationDeltaRows: [{ rowId: "a1", category: "asset", accountName: "미수금", bookAmount: 0, evaluationAmount: 0 }],
    });
    render(<Harness initial={state} onState={(v) => (state = v)} />);
    fireEvent.click(rowModeSwitch());
    expect(screen.getByText(/총액 칸이 0원으로 바뀝니다/)).toBeTruthy();
    fireEvent.click(screen.getByText("삭제하고 총액 모드로"));
    expect(state.netAssetValueRaw.assetValuationDelta).toBe(0);
  });
});

describe("U-11 — 상위 StockValuationForm 경로(StockItemEditor → handleUpdate)", () => {
  it("🔴 목록 상태의 V2 assetValuationDelta 370,000,000 · 행 비움 · 총평가액 948,000,000", () => {
    let items: EstateItem[] = [
      {
        id: "us-1",
        category: "unlisted_stock",
        name: "㈜비상장",
        unlistedValuationMode: "formal",
        unlistedStockValuationV2: makeInput({ evaluationDeltaRows: ROWS }),
      },
    ];
    function FormHarness({ initial, onState }: { initial: EstateItem[]; onState: (v: EstateItem[]) => void }) {
      const [v, setV] = useState(initial);
      onState(v);
      return <StockValuationForm items={v} onChange={setV} mode="inheritance" valuationDate="2025-12-01" />;
    }
    render(<FormHarness initial={items} onState={(v) => (items = v)} />);
    fireEvent.click(screen.getByTestId("stock-card"));
    discardViaDialog();
    const v2 = items[0].unlistedStockValuationV2!;
    expect(v2.netAssetValueRaw.evaluationDeltaRows).toBeUndefined();
    expect(v2.netAssetValueRaw.assetValuationDelta).toBe(370_000_000);
    expect(evaluateUnlistedStockV2(v2).totalValuation).toBe(948_000_000);
  });
});
