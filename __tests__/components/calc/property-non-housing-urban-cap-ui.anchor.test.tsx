/**
 * RO2612 prop-122-urban-cap — ⑤ Step3 직전 도시지역분 칸 · ⑦ 결과 카드 도시지역분 상한 행.
 * 칸은 상한 대상(건축물·토지 — 분리과세 저율 제외)·도시지역·이관분 없는 direct에서만 보인다(⑧·⑫·엔진과 같은 술어).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step3 } from "@/components/calc/property/Step3";
import { INITIAL_FORM, type FormState } from "@/components/calc/property/shared";
import { buildPropertyTaxRequestBody } from "@/components/calc/property/shared";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

afterEach(cleanup);

const form = (p: Partial<FormState>): FormState => ({ ...INITIAL_FORM, publishedPrice: "1,500,000,000", isUrbanArea: true, ...p });
const urbanLabel = () => screen.queryByText("직전연도 도시지역분 (원)");
// 별도합산 공업지역 1,000㎡·바닥 100㎡ — 기준면적 초과분이 종합합산으로 넘어간다(이관분 있음)
const SA_TRANSFERRED: Partial<FormState> = {
  objectType: "land", landTaxType: "separate_aggregate", saZoningDistrict: "industrial", saLandArea: "1000", saBuildingFloorArea: "100",
  saBuildingPermit: "yes", otherSeparateAggregateValue: "0", otherComprehensiveValue: "0",
};

describe("⑤ Step3 — 직전연도 도시지역분 칸", () => {
  it("건축물·도시·direct — 본세 라벨이 「직전연도 재산세 본세」로 좁혀지고 도시지역분 칸이 보인다", () => {
    render(<Step3 form={form({ objectType: "building" })} onChange={vi.fn()} />);
    expect(screen.getByText("직전연도 재산세 본세 (원)")).toBeTruthy();
    expect(screen.getByText(/도시지역분·지방교육세·지역자원시설세는 넣지 않습니다/)).toBeTruthy();
    expect(urbanLabel()).toBeTruthy();
  });

  it.each([
    ["도시지역 아님", { objectType: "building", isUrbanArea: false }],
    ["선박", { objectType: "vessel" }],
    ["항공기", { objectType: "aircraft" }],
    ["분리과세 농지", { objectType: "land", landTaxType: "separated", stSeparatedType: "farmland" }],
    ["recompute", { objectType: "building", taxCapMode: "recompute" }],
    ["별도합산 이관분 있음·direct", { ...SA_TRANSFERRED, taxCapMode: "direct" }],
  ] as [string, Partial<FormState>][])("%s — 칸 없음", (_, p) => {
    render(<Step3 form={form(p)} onChange={vi.fn()} />);
    expect(urbanLabel()).toBeNull();
  });

  it("별도합산 이관분 있음·direct — 칸 없이 「직접 입력한 직전연도 세액은 세부담상한에 쓰지 않습니다」 안내(④도 안 보낸다)", () => {
    render(<Step3 form={form({ ...SA_TRANSFERRED, taxCapMode: "direct", previousYearUrbanTax: "50,000" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("land-split-direct-cap-note")).toBeTruthy();
    expect(buildPropertyTaxRequestBody(form({ ...SA_TRANSFERRED, taxCapMode: "direct", previousYearUrbanTax: "50,000" })).previousYearUrbanTax).toBeUndefined();
  });

  it.each([
    ["건축물", { objectType: "building" }, true],
    ["별도합산 이관분 있음(엔진이 도시지역분도 재산정)", SA_TRANSFERRED, true],
    ["도시지역 아님", { objectType: "building", isUrbanArea: false }, false],
  ] as [string, Partial<FormState>, boolean][])("recompute 안내 — %s: 도시지역분 재산정 문장 %s", (_, p, shown) => {
    render(<Step3 form={form({ ...p, taxCapMode: "recompute" })} onChange={vi.fn()} />);
    expect(screen.queryByText(/도시지역분도 직전 과세표준에 1천분의 1.4를 적용해 따로 재산정/) !== null).toBe(shown);
  });

  it("직전 본세 빈칸이어도 도시지역분 칸은 보이고, 입력값은 ④에 실린다(Step3 칸 조건 ≡ ④ 전송 조건)", () => {
    const f = form({ objectType: "building", previousYearTax: "", previousYearUrbanTax: "700,000" });
    render(<Step3 form={f} onChange={vi.fn()} />);
    expect(urbanLabel()).toBeTruthy();
    expect(buildPropertyTaxRequestBody(f).previousYearUrbanTax).toBe(700_000);
  });
});

describe("⑦ 결과 카드 — 도시지역분 산출 → 세부담상한 두 줄", () => {
  it("direct 상한 — 산출 1,470,000 · 상한 1,050,000 · 직전 도시지역분 산식", () => {
    const result = calculatePropertyTax({
      objectType: "building", buildingType: "general", publishedPrice: 1_500_000_000, isUrbanArea: true,
      targetDate: "2026-06-01", previousYearTax: 1_000_000, previousYearUrbanTax: 700_000,
    } as PropertyTaxInput);
    render(<PropertyTaxResultView result={result} />);
    expect(screen.getByText("도시지역분 산출")).toBeTruthy();
    expect(screen.getByText("도시지역분 세부담상한 (상한율 150%)")).toBeTruthy();
    expect(screen.getByText(/직전 도시지역분 700,000 × 150%/)).toBeTruthy();
  });

  it("상한 정보가 없으면 종전 한 줄 「도시지역분」", () => {
    const result = calculatePropertyTax({
      objectType: "building", buildingType: "general", publishedPrice: 1_500_000_000, isUrbanArea: true, targetDate: "2026-06-01",
    } as PropertyTaxInput);
    render(<PropertyTaxResultView result={result} />);
    expect(screen.getByText("도시지역분")).toBeTruthy();
    expect(screen.queryByText("도시지역분 산출")).toBeNull();
  });
});
