/**
 * DOM anchor — 「건물(토지 제외)」 두 칸 경로 · 1990.8.30. 전 취득: 「§164④ 환산 계산」 모달 → 「적용」 = ㎡당 값 하나.
 * 계획서 docs/00-pm/building-land-sec164-button.plan.md (§7 A2·A3 · Q-1 a). 짝 E2E: e2e/building-land-sec164-button.spec.ts
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { withBuildingStdTotals } from "@/lib/calc/building-std-two-parts";
import { calculatePre1990LandValuation } from "@/lib/tax-engine/pre-1990-land-valuation";

afterEach(cleanup);

const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase",
  transferType: "regular", acquisitionDate: "1987-03-02", useEstimatedAcquisition: true, acquisitionArea: "100", transferArea: "100",
  buildingStandardPriceAtAcq: "30000000", ...over,
}) as AssetForm;

function mount(a: AssetForm) {
  const onChange = vi.fn();
  render(<CompanionAcquisitionCauseSection asset={a} onChange={onChange} transferDate="2026-02-16" isNewConstruction={false} />);
  return onChange;
}

const fill = (field: string, v: string) =>
  fireEvent.change(document.querySelector(`[role="dialog"] [data-field="${field}"] input`) as HTMLInputElement, { target: { value: v } });

describe("§164④ 환산 계산 버튼", () => {
  it("A2 1987 취득 건물 — 버튼 보임 · 1990-08-30 취득 — 안 보임", () => {
    mount(asset());
    expect(screen.queryByTestId("bundled-land-sec164-open")).not.toBeNull();
    cleanup();
    mount(asset({ acquisitionDate: "1990-08-30" }));
    expect(screen.queryByTestId("bundled-land-sec164-open")).toBeNull();
  });

  it("A3 등급 3칸 + 1990 공시지가 → 「적용」 = standardPricePerSqmAtAcq 하나 · 합계 = 토지분 + 건물분", () => {
    const a = asset();
    const onChange = mount(a);
    fireEvent.click(screen.getByTestId("bundled-land-sec164-open"));
    const apply = screen.getByTestId("bundled-land-sec164-apply") as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fill("pre1990PricePerSqm_1990", "345678");
    fill("pre1990Grade_current", "150");
    fill("pre1990Grade_prev", "160");
    fill("pre1990Grade_atAcq", "140");
    const per = calculatePre1990LandValuation({
      acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: 100, pricePerSqm_1990: 345678,
      grade_1990_0830: 150, gradePrev_1990_0830: 160, gradeAtAcquisition: 140,
    }).pricePerSqmAtAcquisition;
    expect(screen.getByTestId("bundled-land-sec164-preview").textContent).toContain(per.toLocaleString("ko-KR"));
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    // 등급값은 자산에 쓰지 않는다(Q-1 a) — 패치는 ㎡당 값 하나
    const patches = onChange.mock.calls.map((c) => c[0] as Partial<AssetForm>);
    expect(patches).toEqual([{ standardPricePerSqmAtAcq: String(per) }]);
    const merged = withBuildingStdTotals(a, patches[0]);
    expect(merged.standardPriceAtAcq).toBe(String(per * 100 + 30_000_000));
  });

  it("A5 1985.1.1. 전 취득 — 셋째 등급 칸이 의제취득일 시점으로 바뀐다(계획서 §8 V-1)", () => {
    mount(asset({ acquisitionDate: "1983-05-01" }));
    fireEvent.click(screen.getByTestId("bundled-land-sec164-open"));
    const label = document.querySelector('[role="dialog"] [data-field="pre1990Grade_atAcq"] label')?.textContent ?? "";
    expect(label).toContain("의제취득일(1985.1.1.) 유효 등급");
  });
});
