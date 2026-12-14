/**
 * anchor(render + 순수) — 토지로 바꿀 때 주택·건물의 「토지·건물 취득일 다름」 잔재를 같은 onChange에 비운다.
 *
 * `hasSeperateLandAcquisitionDate`·`landAcquisitionDate`는 주택·건물 화면의 칸이다. 토지로 바꾸면 화면에서 끌 수단이 없는데 ④가 그대로 읽어,
 * 비사업용 토지의 위기 취득 배제(부칙 제9270호 §14①)가 사용자가 고르지 않은 토지 취득일로 판정됐다(실측: 1,319,350,000 → 1,049,600,000원).
 * 토지로 **들어올 때만** 비운다 — 주택·건물로 이동·상업용건물 등 다른 종류 전환은 건드리지 않는다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AssetSectionBasic } from "@/components/calc/transfer/asset-sections/AssetSectionBasic";
import { splitAcquisitionResetPatchForAssetKind } from "@/components/calc/transfer/asset-sections/housing-flag-reset";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function clickKind(over: Partial<AssetForm>, label: RegExp): Partial<AssetForm> {
  const onChange = vi.fn();
  const asset = { ...makeDefaultAsset(1), acquisitionDate: "2015-01-01", ...over } as AssetForm;
  render(
    <AssetSectionBasic
      asset={asset}
      onChange={onChange}
      isMultiBundled={false}
      onAddAsset={vi.fn()}
      showFormDates={false}
      transferDate="2023-02-16"
      filingDate=""
      filingOverdue={false}
      filingDeadline=""
      onFormChange={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: label }));
  expect(onChange).toHaveBeenCalledTimes(1);
  return onChange.mock.calls[0][0] as Partial<AssetForm>;
}

const SPLIT = { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-06-01" } as const;

describe("자산 종류 전환 — 토지·건물 취득일 분리 잔재", () => {
  it("[S-1] 주택 → 토지: 분리 플래그·토지 취득일을 같은 onChange에 비운다", () => {
    const patch = clickKind({ assetKind: "housing", ...SPLIT }, /단순토지/);
    expect(patch).toMatchObject({ assetKind: "land", hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" });
  });

  it("[S-2] 건물 → 토지도 같다", () => {
    const patch = clickKind({ assetKind: "building", ...SPLIT }, /단순토지/);
    expect(patch).toMatchObject({ assetKind: "land", hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" });
  });

  it("[S-3] 짝 — 잔재가 없으면 패치에 두 칸을 싣지 않는다(불필요한 쓰기 없음)", () => {
    const patch = clickKind({ assetKind: "housing" }, /단순토지/);
    expect("hasSeperateLandAcquisitionDate" in patch).toBe(false);
    expect("landAcquisitionDate" in patch).toBe(false);
  });

  it("[S-4] 짝 — 토지가 아닌 종류로 바꿀 때는 건드리지 않는다(주택·건물 화면의 값)", () => {
    const patch = clickKind({ assetKind: "housing", ...SPLIT }, /재개발\/재건축 APT/);
    expect("hasSeperateLandAcquisitionDate" in patch).toBe(false);
    expect("landAcquisitionDate" in patch).toBe(false);
  });
});

describe("splitAcquisitionResetPatchForAssetKind — 순수 술어", () => {
  const asset = (over: Partial<AssetForm>) => ({ assetKind: "housing", hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "", ...over }) as AssetForm;

  it("[S-5] 토지로 들어올 때만, 값이 있을 때만 비운다", () => {
    expect(splitAcquisitionResetPatchForAssetKind(asset(SPLIT), "land")).toEqual({ hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" });
    expect(splitAcquisitionResetPatchForAssetKind(asset({ landAcquisitionDate: "2010-06-01" }), "land")).toEqual({ hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" });
    expect(splitAcquisitionResetPatchForAssetKind(asset({}), "land")).toEqual({});
  });

  it("[S-6] 같은 종류를 다시 누르거나 다른 종류로 가면 빈 패치", () => {
    expect(splitAcquisitionResetPatchForAssetKind(asset({ assetKind: "land", ...SPLIT }), "land")).toEqual({});
    expect(splitAcquisitionResetPatchForAssetKind(asset(SPLIT), "building")).toEqual({});
    expect(splitAcquisitionResetPatchForAssetKind(asset(SPLIT), "general_building")).toEqual({});
  });
});
