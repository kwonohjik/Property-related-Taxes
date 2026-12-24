/** @vitest-environment jsdom */
/**
 * anchor — 다필지 토글 안 부담부증여 안내(⑤). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md (Q-2 a)
 * BP-5: 부담부증여 + 다필지 → 안내 렌더(토글은 그대로) · 일반 양도 + 다필지 → 안내 없음.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

function view(transferType: AssetForm["transferType"]) {
  const asset = { ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", transferType, acquisitionDate: "2021-06-01", parcelMode: true, parcels: [{ id: "p1", acquisitionDate: "2021-06-01", acquisitionMethod: "actual", acquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100" }] } as unknown as AssetForm;
  const { container } = render(
    <AssetSectionAcquisition
      asset={asset} onChange={() => {}} transferDate="2026-02-16" isNewConstruction={false} isPrimary
      splitMode="none" onFractionalToggle={() => {}} isFirst hasSiblings={false}
    />,
  );
  return container;
}

describe("BP-5 다필지 × 부담부증여 안내", () => {
  it("부담부증여면 안내 · 일반 양도면 없음", () => {
    const c = view("burdened_gift");
    expect(c.querySelector('[data-testid="parcel-burdened-gift-unsupported"]')?.textContent).toContain("필지마다 자산을 따로 추가해 모두 부담부증여로 입력하세요");
    expect(c.textContent).toContain("여러 필지를 각각 다른 시기에 취득했나요?");
    cleanup();
    expect(view("regular").querySelector('[data-testid="parcel-burdened-gift-unsupported"]')).toBeNull();
  });
});
