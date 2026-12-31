/**
 * 종합부동산세 2027·2028 귀속 — 화면 문구가 귀속연도의 세율을 말하는지(법률 제22153호).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { useComprehensiveWizardStore, defaultFormData } from "@/lib/stores/comprehensive-wizard-store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({
  useUserProfile: () => ({ mode: "individual", loading: false }),
}));
afterEach(cleanup);

function step1(year: string, over: Partial<typeof defaultFormData> = {}) {
  useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear: year, ...over } });
  render(<Step1Basic />);
  return document.body.textContent ?? "";
}

describe("1단계 연도 안내", () => {
  it("2026: 종전 세율, 개정 고지 없음", () => {
    const t = step1("2026");
    expect(t).toContain("2주택 이하 0.5%~2.7%");
    expect(t).not.toContain("제22153호");
  });
  it("2027: 0.5%~3.5%, 비율 70%, 세액공제 한도", () => {
    const t = step1("2027");
    expect(t).toContain("2주택 이하 0.5%~3.5%");
    expect(t).toContain("공정시장가액비율 (주택분): 70%");
    expect(t).toContain("한도 800만원");
    expect(t).not.toContain("아직 계산에 반영되지 않았습니다");
  });
  it("1세대 1주택자를 켜면 재산세 60% 고지가 나온다 — 2027부터", () => {
    expect(step1("2027", { isOneHouseOwner: true })).toContain("본칙 60%로 계산");
    cleanup();
    expect(step1("2027")).not.toContain("본칙 60%로 계산");
    cleanup();
    expect(step1("2026", { isOneHouseOwner: true })).not.toContain("본칙 60%로 계산");
  });
  it("2028: 주택 수와 관계없는 세율", () => {
    const t = step1("2028");
    expect(t).toContain("주택 수와 관계없이 0.5%~5.0%");
    expect(t).not.toContain("3주택 이상 12억 초과 중과");
  });
  it("일반법인 단일세율: 2027 3.5%/5.0%, 2028 5.0%", () => {
    const corp = { taxpayerType: "corporate", corporateHousingType: "general_corp" } as const;
    expect(step1("2027", corp)).toContain("2주택 이하 3.5% / 3주택 이상 5.0%");
    cleanup();
    expect(step1("2028", corp)).toContain("주택 수와 관계없이 5.0%");
  });
  it("공공주택사업자: 2027 2주택 이하 표, 2028 §9①2호", () => {
    const corp = { taxpayerType: "corporate", corporateHousingType: "public_housing_operator" } as const;
    expect(step1("2027", corp)).toContain("2주택 이하 표");
    cleanup();
    const t = step1("2028", corp);
    expect(t).toContain("§9①2호 누진세율(주택 수 무관)");
    expect(t).not.toContain("2주택 이하 표");
  });
});

describe("4단계 종합합산 토지 안내", () => {
  it.each([["2027", "세율 1%~3%"], ["2028", "세율 1%~4%"]])("%s → %s", { timeout: 30_000 }, async (year, text) => {
    useComprehensiveWizardStore.setState({ currentStep: 3, result: null, formData: { ...defaultFormData, assessmentYear: year } });
    const { default: Page } = await import("@/app/calc/comprehensive-tax/page");
    render(<Page />);
    expect(document.body.textContent).toContain(text);
  });
});

describe("결과 — 3주택 배지의 조문", () => {
  const view = (year: number) => {
    const result = calculateComprehensiveTax({
      assessmentYear: year,
      isOneHouseOwner: false,
      properties: [15, 10, 6].map((v, i) => ({ propertyId: `p${i}`, assessedValue: v * 100_000_000 })),
    });
    render(<ComprehensiveTaxResultView result={result} />);
    return document.body.textContent ?? "";
  };
  it("2026 §9①2호 · 2027 §9①1호나목 · 2028 배지 없음", () => {
    expect(view(2026)).toContain("3주택 이상 중과세율 적용 (§9①2호");
    cleanup();
    const y27 = view(2027);
    expect(y27).toContain("3주택 이상 중과세율 적용 (§9①1호나목");
    expect(y27).toContain("하한 70%로 계산했습니다");
    cleanup();
    expect(view(2028)).not.toContain("3주택 이상 중과세율 적용");
  });
});
