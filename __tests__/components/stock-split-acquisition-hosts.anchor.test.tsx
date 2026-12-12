/**
 * @vitest-environment jsdom
 *
 * anchor: 분할 취득 카드(소득세법 시행령 §163①5호)의 호스트 배선 — Step1 단건↔분할 이관 · Step2 단가·합계 칸 숨김 · hint 정합
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-5 「추가 점검」
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

afterEach(cleanup);

const SPLIT = {
  splitAcqOn: true,
  splitAcqPreSplitTotalCost: "13000000000",
  splitAcqPreSplitShares: "5000000",
  splitAcqReducedShares: "3000000",
  splitAcqDeliveredShares: "1000000",
  splitAcqDeemedDividendAmount: "1200000000",
  splitAcqCashReceived: "300000000",
} as const;

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "B법인",
    marketType: "unlisted",
    acquisitionCause: "merger_split",
    acquisitionDate: "2002-01-01",
    preMergerAcquisitionDate: "2000-01-01",
    transferDate: "2025-07-01",
    shareCount: "1000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "per_share",
    lotsMode: "single",
    ...o,
  };
}

describe("M Step1 단건 → 분할 이관 · 분할 → 단건 복귀", () => {
  it("M-1 단건 → 분할 — 첫 매수 lot에 분할 취득 7필드가 그대로 복사된다(누락 시 입력 소실)", () => {
    const onChange = vi.fn();
    render(<Step1 form={form({ ...SPLIT })} onChange={onChange} />);
    fireEvent.click(screen.getByText("분할 양도").closest("label") ?? screen.getByText("분할 양도"));
    const patch = onChange.mock.calls.at(-1)?.[0] as Partial<StockTransferFormData>;
    expect(patch.lotsMode).toBe("split");
    const lot = patch.acquisitionLots?.[0];
    expect(lot).toMatchObject(SPLIT);
  });

  it("M-2 분할 → 단건(첫 lot만 남음) — 7필드가 단건 폼으로 돌아온다", () => {
    const onChange = vi.fn();
    const lot = { id: "a", acquisitionDate: "2002-01-01", shareCount: "1000000", perShareAcquisitionPrice: "", acquisitionCause: "merger_split" as const, ...SPLIT };
    // 버릴 데이터가 없으면(매도 lot 없음·매수 lot만 1건이어도 length>0 → 확인 다이얼로그) — 확인 단계를 통과시킨다
    render(<Step1 form={form({ lotsMode: "split", acquisitionLots: [lot], transferLots: [] })} onChange={onChange} />);
    fireEvent.click(screen.getByText("단일 양도").closest("label") ?? screen.getByText("단일 양도"));
    // 다이얼로그 확인
    const confirm = screen.queryByRole("button", { name: /확인|전환|단일/ });
    if (confirm && onChange.mock.calls.length === 0) fireEvent.click(confirm);
    const patch = onChange.mock.calls.at(-1)?.[0] as Partial<StockTransferFormData>;
    expect(patch?.lotsMode).toBe("single");
    expect(patch).toMatchObject(SPLIT);
  });
});

/** 취득 입력 방식 라디오 — 양도 쪽 「입력 방식」과 이름이 같아 name으로 구분한다 */
const acqModeRadio = () => document.querySelector('input[name="acquisitionActualInputMode"]');

function Step2Harness({ initial }: { initial: StockTransferFormData }) {
  const [f, setF] = useState(initial);
  return <Step2 form={f} onChange={(p) => setF((prev) => ({ ...prev, ...p }))} />;
}

describe("H Step2 호스트", () => {
  it("H-1 토글 OFF — 입력 방식·1주당 단가 칸이 그대로 있다(대조군) + 합병·분할 hint 정합", () => {
    render(<Step2Harness initial={form()} />);
    expect(acqModeRadio()).toBeTruthy();
    expect(screen.getByLabelText("1주당 취득가액")).toBeTruthy(); // H-2 부정 단언의 대조 — 라벨이 실제로 존재한다
    expect(screen.getByText(/합병·분할로 취득한 주식의 1주당 취득원가 \(원\) — 소령 §163①4·5호/)).toBeTruthy();
    expect(screen.getByTestId("split-acq-toggle")).toBeTruthy();
  });

  it("H-2 토글 ON — 입력 방식 라디오·1주당 단가·합계 칸이 사라지고 분할 계산 칸이 정본이다", () => {
    render(<Step2Harness initial={form({ ...SPLIT })} />);
    expect(acqModeRadio()).toBeNull();
    expect(screen.queryByLabelText("1주당 취득가액")).toBeNull();
    expect(screen.queryByLabelText("취득가액 합계")).toBeNull();
    expect(screen.getByTestId("split-acq-body")).toBeTruthy();
    expect(screen.getByTestId("split-acq-preview-per-share").textContent).toContain("8,700");
  });

  it("H-3 합계 모드가 남아 있어도 토글 ON이면 합계 칸을 보이지 않는다(엔진도 무시)", () => {
    render(<Step2Harness initial={form({ ...SPLIT, acquisitionActualInputMode: "total", acquisitionTotalPrice: "999" })} />);
    expect(screen.queryByLabelText("취득가액 합계")).toBeNull();
  });

  it("H-4 토글을 끄면 칸이 돌아온다 — 상태 변화는 onChange 한 번(미러링 없음)", () => {
    render(<Step2Harness initial={form({ ...SPLIT })} />);
    fireEvent.click(within(screen.getByTestId("split-acq-toggle")).getByRole("switch"));
    expect(acqModeRadio()).toBeTruthy();
    expect(screen.queryByTestId("split-acq-body")).toBeNull();
  });

  it("H-5 취득원인이 매매면 카드 없음 — 기존 화면 그대로(대조군)", () => {
    render(<Step2Harness initial={form({ acquisitionCause: "purchase" })} />);
    expect(screen.queryByTestId("split-acq-toggle")).toBeNull();
    expect(acqModeRadio()).toBeTruthy();
  });
});
