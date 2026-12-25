/**
 * 종합부동산세법 §8 항 번호 — 2027 귀속부터 ②~⑤가 ③~⑥으로 밀렸다(법률 제22153호).
 */
import { describe, it, expect } from "vitest";
import { renumberSection8, section8Ref } from "@/lib/tax-engine/comprehensive-section8-number";
import { section8para4RequirementIssue } from "@/lib/tax-engine/comprehensive-s84-requirements";
import { rateCountExclusionIssue } from "@/lib/tax-engine/comprehensive-rate-count-requirements";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveProperty, ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;

describe("번호 변환", () => {
  it.each([["②", "③"], ["③", "④"], ["④", "⑤"], ["⑤", "⑥"]] as const)("§8%s → 2026 그대로, 2027 §8%s", (old, next) => {
    expect(section8Ref(2026, old)).toBe(`§8${old}`);
    expect(section8Ref(2027, old)).toBe(`§8${next}`);
    expect(section8Ref(2030, old)).toBe(`§8${next}`);
  });
  it("한 번만 밀고, §8①·§9④·연도 모름은 건드리지 않는다", () => {
    expect(renumberSection8("§8②·§8③, §8①1호, §9④, 시행령 §4①", 2027)).toBe("§8③·§8④, §8①1호, §9④, 시행령 §4①");
    expect(renumberSection8("§8④", NaN)).toBe("§8④");
  });
});

describe("결과 문장", () => {
  const p = (id: string, over: Partial<ComprehensiveProperty> = {}): ComprehensiveProperty => ({ propertyId: id, assessedValue: 10 * EOK, residenceStatus: "non_resident", ...over });
  const run = (year: number, over: Partial<ComprehensiveTaxInput>) => calculateComprehensiveTax({ assessmentYear: year, isOneHouseOwner: false, properties: [p("a")], ...over });
  const dorm: Partial<ComprehensiveProperty> = { exclusionType: "dormitory", area: 80, location: "non_metro", otherInfo: { section4Facts: { dorm: true } } };
  const texts = (year: number) => {
    const mixed = run(year, { properties: [p("a"), p("b"), p("c", { section8para4Type: "inherited_house" }), p("x", dorm)] });
    const corp = run(year, { taxpayerType: "corporate", corporateHousingType: "public_housing_operator" });
    return [...mixed.warnings, ...corp.warnings, ...mixed.aggregationExclusion.propertyResults.map((r) => r.reason)].join("\n");
  };
  it("의제 불성립·법인 서류 제출·합산배제 사유가 귀속연도 번호를 쓴다", () => {
    const y26 = texts(2026);
    expect(y26).toContain("§8④ 1세대1주택자 의제는");
    expect(y26).toContain("§8③ 보유현황 신고기간");
    expect(y26).toContain("종합부동산세법 §8②2호, 시행령 §4①");
    const y27 = texts(2027);
    expect(y27).toContain("§8⑤ 1세대1주택자 의제는");
    expect(y27).toContain("§8④ 보유현황 신고기간");
    expect(y27).toContain("종합부동산세법 §8③2호, 시행령 §4①");
  });
});

describe("입력 검증 문장", () => {
  it("의제 요건·세율 주택 수 제외", () => {
    const s84 = (y: number) => section8para4RequirementIssue({ section8para4Type: "temporary_two_house", assessedValue: EOK }, y, `${y}-06-01`);
    expect(s84(2026)).toContain("§8④2호");
    expect(s84(2027)).toContain("§8⑤2호");
    const rc = (y: number) => rateCountExclusionIssue({ rateCountExclusionType: "unlicensed_land", section8para4Type: "inherited_house" } as Parameters<typeof rateCountExclusionIssue>[0], y, `${y}-06-01`);
    expect(rc(2026)).toContain("§8④2~4호");
    expect(rc(2027)).toContain("§8⑤2~4호");
  });
});
