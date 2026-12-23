/**
 * anchor — 별개 취득 · 토지만 1990.8.30. 전 매매: 토지 파트 카드의 「§164④ 환산 계산」(P6).
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-4. 짝 E2E: e2e/split-land-sec164-button.spec.ts
 *
 * L1 노출 경계(술어) · L2 카드에 버튼·안내 · L3 「적용」 = ㎡당 값 하나(기준일 = 토지 취득일) · L4 비소유·실거래가 안내 카드엔 없음.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { PartAcqStdPrice } from "@/components/calc/transfer/LandBuildingSplitSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { splitLandSec164ButtonShown } from "@/lib/calc/building-land-sec164";
import { calculatePre1990LandValuation } from "@/lib/tax-engine/pre-1990-land-valuation";

afterEach(cleanup);

/** 토지 1987-03-02 매매 · 건물 1995-06-01 매매 · 별개 취득 (계획서 §1 P6 시료) */
const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase",
  transferType: "regular", acquisitionDate: "1995-06-01", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "1987-03-02",
  acquisitionArea: "100", transferArea: "100", ...over,
}) as AssetForm;

function mount(a: AssetForm, extra: { notOwnedReason?: string; calcUnusedNote?: string } = {}) {
  const onChange = vi.fn();
  render(<PartAcqStdPrice part="land" asset={a} onChange={onChange} transferDate="2026-02-16" {...extra} />);
  return onChange;
}

const fill = (field: string, v: string) =>
  fireEvent.change(document.querySelector(`[role="dialog"] [data-field="${field}"] input`) as HTMLInputElement, { target: { value: v } });

describe("별개 취득 토지 파트 — §164④ 환산 계산 버튼", () => {
  it("L1 노출 경계 — 토지 취득일 1990-08-29 보임 · 08-30 안 보임 · 같은 날·주택·토지 상속(D1)·건물 상속(D2) 안 보임", () => {
    expect(splitLandSec164ButtonShown(asset())).toBe(true);
    expect(splitLandSec164ButtonShown(asset({ landAcquisitionDate: "1990-08-29" }))).toBe(true);
    expect(splitLandSec164ButtonShown(asset({ landAcquisitionDate: "1990-08-30" }))).toBe(false);
    expect(splitLandSec164ButtonShown(asset({ hasSeperateLandAcquisitionDate: false }))).toBe(false);
    expect(splitLandSec164ButtonShown(asset({ assetKind: "housing" }))).toBe(false);
    expect(
      splitLandSec164ButtonShown(asset({ landAcquisitionCause: "inheritance", landCauseHost: "purchase" } as Partial<AssetForm>)),
    ).toBe(false);
    expect(splitLandSec164ButtonShown(asset({ acquisitionCause: "inheritance" }))).toBe(false);
  });

  it("L2·L3 카드에 버튼 · 등급 3칸 + 1990 공시지가 → 「적용」 = standardPricePerSqmAtAcq 하나(기준일 = 토지 취득일)", () => {
    const onChange = mount(asset());
    fireEvent.click(screen.getByTestId("split-land-sec164-open"));
    const apply = screen.getByTestId("split-land-sec164-apply") as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fill("pre1990PricePerSqm_1990", "345678");
    fill("pre1990Grade_current", "150");
    fill("pre1990Grade_prev", "160");
    fill("pre1990Grade_atAcq", "140");
    const per = calculatePre1990LandValuation({
      acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: 100, pricePerSqm_1990: 345678,
      grade_1990_0830: 150, gradePrev_1990_0830: 160, gradeAtAcquisition: 140,
    }).pricePerSqmAtAcquisition;
    expect(screen.getByTestId("split-land-sec164-preview").textContent).toContain(per.toLocaleString("ko-KR"));
    fireEvent.click(apply);
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([{ standardPricePerSqmAtAcq: String(per) }]);
  });

  it("L4 1990-08-30 이후 토지 · 비소유 안내 카드 · 실거래가(계산 미사용) 안내 카드 — 버튼 없음", () => {
    mount(asset({ landAcquisitionDate: "1990-08-30" }));
    expect(screen.queryByTestId("split-land-sec164-open")).toBeNull();
    cleanup();
    mount(asset(), { notOwnedReason: "토지는 타인 소유" });
    expect(screen.queryByTestId("split-land-sec164-open")).toBeNull();
    cleanup();
    mount(asset(), { calcUnusedNote: "토지가 실거래가" });
    expect(screen.queryByTestId("split-land-sec164-open")).toBeNull();
  });

  it("L5 기준일 = 토지 취득일 — 토지 1983(1985.1.1. 전) · 건물 1995: 셋째 등급 칸이 의제취득일 시점", () => {
    mount(asset({ landAcquisitionDate: "1983-05-01" }));
    fireEvent.click(screen.getByTestId("split-land-sec164-open"));
    const label = document.querySelector('[role="dialog"] [data-field="pre1990Grade_atAcq"] label')?.textContent ?? "";
    expect(label).toContain("의제취득일(1985.1.1.) 유효 등급");
  });
});
