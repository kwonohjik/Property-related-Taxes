/** @vitest-environment jsdom */
/**
 * anchor — 다필지 토글 안 이월과세(증여) 안내(⑤). 계획서: docs/00-pm/parcel-carryover-gift.plan.md (Q-1 a)
 * PC-4: 이월과세 + 다필지 → 안내 렌더(토글은 그대로) · 증여 + 다필지 → 안내 없음.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

function view(cause: AssetForm["acquisitionCause"]) {
  const asset = { ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: cause, acquisitionDate: "2021-06-01", parcelMode: true, parcels: [{ id: "p1", acquisitionDate: "2021-06-01", acquisitionMethod: "actual", acquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100" }] } as unknown as AssetForm;
  const { container } = render(
    <AssetSectionAcquisition
      asset={asset} onChange={() => {}} transferDate="2026-02-16" isNewConstruction={false} isPrimary
      splitMode="none" onFractionalToggle={() => {}} isFirst hasSiblings={false}
    />,
  );
  return container;
}

describe("PC-4 다필지 × 이월과세 안내", () => {
  it("이월과세면 안내 · 증여면 없음", () => {
    expect(view("carryover_gift").querySelector('[data-testid="parcel-carryover-unsupported"]')?.textContent).toContain("이월과세(증여) 취득은 여러 필지로 나눠 계산하지 않습니다");
    cleanup();
    expect(view("gift").querySelector('[data-testid="parcel-carryover-unsupported"]')).toBeNull();
  });
});
