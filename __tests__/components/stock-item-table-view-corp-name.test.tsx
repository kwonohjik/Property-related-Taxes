/**
 * 주식 목록 표 — 자산명이 빈 정식평가 비상장은 법인명으로 보인다(화면에 자산명 칸이 없다).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { StockItemTableView } from "@/components/calc/inheritance/stock/StockItemTableView";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const formal = (mode: "formal" | "simple") =>
  ({
    id: "u",
    category: "unlisted_stock",
    name: "",
    unlistedValuationMode: mode,
    unlistedStockValuationV2: { corpName: "시험정밀" },
  }) as unknown as EstateItem;

const view = (item: EstateItem) =>
  render(<StockItemTableView items={[item]} selectedItemId={null} onSelect={() => {}} mode="gift" heirsCount={0} ariaLabel="주식·지분 목록" />);

describe("StockItemTableView — 정식평가 비상장 이름", () => {
  afterEach(cleanup);

  it("자산명이 비면 법인명", () => {
    view(formal("formal"));
    expect(screen.getByRole("button", { name: "시험정밀 편집" })).toBeTruthy();
  });

  it("간편평가 모드는 숨은 정식평가 법인명을 쓰지 않는다", () => {
    view(formal("simple"));
    expect(screen.queryByText("시험정밀")).toBeNull();
  });
});
