/**
 * 과점주주(다목) 분할 양도 — 「누적 양도가 50% 이상이 된 날」 칸 (영 §162①10호)
 * 설계서 docs/02-design/features/stock-review-followup-M.design.md §C-3·§C-4
 */
import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { OtherAssetBlock } from "@/components/calc/stock-transfer/OtherAssetBlock";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { BlockShareholderAggregation } from "@/lib/calc/stock-prior-transfer-lookup";

const AGG: BlockShareholderAggregation = {
  priorTransferPrice: 600_000_000, priorAcquisitionPrice: 300_000_000, priorExpenses: 0, priorShareCount: 30_000,
  priorMajorShareholderTax: 0, aggregationFirstTransferDate: "2026-01-15", alreadyBlockShareholderIds: [], sourceIds: ["r1"],
};
vi.mock("@/components/calc/stock-transfer/BlockShareholderPriorTransferModal", () => ({
  BlockShareholderPriorTransferModal: ({ onConfirm }: { onConfirm: (a: BlockShareholderAggregation) => void }) => (
    <button type="button" onClick={() => onConfirm(AGG)}>모달 확인</button>
  ),
}));

afterEach(cleanup);

function renderBlock(o: Partial<StockTransferFormData> = {}) {
  const onChange = vi.fn();
  const form: StockTransferFormData = {
    ...createInitialStockFormData(),
    marketType: "unlisted", lotsMode: "split", isQualifyingBlockShareholder: true, totalIssuedShares: "100000",
    blockShareholderRealEstateRatio: "60", blockShareholderOwnershipRatio: "60", cumulativeTransferRatio: "55",
    aggregationFirstTransferDate: "2026-01-15",
    transferLots: [
      { id: "t0", transferDate: "2026-01-15", shareCount: "10,000", perShareTransferPrice: "20000" },
      { id: "t1", transferDate: "2026-03-20", shareCount: "15000", perShareTransferPrice: "20000" },
    ],
    ...o,
  };
  const { container } = render(<OtherAssetBlock form={form} onChange={onChange} />);
  return { onChange, container };
}
const FIELD = "block-shareholder-crossing-date";
const NOTE = "block-shareholder-crossing-note";

describe("50% 도달일 칸", () => {
  it("분할 + 다목 — 칸이 보이고 검증 오류가 가리키는 자리에 있다", () => {
    const { container } = renderBlock();
    expect(screen.getByTestId(FIELD)).toBeTruthy();
    expect(container.querySelector('[data-field="blockShareholderCrossingDate"]')).not.toBeNull();
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });
  it("단일 모드 — 칸 대신 양도일 안내", () => {
    renderBlock({ lotsMode: "single", transferDate: "2026-03-20" });
    expect(screen.queryByTestId(FIELD)).toBeNull();
    expect(screen.getByTestId(NOTE).textContent).toContain("양도일에는 누적 양도가 50% 이상이 된 날을 적습니다");
  });
  it("도달 뒤에 처음 팔았으면 확인 필요를 알린다", () => {
    const text = /50%를 넘긴 뒤 판 주식의 양도시기는 확인 필요입니다/;
    renderBlock({ blockShareholderCrossingDate: "2026-01-10" });
    expect(screen.getByText(text)).toBeTruthy();
    cleanup();
    renderBlock({ blockShareholderCrossingDate: "2026-03-20" });
    expect(screen.queryByText(text)).toBeNull();
  });
  it("도달일 기준으로 요건이 안 맞으면 다목을 끄라고 안내한다", () => {
    renderBlock({ blockShareholderCrossingDate: "2026-03-20", aggregationFirstTransferDate: "2023-02-01" });
    expect(screen.getByText(/이 날 기준으로 다목 요건이 성립하지 않습니다/)).toBeTruthy();
  });
});

describe("기신고 불러오기 — 누적 비율", () => {
  it("분할 모드의 당회차 주식수는 매도 건 수량의 합이다 (30,000 + 25,000 = 55%)", () => {
    const { onChange } = renderBlock();
    fireEvent.click(screen.getByText("모달 확인"));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ cumulativeTransferRatio: "55" }));
  });
});
