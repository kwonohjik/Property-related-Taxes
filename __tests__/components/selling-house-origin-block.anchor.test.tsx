/**
 * @vitest-environment jsdom
 *
 * 양도 주택 취득 경위 위젯 (결정 #43 하위 2 가) — 판정·검증 leaf는 `__tests__/calc/selling-house-origin-rebuild-155-1.anchor.test.ts`.
 *
 * | # | 주장 |
 * |---|---|
 * | W-1 | 기본은 「일반 취득」이고 날짜 칸이 없다 |
 * | W-2 | 재건축 갈래를 고르면 같은 칸으로 올라가고 날짜 칸이 열린다 · 「일반 취득」으로 돌리면 날짜를 비운다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";

afterEach(cleanup);

describe("SellingHouseOriginBlock", () => {
  it("W-1 갈래가 없으면 일반 취득이고 날짜 칸이 없다", () => {
    render(<SellingHouseOriginBlock asset={{}} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("selling-house-existing-acquisition-date")).toBeNull();
  });
  it("W-2 재건축을 고르면 갈래가 올라가고 날짜가 비워진다", () => {
    const onUpdate = vi.fn();
    render(<SellingHouseOriginBlock asset={{}} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByTestId("selling-house-origin-self_rebuild"));
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: undefined });
  });
  it("W-2 갈래가 있으면 날짜 칸이 열리고, 일반 취득으로 돌리면 갈래와 날짜를 함께 비운다", () => {
    const onUpdate = vi.fn();
    render(
      <SellingHouseOriginBlock
        asset={{ sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01" }}
        onUpdate={onUpdate}
      />,
    );
    expect(screen.queryByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
    fireEvent.click(screen.getByTestId("selling-house-origin-general"));
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: undefined, sellingHouseExistingAcquisitionDate: undefined });
  });
  // MHS2612-MS-16 — 안내 문구가 화면(판정 메뉴·계산기)·갈래별로 갈린다.
  it("W-3 원조합원 · 판정 메뉴 — 「취득일」에 헐기 전 종전주택 취득일을 넣는 원칙과 한시 유예 보유기간 기산", () => {
    render(<SellingHouseOriginBlock judgmentMenu asset={{ sellingHouseRebuildKind: "original_member_house" }} onUpdate={vi.fn()} />);
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).toContain("헐기 전 종전주택 취득일을 넣는 것이 원칙");
    expect(hint).toContain("다주택 중과 한시 유예 보유기간 기산에 쓰입니다");
  });
  it("W-4 원조합원 · 계산기 — 「재개발/재건축 APT」 유도와 한시 유예 보유기간 기산에만", () => {
    render(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "original_member_house" }} onUpdate={vi.fn()} />);
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).toContain("「재개발/재건축 APT」");
    expect(hint).toContain("한시 유예 보유기간 기산에만 쓰입니다");
    expect(hint).not.toContain("넣는 것이 원칙");
  });
  it("W-5 자가 재건축 — 두 화면 공통, 한시 유예 보유기간은 완공일부터(확인 필요)", () => {
    for (const judgmentMenu of [true, false]) {
      const { unmount } = render(<SellingHouseOriginBlock judgmentMenu={judgmentMenu} asset={{ sellingHouseRebuildKind: "self_rebuild" }} onUpdate={vi.fn()} />);
      expect(screen.getByTestId("selling-house-origin-hint").textContent).toContain("완공일부터 셉니다(확인 필요)");
      unmount();
    }
  });
});
