/** 목장용지 축종 입력 ⑤ — 추가 축종 행 · 두수 산정 불가 토글. 계획서 nbl-unapproved-building-and-pasture-area.plan.md §3.4 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PastureDetailSection } from "@/components/calc/transfer/nbl/PastureDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { PASTURE_EXTRA_LIVESTOCK_MAX } from "@/lib/tax-engine/non-business-land/pasture-livestock";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const row = (id: string, over = {}) => ({ id, livestockType: "pig", livestockCount: "100", hasFacility: true, hasGrassland: false, hasFodder: false, ...over });
const show = (over: Partial<AssetForm> = {}, onAssetChange = vi.fn()) => {
  render(<PastureDetailSection asset={{ ...makeDefaultAsset(1), nblLandType: "pasture", nblPastureLivestockType: "hanwoo_breeding", ...over } as AssetForm} onAssetChange={onAssetChange} />);
  return onAssetChange;
};
afterEach(cleanup);

describe("추가 축종", () => {
  it("「다른 축종 추가」는 빈 행을 하나 더한다(시설은 모두 꺼짐)", () => {
    const onChange = show();
    expect(screen.queryByTestId("nbl-pasture-multi-notice")).toBeNull();
    fireEvent.click(screen.getByTestId("nbl-pasture-extra-add"));
    expect(onChange).toHaveBeenCalledWith({
      nblPastureExtraLivestock: [{ id: expect.any(String), livestockType: "", livestockCount: "", hasFacility: false, hasGrassland: false, hasFodder: false }],
    });
  });
  it("행마다 칸 키가 있고, 삭제는 그 행만 지우며, 합산 확인 필요를 알린다", () => {
    const onChange = show({ nblPastureExtraLivestock: [row("a"), row("b", { livestockType: "sheep" })] });
    for (const i of [0, 1]) for (const part of ["livestockType", "livestockCount"]) expect(document.querySelector(`[data-field="nblPastureExtraLivestock.${i}.${part}"]`)).toBeTruthy();
    expect(screen.getByTestId("nbl-pasture-multi-notice").textContent).toContain("확인 필요");
    fireEvent.click(screen.getByTestId("nbl-pasture-extra-remove-0"));
    expect(onChange).toHaveBeenCalledWith({ nblPastureExtraLivestock: [row("b", { livestockType: "sheep" })] });
  });
  it("별표의 9종을 채우면 더 추가할 수 없다", () => {
    show({ nblPastureExtraLivestock: Array.from({ length: PASTURE_EXTRA_LIVESTOCK_MAX }, (_, i) => row(`r${i}`)) });
    expect(PASTURE_EXTRA_LIVESTOCK_MAX).toBe(8);
    expect(screen.queryByTestId("nbl-pasture-extra-add")).toBeNull();
  });
});

describe("가축두수를 산정할 수 없음", () => {
  it("켜면 축종·두수·시설·추가 행을 숨긴다", () => {
    show({ nblPastureCountUnavailable: true, nblPastureExtraLivestock: [row("a")] });
    expect(document.querySelector('[data-field="nblPastureLivestockType"]')).toBeNull();
    expect(document.querySelector('[data-field="nblPastureLivestockCount"]')).toBeNull();
    expect(screen.queryByTestId("nbl-pasture-extra-0")).toBeNull();
    expect(screen.queryByTestId("nbl-pasture-extra-add")).toBeNull();
  });
  it("꺼지면 첫 축종 칸이 보인다", () => {
    show();
    expect(document.querySelector('[data-field="nblPastureLivestockType"]')).toBeTruthy();
    expect(document.querySelector('[data-field="nblPastureLivestockCount"]')).toBeTruthy();
  });
});
