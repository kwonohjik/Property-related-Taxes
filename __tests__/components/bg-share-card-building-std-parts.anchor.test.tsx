/**
 * DOM anchor — 축 B 부담부증여 · 건물(토지 제외) 지분 카드(둘째 지분부터) 「이 지분의 취득시 기준시가」 = 토지 공시지가 + 건물 기준시가 + 읽기 전용 합계(V-1).
 * 계획서 docs/00-pm/building-std-bg-share-card-two-parts.plan.md (Q-1 a · Q-2 a). 짝: __tests__/api/transfer.route.bg-axis-b-share-building-two-parts.anchor.test.ts
 *
 * 수정 전: 단가×면적 위젯(`StandardPriceInput`)이라 조회가 총액에 토지분만 썼다. 지분 카드 원본은 자산 종류·양도 유형이 기본값이라
 *   `CompanionAssetsSection.updateAsset`의 합계 기록이 서지 않는다 — 이 카드가 병합 자산으로 같은 이벤트 안에서 합계를 쓴다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { BurdenedGiftTrancheBasisBlock } from "@/components/calc/transfer/BurdenedGiftTrancheBasisBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const primary = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant",
  bgValuationMode: "sangjeungbeop_standard", assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
  acquisitionArea: "100", transferArea: "100", ownershipNumerator: "60", ownershipDenominator: "100", ...over,
}) as AssetForm;
/** 「+ 지분 추가」 기본값 — 원본의 자산 종류·양도 유형은 기본값(주택 · 일반)이다. */
const share = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(2), acquisitionCause: "purchase", acquisitionDate: "2018-01-01", ownershipNumerator: "40", ownershipDenominator: "100", ...over,
}) as AssetForm;

function mount(s: AssetForm, p: AssetForm = primary()) {
  const onChange = vi.fn();
  const { container } = render(<BurdenedGiftTrancheBasisBlock asset={s} primaryAsset={p} onChange={onChange} transferDate="2026-02-16" />);
  return { onChange, container };
}

describe("부담부증여 지분 카드 · 건물 — 취득시 기준시가 두 칸", () => {
  it("S1 세 칸(토지 ㎡당 · 건물분 · 합계) · 종전 총액 칸 없음 · 합계 = 토지분 + 건물분", () => {
    const { container } = mount(share({ standardPricePerSqmAtAcq: "2500000", buildingStandardPriceAtAcq: "150000000", standardPriceAtAcq: "400000000" }));
    expect(screen.queryByTestId("share-land-std-acq-persqm")).not.toBeNull();
    expect(screen.queryByTestId("bundled-building-std-acq")).not.toBeNull();
    expect(screen.getByTestId("share-std-total-acq-value").textContent).toBe("400,000,000원");
    expect(container.querySelector('[data-field="standardPriceAtAcq"]')).toBeNull();
  });

  it("S2 ㎡당 · 건물분 입력 → 같은 패치에 합계(병합 면적 100㎡ — 원본 자산 종류가 주택이어도)", () => {
    const { onChange } = mount(share({ buildingStandardPriceAtAcq: "150000000" }));
    fireEvent.change(screen.getByTestId("share-land-std-acq-persqm"), { target: { value: "2500000" } });
    expect(onChange).toHaveBeenLastCalledWith({ standardPricePerSqmAtAcq: "2500000", standardPriceAtAcq: "400000000" });
    cleanup();
    const second = mount(share({ standardPricePerSqmAtAcq: "2500000" }));
    fireEvent.change(screen.getByTestId("bundled-building-std-acq"), { target: { value: "150000000" } });
    expect(second.onChange).toHaveBeenLastCalledWith({ buildingStandardPriceAtAcq: "150000000", standardPriceAtAcq: "400000000" });
  });

  it("S3 옛 총액만(건물분 빈칸) — 합계 「—」 · 안내", () => {
    mount(share({ standardPricePerSqmAtAcq: "2500000", standardPriceAtAcq: "250000000" }));
    expect(screen.getByTestId("share-std-total-acq-value").textContent).toBe("—");
    expect(screen.getByTestId("share-std-total-acq-legacy").textContent).toContain("250,000,000원");
  });

  it("S4 대조 — 주택 지분은 종전 총액 칸", () => {
    const { container } = mount(share(), primary({ assetKind: "housing" }));
    expect(screen.queryByTestId("share-land-std-acq-persqm")).toBeNull();
    expect(container.querySelector('[data-field="standardPriceAtAcq"]')).not.toBeNull();
  });
});
