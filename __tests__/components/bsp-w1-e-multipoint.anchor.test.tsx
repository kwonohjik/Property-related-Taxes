/**
 * anchor — 건물 기준시가 리뷰(2026-11-30) 묶음 E: N시점 일괄 모달 (F-26 · F-43).
 *
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * - F-26: 계산한 뒤 입력(공시지가·구조·용도·연면적·신축연도)을 고치고 재계산 없이 「모두 적용」을
 *         누르면 건물값은 옛 결과, 공시지가는 고친 값이 함께 되돌려써져 같은 시점의 건물분·토지분이
 *         서로 다른 공시지가를 근거로 하게 됐다. → 입력을 고치면 결과를 지워 재계산을 요구한다.
 * - F-43: 겸용 부분 행의 주택/상가 구분이 native `<button>` 세그먼트(선택 상태 비노출)였다.
 *         → `RadioCardGroup`(라디오 — 선택 상태가 보조기기에 노출된다).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MultiPointBuildingStdPriceModal } from "@/components/calc/building-std-price/MultiPointBuildingStdPriceModal";
import type { MultiPointStdPriceApply } from "@/components/calc/building-std-price/MultiPointBuildingStdPriceModal";
import { computePhdThreePointStdPrice } from "@/lib/calc/phd-building-std-batch";

// 구조·용도 Select(포털 팝업) 대신 같은 value/onChange 계약의 input — 모달 상태 로직은 실물.
vi.mock("@/components/calc/building-std-price/BuildingStructureSelect", () => ({
  BuildingStructureSelect: (p: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="구조" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/calc/building-std-price/BuildingUsageSelect", () => ({
  BuildingUsageSelect: (p: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="용도" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));

afterEach(cleanup);

const BUILT = 2010;
const AREA = 100;
const engineTransferHousing = (landPricePerM2: number) =>
  computePhdThreePointStdPrice({
    building: {
      builtYear: BUILT,
      parts: [{ floorArea: AREA, category: "housing", transfer: { structureKey: "rc", usageNo: 1 } }],
    },
    transfer: { year: 2025, landPricePerM2 },
  }).transfer?.housing;

function openTransferOnly(onApply: (v: MultiPointStdPriceApply) => void) {
  render(
    <MultiPointBuildingStdPriceModal
      points={[{ key: "transfer", label: "양도시", year: 2025, landPricePerM2: "2000000" }]}
      onApply={onApply}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "1시점 건물기준시가 일괄 계산" }));
  fireEvent.change(screen.getByPlaceholderText("신축연도 (4자리)"), { target: { value: String(BUILT) } });
  fireEvent.change(screen.getByLabelText("구조"), { target: { value: "rc" } });
  fireEvent.change(screen.getByLabelText("용도"), { target: { value: "1" } });
  fireEvent.change(screen.getByPlaceholderText("연면적"), { target: { value: String(AREA) } });
  fireEvent.click(screen.getByRole("button", { name: "1시점 계산하기" }));
}

const landPriceInput = () => screen.getByPlaceholderText("원/㎡");

describe("F-26 일괄 모달 — 계산 뒤 입력을 고치면 옛 결과를 적용하지 않는다", () => {
  it("전제: 공시지가 2,000,000 ↔ 3,200,000 은 양도시 건물 기준시가가 다르다", () => {
    expect(engineTransferHousing(2_000_000)).not.toBe(engineTransferHousing(3_200_000));
  });

  it("공시지가를 고치면 결과·「모두 적용」이 사라지고, 재계산하면 건물값·공시지가가 짝이 맞는다", () => {
    const onApply = vi.fn();
    openTransferOnly(onApply);
    expect(screen.getByRole("button", { name: /모두 적용/ })).toBeTruthy();

    fireEvent.change(landPriceInput(), { target: { value: "3200000" } });
    // 옛 입력(2,000,000)으로 낸 결과는 더는 적용할 수 없다
    expect(screen.queryByRole("button", { name: /모두 적용/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "1시점 계산하기" }));
    fireEvent.click(screen.getByRole("button", { name: /모두 적용/ }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const v = onApply.mock.calls[0][0] as MultiPointStdPriceApply;
    expect(v.landPrices?.transfer).toBe("3200000");
    expect(v.transfer?.housing).toBe(engineTransferHousing(3_200_000));
  });

  it.each([
    ["신축연도", () => fireEvent.change(screen.getByPlaceholderText("신축연도 (4자리)"), { target: { value: "2012" } })],
    ["연면적", () => fireEvent.change(screen.getByPlaceholderText("연면적"), { target: { value: "120" } })],
    ["구조", () => fireEvent.change(screen.getByLabelText("구조"), { target: { value: "brick" } })],
    ["부분 추가", () => fireEvent.click(screen.getByRole("button", { name: "+ 부분 추가" }))],
  ])("%s 를 고쳐도 결과가 지워진다", (_l, edit) => {
    openTransferOnly(() => {});
    expect(screen.getByRole("button", { name: /모두 적용/ })).toBeTruthy();
    edit();
    expect(screen.queryByRole("button", { name: /모두 적용/ })).toBeNull();
  });
});

describe("F-43 겸용 부분 행 주택/상가 구분 — RadioCardGroup", () => {
  it("구분이 라디오로 렌더되고 선택 상태가 노출되며, 바꾸면 행 카테고리가 바뀐다", () => {
    render(
      <MultiPointBuildingStdPriceModal
        points={[{ key: "transfer", label: "양도시", year: 2025, landPricePerM2: "" }]}
        onApply={() => {}}
        enableCommercial
        housingFloorAreaPrefill="50"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /건물기준시가 일괄 계산/ }));
    expect(screen.queryByRole("button", { name: "주택" })).toBeNull();
    expect(screen.queryByRole("button", { name: "상가" })).toBeNull();
    const housing = screen.getByRole("radio", { name: "주택" }) as HTMLInputElement;
    const commercial = screen.getByRole("radio", { name: "상가" }) as HTMLInputElement;
    expect(housing.checked).toBe(true);
    expect(commercial.checked).toBe(false);
    expect(screen.getByRole("radiogroup", { name: "부분 1 구분" })).toBeTruthy();

    fireEvent.click(commercial);
    expect((screen.getByRole("radio", { name: "상가" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: "주택" }) as HTMLInputElement).checked).toBe(false);
  });
});
