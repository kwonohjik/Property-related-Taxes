/**
 * 주택 세부담상한 경과조치(2024~2028 귀속) — 화면: 입력칸 노출·안내문·결과 카드 echo 행·연도 안내.
 * 엔진 echo(`properties[i].housingTransitionalCap`)만 읽는다 — 상한율·상한액을 화면이 재계산하지 않는다.
 * 앵커(2025 귀속 비1주택 단일 16억·직전 본세 2,250,000): 당해 재산세 3,210,000 · 상한율 130% · 상한액 2,925,000 · ⓐ 2,925,000.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { makeProperty, useComprehensiveWizardStore, defaultFormData } from "@/lib/stores/comprehensive-wizard-store";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveTaxInput, ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({
  useUserProfile: () => ({ mode: "individual", loading: false }),
}));

afterEach(cleanup);

const FIELD = "comprehensive-transitional-cap-field";

function editor(over: { property?: Partial<PropertyEntry>; year?: string; capMode?: "none" | "auto"; corporate?: boolean; onUpdate?: (d: Partial<PropertyEntry>) => void }) {
  const property = { ...makeProperty(), ...over.property };
  render(
    <PropertyCardEditor
      property={property}
      isCorporate={!!over.corporate}
      referenceDate={`${over.year ?? "2025"}-06-01`}
      capMode={over.capMode ?? "none"}
      onUpdate={over.onUpdate ?? vi.fn()}
    />,
  );
}

describe("⑤ 주택 편집 창 — 「직전 연도 재산세 (본세)」 칸 노출 술어", () => {
  it("TU-1 2025·직접입력 없음 → 노출(capMode none에서도), 안내문 포함", () => {
    editor({});
    expect(screen.getByTestId(FIELD)).toBeTruthy();
    const hint = screen.getByTestId("comprehensive-transitional-cap-hint").textContent ?? "";
    expect(hint).toContain("2024년 1월 1일 전에 재산세가 과세된 주택만 입력합니다");
    expect(hint).toContain("2024년 6월 1일 이후 처음 과세된 신축주택은 0원을 입력합니다");
    expect(hint).toContain("비워두면 이 상한을 적용하지 않고 계산합니다");
  });
  it.each(["2022", "2023", "2029"])("TU-2 귀속 %s → 숨김", (y) => {
    editor({ year: y });
    expect(screen.queryByTestId(FIELD)).toBeNull();
  });
  it.each(["2024", "2026", "2028"])("TU-3 귀속 %s → 노출", (y) => {
    editor({ year: y });
    expect(screen.getByTestId(FIELD)).toBeTruthy();
  });
  it("TU-4 재산세 부과세액(직접입력)이 있으면 숨김", () => {
    editor({ property: { propertyTaxAmount: "1,000,000" } });
    expect(screen.queryByTestId(FIELD)).toBeNull();
  });
  // 법령 근거: 종전 지방세법 §122 단서가 「주택[법인 소유의 주택은 제외한다]」 — 법인 주택은 본문 150%를 받는다.
  //   법인(§9②3호 포함)도 입력칸 대상이다(종전엔 §9②3호를 숨겼으나 엔진이 법인 150%를 적용하도록 정정됨).
  it("TU-5 법인 → 노출 + 법인 소유 주택 150% 안내, 개인 → 법인 문구 없음", () => {
    editor({ corporate: true });
    expect(screen.getByTestId(FIELD)).toBeTruthy();
    expect(screen.getByTestId("comprehensive-transitional-cap-hint").textContent).toContain("법인 소유 주택은 직전 연도 재산세의 150%");
    cleanup();
    editor({});
    expect(screen.getByTestId("comprehensive-transitional-cap-hint").textContent).not.toContain("법인 소유 주택");
  });
  it("TU-6 0원 입력이 그대로 상태로 간다(빈칸과 구별) · 값은 숫자만", () => {
    const onUpdate = vi.fn();
    editor({ onUpdate });
    const input = screen.getByTestId("comprehensive-transitional-cap-input");
    fireEvent.change(input, { target: { value: "0" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ previousYearHousingBaseTax: "0" });
    fireEvent.change(input, { target: { value: "2,250,000" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ previousYearHousingBaseTax: "2250000" });
  });
  it("TU-7 저장된 0은 화면에 「0」으로 보인다", () => {
    editor({ property: { previousYearHousingBaseTax: "0" } });
    expect((screen.getByTestId("comprehensive-transitional-cap-input") as HTMLInputElement).value).toBe("0");
  });
});

describe("직전 공시 칸 hint — 재산세 §122 언급은 사실에 맞게", () => {
  const hintOf = () => document.body.textContent ?? "";
  it("TU-8 귀속 2022(재산세 상한 연도) → 「재산세 세부담 상한 계산용」 유지", () => {
    editor({ year: "2022", capMode: "auto" });
    expect(hintOf()).toContain("종부세 세부담 상한(150%)·재산세 세부담 상한 계산용");
  });
  it("TU-9 귀속 2025 → §10 직전 상당액 계산용만(재산세 언급 제거)", () => {
    editor({ year: "2025", capMode: "auto" });
    expect(hintOf()).toContain("종부세 세부담 상한(150%)의 직전연도 상당액 계산용");
    expect(hintOf()).not.toContain("재산세 세부담 상한 계산용");
  });
});

function run2025(prevBase: number | undefined, strip = false, corporate = false): ComprehensiveTaxResult {
  const input = {
    assessmentYear: 2025,
    isOneHouseOwner: false,
    ...(corporate ? { taxpayerType: "corporate", corporateHousingType: "general_corp" } : {}),
    properties: [{ propertyId: "p1", assessedValue: 1_600_000_000, exclusionType: "none", previousYearHousingBaseTax: prevBase }],
  } as ComprehensiveTaxInput;
  const r = calculateComprehensiveTax(input);
  if (strip) delete r.properties[0].housingTransitionalCap;
  return r;
}
function cardText(result: ComprehensiveTaxResult): string {
  render(<HousingPayableTaxCalcCard result={result} />);
  fireEvent.click(screen.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }));
  return screen.getByTestId("payable-step2").parentElement?.textContent ?? "";
}

describe("⑦ 결과 카드 ②ⓐ — 경과조치 echo 행", () => {
  it("TU-10 적용 → 직전 본세 · 상한액(× 130%) · 부과 재산세 산식(한국어 풀어쓰기)", () => {
    const r = run2025(2_250_000);
    expect(r.properties[0].housingTransitionalCap?.capLimit).toBe(2_925_000);
    const t = cardText(r);
    expect(t).toContain("직전연도 재산세(고지서 본세) : 2,250,000원");
    expect(t).toContain("세부담 상한액(종전 지방세법 제122조, 경과조치) : 2,250,000원 × 130% = 2,925,000원");
    expect(t).toContain("부과된 재산세액 : 2,925,000원 [= 3,210,000원과 2,925,000원 중 작은 금액]");
    // 1주택은 합계 행이 같은 값을 되풀이하지 않는다(중복 방지)
    expect((t.match(/부과된 재산세액/g) ?? []).length).toBe(1);
  });
  it("TU-10b 법인(§9②3호 일반법인) → 상한율 150% echo를 그대로 읽는다(2,000,000 × 150% = 3,000,000)", () => {
    const r = run2025(2_000_000, false, true);
    expect(r.properties[0].housingTransitionalCap?.capRate).toBe(1.5);
    const t = cardText(r);
    expect(t).toContain("세부담 상한액(종전 지방세법 제122조, 경과조치) : 2,000,000원 × 150% = 3,000,000원");
  });
  it("TU-11 0원(직전 과세 없음)·빈칸 → 행 없음", () => {
    for (const v of [0, undefined]) {
      cleanup();
      expect(cardText(run2025(v))).not.toContain("경과조치");
    }
  });
  it("TU-12 echo 없는 이력 저장분 → 행 없음·크래시 없음", () => {
    expect(cardText(run2025(2_250_000, true))).not.toContain("직전연도 재산세(고지서 본세)");
  });
});

describe("Step1 연도별 세법 요약 — 2024~2028 한 줄", () => {
  async function hint(year: string) {
    useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear: year } });
    render(<Step1Basic />);
    return document.body.textContent ?? "";
  }
  it("TU-13 2025 → 경과조치 한 줄, 2022·2029 → 없음", async () => {
    expect(await hint("2025")).toContain("2024.1.1. 전 과세 주택은 2028.12.31.까지 재산세에 종전 지방세법 §122 세부담상한 적용");
    cleanup();
    expect(await hint("2022")).not.toContain("종전 지방세법 §122 세부담상한 적용");
    cleanup();
    expect(await hint("2029")).not.toContain("종전 지방세법 §122 세부담상한 적용");
  });
});

describe("Step2 안내 카드 — 연도 게이트(page 전체 렌더)", () => {
  async function renderStep2(year: string, over: Partial<typeof defaultFormData> = {}) {
    useComprehensiveWizardStore.setState({ currentStep: 1, result: null, formData: { ...defaultFormData, assessmentYear: year, ...over } });
    const { default: Page } = await import("@/app/calc/comprehensive-tax/page");
    render(<Page />);
  }
  it("TU-14 2025 → 안내 카드 표시(capMode none에서도) · 2022·2029 → 없음", { timeout: 30_000 }, async () => {
    await renderStep2("2025");
    const t = screen.getByTestId("transitional-cap-notice").textContent ?? "";
    expect(t).toContain("2024년 1월 1일 전에 재산세가 과세된 주택은 2028년 12월 31일까지");
    expect(t).toContain("3억원 이하 105%");
    expect(t).toContain("6억원 이하 110%");
    expect(t).toContain("그 초과 130%");
    expect(t).not.toContain("법인 소유 주택");
    cleanup();
    await renderStep2("2022");
    expect(screen.queryByTestId("transitional-cap-notice")).toBeNull();
    cleanup();
    await renderStep2("2029");
    expect(screen.queryByTestId("transitional-cap-notice")).toBeNull();
  });
});

describe("법인 — 안내 카드·연도 요약이 법인 소유 주택 150%로 분기 (§9②3호 포함)", () => {
  it("TU-15 법인(§9②3호 일반법인) 2025 → 안내 카드 표시 · 105/110/130 대신 150%", { timeout: 30_000 }, async () => {
    useComprehensiveWizardStore.setState({
      currentStep: 1,
      result: null,
      formData: { ...defaultFormData, assessmentYear: "2025", taxpayerType: "corporate", corporateHousingType: "general_corp" },
    });
    const { default: Page } = await import("@/app/calc/comprehensive-tax/page");
    render(<Page />);
    const t = screen.getByTestId("transitional-cap-notice").textContent ?? "";
    expect(t).toContain("법인 소유 주택은 직전 연도 재산세액 상당액의 150%입니다(종전 제122조 본문)");
    expect(t).not.toContain("105%");
  });
  it("TU-16 Step1 연도 요약 — 법인이면 「법인 소유 주택은 150%」", async () => {
    useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear: "2025", taxpayerType: "corporate", corporateHousingType: "general_corp" } });
    render(<Step1Basic />);
    expect(document.body.textContent).toContain("법인 소유 주택은 150%");
    cleanup();
    useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear: "2025" } });
    render(<Step1Basic />);
    expect(document.body.textContent).not.toContain("법인 소유 주택은 150%");
  });
});
