/**
 * @vitest-environment jsdom
 *
 * U-13 후속 anchor ⑤ — 평가차액 자산 행 「연결할 보유주식」 선택 + 주입 대상 연결 시 빨간 안내(⑧·⑫와 같은 문구).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」 후속
 * - 선택은 보유주식이 1건 이상일 때만, 자산 행에만. 선택지 = 「연결 안 함」 + 보유주식 전체(주입 대상은 「— 자동 반영 중」).
 * - 삭제된 보유주식 id(남은 연결)는 「연결 안 함」으로 보인다(저장값은 그대로 — useEffect로 지우지 않는다).
 * - 이름 규칙 = otherHoldingDisplayName(미입력이면 보유주식 전체 목록 순번 「발행법인 N」) — 평가차액·순자산 표 안내·결과 카드 공통.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { vi } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { toDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const B_TARGET: OtherUnlistedHolding = {
  rowId: "b", issuerCorpName: "B법인", holdingShares: 50_000, totalShares: 100_000, bookValue: 100_000_000,
  counterparty: {
    netAssetExStock: 2_000_000_000, totalLiabilities: 500_000_000, issuedShares: 100_000,
    netIncomePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false, crossHeldOfTarget: 0,
  },
};
const C_NO_CP: OtherUnlistedHolding = { ...B_TARGET, rowId: "c", issuerCorpName: "C법인", counterparty: undefined };

const ASSET = (linkedHoldingId?: string): EvaluationDeltaRow => ({
  rowId: "r1", category: "asset", accountName: "B법인 주식", evaluationAmount: 600_000_000, bookAmount: 100_000_000,
  ...(linkedHoldingId !== undefined ? { linkedHoldingId } : {}),
});
const LIAB: EvaluationDeltaRow = {
  rowId: "r2", category: "liability", accountName: "차입금", evaluationAmount: 0, bookAmount: 0, linkedHoldingId: "b",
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

const selects = () => screen.queryAllByTestId("valuation-delta-linked-holding") as HTMLSelectElement[];
const optionTexts = (el: HTMLSelectElement) => Array.from(el.options).map((o) => o.textContent);

describe("「연결할 보유주식」 선택 노출", () => {
  it("보유주식 0건이면 선택 없음(Q-3)", () => {
    render(<UnlistedStockV2Card input={makeInput(undefined, [ASSET(), LIAB])} onChange={() => {}} />);
    expect(selects()).toHaveLength(0);
  });

  it("보유주식이 있으면 자산 행에만 — 부채 행 없음 · 선택지 = 연결 안 함 + 전체(대상 꼬리표)", () => {
    render(<UnlistedStockV2Card input={makeInput([B_TARGET, C_NO_CP], [ASSET(), LIAB])} onChange={() => {}} />);
    expect(selects()).toHaveLength(1);
    expect(optionTexts(selects()[0])).toEqual(["연결 안 함", "B법인 — 자동 반영 중", "C법인"]);
    expect(selects()[0].value).toBe("");
    // 부채 행의 연결(직접 API·잔존값)은 뜻이 없어 빨간 안내도 없다
    expect(screen.queryByTestId("valuation-delta-linked-injection-error")).toBeNull();
  });

  it("amber 안내에 «행을 보유주식에 연결하면 막는다» 한 줄", () => {
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [ASSET()])} onChange={() => {}} />);
    expect(screen.getByTestId("valuation-delta-cross-holding-notice").textContent).toContain(
      "행의 「연결할 보유주식」에서 그 주식을 고르면 중복을 알려 주고 계산을 막습니다",
    );
  });
});

describe("선택 → 저장값 · 빨간 안내", () => {
  it("🔑 대상 B를 고르면 onChange에 linkedHoldingId = 'b' · 「연결 안 함」은 undefined", () => {
    const onChange = vi.fn();
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [ASSET()])} onChange={onChange} />);
    fireEvent.change(selects()[0], { target: { value: "b" } });
    const next = onChange.mock.calls.at(-1)![0] as UnlistedStockValuationInput;
    expect(next.netAssetValueRaw.evaluationDeltaRows![0].linkedHoldingId).toBe("b");
    cleanup();
    const onChange2 = vi.fn();
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [ASSET("b")])} onChange={onChange2} />);
    fireEvent.change(selects()[0], { target: { value: "" } });
    const cleared = onChange2.mock.calls.at(-1)![0] as UnlistedStockValuationInput;
    expect(cleared.netAssetValueRaw.evaluationDeltaRows![0].linkedHoldingId).toBeUndefined();
  });

  it("🔑 대상 B에 연결된 행: 빨간 안내 = ⑧ 문구 본문", () => {
    const input = makeInput([B_TARGET], [ASSET("b")]);
    render(<UnlistedStockV2Card input={input} onChange={() => {}} />);
    expect(selects()[0].value).toBe("b");
    const err = screen.getByTestId("valuation-delta-linked-injection-error");
    const fe8 = validateUnlistedStockV2({
      id: "u", category: "unlisted_stock", name: "A법인 주식", unlistedStockValuationV2: input,
    } as unknown as EstateItem);
    expect(fe8).toBe(`비상장주식 "A법인 주식" — ${err.textContent}`);
  });

  it("비대상(상대 미입력)에 연결: 빨간 안내 없음 · 선택값 유지", () => {
    render(<UnlistedStockV2Card input={makeInput([C_NO_CP], [ASSET("c")])} onChange={() => {}} />);
    expect(selects()[0].value).toBe("c");
    expect(screen.queryByTestId("valuation-delta-linked-injection-error")).toBeNull();
  });

  it("삭제된 보유주식 id: 「연결 안 함」으로 보이고 빨간 안내 없음 · 렌더가 저장값을 지우지 않는다", () => {
    const onChange = vi.fn();
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [ASSET("gone")])} onChange={onChange} />);
    expect(selects()[0].value).toBe("");
    expect(screen.queryByTestId("valuation-delta-linked-injection-error")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Q-2 이름 규칙 — 보유주식 전체 목록 순번(선택지·안내·결과 카드 공통)", () => {
  it("이름 없는 비대상 1 + 이름 없는 대상 2 → 대상은 어디서나 「발행법인 2」", () => {
    const holdings = [
      { ...C_NO_CP, issuerCorpName: "" },
      { ...B_TARGET, issuerCorpName: " " },
    ];
    render(<UnlistedStockV2Card input={makeInput(holdings, [ASSET("b")])} onChange={() => {}} />);
    expect(optionTexts(selects()[0])).toEqual(["연결 안 함", "발행법인 1", "발행법인 2 — 자동 반영 중"]);
    expect(screen.getByTestId("valuation-delta-cross-holding-notice").textContent).toContain("「발행법인 2」");
    expect(screen.getByTestId("net-asset-delta-cross-holding-notice").textContent).toContain("「발행법인 2」");
    expect(screen.getByTestId("valuation-delta-linked-injection-error").textContent).toContain("연결한 「발행법인 2」");
    expect(screen.getByText("발행법인 2", { selector: "td" })).toBeTruthy();
  });
});

describe("부채 행이 충돌 자산 행보다 앞 — rose 안내는 자산 행에 붙는다(전체 배열 인덱스)", () => {
  it("[부채, 대상 연결 자산] → 빨간 안내 1건 · 자산 행의 선택과 같은 행 묶음 안", () => {
    const liabFirst: EvaluationDeltaRow = { ...LIAB, linkedHoldingId: undefined };
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [liabFirst, ASSET("b")])} onChange={() => {}} />);
    const errs = screen.getAllByTestId("valuation-delta-linked-injection-error");
    expect(errs).toHaveLength(1);
    expect(errs[0].closest("div.space-y-1")?.querySelector("[data-testid=valuation-delta-linked-holding]")).toBe(
      selects()[0],
    );
  });
});

describe("행 모드 폐기 Dialog — 대상에 연결된 행이 있으면 총액 이월 뒤에도 두 번 더해짐을 알린다", () => {
  const rowModeSwitch = () => {
    const sw = screen.getAllByRole("switch").find((el) => el.getAttribute("aria-label") === "행 단위 입력 모드");
    if (!sw) throw new Error("행 단위 입력 모드 스위치 없음");
    return sw;
  };
  const CONFLICT_TAIL = "총액 모드에서는 계산이 막히지 않아 그 차액이 두 번 더해집니다";

  it("🔑 대상 B 연결 행: Dialog 설명에 충돌 문구 + 이월 경고", () => {
    render(<UnlistedStockV2Card input={makeInput([B_TARGET], [ASSET("b")])} onChange={() => {}} />);
    const body = screen.getByTestId("valuation-delta-linked-injection-error").textContent!;
    fireEvent.click(rowModeSwitch());
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain(body);
    expect(dialog.textContent).toContain(CONFLICT_TAIL);
  });

  it("대조군: 비대상(상대 미입력)에 연결 → Dialog에 경고 없음", () => {
    render(<UnlistedStockV2Card input={makeInput([C_NO_CP], [ASSET("c")])} onChange={() => {}} />);
    fireEvent.click(rowModeSwitch());
    expect(screen.getByRole("dialog").textContent).not.toContain(CONFLICT_TAIL);
  });
});
