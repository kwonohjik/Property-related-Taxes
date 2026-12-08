/**
 * RO2612 별건 2 — 도시지역분 대상 범위(지방세법 §112①·시행령 §111) 화면 경로.
 * ⑤ Step0 「도시지역 내 소재」 토글은 선박·항공기에서 숨는다 · ④ 선박·항공기는 isUrbanArea false 전송 ·
 * ⑦ 도시지역분이 0이면 결과 카드의 도시지역분 행이 숨고 엔진 고지가 안내 목록에 실린다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step0 } from "@/components/calc/property/Step0";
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
  it("land — 지목 제외 안내 있음", () => {
    renderStep0(form({ objectType: "land" }));
    expect(screen.getByText(qualifier, { exact: false })).toBeTruthy();
  });
  it.each(["housing", "building"] as const)("%s — 지목 제외 안내 없음", (objectType) => {
    renderStep0(form({ objectType }));
    expect(screen.queryByText(qualifier, { exact: false })).toBeNull();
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
