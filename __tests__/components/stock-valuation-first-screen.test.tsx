/**
 * 주식 평가 도구 첫 화면(2026-12-18 사용자 요청)
 * FS-1 첫 화면 = 「추가할 주식 종류 선택」이 열린 상태(「주식·지분 추가」 클릭 불필요)
 * FS-2 「PDF로 비상장주식 추가」 = 그 패널의 「비상장주식」 옆 카드(개발 게이트일 때만)
 * FS-3 평가기준일은 첫 화면 한 칸 — PDF 창·정식평가 편집 창에서 다시 묻지 않고, 정식평가는 그 날로 평가한다
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/use-auto-save-calculation")>()),
  useAutoSaveCalculation: () => ({ savedId: null }),
}));

import { StockValuationTool } from "@/components/calc/tools/StockValuationTool";
import { useStockValuationStore } from "@/lib/stores/calc-stock-valuation-store";
import { applyToolValuationDate, buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const formalItem = (): EstateItem => ({
  id: "fs-v2",
  category: "unlisted_stock",
  name: "갑 주식회사",
  unlistedValuationMode: "formal",
  unlistedStockValuationV2: { ...createDefaultUnlistedStockV2(), evaluationDate: new Date(Date.UTC(2020, 0, 1)) },
});

beforeEach(() => {
  useStockValuationStore.getState().setFormData({ valuationDate: "2025-03-20", stockItems: [] });
});
afterEach(cleanup);

describe("FS-1 첫 화면 = 주식 종류 선택", () => {
  it("클릭 없이 상장·비상장 카드가 보이고 「주식·지분 추가」 버튼은 없다 · 카드를 누르면 편집 창", () => {
    render(<StockValuationTool />);
    expect(screen.getByText("추가할 주식 종류 선택")).toBeTruthy();
    expect(screen.queryByTestId("stock-add-bottom")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /비상장주식/ }));
    expect(screen.getByTestId("stock-edit-dialog")).toBeTruthy();
    expect(useStockValuationStore.getState().formData.stockItems.map((i) => i.category)).toEqual(["unlisted_stock"]);
  });
  it("「취소」로 닫으면 「주식·지분 추가」로 다시 연다", () => {
    render(<StockValuationTool />);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByText("추가할 주식 종류 선택")).toBeNull();
    fireEvent.click(screen.getByTestId("stock-add-bottom"));
    expect(screen.getByText("추가할 주식 종류 선택")).toBeTruthy();
  });
});

describe("FS-2 PDF 카드 위치", () => {
  it("게이트가 열리면 「비상장주식」 카드와 같은 줄(같은 부모)에 있고, 누르면 패널이 닫히고 PDF 창이 열린다", () => {
    render(<StockValuationTool pdfImportEnabled />);
    const pdfCard = screen.getByTestId("unlisted-pdf-import-open");
    const unlistedCard = screen.getByRole("button", { name: /^📋\s*비상장주식/ });
    expect(pdfCard.parentElement).toBe(unlistedCard.parentElement);
    expect(pdfCard.previousElementSibling).toBe(unlistedCard);
    fireEvent.click(pdfCard);
    expect(screen.getByTestId("unlisted-pdf-import-dialog")).toBeTruthy();
    expect(screen.queryByText("추가할 주식 종류 선택")).toBeNull();
  });
  it("게이트가 닫히면 카드가 없다", () => {
    render(<StockValuationTool />);
    expect(screen.queryByTestId("unlisted-pdf-import-open")).toBeNull();
  });
});

describe("FS-3 평가기준일 = 첫 화면 한 칸", () => {
  it("PDF 창에는 날짜 입력이 없고 첫 화면 날짜를 보여 준다 · 비어 있으면 먼저 입력하라고 막는다", () => {
    render(<StockValuationTool pdfImportEnabled />);
    fireEvent.click(screen.getByTestId("unlisted-pdf-import-open"));
    const dialog = screen.getByTestId("unlisted-pdf-import-dialog");
    expect(within(dialog).getByTestId("unlisted-pdf-evaluation-date").textContent).toContain("2025.03.20");
    expect(within(dialog).queryByText("평가기준일", { exact: true, selector: "label span" })).toBeNull();
    cleanup();
    useStockValuationStore.getState().setFormData({ valuationDate: "", stockItems: [] });
    render(<StockValuationTool pdfImportEnabled />);
    fireEvent.click(screen.getByTestId("unlisted-pdf-import-open"));
    expect(screen.getByTestId("unlisted-pdf-evaluation-date-missing")).toBeTruthy();
  });
  it("정식평가 편집 창에 평가기준일 칸이 없고, 종목은 첫 화면 날짜로 맞춰진다", () => {
    useStockValuationStore.getState().setFormData({ valuationDate: "2025-03-20", stockItems: [formalItem()] });
    render(<StockValuationTool />);
    fireEvent.click(screen.getAllByTestId("stock-card")[0]);
    const dialog = screen.getByTestId("stock-edit-dialog");
    expect(within(dialog).queryByText("평가기준일", { exact: true, selector: "label span" })).toBeNull();
    const [out] = applyToolValuationDate([formalItem()], "2025-03-20");
    expect(out.unlistedStockValuationV2?.evaluationDate.toISOString().slice(0, 10)).toBe("2025-03-20");
  });
  it("첫 화면 날짜가 비면 정식평가 종목은 숨은 날짜로 계산하지 않고 막는다 · 간편·상장은 종전 그대로", () => {
    expect(applyToolValuationDate([formalItem()], "")[0].unlistedStockValuationV2?.evaluationDate.toISOString().slice(0, 10)).toBe("2020-01-01");
    const r = buildStockValuationResult([formalItem()], "");
    expect(r.errors.map((e) => e.message)).toEqual(["「갑 주식회사」: 평가기준일을 입력하세요."]);
    expect(r.items).toEqual([]);
  });
});
