/**
 * DOM anchor — 부담부증여 · 「건물(토지 제외)」 · 양쪽 소유 · 같은 날: ② 양도 섹션의 양도시·취득시 기준시가 = 토지 공시지가 + 건물 기준시가 + 읽기 전용 합계.
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-3. 짝: __tests__/calc/building-std-bg-two-parts.anchor.test.ts
 *
 * 수정 전: 두 칸 모두 단가×면적 위젯(`StandardPriceInput`)이라 「공시가격 조회」가 총액에 토지분만 썼다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { AssetSectionTransfer } from "@/components/calc/transfer/asset-sections/AssetSectionTransfer";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant",
  bgValuationMode: "sangjeungbeop_standard", assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2010-03-15",
  acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "1500000", buildingStandardPriceAtAcq: "50000000", standardPriceAtAcq: "200000000",
  standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "100000000", standardPriceAtTransfer: "400000000", ...over,
}) as AssetForm;

const mount = (a: AssetForm) =>
  render(<AssetSectionTransfer asset={a} onChange={() => {}} bundledSaleMode="apportioned" singleMode transferDate="2023-02-16" />).container;

describe("부담부증여 건물 — 기준시가 두 칸", () => {
  it("P1 양도시(판매 블록)·취득시 모두 두 칸 + 합계 · 총액 직접 칸 없음", () => {
    const c = mount(asset());
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).not.toBeNull();
    expect(screen.queryByTestId("split-building-std-transfer")).not.toBeNull();
    expect(screen.getByTestId("sale-std-total-transfer-value").textContent).toBe("400,000,000원");
    expect(screen.queryByTestId("bg-land-std-acq-persqm")).not.toBeNull();
    expect(screen.queryByTestId("bundled-building-std-acq")).not.toBeNull();
    expect(screen.getByTestId("bg-std-total-acq-value").textContent).toBe("200,000,000원");
    expect(c.querySelector('[data-field="standardPriceAtTransfer"]')).toBeNull();
    expect(c.querySelector('[data-field="standardPriceAtAcq"]')).toBeNull();
  });

  it("P2 옛 총액만(건물분 빈칸) — 두 합계 모두 「—」 · 안내", () => {
    mount(asset({ buildingStandardPriceAtAcq: "", buildingStandardPriceAtTransfer: "", standardPriceAtAcq: "150000000", standardPriceAtTransfer: "300000000" }));
    expect(screen.getByTestId("sale-std-total-transfer-value").textContent).toBe("—");
    expect(screen.getByTestId("bg-std-total-acq-value").textContent).toBe("—");
    expect(screen.getByTestId("bg-std-total-acq-legacy").textContent).toContain("150,000,000원");
  });

  it("P3 대조 — 부담부증여 주택은 종전 위젯 그대로", () => {
    const c = mount(asset({ assetKind: "housing" }));
    expect(screen.queryByTestId("bg-land-std-acq-persqm")).toBeNull();
    expect(c.querySelector('[data-field="standardPriceAtAcq"]')).not.toBeNull();
  });
});
