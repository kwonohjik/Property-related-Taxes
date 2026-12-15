/**
 * anchor — 겸용주택 «건물의 구분(1동/1구)» 화면: ⑤ 위젯(노출·선택·값 복원) + ⑦ 결과 행·문구 (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` PR-B)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { MixedUseAreaInputs } from "@/components/calc/transfer/mixed-use/MixedUseAreaInputs";
import { MixedUseNblSection } from "@/components/calc/results/mixed-use/MixedUseNblSection";
import { MixedUseUnitCarveRow } from "@/components/calc/results/mixed-use/MixedUseUnitCarveRow";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MixedUseCommercialPart, MixedUseNonBusinessLandPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);

/** 주거 100 / 비주거 100 · 정착 100 · 토지 1000 — 수도권 주거 3배 한도 300 → 초과 */
const asset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    isMixedUseHouse: true,
    residentialFloorArea: "100",
    nonResidentialFloorArea: "100",
    buildingFootprintArea: "100",
    mixedUseTotalLandArea: "1000",
    mixedIsMetropolitanArea: true,
    mixedZoneType: "residential",
    ...over,
  }) as AssetForm;
const TD = "2024-06-01";

describe("⑤ 건물의 구분 위젯 — 세액에 닿을 때만 보인다", () => {
  it("주거 ≥ 50% + 배율 초과 → 두 선택지가 보이고 둘 다 미선택", () => {
    const { getByTestId } = render(<MixedUseAreaInputs asset={asset()} onChange={() => undefined} transferDate={TD} />);
    expect((getByTestId("mixed-unit-dong") as HTMLInputElement).checked).toBe(false);
    expect((getByTestId("mixed-unit-gu") as HTMLInputElement).checked).toBe(false);
  });
  it("초과가 없으면(토지 200) 숨는다", () => {
    const { queryByTestId } = render(<MixedUseAreaInputs asset={asset({ mixedUseTotalLandArea: "200" })} onChange={() => undefined} transferDate={TD} />);
    expect(queryByTestId("mixed-unit-gu")).toBeNull();
  });
  it("주거 50% 미만이면 숨는다(Q-2 안 B — 종전)", () => {
    const { queryByTestId } = render(<MixedUseAreaInputs asset={asset({ residentialFloorArea: "40" })} onChange={() => undefined} transferDate={TD} />);
    expect(queryByTestId("mixed-unit-gu")).toBeNull();
  });
  it("1구를 누르면 mixedBuildingUnit: gu 패치를 낸다 · 1동이면 dong", () => {
    let patch: Partial<AssetForm> = {};
    const { getByTestId } = render(<MixedUseAreaInputs asset={asset()} onChange={(p) => (patch = p)} transferDate={TD} />);
    fireEvent.click(getByTestId("mixed-unit-gu"));
    expect(patch).toEqual({ mixedBuildingUnit: "gu" });
    fireEvent.click(getByTestId("mixed-unit-dong"));
    expect(patch).toEqual({ mixedBuildingUnit: "dong" });
  });
  it("저장된 선택은 그대로 체크로 복원된다 · 숨겨져도 값은 지우지 않는다(다시 보이면 복원)", () => {
    const a = asset({ mixedBuildingUnit: "gu" });
    const shown = render(<MixedUseAreaInputs asset={a} onChange={() => undefined} transferDate={TD} />);
    expect((shown.getByTestId("mixed-unit-gu") as HTMLInputElement).checked).toBe(true);
    shown.unmount();
    const hidden = render(<MixedUseAreaInputs asset={{ ...a, mixedUseTotalLandArea: "200" }} onChange={() => undefined} transferDate={TD} />);
    expect(hidden.queryByTestId("mixed-unit-gu")).toBeNull();
  });
  it("접이식 안내에 §106②1호·2호 · 집행기준 -4 · 정확히 50% 경계 · 50% 미만 확인 필요가 적힌다", () => {
    const { container } = render(<MixedUseAreaInputs asset={asset()} onChange={() => undefined} transferDate={TD} />);
    const t = container.textContent ?? "";
    expect(t).toContain("「지방세법」 §106②1호");
    expect(t).toContain("「지방세법」 §106②2호");
    expect(t).toContain("집행기준 104의3-168의12-4");
    expect(t).toContain("정확히 50%이면 1세대1주택 비과세 판정(「소득세법 시행령」 §154③)은 주택 외 부분을 주택으로 보지 않지만");
    expect(t).toContain("확인 필요");
  });
  it("다가구 구획 선택(§155⑮ — 종결 결정)을 이 칸에 넣지 않는다", () => {
    const { container } = render(<MixedUseAreaInputs asset={asset()} onChange={() => undefined} transferDate={TD} />);
    expect(container.textContent).not.toContain("§155⑮");
  });
});

const nb = (over: Partial<MixedUseNonBusinessLandPart> = {}): MixedUseNonBusinessLandPart =>
  ({
    excessArea: 700, appliedMultiplier: 3, transferGain: 100_000_000, longTermDeductionRate: 0.3, longTermDeductionAmount: 30_000_000,
    incomeAmount: 70_000_000, additionalRate: 0.1, ...over,
  }) as MixedUseNonBusinessLandPart;

describe("⑦ 결과 — ④ 비사업용토지 섹션이 1구 근거를 «§154③ 본문»이 아니라 «§106②2호»로 적는다", () => {
  const view = (n: MixedUseNonBusinessLandPart) =>
    render(<MixedUseNblSection nb={n} landTransferGain={100_000_000} nonBusinessTransferRatio={0.7} commercialLandTransferGain={300_000_000} open onToggle={() => undefined} />);
  it("basis=unit_gu_106_2 → 전체 토지 기준 + 지방세법 §106②2호", () => {
    const t = view(nb({ excessBasis: { landArea: 1000, footprintArea: 100, wholeBuildingDeemedHouse: false, basis: "unit_gu_106_2" }, commercialLandTransferredGain: 210_000_000 })).container.textContent ?? "";
    expect(t).toContain("전체 토지 1,000㎡ - (건물 전체 정착면적 100㎡ × 3배)");
    expect(t).toContain("1구의 건물이고 주거용 면적이 전체의 50% 이상이라 토지 전부가 주택 부수토지(「지방세법 §106②2호」)");
    expect(t).not.toContain("시행령 §154③ 본문");
    expect(t).toContain("상가 부수토지분 양도차익 300,000,000 × 같은 비율");
  });
  it("OH-17(wholeBuildingDeemedHouse)은 종전 문구 그대로", () => {
    const t = view(nb({ excessBasis: { landArea: 1000, footprintArea: 100, wholeBuildingDeemedHouse: true }, commercialLandTransferredGain: 210_000_000 })).container.textContent ?? "";
    expect(t).toContain("주택 연면적이 더 커 토지 전부가 주택 부수토지(시행령 §154③ 본문)");
    expect(t).not.toContain("지방세법 §106②2호");
  });
});

describe("⑦ 결과 — 상가 «옮긴 몫» 행(MixedUseUnitCarveRow)", () => {
  const c = { landTransferGain: 300_000_000, nblCarvedLandGain: 210_000_000 } as MixedUseCommercialPart;
  it("옮긴 몫이 있으면 행을 그리고 건물분·나머지 토지분은 그대로 과세한다고 밝힌다", () => {
    const t = render(<MixedUseUnitCarveRow c={c} />).container.textContent ?? "";
    expect(t).toContain("④ 비사업용토지로 옮긴 몫");
    expect(t).toContain("210,000,000");
    expect(t).toContain("지방세법 §106②2호");
    expect(t).toContain("건물분과 나머지 토지분은 그대로 과세");
  });
  it("옮긴 몫이 없으면(1동·OH-17) 아무것도 그리지 않는다", () => {
    expect(render(<MixedUseUnitCarveRow c={{ landTransferGain: 1 } as MixedUseCommercialPart} />).container.textContent).toBe("");
  });
});
