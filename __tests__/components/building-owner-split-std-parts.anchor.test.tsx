/**
 * DOM anchor — 「건물(토지 제외)」 소유자 분리(같은 날): 취득시 기준시가 칸 = 토지 공시지가 + 건물 기준시가 + 읽기 전용 합계.
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-2 (Q-3 a). 짝: __tests__/calc/building-std-owner-split-two-parts.anchor.test.ts
 *
 * 수정 전: 매매(`CompanionAcqStdPriceSection`)·비매매(`NonPurchaseSplitInputsBlock`) 모두 단가×면적 위젯(`StandardPriceInput`)이라 총액에 토지분만 들어갔다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const asset = (over: Partial<AssetForm>) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular",
  selfOwns: "building_only", hasSeperateLandAcquisitionDate: true, acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "1000000", buildingStandardPriceAtAcq: "50000000", standardPriceAtAcq: "150000000", ...over,
}) as AssetForm;

function mount(a: AssetForm) {
  const { container } = render(<CompanionAcquisitionCauseSection asset={a} onChange={vi.fn()} transferDate="2026-02-16" isNewConstruction={false} />);
  return container;
}

describe("소유자 분리 건물 — 취득시 기준시가 두 칸", () => {
  it("S1 증여(비매매 블록) — 토지 칸 + 건물분 칸 + 합계 150,000,000 · 총액 직접 칸 없음", () => {
    const c = mount(asset({ acquisitionCause: "gift", acquisitionDate: "2015-06-01", landAcquisitionDate: "2015-06-01" }));
    expect(screen.queryByTestId("np-land-std-acq-persqm")).not.toBeNull();
    expect(screen.queryByTestId("bundled-building-std-acq")).not.toBeNull();
    expect(screen.getByTestId("np-std-total-acq-value").textContent).toBe("150,000,000원");
    expect(c.querySelector('[data-field="standardPriceAtAcq"]')).toBeNull();
  });

  it("S2 매매(환산) — 같은 두 칸 + 합계", () => {
    const c = mount(asset({ acquisitionCause: "purchase", acquisitionDate: "2005-06-01", landAcquisitionDate: "2005-06-01", useEstimatedAcquisition: true }));
    expect(screen.queryByTestId("bundled-land-std-acq-persqm")).not.toBeNull();
    expect(screen.queryByTestId("bundled-building-std-acq")).not.toBeNull();
    expect(screen.getByTestId("bundled-std-total-acq-value").textContent).toBe("150,000,000원");
    expect(c.querySelector('[data-field="standardPriceAtAcq"]')).toBeNull();
  });

  it("S3 옛 총액만(건물분 빈칸) — 합계 「—」 · 안내", () => {
    mount(asset({ acquisitionCause: "gift", acquisitionDate: "2015-06-01", landAcquisitionDate: "2015-06-01", buildingStandardPriceAtAcq: "", standardPriceAtAcq: "100000000" }));
    expect(screen.getByTestId("np-std-total-acq-value").textContent).toBe("—");
    expect(screen.getByTestId("np-std-total-acq-legacy").textContent).toContain("100,000,000원");
  });

  it("S4 대조 — 토지 자산 소유자 분리는 종전 단가×면적 위젯 그대로", () => {
    const c = mount(asset({ assetKind: "land", acquisitionCause: "gift", acquisitionDate: "2015-06-01", landAcquisitionDate: "2015-06-01" }));
    expect(screen.queryByTestId("np-land-std-acq-persqm")).toBeNull();
    expect(screen.queryByTestId("bundled-building-std-acq")).toBeNull();
    void c;
  });
});
