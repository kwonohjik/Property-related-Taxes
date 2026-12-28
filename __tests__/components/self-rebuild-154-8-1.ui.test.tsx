/** §154⑧1호 — 다른 주택·권리가 없는 세대도 자가 재건축을 입력할 수 있다(토글). */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, renderHook, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";
import { useAcquisitionRegulatedContext } from "@/app/calc/transfer-tax/steps/step4-sections/useAcquisitionRegulatedContext";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

describe("자가 재건축 토글", () => {
  it("끄면 날짜 칸이 없고, 켜면 갈래를 self_rebuild로 올린다", () => {
    const onUpdate = vi.fn();
    render(<SellingHouseOriginBlock asset={{}} onUpdate={onUpdate} rebuildOnly />);
    expect(screen.queryByTestId("self-rebuild-demolition-date")).toBeNull();
    fireEvent.click(within(screen.getByTestId("self-rebuild-toggle")).getByRole("switch"));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sellingHouseRebuildKind: "self_rebuild" }));
  });
  it("원조합원 토글 — 갈래를 올리고, 켜면 취득일·거주 개월 칸만(멸실일 없음)", () => {
    const onUpdate = vi.fn();
    const view = render(<SellingHouseOriginBlock asset={{}} onUpdate={onUpdate} rebuildOnly />);
    fireEvent.click(within(screen.getByTestId("original-member-rebuild-toggle")).getByRole("switch"));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sellingHouseRebuildKind: "original_member_house" }));
    view.rerender(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "original_member_house" }} onUpdate={onUpdate} rebuildOnly />);
    expect(screen.getByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
    expect(screen.getByTestId("self-rebuild-prior-residence-months")).not.toBeNull();
    expect(screen.queryByTestId("self-rebuild-demolition-date")).toBeNull();
  });
  it("켜져 있으면 취득일·멸실일·거주 개월 칸", () => {
    render(<SellingHouseOriginBlock asset={{ sellingHouseRebuildKind: "self_rebuild" }} onUpdate={() => {}} rebuildOnly />);
    expect(screen.getByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
    expect(screen.getByTestId("self-rebuild-demolition-date")).not.toBeNull();
    expect(screen.getByTestId("self-rebuild-prior-residence-months")).not.toBeNull();
  });
  it("원조합원 「취득일」 = 헐기 전 날짜 — 거주 개월 칸 대신 안내, 남은 값이 있으면 지울 수 있게 보인다", () => {
    const asset = {
      sellingHouseRebuildKind: "original_member_house" as const,
      sellingHouseExistingAcquisitionDate: "2018-01-01",
      acquisitionDate: "2018-01-01",
    };
    const view = render(<SellingHouseOriginBlock asset={asset} onUpdate={() => {}} rebuildOnly />);
    expect(screen.queryByTestId("self-rebuild-prior-residence-months")).toBeNull();
    expect(screen.getByTestId("self-rebuild-residence-merged-hint")).not.toBeNull();
    view.rerender(<SellingHouseOriginBlock asset={{ ...asset, selfRebuildPriorResidenceMonths: "12" }} onUpdate={() => {}} rebuildOnly />);
    expect(screen.getByTestId("self-rebuild-prior-residence-months")).not.toBeNull();
  });
});

describe("Step4 「취득 당시」 기준일 라벨 — 헐기 전 주택 취득일", () => {
  const context = (over: Record<string, string>) => {
    const asset = { ...makeDefaultAsset(1), assetKind: "housing" as const, acquisitionDate: "2022-01-01", ...over };
    const form = { ...createDefaultTransferFormData(), assets: [asset] };
    return renderHook(() => useAcquisitionRegulatedContext(form)).result.current;
  };
  const previous = { sellingHouseExistingAcquisitionDate: "2012-05-01" };
  it.each([
    ["원조합원", { sellingHouseRebuildKind: "original_member_house", ...previous }],
    ["자가 재건축", { sellingHouseRebuildKind: "self_rebuild", selfRebuildDemolitionDate: "2020-06-01", ...previous }],
  ])("%s", (_label, over) => {
    const c = context(over);
    expect([c.residenceJudgmentDate, c.judgmentDateLabel]).toEqual(["2012-05-01", "헐기 전 주택 취득일"]);
  });
  it("대조 — 멸실일이 비면 「취득일」", () => {
    const c = context({ sellingHouseRebuildKind: "self_rebuild", ...previous });
    expect([c.residenceJudgmentDate, c.judgmentDateLabel]).toEqual(["2022-01-01", "취득일"]);
  });
});
