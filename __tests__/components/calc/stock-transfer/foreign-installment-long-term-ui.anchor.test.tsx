/**
 * @vitest-environment jsdom
 *
 * 국외주식 분할 수령 화면 — 장기할부 판정 표시 (사용자 결정 Q-3 · ⑤⑦)
 *
 * U-1 장기할부조건 해당: 판정 카드 «해당» · 행별 기준환율 열 숨김 · 양도일 기준환율 칸 표시 · 합계 미리보기(150,000 × 1,350)
 * U-2 아님(최종 + 11개월): 판정 카드 «아님» · 행별 환율 열 표시 · 양도일 기준환율 칸 없음
 * U-3 계약금 회차 라디오 — 고르면 그 행만 isDownPayment · «계약금 없음»이면 전부 false
 * U-4 행을 지워도 다른 행의 계약금 표시가 밀리지 않는다(공용 leaf가 행 객체를 보존)
 * U-5 결과 카드: 장기할부 판정 근거 · «수령액 합계 × 양도일 기준환율» · 계약금 표기 / 판정 echo 없는 옛 이력은 «판정 전 저장된 계산»
 */
import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import {
  InstallmentReceiptsMatrix,
  type InstallmentReceiptRow,
} from "@/components/calc/stock-transfer/InstallmentReceiptsMatrix";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { ForeignStockInput, ForeignStockResult } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { FOREIGN_BASE } from "../../../tax-engine/stock-transfer/foreign-carryover-97-2-fixtures";

afterEach(cleanup);

const r = (receiptDate: string, amountForeign: string, exchangeRate = "", isDownPayment = false): InstallmentReceiptRow => ({
  receiptDate,
  amountForeign,
  exchangeRate,
  isDownPayment,
});

function mount(rows: InstallmentReceiptRow[], transferExchangeRate = "1350") {
  const onChange = vi.fn();
  const view = render(
    <InstallmentReceiptsMatrix
      rows={rows}
      currencyCode="USD"
      transferDate="2025-09-30"
      transferExchangeRate={transferExchangeRate}
      onChange={onChange}
      onTransferExchangeRateChange={() => {}}
    />,
  );
  return { onChange, text: () => view.container.textContent ?? "" };
}

const LONG = [r("2025-09-30", "50000"), r("2026-06-30", "50000"), r("2026-12-30", "50000")];

describe("분할 수령 화면 — 장기할부 판정", () => {
  it("U-1 장기할부조건 해당 — 행별 환율 열 숨김 · 양도일 기준환율 칸 · 합계 미리보기", () => {
    const { text } = mount(LONG);
    expect(text()).toContain("장기할부조건 해당 — 양도일 기준환율 1회 적용");
    expect(text()).toContain("계약금 제외 분할 3회");
    expect(text()).toContain("2026-09-30");
    expect(text()).not.toContain("기준환율 (KRW/USD)");
    expect(screen.getByText("양도일 기준환율")).toBeTruthy();
    expect(text()).toContain("150,000 × 1,350 = 202,500,000");
  });

  it("U-2 아님 — 행별 환율 열 표시 · 양도일 기준환율 칸 없음", () => {
    const { text } = mount([r("2025-09-30", "50000", "1350"), r("2026-08-30", "50000", "1300")]);
    expect(text()).toContain("장기할부조건 아님 — 수령일별 기준환율 적용");
    expect(text()).toContain("기준환율 (KRW/USD)");
    expect(screen.queryByText("양도일 기준환율")).toBeNull();
  });

  it("U-3 계약금 회차 라디오 — 고른 행만 true · «계약금 없음»은 전부 false", () => {
    const { onChange } = mount(LONG);
    fireEvent.click(screen.getByRole("radio", { name: /^1번째/ }));
    expect(onChange.mock.calls.at(-1)?.[0].map((x: InstallmentReceiptRow) => x.isDownPayment)).toEqual([true, false, false]);
    cleanup();
    const m2 = mount([r("2025-09-30", "50000", "", true), LONG[1], LONG[2]]);
    fireEvent.click(screen.getByRole("radio", { name: "계약금 없음" }));
    expect(m2.onChange.mock.calls.at(-1)?.[0].map((x: InstallmentReceiptRow) => x.isDownPayment)).toEqual([false, false, false]);
  });

  it("U-4 행 삭제 — 남은 행의 계약금 표시가 밀리지 않는다", () => {
    const { onChange } = mount([r("2025-09-01", "10000", "", false), r("2025-09-30", "40000", "", true), LONG[2]]);
    fireEvent.click(screen.getByRole("button", { name: "1번째 수령 삭제" }));
    const next = onChange.mock.calls.at(-1)?.[0] as InstallmentReceiptRow[];
    expect(next.map((x) => [x.receiptDate, x.isDownPayment])).toEqual([
      ["2025-09-30", true],
      ["2026-12-30", false],
    ]);
  });
});

const run = (i: ForeignStockInput) => calculateStockTransferTax(i) as ForeignStockResult;
const cardText = (res: ForeignStockResult) =>
  render(<ForeignStockResultCard result={res} stockName="Example Corp" />).container.textContent ?? "";
const INST: Partial<ForeignStockInput> = {
  transferDate: new Date("2025-09-30T00:00:00.000Z"),
  transferExchangeRate: 1_350,
  transferReceiptMode: "installments",
};

describe("U-5 결과 카드", () => {
  it("장기할부 — 판정 근거 · 합계 × 양도일 환율 · 계약금 표기", () => {
    const t = cardText(
      run({
        ...FOREIGN_BASE,
        ...INST,
        transferInstallmentReceipts: [
          { receiptDate: new Date("2025-09-01T00:00:00.000Z"), amountForeign: 10_000, isDownPayment: true },
          { receiptDate: new Date("2026-03-30T00:00:00.000Z"), amountForeign: 70_000 },
          { receiptDate: new Date("2026-12-30T00:00:00.000Z"), amountForeign: 70_000 },
        ],
      }),
    );
    expect(t).toContain("장기할부조건 해당 (소득세법 시행규칙 §78③)");
    expect(t).toContain("계약금 제외 2회 · 최종 지급기일 2026-12-30");
    expect(t).toContain("1차 수령 (2025-09-01) · 계약금");
    expect(t).toContain("150,000 × 1,350 = 202,500,000");
  });

  it("판정 echo 없는 옛 이력 — «장기할부 판정 전 저장된 계산»", () => {
    const res = run({
      ...FOREIGN_BASE,
      ...INST,
      transferInstallmentReceipts: [
        { receiptDate: new Date("2025-03-31T00:00:00.000Z"), amountForeign: 100_000, exchangeRate: 1_300 },
        { receiptDate: new Date("2025-09-30T00:00:00.000Z"), amountForeign: 100_000, exchangeRate: 1_350 },
      ],
    });
    const legacy: ForeignStockResult = {
      ...res,
      transferReceiptDetail: { ...res.transferReceiptDetail!, longTermInstallment: undefined },
    };
    const t = cardText(legacy);
    expect(t).toContain("장기할부 판정 전 저장된 계산");
    expect(t).toContain("100,000 × 1,300 = 130,000,000");
  });
});
