/**
 * 종합부동산세 2027 귀속 공동명의 1주택 두 방식 비교 — 지분율 칸·⑧ 검증·④ 전송·Zod·결과·신고서 주석.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { validateJointRatio } from "@/lib/calc/comprehensive-residence";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { defaultFormData, makeProperty, normalizeComprehensiveFormData, useComprehensiveWizardStore, type ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ mode: "individual", loading: false }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const form = (over: Partial<ComprehensiveFormData> = {}): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2027",
  isJointOwnershipSpecialCase: true,
  jointApplicantRatio: "50",
  oneHouseResidenceYears: "0",
  properties: [{ ...makeProperty(), assessedValue: "2,400,000,000", residenceStatus: "non_resident" }],
  ...over,
});

describe("⑤ 신청인 지분율 칸", () => {
  const shown = (over: Partial<ComprehensiveFormData>) => {
    cleanup();
    useComprehensiveWizardStore.setState({ formData: form(over) });
    render(<Step1Basic />);
    return screen.queryByTestId("joint-applicant-ratio") !== null;
  };
  it("2027 귀속의 부부 특례에서만 보인다", () => {
    expect(shown({})).toBe(true);
    fireEvent.change(screen.getByLabelText(/신청인\) 지분율/), { target: { value: "70" } });
    expect(useComprehensiveWizardStore.getState().formData.jointApplicantRatio).toBe("70");
    expect(shown({ assessmentYear: "2026" })).toBe(false);
    expect(shown({ isJointOwnershipSpecialCase: false })).toBe(false);
    expect(shown({ taxpayerType: "corporate" })).toBe(false);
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
  it.each([
    ["50", false], ["99.9", false], ["", true], ["0", true], ["100", true],
  ])("지분율 %s → 차단 %s", async (ratio, blocked) => {
    const f = form({ jointApplicantRatio: ratio });
    const { errors } = await send(f);
    if (blocked) {
      expect(validateJointRatio(f)).toMatch(/지분율을 0% 초과 100% 미만/);
      expect(errors).toMatch(/지분율을 0% 초과 100% 미만/);
    } else {
      expect(validateJointRatio(f)).toBeNull();
      expect(errors).toBe("");
    }
  });
  it("2026·특례 미선택은 묻지 않고, 남은 값도 보내지 않는다", async () => {
    expect((await send(form())).body.jointApplicantRatio).toBe(0.5);
    for (const over of [{ assessmentYear: "2026" }, { isJointOwnershipSpecialCase: false }] as Partial<ComprehensiveFormData>[]) {
      expect(validateJointRatio(form({ jointApplicantRatio: "", ...over }))).toBeNull();
      expect((await send(form(over))).body).not.toHaveProperty("jointApplicantRatio");
    }
  });
  it("옛 이력(칸 없음)은 미입력으로 복원된다", () => {
    expect(normalizeComprehensiveFormData({ ...form(), jointApplicantRatio: undefined } as unknown as ComprehensiveFormData).jointApplicantRatio).toBe("");
  });
});

describe("⑦ 결과", () => {
  /** 고령자 40% + 거주기간 공제. 취득일을 넣지 않아 2027년 보유기간 공제는 없다(2026은 취득일이 있어야 공제) */
  const show = (years: number, year = 2027) => {
    const result = calculateComprehensiveTax({
      assessmentYear: year,
      isOneHouseOwner: false,
      isJointOwnershipSpecialCase: true,
      jointApplicantRatio: 0.5,
      birthDate: new Date("1955-03-01"),
      acquisitionDate: year < 2027 ? new Date("2016-03-01") : undefined,
      oneHouseResidenceYears: years,
      properties: [{ propertyId: "a", assessedValue: 2_400_000_000, residenceStatus: "non_resident" }],
    });
    render(<><ComprehensiveTaxResultView result={result} /><HousingPayableTaxCalcCard result={result} /></>);
  };
  it("각각이 적으면 두 금액과 결정세액, 신고서 주석을 보여 준다", () => {
    show(0); // 공제율 40% → 특례 2,822,400 > 각각 2,381,760
    const box = screen.getByTestId("joint-ownership-comparison").textContent ?? "";
    expect(box).toContain("2,822,400");
    expect(box).toContain("2,381,760");
    expect(box).toContain("둘 중 적은 금액 — 부부 각각 계산한 합계");
    expect(screen.getByTestId("comp-main-note-joint")).toBeTruthy();
    expect(box).toMatch(/신청인 50%.*1,190,880.*배우자 50%.*1,190,880/);
    expect(screen.getAllByTestId("payable-step6-joint").length).toBeGreaterThan(0);
  });
  it("특례가 적으면 특례 세액을 썼다고 적고 신고서 주석은 없다", () => {
    show(10);
    expect(screen.getByTestId("joint-ownership-comparison").textContent).toContain("둘 중 적은 금액 — 특례 세액");
    expect(screen.queryByTestId("comp-main-note-joint")).toBeNull();
  });
  it("2026은 비교 표시가 없다", () => {
    show(0, 2026);
    expect(screen.queryByTestId("joint-ownership-comparison")).toBeNull();
    expect(screen.queryByTestId("payable-step6-joint")).toBeNull();
  });
});
