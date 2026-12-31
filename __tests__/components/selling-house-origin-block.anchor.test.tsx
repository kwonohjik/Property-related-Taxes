/**
 * @vitest-environment jsdom
 *
 * 양도 주택 취득 경위 위젯 (결정 #43 하위 2 가) — 판정·검증 leaf는 `__tests__/calc/selling-house-origin-rebuild-155-1.anchor.test.ts`.
 *
 * | # | 주장 |
 * |---|---|
 * | W-1 | 기본은 「일반 취득」이고 날짜 칸이 없다 |
 * | W-2 | 재건축 갈래를 고르면 같은 칸으로 올라가고 날짜 칸이 열린다 · 「일반 취득」으로 돌리면 날짜를 비운다 |
 * | W-6 | 선택지 값 — 계산기·다주택 중과 메뉴는 3갈래 + 일반, 1주택 판정 메뉴(`hideSurchargeInputs`)는 상가 출자 갈래를 열지 않는다 |
 * | W-8 | 세 번째 선택지는 집행기준 본문대로 「상가」만 말하고(토지 등으로 넓히지 않는다), 토지·재개발이면 「일반 취득」을 고르라고 안내한다 |
 * | W-7 | 상가·토지 출자 갈래 — 헐기 전 주택 취득일 칸 없이 인가일(선택) 칸만 열리고 갈래를 바꾸면 두 날짜를 함께 비운다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";
import { radioValues } from "./_helpers/radio-values";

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
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: undefined, sellingHouseApprovalDate: undefined });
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
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: undefined, sellingHouseExistingAcquisitionDate: undefined, sellingHouseApprovalDate: undefined });
  });
  // MHS2612-MS-16 — 안내 문구가 화면(판정 메뉴·계산기)·갈래별로 갈린다.
  it("W-3 원조합원 · 판정 메뉴 — 「취득일」에 헐기 전 종전주택 취득일을 넣는 원칙과 한시 유예 보유기간 기산", () => {
    render(<SellingHouseOriginBlock judgmentMenu asset={{ sellingHouseRebuildKind: "original_member_house" }} onUpdate={vi.fn()} />);
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).toContain("헐기 전 종전주택 취득일을 넣는 것이 원칙");
    expect(hint).toContain("다주택 중과 한시 유예 보유기간 기산에 쓰입니다");
  });
  it("W-4 원조합원 · 계산기 — 「재개발/재건축 APT」 유도 · 한시 유예 보유기간 기산 · 위기 취득 특례 판정", () => {
    render(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "original_member_house" }} onUpdate={vi.fn()} />);
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).toContain("「재개발/재건축 APT」");
    // 브라우저 확인(F2) — 원조합원 행은 이 날짜(종전주택 취득일)로 위기 취득 특례를 판정한다(sr1225-f2-self-rebuild-crisis 대조 시료: 종전 2004 · 완공 2011 → 중과)
    expect(hint).toContain("다주택 중과 한시 유예 보유기간 기산과 위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정에 쓰입니다");
    expect(hint).not.toContain("기산에만");
    expect(hint).not.toContain("넣는 것이 원칙");
  });
  it("W-5 자가 재건축 — 두 화면 공통, 한시 유예 보유기간은 완공일부터(확인 필요)", () => {
    for (const judgmentMenu of [true, false]) {
      const { unmount } = render(<SellingHouseOriginBlock judgmentMenu={judgmentMenu} asset={{ sellingHouseRebuildKind: "self_rebuild" }} onUpdate={vi.fn()} />);
      expect(screen.getByTestId("selling-house-origin-hint").textContent).toContain("완공일부터 셉니다(확인 필요)");
      unmount();
    }
  });
  it.each(["self_rebuild", "original_member_house"] as const)("W-9 1주택 판정 메뉴 · %s — 중과 · 위기 취득 쓰임새를 말하지 않고, 권리가 있으면 두 특례를 말한다", (kind) => {
    render(<SellingHouseOriginBlock judgmentMenu hideSurchargeInputs noHouseRows hasRights asset={{ sellingHouseRebuildKind: kind }} onUpdate={vi.fn()} />);
    const text = screen.getByTestId("selling-house-origin-intro").parentElement?.textContent ?? "";
    expect(text).not.toContain("위기 취득");
    expect(text).not.toContain("중과");
    expect(screen.getByTestId("selling-house-origin-hint").textContent).toContain("종전주택 취득일에도 이 날짜를 씁니다");
  });
  it("W-6 선택지 값 — 계산기는 상가 출자 갈래를 열고 1주택 판정 메뉴는 연다고 하지 않는다", () => {
    const { container, unmount } = render(<SellingHouseOriginBlock asset={{}} onUpdate={vi.fn()} />);
    expect(radioValues(container, "sellingHouseRebuildKind")).toEqual(["general", "self_rebuild", "original_member_house", "original_member_non_house"]);
    unmount();
    const menu = render(<SellingHouseOriginBlock judgmentMenu hideSurchargeInputs asset={{}} onUpdate={vi.fn()} />);
    expect(radioValues(menu.container, "sellingHouseRebuildKind")).toEqual(["general", "self_rebuild", "original_member_house"]);
    menu.unmount();
    // 1주택 메뉴에서도 이미 고른 갈래(다른 메뉴에서 넘어온 값)는 보이게 둔다 — 고른 값이 사라지면 지울 수 없다
    const kept = render(<SellingHouseOriginBlock judgmentMenu hideSurchargeInputs asset={{ sellingHouseRebuildKind: "original_member_non_house" }} onUpdate={vi.fn()} />);
    expect(radioValues(kept.container, "sellingHouseRebuildKind")).toContain("original_member_non_house");
  });
  it("W-7 상가·토지 출자 — 인가일 칸만 열린다 · 고르면 두 날짜를 비우고 · 인가일 입력은 갈래를 유지한다", () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<SellingHouseOriginBlock asset={{}} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByTestId("selling-house-origin-original_member_non_house"));
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseExistingAcquisitionDate: undefined, sellingHouseApprovalDate: undefined });
    rerender(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "original_member_non_house" }} onUpdate={onUpdate} />);
    expect(screen.queryByTestId("selling-house-existing-acquisition-date")).toBeNull();
    expect(screen.queryByTestId("selling-house-approval-date")).not.toBeNull();
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).toContain("집행기준 104-0-9");
    expect(hint).toContain("모르면 비워 두세요");
  });
  it("W-8 상가 출자 선택지 — 「상가」만 말하고, 토지 출자·재개발이면 일반 취득을 안내한다", () => {
    const { container } = render(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "original_member_non_house" }} onUpdate={vi.fn()} />);
    expect(screen.getByText("원조합원 — 상가를 출자해 재건축된 주택")).toBeTruthy();
    expect(container.textContent).not.toContain("상가·토지 등");
    const hint = screen.getByTestId("selling-house-origin-hint").textContent ?? "";
    expect(hint).not.toContain("상가·토지 등");
    expect(hint).toContain("재개발사업");
    expect(hint).toContain("일반 취득");
  });
});
