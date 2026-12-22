/**
 * anchor — ⑤ 일반건물 토지분·건물분 상속·증여 부대비용 칸(3차 C-1 · 계획서 inheritance-incidental-remaining-closed.plan.md).
 * 노출 = ④ 전송 술어(`gbInheritanceIncidentalPartState`). 입력은 그 파트 필드로 간다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { GbInheritanceIncidentalCostFields } from "@/components/calc/transfer/GbInheritanceIncidentalCostFields";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { GbResultBlocks } from "@/components/calc/results/transfer/GbResultBlocks";
import type { GbBlockView } from "@/components/calc/results/transfer/gb-result-block-views";

afterEach(() => cleanup());

const gb = (o: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1), assetKind: "general_building", acquisitionCause: "inheritance", gbBuildingAcquisitionCause: "inheritance",
    acquisitionDate: "2005-05-01", hasSeperateLandAcquisitionDate: false, ...o,
  }) as AssetForm;
const fields = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-field]")).map((e) => e.getAttribute("data-field"));

describe("UF3-1 일반건물 파트 칸", () => {
  it("둘 다 상속 — 토지·건물 칸 2개 · 입력은 그 파트 필드로", () => {
    const onChange = vi.fn();
    const c = render(<GbInheritanceIncidentalCostFields asset={gb()} onChange={onChange} />).container;
    expect(fields(c)).toEqual(["gbLandInheritanceIncidentalCost", "gbBuildingInheritanceIncidentalCost"]);
    expect(c.textContent).toContain("토지분 상속 취득세 등 부대비용");
    const input = c.querySelector('[data-field="gbBuildingInheritanceIncidentalCost"] input, input[data-field="gbBuildingInheritanceIncidentalCost"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "4000000" } });
    expect(onChange).toHaveBeenCalledWith({ gbBuildingInheritanceIncidentalCost: expect.stringContaining("4") });
  });
  it("토지 상속 + 건물 매매 — 토지 칸만 · 분리 OFF 증여 — 칸 없이 안내 · 부담부증여·매매 — 아무것도 없음", () => {
    const c1 = render(<GbInheritanceIncidentalCostFields asset={gb({ gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: true })} onChange={() => {}} />).container;
    expect(fields(c1)).toEqual(["gbLandInheritanceIncidentalCost"]);
    cleanup();
    const c2 = render(<GbInheritanceIncidentalCostFields asset={gb({ acquisitionCause: "gift", gbBuildingAcquisitionCause: "gift" })} onChange={() => {}} />).container;
    expect(fields(c2)).toEqual([]);
    expect(c2.querySelector('[data-testid="gb-inheritance-incidental-cost-bundled-gift"]')).not.toBeNull();
    cleanup();
    const c3 = render(<GbInheritanceIncidentalCostFields asset={gb({ transferType: "burdened_gift" } as Partial<AssetForm>)} onChange={() => {}} />).container;
    expect(c3.innerHTML).toBe("");
    cleanup();
    const c4 = render(<GbInheritanceIncidentalCostFields asset={gb({ acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase" })} onChange={() => {}} />).container;
    expect(c4.innerHTML).toBe("");
  });
  it("화면 위치 — 일반건물 취득 섹션에 마운트(자산 단위 칸은 없음)", () => {
    const c = render(<CompanionAcquisitionCauseSection asset={gb()} onChange={() => {}} isNewConstruction={false} />).container;
    expect(c.querySelectorAll('[data-testid="gb-inheritance-incidental-cost"]').length).toBe(1);
    expect(c.querySelector('[data-field="inheritanceIncidentalCost"]')).toBeNull();
  });
});

describe("UF3-2 결과 블록 — 「상속개시일 평가액」 라벨 옆 부대비용 표시(리뷰 M-1)", () => {
  it("카드 echo가 있는 파트만 「+ 취득세 등 부대비용」", () => {
    const view = {
      detail: {
        acquisitionByInheritance: true, buildingAcquisitionByInheritance: true,
        assetCards: [
          { propertyId: "land", propertyType: "land", inheritanceIncidentalCost: 6_000_000 },
          { propertyId: "building", propertyType: "general_building_unit" },
        ],
      },
      asset: undefined,
      partAcquisitionPrice: (k: "land" | "building") => (k === "land" ? 306_000_000 : 100_000_000),
    } as unknown as GbBlockView;
    const c = render(<GbResultBlocks view={view} />).container;
    const notes = c.querySelectorAll('[data-testid="gb-inherited-incidental-note"]');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toContain("6,000,000");
  });
});
