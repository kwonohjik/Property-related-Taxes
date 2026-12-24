/** anchor — 토지에서 다른 자산 종류로 바꾸면 다필지 토글을 끈다(필지 목록은 남긴다). 남으면 공익수용 §164⑨ 보상액 칸이 숨고 ⑧이 요구하지 않는다(CP-16). */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AssetSectionBasic } from "@/components/calc/transfer/asset-sections/AssetSectionBasic";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);
const LAND = (over: Partial<AssetForm> = {}) => ({ ...makeDefaultAsset(2), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", parcelMode: true, parcels: [{ id: "p1" }], ...over }) as unknown as AssetForm;
function clickKind(asset: AssetForm, label: RegExp): Partial<AssetForm> {
  const onChange = vi.fn();
  render(<AssetSectionBasic asset={asset} onChange={onChange} isMultiBundled onAddAsset={vi.fn()} showFormDates={false} transferDate="2026-02-16" filingDate="" filingOverdue={false} filingDeadline="" onFormChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: label }));
  return onChange.mock.calls[0][0] as Partial<AssetForm>;
}

describe("자산 종류 전환 — 다필지 토글 잔재", () => {
  it("[PM-1] 토지 → 주택: 토글을 끄고 필지 목록은 건드리지 않는다", () => {
    const patch = clickKind(LAND(), /^주택$/);
    expect(patch).toMatchObject({ assetKind: "housing", parcelMode: false });
    expect("parcels" in patch).toBe(false);
  });
  it("[PM-2] 토지를 다시 누르거나 토글이 꺼져 있으면 쓰지 않는다", () => {
    expect("parcelMode" in clickKind(LAND(), /단순토지/)).toBe(false);
    cleanup();
    expect("parcelMode" in clickKind(LAND({ parcelMode: false }), /^주택$/)).toBe(false);
  });
});
