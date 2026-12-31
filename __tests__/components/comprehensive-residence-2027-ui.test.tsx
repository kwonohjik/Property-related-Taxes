/**
 * 종합부동산세 2027 귀속 거주 여부 — 입력칸 노출·⑧ 검증·④ 전송·Zod·결과 표시.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { validateResidence } from "@/lib/calc/comprehensive-residence";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import {
  defaultFormData,
  makeProperty,
  normalizeComprehensiveFormData,
  useComprehensiveWizardStore,
  type ComprehensiveFormData,
  type PropertyEntry,
} from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/comprehensive-tax",
}));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ mode: "individual", loading: false }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const house = (over: Partial<PropertyEntry> = {}): PropertyEntry => ({ ...makeProperty(), assessedValue: "1,000,000,000", ...over });
const form = (properties: PropertyEntry[], over: Partial<ComprehensiveFormData> = {}): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2027",
  properties,
  ...over,
});

describe("⑤ 거주 여부 칸", () => {
  const editor = (year: string, over: { corporate?: boolean; property?: Partial<PropertyEntry>; onUpdate?: (d: Partial<PropertyEntry>) => void } = {}) =>
    render(
      <PropertyCardEditor
        property={house({ id: "h1", ...over.property })}
        isCorporate={!!over.corporate}
        referenceDate={`${year}-06-01`}
        capMode="none"
        onUpdate={over.onUpdate ?? vi.fn()}
      />,
    );
  it("2027 개인 → 노출, 기본값 없음, 고르면 갱신", () => {
    const onUpdate = vi.fn();
    editor("2027", { onUpdate });
    expect(screen.getByTestId("residence-status-h1").querySelectorAll("input:checked")).toHaveLength(0);
    fireEvent.click(screen.getByTestId("residence-resident-h1"));
    expect(onUpdate).toHaveBeenCalledWith({ residenceStatus: "resident" });
  });
  it("2026 · 법인 · 합산배제 신청 주택 → 없음", () => {
    editor("2026");
    editor("2027", { corporate: true });
    editor("2027", { property: { exclusionType: "dormitory" } });
    expect(screen.queryByTestId("residence-status-h1")).toBeNull();
  });
});

describe("⑧ 검증 = Zod 검증", () => {
  const zodErrors = async (f: ComprehensiveFormData) => {
    let body: unknown;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return { ok: true, json: async () => ({ data: {} }) };
    }));
    await callComprehensiveApi(f);
    const r = comprehensiveTaxInputSchema.safeParse(body);
    return { body: body as { properties: Record<string, unknown>[] } & Record<string, unknown>, errors: r.success ? [] : r.error.issues.map((i) => i.message) };
  };
  const CASES: [string, ComprehensiveFormData, RegExp | null][] = [
    ["미응답", form([house({ residenceStatus: "resident" }), house()]), /거주하는지 선택/],
    ["거주 2채", form([house({ residenceStatus: "resident" }), house({ residenceStatus: "resident" })]), /1채만/],
    ["정상 2주택", form([house({ residenceStatus: "resident" }), house({ residenceStatus: "non_resident" })]), null],
    ["각자 납부·지분 100%", form([house({ residenceStatus: "resident" })], { isSpouseJointSeparate: true }), /지분율/],
    ["각자 납부·2주택", form([house({ residenceStatus: "resident", ownershipRatio: "50" }), house({ residenceStatus: "non_resident" })], { isSpouseJointSeparate: true }), /1주택만/],
    ["각자 납부·정상", form([house({ residenceStatus: "resident", ownershipRatio: "50" })], { isSpouseJointSeparate: true }), null],
    ["2026 미응답", form([house()], { assessmentYear: "2026" }), null],
  ];
  it.each(CASES)("%s", async (_n, f, expected) => {
    const ui = validateResidence(f);
    const { errors } = await zodErrors(f);
    if (expected) {
      expect(ui).toMatch(expected);
      expect(errors.join()).toMatch(expected);
    } else {
      expect(ui).toBeNull();
      expect(errors).toEqual([]);
    }
  });
  it("전송: 2027은 거주 여부·각자 납부를 보내고 2026·법인은 보내지 않는다", async () => {
    const p = house({ residenceStatus: "resident", ownershipRatio: "50" });
    const y27 = (await zodErrors(form([p], { isSpouseJointSeparate: true }))).body;
    expect(y27.properties[0].residenceStatus).toBe("resident");
    expect(y27.isSpouseJointSeparate).toBe(true);
    for (const over of [{ assessmentYear: "2026" }, { taxpayerType: "corporate" }] as Partial<ComprehensiveFormData>[]) {
      const b = (await zodErrors(form([p], { isSpouseJointSeparate: true, ...over }))).body;
      expect(b.properties[0]).not.toHaveProperty("residenceStatus");
      expect(b).not.toHaveProperty("isSpouseJointSeparate");
    }
  });
  it("Zod: 각자 납부와 1세대 1주택·특례는 함께 받지 않는다", async () => {
    const { errors } = await zodErrors(form([house({ residenceStatus: "resident", ownershipRatio: "50" })], { isSpouseJointSeparate: true, isOneHouseOwner: true }));
    expect(errors.join()).toContain("함께 선택할 수 없습니다");
  });
  it("옛 이력(칸 없음)은 「아직 답하지 않음」으로 복원된다", () => {
    const { residenceStatus: _r, ...old } = house();
    void _r;
    const fd = normalizeComprehensiveFormData({ ...defaultFormData, isSpouseJointSeparate: undefined, properties: [old] } as unknown as ComprehensiveFormData);
    expect(fd.properties[0].residenceStatus).toBe("");
    expect(fd.isSpouseJointSeparate).toBe(false);
  });
});

describe("① 1단계", () => {
  const step1 = (year: string) => {
    useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear: year } });
    render(<Step1Basic />);
    return document.body.textContent ?? "";
  };
  it("2027: 거주별 공제·각자 납부 카드, 2026: 종전 문구", () => {
    const t = step1("2027");
    expect(t).toContain("1세대 1주택 거주 14억·비거주 12억");
    expect(t).toContain("부부 공동명의 1주택 — 각자 납부");
    cleanup();
    const old = step1("2026");
    expect(old).toContain("기본공제 12억 적용");
    expect(old).not.toContain("각자 납부");
  });
});

describe("⑦ 결과", () => {
  const E = 100_000_000;
  const show = (input: Partial<ComprehensiveTaxInput> & Pick<ComprehensiveTaxInput, "properties">) => {
    const result = calculateComprehensiveTax({ assessmentYear: 2027, isOneHouseOwner: false, ...input });
    render(<><ComprehensiveTaxResultView result={result} /><HousingPayableTaxCalcCard result={result} /></>);
    return document.body.textContent ?? "";
  };
  it("비율 공제: 산식과 거주 구분을 보여 준다", () => {
    const t = show({ properties: [{ propertyId: "a", assessedValue: 10 * E, residenceStatus: "resident" }, { propertyId: "b", assessedValue: 10 * E, residenceStatus: "non_resident" }] });
    expect(t).toContain("일반 · 거주주택 비율");
    expect(t).toMatch(/400,000,000.*500,000,000.*거주주택 .*1,000,000,000.*2,000,000,000/);
    expect(screen.getAllByTestId("payable-step1-deduction").length).toBeGreaterThan(0);
  });
  it("비거주 1주택 13억: 기준 이하 사유를 말하고 「기본공제 이하」라고 하지 않는다", () => {
    const t = show({ isOneHouseOwner: true, properties: [{ propertyId: "a", assessedValue: 13 * E, residenceStatus: "non_resident" }] });
    expect(t).toMatch(/납세의무 기준 .*1,400,000,000.* 이하/);
    expect(t).not.toContain("기본공제 이하");
    expect(t).not.toContain("공제 후 금액");
  });
  it("부득이한 사유: 거주로 인정될 때의 세액을 함께 보여 준다", () => {
    show({ properties: [{ propertyId: "a", assessedValue: 10 * E, residenceStatus: "unavoidable" }, { propertyId: "b", assessedValue: 10 * E, residenceStatus: "non_resident" }] });
    expect(screen.getByTestId("alternative-housing-outcomes").textContent).toContain("7,391,576");
  });
});
