/**
 * anchor — ⑤ 겸용주택 주택분·상가분 상속·증여 부대비용 칸(3차 C-2 · 계획서 inheritance-incidental-remaining-closed.plan.md).
 * 노출 = ④ 전송 술어(`mixedInheritanceIncidentalShown`). 입력은 그 몫의 필드로 간다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { MixedUseInheritanceIncidentalCostFields } from "@/components/calc/transfer/mixed-use/MixedUseInheritanceIncidentalCostFields";
import { MixedUseStandardPriceInputs } from "@/components/calc/transfer/mixed-use/MixedUseStandardPriceInputs";

afterEach(() => cleanup());

const mu = (o: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(1), assetKind: "housing", isMixedUseHouse: true, acquisitionCause: "inheritance", acquisitionDate: "2010-03-01", inheritanceStartDate: "2010-03-01", ...o }) as AssetForm;
const fields = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-field]")).map((e) => e.getAttribute("data-field"));

describe("UF3-3 겸용 주택분·상가분 칸", () => {
  it("상속 — 주택분·상가분 2칸 · 입력은 그 몫 필드로", () => {
    const onChange = vi.fn();
    const c = render(<MixedUseInheritanceIncidentalCostFields asset={mu()} onChange={onChange} />).container;
    expect(fields(c)).toEqual(["mixedHousingInheritanceIncidentalCost", "mixedCommercialInheritanceIncidentalCost"]);
    const input = c.querySelector('input[data-field="mixedCommercialInheritanceIncidentalCost"], [data-field="mixedCommercialInheritanceIncidentalCost"] input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "30000000" } });
    expect(onChange).toHaveBeenCalledWith({ mixedCommercialInheritanceIncidentalCost: expect.stringContaining("3") });
  });
  it("증여 — 라벨 「증여」 · 매매·부담부증여 — 칸 없음", () => {
    const c = render(<MixedUseInheritanceIncidentalCostFields asset={mu({ acquisitionCause: "gift" })} onChange={() => {}} />).container;
    expect(c.textContent).toContain("주택분 증여 취득세 등 부대비용");
    cleanup();
    expect(render(<MixedUseInheritanceIncidentalCostFields asset={mu({ acquisitionCause: "purchase" })} onChange={() => {}} />).container.innerHTML).toBe("");
    cleanup();
    expect(render(<MixedUseInheritanceIncidentalCostFields asset={mu({ transferType: "burdened_gift" } as Partial<AssetForm>)} onChange={() => {}} />).container.innerHTML).toBe("");
  });
  it("화면 위치 — 겸용 기준시가 입력 영역에 1회 마운트", () => {
    const c = render(<MixedUseStandardPriceInputs asset={mu()} onChange={() => {}} transferDate="2024-08-20" useEstimatedAcquisition={false} transferSectionNum={2} acqSectionNum={3} jibun="" />).container;
    expect(c.querySelectorAll('[data-testid="mixed-inheritance-incidental-cost"]').length).toBe(1);
  });
});
