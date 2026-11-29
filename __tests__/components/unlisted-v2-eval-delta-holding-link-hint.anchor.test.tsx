/**
 * @vitest-environment jsdom
 *
 * U-13 후속 anchor ⑤ — 「연결할 보유주식」 입력 순서 안내(보유주식 0건).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」 후속(보유주식 연결 · 입력 순서)
 * - 섹션 순서는 계산 순서대로 둔다: 평가차액(5)·순자산가액(6) → 다른 비상장법인 주식 보유(7).
 *   상호출자 연립식이 5·6으로 만든 주입 전 순자산을 입력으로 쓴다(unlisted-orchestrator STEP 6).
 * - 보유주식 0건이면 선택 칸이 없으므로(Q-3) 5번 자산 블록에 «아래 섹션에 먼저 입력» 안내 + 이동 버튼을 둔다.
 *   이동 버튼은 그 섹션으로 스크롤하고 첫 버튼(「+ 다른 비상장법인 주식 보유 추가」)에 초점을 옮긴다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { beforeEach } from "vitest";
import { vi } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/ValuationDeltaTable";
import { toDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

const scrollIntoView = vi.fn();
beforeEach(() => {
  scrollIntoView.mockClear();
  // jsdom에는 scrollIntoView가 없다
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(cleanup);

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const C_HOLDING: OtherUnlistedHolding = {
  rowId: "c", issuerCorpName: "C법인", holdingShares: 5_000, totalShares: 100_000, bookValue: 50_000_000,
};
const ASSET: EvaluationDeltaRow = {
  rowId: "r1", category: "asset", accountName: "토지", evaluationAmount: 600_000_000, bookAmount: 100_000_000,
};

function makeInput(holdings: OtherUnlistedHolding[] | undefined, rows: EvaluationDeltaRow[]): UnlistedStockValuationInput {
  return {
    corpName: "A법인",
    businessStartDate: toDate("2000-01-01", "businessStartDate"),
    evaluationDate: toDate("2024-01-20", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000, evaluationDeltaRows: rows,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
    otherUnlistedHoldings: holdings,
  };
}

const ADD_HOLDING_LABEL = "+ 다른 비상장법인 주식 보유 추가";
const isBefore = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe("보유주식 0건 — 5번 표의 입력 순서 안내 + 이동", () => {
  it("행 모드·보유주식 0건이면 안내와 이동 버튼이 보이고, 안내는 보유주식 섹션보다 위(계산 순서 5·6 → 7 유지)", () => {
    render(<UnlistedStockV2Card input={makeInput(undefined, [ASSET])} onChange={() => {}} />);
    const hint = screen.getByTestId("valuation-delta-holding-link-hint");
    expect(hint.textContent).toContain("아래 「다른 비상장법인 주식 보유」에 먼저");
    expect(hint.textContent).toContain("「연결할 보유주식」을 고를 수 있고");
    const jump = screen.getByTestId("valuation-delta-holding-link-jump");
    expect(jump.textContent).toBe("「다른 비상장법인 주식 보유」로 이동");
    // 순서: 평가차액 표(5) → 순자산가액(6) → 보유주식(7)
    const deltaTitle = screen.getByText("평가차액 (별지 3쪽 — 자산·부채 계정과목별)");
    const holdingTitle = screen.getByText("다른 비상장법인 주식 보유 (§54③ · 상호출자 평가준칙 §60②)");
    expect(isBefore(deltaTitle, holdingTitle)).toBe(true);
    expect(isBefore(hint, holdingTitle)).toBe(true);
  });

  it("이동 버튼 → 보유주식 섹션(그 섹션을 감싼 id 요소)으로 스크롤 + 「보유 추가」 버튼에 초점", () => {
    render(<UnlistedStockV2Card input={makeInput(undefined, [ASSET])} onChange={() => {}} />);
    const focusSpy = vi.spyOn(HTMLElement.prototype, "focus");
    fireEvent.click(screen.getByTestId("valuation-delta-holding-link-jump"));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(target.id).not.toBe("");
    // 고정 헤더에 제목이 가리지 않게 스크롤 여백, 초점 이동이 스크롤을 다시 일으키지 않게 preventScroll
    // (jsdom에는 레이아웃이 없어 클래스·인자로 단언)
    expect(target.className).toContain("scroll-mt-");
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    focusSpy.mockRestore();
    expect(target.textContent).toContain("다른 비상장법인 주식 보유 (§54③ · 상호출자 평가준칙 §60②)");
    // 평가차액 표 자체가 아니다
    expect(target.textContent).not.toContain("평가차액 (별지 3쪽");
    const addButton = screen.getByRole("button", { name: ADD_HOLDING_LABEL });
    expect(target.contains(addButton)).toBe(true);
    expect(document.activeElement).toBe(addButton);
  });

  it("카드 두 장이면 각 이동 버튼이 «자기 카드»의 보유주식 섹션으로 간다(id 겹침 없음)", () => {
    render(
      <>
        <UnlistedStockV2Card input={makeInput(undefined, [ASSET])} onChange={() => {}} />
        <UnlistedStockV2Card input={makeInput(undefined, [ASSET])} onChange={() => {}} />
      </>,
    );
    const jumps = screen.getAllByTestId("valuation-delta-holding-link-jump");
    expect(jumps).toHaveLength(2);
    fireEvent.click(jumps[1]);
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    const addButtons = screen.getAllByRole("button", { name: ADD_HOLDING_LABEL });
    expect(target.contains(addButtons[1])).toBe(true);
    expect(target.contains(addButtons[0])).toBe(false);
  });

  it("보유주식이 1건 이상이면 안내 없음 — 대신 자산 행에 선택 칸", () => {
    render(<UnlistedStockV2Card input={makeInput([C_HOLDING], [ASSET])} onChange={() => {}} />);
    expect(screen.queryByTestId("valuation-delta-holding-link-hint")).toBeNull();
    expect(screen.queryByTestId("valuation-delta-holding-link-jump")).toBeNull();
    expect(screen.getAllByTestId("valuation-delta-linked-holding")).toHaveLength(1);
  });

  it("총액 모드(행 없음)에서는 안내 없음 — 연결은 행 단위 입력에서만", () => {
    render(<UnlistedStockV2Card input={makeInput(undefined, [])} onChange={() => {}} />);
    expect(screen.queryByTestId("valuation-delta-holding-link-hint")).toBeNull();
  });

  it("표 단독(이동 대상 id 없음)이면 안내만 — 이동 버튼 없음", () => {
    render(
      <ValuationDeltaTable
        evaluationDeltaRows={[ASSET]}
        fallbackAssetValuationDelta={0}
        onRowsChange={() => {}}
        onDiscardToTotal={() => {}}
      />,
    );
    expect(screen.getByTestId("valuation-delta-holding-link-hint")).toBeTruthy();
    expect(screen.queryByTestId("valuation-delta-holding-link-jump")).toBeNull();
  });
});
