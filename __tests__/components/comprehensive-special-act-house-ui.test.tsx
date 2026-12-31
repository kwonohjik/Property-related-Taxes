/**
 * 조특법 1세대 1주택 의제 2종(§71의2② · §98의9②) — 입력 칸 · ⑧ 검증 · ④ 본문 · Zod · 결과 표시
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import { Step1Basic } from "@/app/calc/comprehensive-tax/Step1Basic";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { advancedOptionBadges } from "@/components/calc/property-list-shared";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { callComprehensiveApi, validateSection8para4Requirements } from "@/lib/calc/comprehensive-api";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import {
  defaultFormData,
  makeProperty,
  useComprehensiveWizardStore,
  type ComprehensiveFormData,
  type PropertyEntry,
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

const EOK = 100_000_000;
const text = () => document.body.textContent ?? "";
const main: PropertyEntry = { ...makeProperty(), id: "m", assessedValue: "2,000,000,000", area: "84" };
const decline: PropertyEntry = {
  ...makeProperty(),
  id: "s",
  assessedValue: "300,000,000",
  area: "84",
  location: "non_metro",
  section8para4Type: "population_decline_71_2",
  specialActAcquisitionDate: "2024-03-01",
  specialActAcquisitionStdPrice: "280,000,000",
  specialActRegion: "decline",
  specialActDeclared: true,
};
const unsold: PropertyEntry = {
  ...decline,
  section8para4Type: "unsold_98_9",
  specialActAcquisitionPrice: "500,000,000",
  specialActAcquisitionStdPrice: "",
  specialActRegion: "",
};
const form = (sp: Partial<PropertyEntry>[], over: Partial<ComprehensiveFormData> = {}): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2026",
  properties: [main, ...sp.map((p, i) => ({ ...decline, ...p, id: `s${i}` }))],
  ...over,
});
/** ④가 실제로 보내는 본문 */
async function bodyOf(f: ComprehensiveFormData): Promise<Record<string, unknown> & { properties: Record<string, unknown>[] }> {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
  vi.stubGlobal("fetch", fetchMock);
  await callComprehensiveApi(f).catch(() => undefined);
  return JSON.parse(fetchMock.mock.calls[0][1].body);
}

describe("입력 칸", () => {
  const edit = (p: PropertyEntry) => {
    const onUpdate = vi.fn();
    render(<PropertyCardEditor property={p} isCorporate={false} referenceDate="2026-06-01" capMode="none" onUpdate={onUpdate} />);
    return onUpdate;
  };
  it("인구감소지역: 지역·취득일·기준시가 칸이 보이고 취득가액 칸은 없다", () => {
    const onUpdate = edit(decline);
    expect(screen.getByTestId("special-act-std-price-s")).toBeTruthy();
    expect(screen.queryByTestId("special-act-price-s")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /인구감소관심지역 수도권 밖/ }));
    expect(onUpdate).toHaveBeenCalledWith({ specialActRegion: "interest" });
  });
  it("준공후미분양: 취득가액 칸이 보이고 지역 칸은 없다", () => {
    edit(unsold);
    expect(screen.getByTestId("special-act-price-s")).toBeTruthy();
    expect(screen.queryByTestId("special-act-region-decline-s")).toBeNull();
    expect(text()).toContain("§98의9③");
  });
  it("유형을 바꾸면 앞서 넣은 요건 값과 확인을 비운다", () => {
    const onUpdate = edit(decline);
    fireEvent.click(screen.getByRole("radio", { name: /^준공후미분양주택 \(조특법/ }));
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ section8para4Type: "unsold_98_9", specialActAcquisitionDate: "", specialActDeclared: false }),
    );
  });
  it("표의 옵션 이름은 조특법 의제", () => {
    expect(advancedOptionBadges(decline)).toContain("조특법 의제");
    expect(advancedOptionBadges({ ...decline, section8para4Type: "inherited_house" })).toContain("§8④ 의제");
  });
  it.each([
    ["2026", false],
    ["2027", true],
  ] as const)("1단계 안내(%s) — 근거 조문, 안분 문구는 2027 귀속부터", (assessmentYear, apportioned) => {
    useComprehensiveWizardStore.setState({ formData: form([{}], { assessmentYear }) });
    render(<Step1Basic />);
    expect(text()).toContain("조세특례제한법 §71의2② 1세대1주택자 의제 적용");
    expect(text().includes("일반주택 공시가격으로 안분됩니다")).toBe(apportioned);
  });
});

describe("⑧ 화면 검증 = Zod", () => {
  const both = async (f: ComprehensiveFormData) => {
    const ui = validateSection8para4Requirements(f);
    cleanup();
    const zod = comprehensiveTaxInputSchema.safeParse(await bodyOf(f));
    return [ui, zod.success ? null : zod.error.issues.map((i) => i.message).join("\n")] as const;
  };
  it.each([
    ["인구감소지역", decline],
    ["준공후미분양", unsold],
  ])("%s: 요건을 갖추면 둘 다 통과", async (_, p) => {
    expect(await both(form([p]))).toEqual([null, null]);
  });
  it.each<[string, Partial<PropertyEntry>[], string]>([
    ["취득일 없음", [{ specialActAcquisitionDate: "" }], "취득일을 입력"],
    ["지역 미선택", [{ specialActRegion: "" }], "선택해야"],
    ["확인 안 함", [{ specialActDeclared: false }], "확인 칸"],
    ["면적 초과", [{ ...unsold, area: "85.1" }], "85㎡"],
    ["인구감소지역 2채", [{}, {}], "1채를 취득"],
    ["다른 특례와 겹침", [{}, unsold], "함께 지정할 수 없습니다"],
  ])("%s → 둘 다 막는다", async (_, sp, message) => {
    const [ui, zod] = await both(form(sp));
    expect(ui).toContain(message);
    expect(zod).toContain(message);
  });
  it("합산배제를 신청한 주택은 겹침에서 뺀다", () => {
    expect(validateSection8para4Requirements(form([{}, { exclusionType: "public_support_purchase_rental" }]))).toBeNull();
  });
});

describe("④ 본문", () => {
  it("유형에 맞는 요건 칸만 보낸다", async () => {
    const [, d] = (await bodyOf(form([decline]))).properties;
    expect(d).toMatchObject({
      section8para4Type: "population_decline_71_2",
      specialActAcquisitionDate: "2024-03-01",
      specialActAcquisitionStdPrice: 280_000_000,
      specialActRegion: "decline",
      specialActDeclared: true,
    });
    expect(d).not.toHaveProperty("specialActAcquisitionPrice");
    const [, u] = (await bodyOf(form([{ ...unsold, specialActAcquisitionStdPrice: "1", specialActRegion: "decline" }]))).properties;
    expect(u).toMatchObject({ specialActAcquisitionPrice: 500_000_000 });
    expect(u).not.toHaveProperty("specialActRegion");
    expect(u).not.toHaveProperty("specialActAcquisitionStdPrice");
  });
  it("법인은 보내지 않는다", async () => {
    const [, p] = (await bodyOf(form([decline], { taxpayerType: "corporate" }))).properties;
    expect(Object.keys(p).filter((k) => k.startsWith("specialAct"))).toEqual([]);
  });
  it.each([
    ["2027", undefined],
    ["2028", 250_000_000],
  ] as const)("직전연도 안분 몫 — %s 귀속(직전연도 법): %s", async (assessmentYear, expected) => {
    const f = form([{ priorAssessedValue: "250,000,000", residenceStatus: "non_resident" }], {
      assessmentYear,
      previousYearCapMode: "auto",
      previousYearAutoIsOneHouse: true,
    });
    f.properties[0] = { ...f.properties[0], priorAssessedValue: "1,900,000,000", residenceStatus: "resident" };
    const auto = (await bodyOf(f)).previousYearAuto as { priorSection8Para4Value?: number };
    expect(auto).toBeTruthy();
    expect(auto.priorSection8Para4Value).toBe(expected);
  });
  it("옛 이력에는 칸이 없다 → 빈 값으로 채운다", () => {
    const p = makeProperty();
    expect([p.specialActAcquisitionDate, p.specialActRegion, p.specialActDeclared]).toEqual(["", "", false]);
  });
});

describe("결과", () => {
  const show = (year: number, type: "population_decline_71_2" | "unsold_98_9") => {
    const result = calculateComprehensiveTax({
      assessmentYear: year,
      isOneHouseOwner: false,
      birthDate: new Date("1950-01-01"),
      acquisitionDate: new Date("2008-01-01"),
      oneHouseResidenceYears: 10,
      properties: [
        { propertyId: "m", assessedValue: 20 * EOK, residenceStatus: "resident" },
        { propertyId: "s", assessedValue: 3 * EOK, residenceStatus: "non_resident", section8para4Type: type, specialActAcquisitionDate: "2024-03-01" },
      ],
    });
    render(<ComprehensiveTaxResultView result={result} />);
    return text();
  };
  it("2026: 조특법 근거를 적고 안분을 보이지 않는다", () => {
    const t = show(2026, "population_decline_71_2");
    expect(t).toContain("조세특례제한법 §71의2② 1세대1주택자 의제");
    expect(t).toContain("9월 16일~30일");
    expect(t).not.toContain("1주택분 안분");
    expect(t).not.toMatch(/§8④ 1세대1주택자 의제/);
  });
  it("2027: 안분을 보이고 근거는 §9⑦", () => {
    const t = show(2027, "unsold_98_9");
    expect(t).toContain("조세특례제한법 §98의9② 1세대1주택자 의제");
    expect(t).toContain("1주택분 안분");
    expect(t).toContain("(§9⑦ 안분)");
  });
});
