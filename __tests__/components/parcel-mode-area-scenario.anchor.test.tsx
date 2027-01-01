/**
 * anchor — 여러 필지를 켠 토지는 자산 전체의 「면적 입력 방식」(감환지·증환지·일부 양도)을 쓰지 않는다. 면적 계산은 필지별이라 그 선택은 세액에 닿지 않고,
 * 증환지의 「증가분 자동 추가」는 늘어난 면적 필지와 겹쳐 증가분 취득가액이 두 번 빠진다. 면적 칸 하나는 남긴다(비사업용 토지 판정 `transfer-tax-validate-nbl`이 요구).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AssetAreaSection } from "@/components/calc/transfer/asset-sections/AssetAreaSection";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import { parcelModeAreaResetPatch } from "@/lib/stores/calc-wizard-asset-area-scenario";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { validateAssetEntry } from "@/lib/calc/transfer-tax-validate-asset";

afterEach(cleanup);
const LAND = (over: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", areaScenario: "increase", acquisitionArea: "100", transferArea: "130", replottingConfirmDate: "2018-03-02", entitlementArea: "100", allocatedArea: "130", ...over }) as AssetForm;
const view = (asset: AssetForm) => render(<AssetAreaSection asset={asset} onChange={vi.fn()} onAddAsset={vi.fn()} transferDate="2026-02-16" />);

describe("다필지 토지 — 자산 전체 면적 시나리오", () => {
  it("[PA-1] 여러 필지를 끄면 선택과 「증가분 자동 추가」가 있다(대조)", () => {
    view(LAND({ parcelMode: false }));
    expect(screen.queryByTestId("area-scenario-select")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /증가분/ })).not.toBeNull();
  });
  it("[PA-2] 여러 필지를 켜면 선택·환지 칸·버튼이 없고 면적 칸 하나만 있다 — 옛 선택값이 남아 있어도", () => {
    const onChange = vi.fn();
    render(<AssetAreaSection asset={LAND({ parcelMode: true })} onChange={onChange} onAddAsset={vi.fn()} transferDate="2026-02-16" />);
    expect(screen.queryByTestId("area-scenario-select")).toBeNull();
    expect(screen.queryByRole("button", { name: /증가분/ })).toBeNull();
    expect(screen.queryByText(/환지처분/)).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("면적 입력"), { target: { value: "200" } });
    expect(onChange).toHaveBeenCalledWith({ acquisitionArea: "200", transferArea: "200" });
  });
  it("[PA-3] 켤 때·저장분 복원 때 일반으로 되돌린다 — 토지만, 값은 「일반」을 고를 때와 같다", () => {
    const reset = { areaScenario: "same", acquisitionArea: "130", transferArea: "130", replottingConfirmDate: "", entitlementArea: "", allocatedArea: "", priorLandArea: "" };
    expect(parcelModeAreaResetPatch(LAND())).toEqual(reset);
    expect(parcelModeAreaResetPatch(LAND({ areaScenario: "same" }))).toEqual({});
    expect(parcelModeAreaResetPatch(LAND({ assetKind: "housing" }))).toEqual({});
    expect(migrateAsset(LAND({ parcelMode: true }))).toMatchObject(reset);
    expect(migrateAsset(LAND({ parcelMode: false }))).toMatchObject({ areaScenario: "increase", allocatedArea: "130" });
  });
  it("[PA-4] 화면의 토글을 켜면 같은 패치를 함께 보낸다(끌 때는 면적을 건드리지 않는다)", () => {
    const click = (asset: AssetForm) => {
      const onChange = vi.fn();
      render(<AssetSectionAcquisition asset={asset} onChange={onChange} transferDate="2026-02-16" isNewConstruction={false} isPrimary splitMode="none" isFirst hasSiblings={false} onFractionalToggle={vi.fn()} />);
      fireEvent.click(screen.getByRole("switch", { name: /여러 필지를 각각 다른 시기에/ }));
      cleanup();
      return onChange.mock.calls[0][0] as Partial<AssetForm>;
    };
    expect(click(LAND({ parcelMode: false }))).toMatchObject({ parcelMode: true, areaScenario: "same", acquisitionArea: "130", allocatedArea: "" });
    expect("areaScenario" in click(LAND({ parcelMode: true, parcels: [] }))).toBe(false);
  });
  it("[PA-5] 켜기 전에 자동 추가한 증가분 자산이 남으면 그 자산에서 막는다 — 원본 「증환지」 자산이 따로 있으면 막지 않는다", () => {
    const parcel = LAND({ parcelMode: true, areaScenario: "same" });
    const increment = LAND({ areaScenario: "same", isReplotIncrement: true });
    const issue = (assets: AssetForm[]) =>
      validateAssetEntry(assets[assets.length - 1], assets.length - 1, { assets } as unknown as TransferFormData) ?? "";
    expect(issue([parcel, increment])).toMatch(/^자산 2: .*증가분 자동 추가.*삭제하세요/);
    expect(issue([LAND(), increment])).not.toMatch(/증가분 자동 추가/); // 여러 필지 없음 — 정상 증환지 묶음
    expect(issue([parcel, LAND(), increment])).not.toMatch(/증가분 자동 추가/); // 원본 증환지 자산이 따로 있다
    expect(issue([parcel, LAND({ areaScenario: "same" })])).not.toMatch(/증가분 자동 추가/); // 직접 만든 자산
  });
});
