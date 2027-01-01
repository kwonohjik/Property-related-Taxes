/** 기타토지 「허가·사용승인 미이행 건축물」 토글 ⑤ — 노출 조건 · 숨는 칸 · 값 보존. 계획서 nbl-unapproved-building-and-pasture-area.plan.md §2.3 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OtherLandDetailSection } from "@/components/calc/transfer/nbl/OtherLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const TOGGLE = "nbl-other-unapproved-building-toggle";
const base = (over: Partial<AssetForm>) =>
  ({ ...makeDefaultAsset(1), assetKind: "land", nblUseDetailedJudgment: true, nblZoneType: "general_residential", nblLandType: "other_land", nblOtherStateHistoryMode: "unchanged", nblOtherHasBuilding: true, nblOtherPropertyTaxType: "separate", ...over }) as AssetForm;
const show = (over: Partial<AssetForm> = {}, onAssetChange = vi.fn()) => {
  render(<OtherLandDetailSection asset={base(over)} onAssetChange={onAssetChange} transferDate="2024-06-03" />);
  return onAssetChange;
};
afterEach(cleanup);

describe("허가·사용승인 미이행 건축물 토글", () => {
  it.each(["separate", "comprehensive"] as const)("건축물 있음 + %s: 보인다", (t) => {
    show({ nblOtherPropertyTaxType: t });
    expect(screen.getByTestId(TOGGLE)).toBeTruthy();
  });
  it.each([
    ["건축물 없음", { nblOtherHasBuilding: false }],
    ["분리과세", { nblOtherPropertyTaxType: "special_sum" }],
    ["비과세", { nblOtherPropertyTaxType: "exempt" }],
    ["분류 미선택", { nblOtherPropertyTaxType: "" }],
    ["공장 경로", { nblFactoryEnabled: true }],
  ] as Array<[string, Partial<AssetForm>]>)("%s: 안 보인다", (_n, over) => {
    show({ ...over, nblOtherUnapprovedBuilding: true });
    expect(screen.queryByTestId(TOGGLE)).toBeNull();
    expect(screen.queryByTestId("nbl-other-unapproved-building-note")).toBeNull();
  });
  it("켜면 표지만 쓴다(다른 칸을 지우지 않는다)", () => {
    const onChange = show();
    const t = screen.getByTestId(TOGGLE);
    fireEvent.click(t.matches('[role="switch"]') ? t : (t.querySelector('[role="switch"]') ?? t));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ nblOtherUnapprovedBuilding: true });
  });
  it("꺼짐 = 바닥면적·시가표준액 칸이 보이고, 켜짐 = 숨기고 안내와 근거를 보인다", () => {
    show();
    expect(document.body.textContent).toContain("부속토지 시가표준액");
    cleanup();
    show({ nblOtherUnapprovedBuilding: true, nblOtherLandValue: "500000000", nblOtherBuildingValue: "1" });
    expect(document.body.textContent).not.toContain("부속토지 시가표준액의 2%");
    expect(screen.queryByText("건축물 시가표준액")).toBeNull();
    expect(screen.queryByText("건축물 바닥면적")).toBeNull();
    expect(screen.getByTestId("nbl-other-unapproved-building-note").textContent).toContain("재산세 과세 구분 변경");
  });
});
