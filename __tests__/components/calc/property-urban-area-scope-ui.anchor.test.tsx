/**
 * RO2612 별건 2 — 도시지역분 대상 범위(지방세법 §112①·시행령 §111) 화면 경로.
 * ⑤ Step0 「도시지역 내 소재」 토글은 선박·항공기에서 숨는다 · ④ 선박·항공기는 isUrbanArea false 전송 ·
 * ⑦ 도시지역분이 0이면 결과 카드의 도시지역분 행이 숨고 엔진 고지가 안내 목록에 실린다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step0 } from "@/components/calc/property/Step0";
import { Step1 } from "@/components/calc/property/Step1";
import { Step3 } from "@/components/calc/property/Step3";
import { INITIAL_FORM, type FormState } from "@/components/calc/property/shared";
import { buildPropertyTaxRequestBody } from "@/components/calc/property/shared";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE } from "@/lib/tax-engine/property-tax-urban-cap";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const form = (p: Partial<FormState>): FormState => ({ ...INITIAL_FORM, publishedPrice: "1,000,000,000", isUrbanArea: true, ...p });
const renderStep0 = (f: FormState) =>
  render(<Step0 form={f} onChange={vi.fn()} onReset={vi.fn()} publishedPrice={f.publishedPrice} onPublishedPriceChange={vi.fn()} />);

describe("⑤ Step0 — 도시지역 토글", () => {
  it.each(["vessel", "aircraft"] as const)("%s — 토글 없음", (objectType) => {
    renderStep0(form({ objectType }));
    expect(screen.queryByText("도시지역 내 소재")).toBeNull();
  });

  it.each(["housing", "building", "land"] as const)("%s — 토글 있음", (objectType) => {
    renderStep0(form({ objectType }));
    expect(screen.getByText("도시지역 내 소재")).toBeTruthy();
  });
});

describe("⑤ Step0 — 토지 토글 설명에 시행령 §111 1호 지목 제외 안내", () => {
  const qualifier = "지목이 전·답·과수원·목장용지·임야인 토지는 원칙적으로 대상 아님";
  // RO2612 별건 3 — 종합합산·별도합산은 Step1에서 지목을 묻는다(분리과세는 유형 선택으로 가르므로 묻지 않는다 — 조건부 문구)
  const askNext = "종합합산·별도합산이면 다음 단계에서 지목을 묻습니다";
  it("land — 지목 제외 안내 + 「종합합산·별도합산이면 다음 단계에서 묻습니다」 조건부 문구", () => {
    renderStep0(form({ objectType: "land" }));
    expect(screen.getByText(qualifier, { exact: false })).toBeTruthy();
    expect(screen.getByText(askNext, { exact: false })).toBeTruthy();
  });
  it.each(["housing", "building"] as const)("%s — 지목 제외 안내 없음", (objectType) => {
    renderStep0(form({ objectType }));
    expect(screen.queryByText(qualifier, { exact: false })).toBeNull();
    expect(screen.queryByText(askNext, { exact: false })).toBeNull();
  });
});

describe("⑤ Step1 — 지목 질문(시행령 §111 1호 · RO2612 별건 3)", () => {
  const values = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>('input[name="urbanExcludedLandCategory"]')).map((i) => i.value);
  it.each(["comprehensive_aggregate", "separate_aggregate"] as const)("도시지역 + %s — 예/아니오/모름 3지선다 · 기본 선택 없음", (landTaxType) => {
    render(<Step1 form={form({ objectType: "land", landTaxType })} onChange={vi.fn()} />);
    expect(screen.getByTestId("pt-urban-land-category")).toBeTruthy();
    expect(values()).toEqual(["yes", "no", "unknown"]);
    expect(document.querySelector('input[name="urbanExcludedLandCategory"]:checked')).toBeNull();
  });
  it.each([
    ["도시지역 아님", { objectType: "land", landTaxType: "comprehensive_aggregate", isUrbanArea: false }],
    ["분리과세", { objectType: "land", landTaxType: "separated" }],
    ["유형 미선택", { objectType: "land", landTaxType: "" }],
  ] as [string, Partial<FormState>][])("%s — 질문 없음", (_l, p) => {
    render(<Step1 form={form(p)} onChange={vi.fn()} />);
    expect(screen.queryByTestId("pt-urban-land-category")).toBeNull();
  });
  it("「예」 선택 → onChange({ urbanExcludedLandCategory: \"yes\" })", () => {
    const onChange = vi.fn();
    render(<Step1 form={form({ objectType: "land", landTaxType: "comprehensive_aggregate" })} onChange={onChange} />);
    screen.getByTestId("pt-urban-land-category-yes").click();
    expect(onChange).toHaveBeenCalledWith({ urbanExcludedLandCategory: "yes" });
  });
});

describe("⑤ Step3 — 지목 「예」면 직전연도 도시지역분 칸이 사라진다(상한 대상 아님 · ⑧·⑫·④와 같은 술어)", () => {
  const urbanLabel = () => screen.queryByText("직전연도 도시지역분 (원)");
  const land = { objectType: "land", landTaxType: "comprehensive_aggregate", otherComprehensiveValue: "0", taxCapMode: "direct" } as const;
  it.each([["no", true], ["unknown", true], ["", true], ["yes", false]] as const)("답 %s → 칸 %s", (answer, shown) => {
    render(<Step3 form={form({ ...land, urbanExcludedLandCategory: answer })} onChange={vi.fn()} />);
    expect(!!urbanLabel()).toBe(shown);
  });
});

describe("④ request-body — 선박·항공기는 isUrbanArea false(stale true 차단)", () => {
  it.each([
    ["vessel", false],
    ["aircraft", false],
    ["building", true],
    ["housing", true],
    ["land", true],
  ] as const)("%s → %s", (objectType, expected) => {
    expect(buildPropertyTaxRequestBody(form({ objectType })).isUrbanArea).toBe(expected);
  });
});

describe("⑦ 결과 카드 — 도시지역분 0이면 행이 숨는다", () => {
  it("분리과세 농지 + 도시지역 — 도시지역분 행 없음 · 저율 토지 고지 표시", () => {
    const result = calculatePropertyTax({
      objectType: "land", landTaxType: "separated", publishedPrice: 1_000_000_000, isUrbanArea: true,
      targetDate: "2026-06-01", separateTaxationItem: { isFarmland: true },
    } as PropertyTaxInput);
    expect(result.surtax.urbanAreaTax).toBe(0);
    render(<PropertyTaxResultView result={result} />);
    expect(screen.queryByText("도시지역분")).toBeNull();
    expect(screen.getByText(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE, { exact: false })).toBeTruthy();
  });
});

describe("⑦ 결과 카드 — 종합합산 지목 「예」(RO2612 별건 3)", () => {
  it("도시지역분 행 없음 · 환지 단서 고지 표시", () => {
    const result = calculatePropertyTax({
      objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, isUrbanArea: true,
      targetDate: "2026-06-01", urbanExcludedLandCategory: "yes",
    } as PropertyTaxInput);
    expect(result.surtax.urbanAreaTax).toBe(0);
    render(<PropertyTaxResultView result={result} />);
    expect(screen.queryByText("도시지역분")).toBeNull();
    expect(screen.getByText(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE, { exact: false })).toBeTruthy();
  });
});
