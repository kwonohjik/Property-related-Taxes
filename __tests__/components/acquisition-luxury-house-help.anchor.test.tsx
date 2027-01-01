/**
 * anchor: 고급주택 안내 — 지방세법 시행령 §28④ (대통령령 제37060호, 2027.1.1. 시행) (B-8)
 *
 * KoreanLaw MCP(MST 294127): 시가표준액 12억 원 초과(1·2·4호), 수도권/수도권 외 면적 구분,
 * 2의2호·3호(엘리베이터·에스컬레이터·수영장) 삭제. 부칙 §4(시행 이후 성립분)·§8(수도권 공동주택 4호 경과조치).
 * 필수공용면적은 시행규칙 §6의2. 엔진은 사용자가 켠 선택을 그대로 쓰므로(세액 불변) 안내만 바뀐다.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { LUXURY_HOUSE_HELP } from "@/lib/calc/acquisition-luxury-house-help";
import { LuxuryDefinitionSection } from "@/app/help/acquisition-tax/sections/LuxuryDefinitionSection";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";

describe("A8-2 도움말 문구", () => {
  const cases: [string, () => string][] = [
    ["물건 상세 도움말", () => LUXURY_HOUSE_HELP],
    ["도움말 페이지", () => String(render(<LuxuryDefinitionSection />).container.textContent)],
  ];
  it.each(cases)("%s — 2027.1.1. 기준", (_n, text) => {
    const t = text();
    for (const s of ["2027.1.1.", "12억 원 초과", "331㎡", "497㎡", "662㎡", "993㎡", "245㎡", "368㎡", "411㎡", "부칙 §8"]) {
      expect(t, s).toContain(s);
    }
    expect(t).not.toContain("아직 그대로");
    expect(t).not.toContain("300㎡");
    // 부칙 §8 대상은 종전 4호 — 245·274는 같고 공용면적 제외에 한도가 없는 점이 다르다(MST 292159)
    expect(t).toContain("필수공용면적 한도 없음");
    expect(t).toContain("한 층이 245㎡를 넘으면 274㎡ 기준은 적용하지 않음");
  });
});

it("A8-1 — 수도권 공동주택 250㎡·10억: 고급주택 선택 여부에 따른 세액(12억 이하라 끄는 것이 맞다)", () => {
  const run = (isLuxuryProperty: boolean) =>
    calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 1_000_000_000,
      standardValue: 900_000_000, areaSqm: 250, houseCountAfter: 1, balancePaymentDate: "2027-03-02", isLuxuryProperty,
    }).totalTax;
  expect([run(false), run(true)]).toEqual([35_000_000, 123_000_000]);
});
