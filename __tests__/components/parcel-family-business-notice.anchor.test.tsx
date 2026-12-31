/** @vitest-environment jsdom */
/**
 * anchor — 다필지 토글 안 가업상속공제 안내(⑤). 계획서: docs/00-pm/companion-multi-parcel-support.plan.md §9
 * FP-5: 상속 + 가업상속공제 + 다필지 → 안내 렌더(토글은 그대로) · 가업상속공제가 없으면 안내 없음.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

function view(familyBusinessInheritance: AssetForm["familyBusinessInheritance"]) {
  const asset = { ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "inheritance", acquisitionDate: "2021-06-01", familyBusinessInheritance, parcelMode: true, parcels: [{ id: "p1", acquisitionDate: "2021-06-01", acquisitionMethod: "actual", acquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100" }] } as unknown as AssetForm;
  const { container } = render(
    <AssetSectionAcquisition
      asset={asset} onChange={() => {}} transferDate="2026-02-16" isNewConstruction={false} isPrimary
      splitMode="none" onFractionalToggle={() => {}} isFirst hasSiblings={false}
    />,
  );
  return container;
}

describe("FP-5 다필지 × 가업상속공제 안내", () => {
  it("가업상속공제가 있으면 안내 · 없으면 없음", () => {
    const c = view({ decedentAcquisitionPrice: 100_000_000, inheritanceMarketValue: 300_000_000, fbDeductionAppliedRate: 0.5, inheritanceDate: "2021-06-01" });
    expect(c.querySelector('[data-testid="parcel-family-business-unsupported"]')?.textContent).toContain("필지마다 자산을 따로 추가해 가업상속공제를 입력하세요");
    expect(c.textContent).toContain("여러 필지를 각각 다른 시기에 취득했나요?");
    cleanup();
    expect(view(undefined).querySelector('[data-testid="parcel-family-business-unsupported"]')).toBeNull();
  });
});
