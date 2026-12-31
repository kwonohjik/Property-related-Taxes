/**
 * 종합부동산세 2028 귀속 — 직전연도 거주 여부·거주기간 입력, ⑧ 검증, ④ 전송, Zod, 산출근거.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import { PriorResidenceYearsField } from "@/components/calc/comprehensive/PriorResidenceFields";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { validatePriorResidence } from "@/lib/calc/comprehensive-residence";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { defaultFormData, makeProperty, normalizeComprehensiveFormData, type ComprehensiveFormData, type PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ mode: "individual", loading: false }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const EOK = 100_000_000;
const house = (over: Partial<PropertyEntry> = {}): PropertyEntry => ({
  ...makeProperty(),
  assessedValue: "5,000,000,000",
  priorAssessedValue: "3,000,000,000",
  residenceStatus: "resident",
  priorResidence: "resident",
  ...over,
});
const form = (over: Partial<ComprehensiveFormData> = {}, houses: PropertyEntry[] = [house()]): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2028",
  isOneHouseOwner: true,
  oneHouseResidenceYears: "10",
  acquisitionDate: "2016-03-01",
  previousYearCapMode: "auto",
  previousYearAutoIsOneHouse: true,
  previousYearAutoResidenceYears: "10",
  properties: houses,
  ...over,
});

describe("⑤ 입력칸 노출", () => {
  const editor = (year: string, over: { corporate?: boolean; capMode?: "none" | "auto"; property?: Partial<PropertyEntry>; onUpdate?: () => void } = {}) => {
    render(
      <PropertyCardEditor
        property={house({ id: "h1", priorResidence: "", ...over.property })}
        isCorporate={!!over.corporate}
        referenceDate={`${year}-06-01`}
        capMode={over.capMode ?? "auto"}
        onUpdate={over.onUpdate ?? vi.fn()}
      />,
    );
    return screen.queryByTestId("prior-residence-h1");
  };
  it("2028 개인·자동계산에만 보이고 기본값이 없다", () => {
    const onUpdate = vi.fn();
    const el = editor("2028", { onUpdate });
    expect(el?.textContent).toContain("2027년 6월 1일");
    expect(el?.querySelectorAll("input:checked")).toHaveLength(0);
    fireEvent.click(screen.getByTestId("prior-residence-non-resident-h1"));
    expect(onUpdate).toHaveBeenCalledWith({ priorResidence: "non_resident" });
  });
  it.each([
    ["2027 귀속", "2027", {}],
    ["상한 계산 안 함", "2028", { capMode: "none" as const }],
    ["법인", "2028", { corporate: true }],
    ["합산배제 신청", "2028", { property: { exclusionType: "dormitory" as const } }],
  ])("%s → 없음", (_n, year, over) => {
    expect(editor(year, over)).toBeNull();
  });
  it("거주기간 칸은 직전연도 1세대1주택자일 때만", () => {
    const shown = (over: Partial<ComprehensiveFormData>) => {
      cleanup();
      render(<PriorResidenceYearsField formData={form(over)} onChange={vi.fn()} />);
      return screen.queryByTestId("prior-residence-years") !== null;
    };
    expect(shown({})).toBe(true);
    expect(shown({ previousYearAutoIsOneHouse: false })).toBe(false);
    expect(shown({ assessmentYear: "2027" })).toBe(false);
    expect(shown({ previousYearCapMode: "none" })).toBe(false);
    expect(shown({ taxpayerType: "corporate" })).toBe(false);
  });
});

describe("⑧ 검증 = Zod 검증, ④ 전송", () => {
  const send = async (f: ComprehensiveFormData) => {
    let body: { previousYearAuto?: Record<string, unknown> } = {};
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return { ok: true, json: async () => ({ data: {} }) };
    }));
    await callComprehensiveApi(f);
    const r = comprehensiveTaxInputSchema.safeParse(body);
    return { body, errors: r.success ? "" : r.error.issues.map((i) => i.message).join() };
  };
  const two = (a: Partial<PropertyEntry>, b: Partial<PropertyEntry>) =>
    form({ isOneHouseOwner: false, previousYearAutoIsOneHouse: false }, [house(a), house({ residenceStatus: "non_resident", ...b })]);
  const CASES: [string, ComprehensiveFormData, RegExp | null][] = [
    ["정상", form(), null],
    ["거주 여부 미응답", form({}, [house({ priorResidence: "" })]), /2027년 6월 1일\) 현재 이 주택에 거주했는지/],
    ["거주기간 미응답", form({ previousYearAutoResidenceYears: "" }), /거주한 기간\(만 연수\)을 입력/],
    ["1년 짧음", form({ previousYearAutoResidenceYears: "9" }), null],
    ["2년 짧음", form({ previousYearAutoResidenceYears: "8" }), /같거나 1년 짧아야/],
    ["당해보다 김", form({ previousYearAutoResidenceYears: "11" }), /같거나 1년 짧아야/],
    ["보유기간보다 김", form({ acquisitionDate: "2018-03-01" }), /보유기간\(만 9년\)보다 깁니다/],
    ["거주 2채", two({ priorResidence: "resident" }, { priorResidence: "resident" }), /1채만/],
    ["2주택 정상", two({ priorResidence: "non_resident" }, { priorResidence: "resident" }), null],
    ["2027 귀속은 묻지 않음", form({ assessmentYear: "2027", previousYearAutoResidenceYears: "" }, [house({ priorResidence: "" })]), null],
  ];
  it.each(CASES)("%s", async (_n, f, expected) => {
    const ui = validatePriorResidence(f);
    const { errors } = await send(f);
    if (expected) {
      expect(ui).toMatch(expected);
      expect(errors).toMatch(expected);
    } else {
      expect(ui).toBeNull();
      expect(errors).toBe("");
    }
  });
  it("2028은 주택 순서대로 보내고, 2027은 남은 값이 있어도 보내지 않는다", async () => {
    expect((await send(two({ priorResidence: "non_resident" }, { priorResidence: "resident" }))).body.previousYearAuto?.priorHouseResident).toEqual([false, true]);
    expect((await send(form())).body.previousYearAuto?.residenceYears).toBe(10);
    const y27 = (await send(form({ assessmentYear: "2027" }))).body.previousYearAuto;
    expect(y27).not.toHaveProperty("priorHouseResident");
    expect(y27).not.toHaveProperty("residenceYears");
  });
  it("옛 이력(칸 없음)은 미응답으로 복원된다", () => {
    const { priorResidence: _p, ...old } = house();
    void _p;
    const fd = normalizeComprehensiveFormData({ ...form(), previousYearAutoResidenceYears: undefined, properties: [old] } as unknown as ComprehensiveFormData);
    expect(fd.properties[0].priorResidence).toBe("");
    expect(fd.previousYearAutoResidenceYears).toBe("");
  });
});

describe("⑦ 산출근거", () => {
  const show = (priorEok: number, resident: boolean, years: number) => {
    const result = calculateComprehensiveTax({
      assessmentYear: 2028,
      isOneHouseOwner: true,
      birthDate: new Date("1957-03-01"),
      acquisitionDate: new Date("2016-03-01"),
      oneHouseResidenceYears: years,
      properties: [{ propertyId: "a", assessedValue: 50 * EOK, residenceStatus: resident ? "resident" : "non_resident" }],
      previousYearAuto: {
        assessedValue: priorEok * EOK,
        priorHouseValues: [priorEok * EOK],
        isOneHouseOwner: true,
        birthDate: new Date("1957-03-01"),
        acquisitionDate: new Date("2016-03-01"),
        priorHouseResident: [resident],
        residenceYears: years,
      },
    });
    render(<HousingPayableTaxCalcCard result={result} />);
    return document.body.textContent ?? "";
  };
  it("직전연도에 공제 한도가 걸리면 한도 전 금액과 한도를 보여 준다", () => {
    show(50, true, 10);
    expect(screen.getAllByTestId("payable-prior-credit-cap")[0].textContent).toMatch(/20,201,600.*8,000,000/);
  });
  it("직전연도가 납세의무 기준 이하면 사유를 적고 과세표준 산식은 그리지 않는다", () => {
    show(14, false, 0);
    expect(screen.getAllByTestId("payable-prior-below-threshold")[0].textContent).toMatch(/1,400,000,000.*이하/);
    expect(screen.queryByTestId("payable-prior-credit-cap")).toBeNull();
  });
});
