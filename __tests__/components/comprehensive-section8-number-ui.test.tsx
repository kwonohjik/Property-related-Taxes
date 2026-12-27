/**
 * 종합부동산세 화면·결과의 §8 항 번호 — 2027 귀속 화면에 종전 번호가 남지 않고, 2026 화면은 그대로다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { validateOneHouseConsistency } from "@/lib/calc/comprehensive-api";
import { defaultFormData, makeProperty, useComprehensiveWizardStore, type ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ mode: "individual", loading: false }) }));
afterEach(cleanup);

const EOK = 100_000_000;
const text = () => document.body.textContent ?? "";
const s84House = { ...makeProperty(), id: "h1", assessedValue: "300,000,000", section8para4Type: "inherited_house" as const };

describe("입력 화면", () => {
  const editor = (year: number) => {
    render(<PropertyCardEditor property={s84House} isCorporate={false} referenceDate={`${year}-06-01`} capMode="none" onUpdate={vi.fn()} />);
    const toggle = screen.queryByRole("button", { name: /소유자 분리/ });
    if (toggle && toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
    return text();
  };
  it("주택 편집 창: 2026 §8④, 2027 §8⑤", () => {
    const y26 = editor(2026);
    expect(y26).toContain("상속주택 (§8④3호)");
    expect(y26).not.toContain("§8⑤");
    cleanup();
    const y27 = editor(2027);
    expect(y27).toContain("상속주택 (§8⑤3호)");
    expect(y27).not.toMatch(/§8④/);
  });
  const step1 = (over: Partial<ComprehensiveFormData>) => {
    useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, properties: [s84House], ...over } });
    render(<Step1Basic />);
    return text();
  };
  it("1단계 의제 카드·법인 신고기간·부부 특례 안내", () => {
    expect(step1({ assessmentYear: "2026" })).toContain("§8④ 1세대1주택자 의제 적용");
    cleanup();
    const y27 = step1({ assessmentYear: "2027" });
    expect(y27).toContain("§8⑤ 1세대1주택자 의제 적용");
    expect(y27).not.toContain("§8④");
    cleanup();
    const corp = { taxpayerType: "corporate", corporateHousingType: "public_housing_operator" } as const;
    expect(step1({ assessmentYear: "2026", ...corp })).toContain("신고기간(§8③)");
    cleanup();
    expect(step1({ assessmentYear: "2027", ...corp })).toContain("신고기간(§8④)");
    cleanup();
    expect(step1({ assessmentYear: "2027", isJointOwnershipSpecialCase: true })).toContain("지방 저가주택(§8⑤)과");
  });
  it("주택 수 불일치 안내", () => {
    const f = (assessmentYear: string) => validateOneHouseConsistency({ ...defaultFormData, assessmentYear, isOneHouseOwner: true, properties: [makeProperty(), makeProperty()] });
    expect(f("2026")).toContain("§8④ 의제 유형");
    expect(f("2027")).toContain("§8⑤ 의제 유형");
  });
});

describe("결과 화면", () => {
  const show = (year: number, corporate = false) => {
    const result = calculateComprehensiveTax(
      corporate
        ? { assessmentYear: year, isOneHouseOwner: false, taxpayerType: "corporate", corporateHousingType: "general_corp", properties: [{ propertyId: "a", assessedValue: 10 * EOK }] }
        : {
            assessmentYear: year,
            isOneHouseOwner: false,
            birthDate: new Date("1955-03-01"),
            acquisitionDate: new Date("2010-03-01"),
            oneHouseResidenceYears: 10,
            properties: [
              { propertyId: "a", assessedValue: 20 * EOK, residenceStatus: "resident" },
              { propertyId: "b", assessedValue: 3 * EOK, residenceStatus: "non_resident", section8para4Type: "inherited_house" },
            ],
          },
    );
    render(<ComprehensiveTaxResultView result={result} />);
    return text();
  };
  it("의제 표시: 2026 §8④, 2027 §8⑤", () => {
    const y26 = show(2026);
    expect(y26).toContain("§8④ 1세대1주택자 의제");
    expect(y26).toContain("§8④3호 상속주택");
    cleanup();
    const y27 = show(2027);
    expect(y27).toContain("§8⑤ 1세대1주택자 의제");
    expect(y27).toContain("§8⑤3호 상속주택");
    expect(y27).not.toMatch(/§8④/);
  });
  it("일반법인 기본공제 배지: 2026 §8①2호, 2027 §8①3호나목", () => {
    expect(show(2026, true)).toContain("§8①2호");
    cleanup();
    expect(show(2027, true)).toContain("§8①3호나목");
  });
});
