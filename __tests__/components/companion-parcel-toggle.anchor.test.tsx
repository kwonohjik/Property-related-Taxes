/** @vitest-environment jsdom */
/**
 * anchor — 함께 양도 둘째 이후 자산·지분 카드의 다필지 토글(⑤). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md
 * CPT-1 둘째 자산·둘째 지분 카드에도 토글과 합병 안내가 뜬다 · CPT-2 부수토지면 안내, 독립 나대지·첫 자산·지분 카드는 안내 없음.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);
const TITLE = "여러 필지를 각각 다른 시기에 취득했나요? (환지·합병)";
const NOTICE = '[data-testid="parcel-appurtenant-unsupported"]';

function view(isFirst: boolean, splitMode: "none" | "fractional", over: Partial<AssetForm> = {}) {
  cleanup();
  const asset = { ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", parcelMode: true,
    parcels: [{ id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "1", acquisitionArea: "100", transferArea: "100" }], ...over } as unknown as AssetForm;
  return render(
    <AssetSectionAcquisition asset={asset} onChange={() => {}} transferDate="2026-02-16" isNewConstruction={false} isPrimary={isFirst} splitMode={splitMode} onFractionalToggle={() => {}} isFirst={isFirst} hasSiblings />,
  ).container;
}

describe("둘째 이후 자산 다필지 토글", () => {
  it("CPT-1 둘째 자산 · 둘째 지분 카드 — 토글과 필지 입력이 뜬다 · 토지가 아니면 없다", () => {
    for (const mode of ["none", "fractional"] as const) {
      const c = view(false, mode);
      expect(c.textContent).toContain(TITLE);
      expect(c.querySelector('[data-field="parcels.0.acquisitionPrice"]')).not.toBeNull();
    }
    expect(view(false, "none", { assetKind: "building" }).textContent).not.toContain(TITLE);
  });
  it("CPT-2 부수토지 안내", () => {
    expect(view(false, "none", { landNature: "appurtenant" }).querySelector(NOTICE)?.textContent).toContain("필지마다 주택부수토지 자산을 따로 추가하세요");
    expect(view(false, "none").querySelector(NOTICE)).toBeNull();
    expect(view(true, "none", { landNature: "appurtenant" }).querySelector(NOTICE)).toBeNull();
    expect(view(false, "fractional", { landNature: "appurtenant" }).querySelector(NOTICE)).toBeNull();
    expect(view(false, "none", { landNature: "appurtenant", parcelMode: false }).querySelector(NOTICE)).toBeNull();
  });
});
