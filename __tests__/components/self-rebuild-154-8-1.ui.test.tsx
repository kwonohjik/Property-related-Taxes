/** §154⑧1호 — 다른 주택·권리가 없는 세대도 자가 재건축을 입력할 수 있다(토글). */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";

afterEach(cleanup);

describe("자가 재건축 토글", () => {
  it("끄면 날짜 칸이 없고, 켜면 갈래를 self_rebuild로 올린다", () => {
    const onUpdate = vi.fn();
    render(<SellingHouseOriginBlock asset={{}} onUpdate={onUpdate} rebuildOnly />);
    expect(screen.queryByTestId("self-rebuild-demolition-date")).toBeNull();
    fireEvent.click(screen.getByRole("switch"));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sellingHouseRebuildKind: "self_rebuild" }));
  });
  it("켜져 있으면 취득일·멸실일·거주 개월 칸", () => {
    render(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "self_rebuild" }} onUpdate={() => {}} rebuildOnly />);
    expect(screen.getByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
    expect(screen.getByTestId("self-rebuild-demolition-date")).not.toBeNull();
    expect(screen.getByTestId("self-rebuild-prior-residence-months")).not.toBeNull();
  });
});
