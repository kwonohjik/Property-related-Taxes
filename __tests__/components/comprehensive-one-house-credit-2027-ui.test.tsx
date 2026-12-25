/**
 * 종합부동산세 2027 귀속 1세대 1주택 세액공제 — 거주기간 칸·⑧ 검증·④ 전송·Zod·결과 표시.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { validateResidenceYears } from "@/lib/calc/comprehensive-residence";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import {
  defaultFormData,
  makeProperty,
  normalizeComprehensiveFormData,
  useComprehensiveWizardStore,
  type ComprehensiveFormData,
} from "@/lib/stores/comprehensive-wizard-store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ mode: "individual", loading: false }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const form = (over: Partial<ComprehensiveFormData> = {}, house: Partial<ReturnType<typeof makeProperty>> = {}): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2027",
  isOneHouseOwner: true,
  properties: [{ ...makeProperty(), assessedValue: "3,000,000,000", residenceStatus: "resident", ...house }],
  ...over,
});

describe("⑤ 1단계 거주한 기간 칸", () => {
  const step1 = (over: Partial<ComprehensiveFormData>, house = {}) => {
    useComprehensiveWizardStore.setState({ formData: form(over, house) });
    render(<Step1Basic />);
    return screen.queryAllByTestId("one-house-residence-years").length;
  };
  it("1세대 1주택자·부부 특례·§8⑤ 의제에서 한 번씩 보인다", () => {
    expect(step1({})).toBe(1);
    cleanup();
    expect(step1({ isOneHouseOwner: false, isJointOwnershipSpecialCase: true })).toBe(1);
    cleanup();
    expect(step1({ isOneHouseOwner: false }, { section8para4Type: "inherited_house" })).toBe(1);
  });
  it("2026·법인·일반 다주택에는 없다", () => {
    expect(step1({ assessmentYear: "2026" })).toBe(0);
    cleanup();
    expect(step1({ taxpayerType: "corporate" })).toBe(0);
    cleanup();
    expect(step1({ isOneHouseOwner: false })).toBe(0);
  });
  it("0을 넣으면 0, 지우면 미입력으로 남는다", () => {
    step1({});
    const input = screen.getByLabelText(/거주한 기간/);
    fireEvent.change(input, { target: { value: "0" } });
    expect(useComprehensiveWizardStore.getState().formData.oneHouseResidenceYears).toBe("0");
    fireEvent.change(input, { target: { value: "" } });
    expect(useComprehensiveWizardStore.getState().formData.oneHouseResidenceYears).toBe("");
  });
  it("보유기간 안내가 연도별로 바뀐다", () => {
    step1({ assessmentYear: "2026" });
    expect(document.body.textContent).toContain("5년 이상: 20%, 10년: 40%, 15년: 50% (고령자공제 합산 최대 80%)");
    expect(document.body.textContent).not.toContain("공제액 한도");
    cleanup();
    step1({});
    expect(document.body.textContent).toContain("15년: 25%");
    expect(document.body.textContent).toContain("공제액 한도 800만원");
    cleanup();
    step1({ assessmentYear: "2028" });
    expect(document.body.textContent).toContain("2028년 귀속부터 보유기간에 따른 공제는 없습니다");
    expect(document.body.textContent).toContain("공제액 한도 600만원");
  });
});

describe("⑧ 검증 = Zod 검증, ④ 전송", () => {
  const send = async (f: ComprehensiveFormData) => {
    let body: Record<string, unknown> = {};
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return { ok: true, json: async () => ({ data: {} }) };
    }));
    await callComprehensiveApi(f);
    const r = comprehensiveTaxInputSchema.safeParse(body);
    return { body, errors: r.success ? "" : r.error.issues.map((i) => i.message).join() };
  };
  const CASES: [string, ComprehensiveFormData, RegExp | null][] = [
    ["미응답", form(), /거주한 기간\(만 연수\)을 입력/],
    ["부부 특례 미응답", form({ isOneHouseOwner: false, isJointOwnershipSpecialCase: true }), /거주한 기간\(만 연수\)을 입력/],
    ["거주한 적 없음 0", form({ oneHouseResidenceYears: "0" }), null],
    ["보유 10년에 거주 11년", form({ oneHouseResidenceYears: "11", acquisitionDate: "2017-06-01" }), /보유기간\(만 10년\)보다 깁니다/],
    ["보유 10년에 거주 10년", form({ oneHouseResidenceYears: "10", acquisitionDate: "2017-06-01" }), null],
    ["2026 미응답", form({ assessmentYear: "2026" }), null],
    ["1세대 1주택 아님", form({ isOneHouseOwner: false }), null],
  ];
  it.each(CASES)("%s", async (_n, f, expected) => {
    const ui = validateResidenceYears(f);
    const { errors } = await send(f);
    if (expected) {
      expect(ui).toMatch(expected);
      expect(errors).toMatch(expected);
    } else {
      expect(ui).toBeNull();
      expect(errors).toBe("");
    }
  });
  it("2027은 숫자로 보내고, 2026·법인·일반 다주택은 남은 값이 있어도 보내지 않는다", async () => {
    expect((await send(form({ oneHouseResidenceYears: "10" }))).body.oneHouseResidenceYears).toBe(10);
    for (const over of [{ assessmentYear: "2026" }, { taxpayerType: "corporate" }, { isOneHouseOwner: false }] as Partial<ComprehensiveFormData>[]) {
      expect((await send(form({ oneHouseResidenceYears: "10", ...over }))).body).not.toHaveProperty("oneHouseResidenceYears");
    }
  });
  it("옛 이력(칸 없음)은 미입력으로 복원된다", () => {
    const old = { ...form(), oneHouseResidenceYears: undefined } as unknown as ComprehensiveFormData;
    expect(normalizeComprehensiveFormData(old).oneHouseResidenceYears).toBe("");
  });
});

describe("⑦ 결과", () => {
  const show = (year: number, eok: number, years?: number) => {
    const result = calculateComprehensiveTax({
      assessmentYear: year,
      isOneHouseOwner: true,
      birthDate: new Date("1957-03-01"),
      acquisitionDate: new Date("2010-03-01"),
      oneHouseResidenceYears: years,
      properties: [{ propertyId: "a", assessedValue: eok * 100_000_000, residenceStatus: "resident" }],
    });
    render(<><ComprehensiveTaxResultView result={result} /><HousingPayableTaxCalcCard result={result} /></>);
    return document.body.textContent ?? "";
  };
  it("한도에 걸리면 한도 전 금액과 한도를 함께 보여 준다", () => {
    const t = show(2027, 50, 10);
    expect(t).toContain("거주기간 공제율");
    expect(screen.getByTestId("one-house-credit-cap").textContent).toContain("20,201,600");
    expect(screen.getAllByTestId("payable-step3-amount-cap")[0].textContent).toMatch(/20,201,600.*8,000,000/);
  });
  it("보유기간 공제를 쓰면 그 이름으로, 한도 미도달이면 한도 줄이 없다", () => {
    expect(show(2027, 20, 0)).toContain("보유기간 공제율");
    expect(screen.queryByTestId("one-house-credit-cap")).toBeNull();
  });
  it("2026은 종전 표시", () => {
    const t = show(2026, 50, 10);
    expect(t).toContain("장기보유 공제율");
    expect(t).toContain("§9⑤~⑨");
    expect(screen.queryByTestId("one-house-credit-cap")).toBeNull();
  });
});
