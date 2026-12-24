/**
 * DOM anchor — 축 B 둘째 이후 지분 카드 · 의제취득일(1985.1.1.) 전 상속·증여 상가의 ③ 환산 분모 칸 (V-9 PR-B 코드 리뷰 반영).
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §14.8. 짝: __tests__/api/transfer.route.pre-deemed-cb-axis-b-share.anchor.test.ts
 *
 * 수정 전: 지분 카드 ③이 PR-B의 「양도시 ㎡당 호별고시가」 칸(`cbUnitPriceAtTransfer` — 물건 단위 칸)을 그렸다. 그 칸은 병합에서 자산 1 값으로
 * 덮여 입력이 효과가 없고, 자산 1(매매 · 실지)에는 그 칸이 없다. 수정 뒤: 지분 카드는 PR-B 전처럼 자기 ③ 분모 칸(`standardPriceAtTransfer`)을 그린다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { CompanionAssetCard } from "@/components/calc/transfer/CompanionAssetCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const PRIMARY = {
  ...makeDefaultAsset(1), assetId: "p", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
  actualSalePrice: "1000000000", fixedAcquisitionPrice: "100000000", ownershipNumerator: "60", ownershipDenominator: "100", cbLandArea: "100", cbExclusiveArea: "50", cbSharedArea: "20",
  cbUnitPriceAtTransfer: "4000000", standardPriceAtTransfer: "280000000",
} as AssetForm;
const SHARE_INH = {
  ...makeDefaultAsset(2), assetId: "s", ownershipNumerator: "40", ownershipDenominator: "100", acquisitionCause: "inheritance", acquisitionDate: "1980-01-01",
  inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", publishedValueAtInheritance: "50000000", standardPriceAtAcq: "30000000",
} as AssetForm;
const SHARE_GIFT = {
  ...SHARE_INH, acquisitionCause: "gift", inheritanceStartDate: "", publishedValueAtInheritance: "", donorAcquisitionDate: "1975-01-01", fixedAcquisitionPrice: "50000000",
} as AssetForm;
const PRIMARY_INH = {
  ...SHARE_INH, assetId: "p", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", actualSalePrice: "1000000000",
  ownershipNumerator: "60", ownershipDenominator: "100", cbLandArea: "100", cbExclusiveArea: "50", cbSharedArea: "20",
} as AssetForm;

function card(index: number, asset: AssetForm, primary: AssetForm) {
  const onChange = vi.fn();
  const { container } = render(
    <CompanionAssetCard index={index} asset={asset} primaryAsset={index > 0 ? primary : undefined} bundledSaleMode="apportioned" onChange={onChange}
      transferDate="2023-02-16" singleMode={false} splitMode="fractional" onFractionalToggle={() => {}} hasSiblings contractTotalPrice="1000000000" />,
  );
  const n = (s: string) => container.querySelectorAll(s).length;
  return {
    container, onChange,
    counts: { std: n('[data-field="standardPriceAtTransfer"]'), cbUnit: n('[data-field="cbUnitPriceAtTransfer"]'), pdcb: n('[data-testid="pre-deemed-cb-transfer-std"]') },
  };
}

describe("축 B 지분 카드 — ③ 분모는 이 카드의 양도시 기준시가 칸(PR-B 전과 같다)", () => {
  it.each([
    ["상속 1980", SHARE_INH],
    ["증여 1980", SHARE_GIFT],
  ] as [string, AssetForm][])("%s — 총액 칸 1 · 호별고시가 칸 0 (수정 전 0 · 1)", (_n, share) => {
    expect(card(1, share, PRIMARY).counts).toEqual({ std: 1, cbUnit: 0, pdcb: 0 });
  }, 20_000);

  it("입력 → 이 카드의 standardPriceAtTransfer 패치(호별고시가 패치 아님)", () => {
    const { container, onChange } = card(1, SHARE_INH, PRIMARY);
    const input = container.querySelector('[data-field="standardPriceAtTransfer"] input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "280000000" } });
    expect(onChange).toHaveBeenCalledWith({ standardPriceAtTransfer: "280000000" });
    expect(onChange.mock.calls.some(([p]) => "cbUnitPriceAtTransfer" in p)).toBe(false);
  }, 20_000);

  it("대조 — 축 B 첫 카드가 의제취득일 전 상속 상가면 PR-B 칸(호별고시가 1 · 총액 칸 0)", () => {
    expect(card(0, PRIMARY_INH, PRIMARY_INH).counts).toEqual({ std: 0, cbUnit: 1, pdcb: 1 });
  }, 20_000);
});
