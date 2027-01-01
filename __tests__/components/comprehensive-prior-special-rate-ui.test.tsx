/**
 * 직전연도 재산세상당액 §111의2 1세대 1주택 특례세율 — 화면 표시 (산출근거 카드 · 부표 각주 · 토글 안내).
 *
 * 엔진 echo(oneHouseSpecialApplied·appliedRate·progressiveDeduction)만 읽는다 — 화면이 구간을 재계산하지 않는다.
 * 앵커: 2022 귀속 · 직전 8.8억 1주택(과표 5.28억) → 특례 0.35% − 630,000 = 1,218,000 / 표준 0.4% − 630,000 = 1,482,000.
 */
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { ComprehensiveFilingFormBuppyo5Sub } from "@/components/calc/results/comprehensive-filing/ComprehensiveFilingFormBuppyo5Sub";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { isPriorOneHouseSpecialRateYear } from "@/lib/calc/comprehensive-prior-special-rate";
import type { ComprehensiveTaxInput, ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";

vi.mock("@/lib/storage/use-user-profile", () => ({
  useUserProfile: () => ({ mode: "individual", loading: false }),
}));

afterEach(cleanup);

function run(priorValue: number): ComprehensiveTaxResult {
  const input: ComprehensiveTaxInput = {
    assessmentYear: 2022,
    isOneHouseOwner: true,
    birthDate: new Date("1955-03-01"),
    acquisitionDate: new Date("2012-01-01"),
    properties: [{ propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" }],
    previousYearAuto: {
      assessedValue: priorValue,
      isOneHouseOwner: true,
      birthDate: new Date("1955-03-01"),
      acquisitionDate: new Date("2012-01-01"),
    },
  };
  return calculateComprehensiveTax(input);
}

/** 이력 저장분 모사 — 신규 echo 3필드가 없는 결과 */
function stripEcho(r: ComprehensiveTaxResult): ComprehensiveTaxResult {
  const c = structuredClone(r);
  for (const l of c.previousYearEquivalent!.detail.propertyTaxBreakdown!) {
    delete l.oneHouseSpecialApplied;
    delete l.appliedRate;
    delete l.progressiveDeduction;
  }
  return c;
}

function cardText(result: ComprehensiveTaxResult): string {
  render(<HousingPayableTaxCalcCard result={result} />);
  fireEvent.click(screen.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }));
  return screen.getByTestId("housing-payable-calc").textContent ?? "";
}

describe("산출근거 카드 ⑤나 ① — 주택별 행", () => {
  it("SP-1 직전 8.8억(특례) → 특례세율 0.35% − 630,000원 = 1,218,000원 + 특례 라벨·조문", () => {
    const r = run(880_000_000);
    expect(r.previousYearEquivalent!.propertyTaxEquiv).toBe(1_218_000);
    const t = cardText(r);
    expect(t).toContain("특례세율 0.35% − 630,000원 = 1,218,000원");
    expect(t).toContain("1세대 1주택 특례세율 재산세액 — 지방세법 §111의2");
  });

  it("SP-2 직전 9.5억(9억 초과) → 표준세율 0.4% − 630,000원, 특례 문구 없음", () => {
    const t = cardText(run(950_000_000));
    expect(t).toContain("0.4% − 630,000원 = ");
    expect(t).not.toContain("특례세율");
  });

  it("SP-3 echo 없는 이력 저장분 → 종전 표준세율 구간 조회로 fallback(특례 문구 없음·크래시 없음)", () => {
    const t = cardText(stripEcho(run(880_000_000)));
    expect(t).toContain("0.4% − 630,000원 = ");
    expect(t).not.toContain("특례세율");
  });
});

describe("별지 제35호서식 부표 각주", () => {
  const note = () => screen.queryByTestId("comp-b5sub-note-special-rate");

  it("SP-4 특례 적용 → 각주 표시 · ⑦ 칸 = 1,218,000 · ⑦ 라벨 불변", () => {
    render(<ComprehensiveFilingFormBuppyo5Sub result={run(880_000_000)} />);
    expect(note()?.textContent).toContain("⑦ 재산세 상당액에는 직전연도 1세대 1주택 특례세율(지방세법 §111의2)이 적용되었습니다");
    expect(note()?.textContent).toContain("⑧·⑨는 표준세율입니다");
    const cell = document.querySelector('[data-besshi-cell="comp-b5sub-⑦-housing"]');
    expect(cell?.textContent).toBe("1,218,000");
    expect(cell?.previousElementSibling?.textContent).toBe("재산세 상당액");
  });

  it("SP-5 9억 초과 → 각주 없음", () => {
    render(<ComprehensiveFilingFormBuppyo5Sub result={run(950_000_000)} />);
    expect(note()).toBeNull();
  });

  it("SP-6 echo 없는 이력 저장분 → 각주 없음", () => {
    render(<ComprehensiveFilingFormBuppyo5Sub result={stripEcho(run(880_000_000))} />);
    expect(note()).toBeNull();
  });
});

describe("연도 게이트 술어 — 직전연도 2021~2029 (엔진 상수)", () => {
  it.each([
    [2021, false],
    [2022, true],
    [2026, true],
    [2027, true],
    [2028, true],
    [2030, true],
    [2031, false],
  ] as const)("과세연도 %i → %s", (year, expected) => {
    expect(isPriorOneHouseSpecialRateYear(year)).toBe(expected);
  });
});

describe("Step2 「직전연도 1세대1주택자」 토글 안내 — 연도 게이트", () => {
  beforeEach(async () => {
    const { useComprehensiveWizardStore, defaultFormData } = await import("@/lib/stores/comprehensive-wizard-store");
    useComprehensiveWizardStore.setState({
      currentStep: 1,
      result: null,
      formData: { ...defaultFormData, previousYearCapMode: "auto" },
    });
  });

  async function renderStep2(year: string) {
    const { useComprehensiveWizardStore } = await import("@/lib/stores/comprehensive-wizard-store");
    useComprehensiveWizardStore.setState((s) => ({ formData: { ...s.formData, assessmentYear: year } }));
    const { default: Page } = await import("@/app/calc/comprehensive-tax/page");
    render(<Page />);
    return document.body.textContent ?? "";
  }

  it("SP-7 2022 귀속 → 특례세율 안내 한 줄 표시(합산배제 처리는 단정하지 않음)", { timeout: 30_000 }, async () => {
    const t = await renderStep2("2022");
    expect(t).toContain("직전연도에 1세대1주택 특례를 적용받은 경우 켜세요");
    expect(t).toContain("직전연도 재산세상당액에 특례세율(지방세법 §111의2)을 적용합니다");
    // 안내 문구 자체는 합산배제 임대주택 처리(영 §110의2 정합)를 단정하지 않는다 — 확인 필요 사항
    expect(screen.getByText(/직전연도 재산세상당액에 특례세율/).textContent).not.toContain("합산배제");
  });

  it("SP-8 2021 귀속(직전 2020) → 안내 숨김, 토글 자체는 유지", { timeout: 30_000 }, async () => {
    const t = await renderStep2("2021");
    expect(t).toContain("직전연도에 1세대1주택 특례를 적용받은 경우 켜세요");
    expect(t).not.toContain("특례세율");
  });
});
