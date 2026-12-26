/**
 * @vitest-environment jsdom
 *
 * SR1225-44 (사용자 결정 17) — 명부 편집 창의 세컨드홈 비교 전용 칸. 편집 창은 `secondHomeCompareEnabled`(④와 같은 술어)일 때만 그리고,
 * §155① 경위 질문과 다른 칸(`secondHomeCompareRightOrigin` · `secondHomeCompareRightDate`)에 쓴다. 답을 바꾸면 권리 취득일을 onChange에서 비운다(미러링 없음).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { HouseEntryEditor } from "@/components/calc/transfer/HouseEntryEditor";
import { HouseEntrySecondHomeCompareBlock } from "@/components/calc/transfer/HouseEntrySecondHomeCompareBlock";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const row = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "p", region: "non_capital", regionCode: "5123010100", acquisitionDate: "2026-06-01", officialPrice: "250000000",
    isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false, ...over,
  }) as HouseEntry;

describe("SR1225-44 세컨드홈 비교 전용 칸", () => {
  it("편집 창은 secondHomeCompareEnabled일 때만 그린다 · §155① 경위 질문과 따로다", () => {
    render(<HouseEntryEditor house={row()} onUpdate={vi.fn()} secondHomeCompareEnabled />);
    expect(screen.queryByTestId("house-row-second-home-compare-intro")).not.toBeNull();
    expect(screen.queryByTestId("house-row-origin-intro")).toBeNull();
    cleanup();
    render(<HouseEntryEditor house={row()} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-row-second-home-compare-intro")).toBeNull();
  });

  it("「일반 취득」을 고르면 전용 칸에만 쓰고 권리 취득일을 비운다 — §155① 경위 칸(acquisitionOrigin)은 건드리지 않는다", () => {
    const onUpdate = vi.fn();
    render(<HouseEntrySecondHomeCompareBlock house={row({ secondHomeCompareRightOrigin: "right", secondHomeCompareRightDate: "2024-01-01" })} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByTestId("house-row-second-home-compare-general"));
    expect(onUpdate).toHaveBeenCalledWith({ secondHomeCompareRightOrigin: "general", secondHomeCompareRightDate: undefined });
    expect(Object.keys(onUpdate.mock.calls[0][0])).not.toContain("acquisitionOrigin");
  });

  it("권리 취득일 칸은 「분양권·조합원입주권으로 취득」일 때만 보인다", () => {
    const { rerender } = render(<HouseEntrySecondHomeCompareBlock house={row({ secondHomeCompareRightOrigin: "general" })} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-row-second-home-compare-date")).toBeNull();
    rerender(<HouseEntrySecondHomeCompareBlock house={row({ secondHomeCompareRightOrigin: "right" })} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-row-second-home-compare-date")).not.toBeNull();
  });
});
