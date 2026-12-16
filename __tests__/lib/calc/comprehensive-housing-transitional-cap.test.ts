/**
 * 주택 세부담상한 경과조치 — 직전 연도 재산세(본세) 입력 ③④⑧ (UI·API·validate 3중 패턴, 같은 술어 leaf)
 *
 * 엔진 계약: 양수=상한 적용 · 0=직전 과세 없음(미적용·경고 없음) · 빈칸=미적용+경고.
 * 게이트: 귀속 2024~2028 ∧ 법인 §9②3호 아님 ∧ 재산세 부과세액(직접입력) 없음 — capMode와 무관.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { callComprehensiveApi } from "../../../lib/calc/comprehensive-api";
import {
  isHousingTransitionalCapYear,
  housingTransitionalCapInputApplies,
  previousYearHousingBaseTaxApiValue,
  validateHousingTransitionalCap,
} from "../../../lib/calc/comprehensive-housing-transitional-cap";
import {
  defaultFormData,
  makeProperty,
  normalizeComprehensiveFormData,
  type ComprehensiveFormData,
  type PropertyEntry,
} from "../../../lib/stores/comprehensive-wizard-store";

let capturedBody: Record<string, unknown> | undefined;
beforeEach(() => {
  capturedBody = undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, opts: { body: string }) => {
      capturedBody = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ data: {} }) };
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function form(year: string, props: Partial<PropertyEntry>[], over: Partial<ComprehensiveFormData> = {}): ComprehensiveFormData {
  return {
    ...defaultFormData,
    assessmentYear: year,
    properties: props.map((p) => ({ ...makeProperty(), assessedValue: "1600000000", ...p })),
    ...over,
  };
}

async function sentValue(fd: ComprehensiveFormData): Promise<{ has: boolean; value: unknown }> {
  await callComprehensiveApi(fd);
  const p0 = (capturedBody?.properties as Array<Record<string, unknown>>)[0];
  return { has: "previousYearHousingBaseTax" in p0, value: p0.previousYearHousingBaseTax };
}

describe("연도 술어 — 2024~2028 (엔진 상수)", () => {
  it.each([
    [2023, false],
    [2024, true],
    [2028, true],
    [2029, false],
  ] as const)("%i → %s", (y, expected) => {
    expect(isHousingTransitionalCapYear(y)).toBe(expected);
  });
});

describe("④ API 변환 — 전송 조건 판정표", () => {
  it("TC-1 2025 · 값 입력 → 숫자 전송(콤마 제거)", async () => {
    expect(await sentValue(form("2025", [{ previousYearHousingBaseTax: "2,250,000" }]))).toEqual({ has: true, value: 2_250_000 });
  });
  it("TC-2 2025 · 0 → 0 전송(직전 과세 없음 — 빈칸과 구별)", async () => {
    expect(await sentValue(form("2025", [{ previousYearHousingBaseTax: "0" }]))).toEqual({ has: true, value: 0 });
  });
  it("TC-3 2025 · 빈칸 → 미전송", async () => {
    expect((await sentValue(form("2025", [{ previousYearHousingBaseTax: "" }]))).has).toBe(false);
  });
  it("TC-4 귀속 2022(연도 밖) · 값 있어도 미전송", async () => {
    expect((await sentValue(form("2022", [{ previousYearHousingBaseTax: "2250000" }]))).has).toBe(false);
  });
  it("TC-5 경계: 2024·2028 전송, 2029 미전송", async () => {
    expect((await sentValue(form("2024", [{ previousYearHousingBaseTax: "1" }]))).has).toBe(true);
    expect((await sentValue(form("2028", [{ previousYearHousingBaseTax: "1" }]))).has).toBe(true);
    expect((await sentValue(form("2029", [{ previousYearHousingBaseTax: "1" }]))).has).toBe(false);
  });
  it("TC-6 재산세 부과세액(직접입력)이 있으면 미전송", async () => {
    expect((await sentValue(form("2025", [{ propertyTaxAmount: "1,000,000", previousYearHousingBaseTax: "2250000" }]))).has).toBe(false);
  });
  // 법령 근거: 종전 지방세법 §122 단서가 「주택[법인 소유의 주택은 제외한다]」 — 법인 주택은 단서(105/110/130)가 아니라
  //   본문 150%를 받는다. 그래서 법인(§9② 전 유형 — §9②3호 포함)도 이 칸이 적용 대상이다(엔진 f09a98f2d와 같은 게이트).
  it("TC-7 법인 §9②3호(일반법인) · 2025 → 전송(법인 소유 주택도 종전 §122 본문 150% 대상)", async () => {
    const fd = form("2025", [{ previousYearHousingBaseTax: "2250000" }], { taxpayerType: "corporate", corporateHousingType: "general_corp" });
    expect(await sentValue(fd)).toEqual({ has: true, value: 2_250_000 });
  });
  it("TC-7b 법인 §9②1호(공공주택사업자 등 일반) · 2025 → 전송", async () => {
    const fd = form("2025", [{ previousYearHousingBaseTax: "0" }], { taxpayerType: "corporate", corporateHousingType: "public_housing_operator" });
    expect(await sentValue(fd)).toEqual({ has: true, value: 0 });
  });
  it("TC-8 capMode none·auto 무관 — 둘 다 전송", async () => {
    for (const mode of ["none", "auto"] as const) {
      const fd = form("2025", [{ previousYearHousingBaseTax: "2250000" }], { previousYearCapMode: mode });
      expect((await sentValue(fd)).value).toBe(2_250_000);
    }
  });
  it("TC-9 직접입력 주택과 자동 주택 혼재 — 주택별로 판정", async () => {
    const fd = form("2025", [
      { propertyTaxAmount: "900000", previousYearHousingBaseTax: "111" },
      { previousYearHousingBaseTax: "222" },
    ]);
    await callComprehensiveApi(fd);
    const props = capturedBody?.properties as Array<Record<string, unknown>>;
    expect(props[0].previousYearHousingBaseTax).toBeUndefined();
    expect(props[1].previousYearHousingBaseTax).toBe(222);
  });
});

describe("술어 leaf — 위젯·API·validate가 공유", () => {
  const ctx = { assessmentYear: 2025 };
  it("직접입력 판정은 API와 같다 — 문자열이 비어 있지 않으면 직접입력(「0」 포함)", () => {
    expect(housingTransitionalCapInputApplies({ ...ctx, propertyTaxAmount: "" })).toBe(true);
    expect(housingTransitionalCapInputApplies({ ...ctx, propertyTaxAmount: "0" })).toBe(false);
  });
  it("숫자 아닌 값은 전송하지 않는다(⑧이 먼저 막음)", () => {
    expect(previousYearHousingBaseTaxApiValue({ previousYearHousingBaseTax: "abc", propertyTaxAmount: "" }, ctx)).toBeUndefined();
    expect(previousYearHousingBaseTaxApiValue({ previousYearHousingBaseTax: "-5", propertyTaxAmount: "" }, ctx)).toBeUndefined();
  });
});

describe("⑧ validate — 판정표", () => {
  it("VC-1 빈칸·0·양수는 통과(빈칸은 막지 않는다 — 신축·직전 무과세·직접입력 사용자)", () => {
    for (const v of ["", "0", "2,250,000"]) {
      expect(validateHousingTransitionalCap(form("2025", [{ previousYearHousingBaseTax: v }]))).toBeNull();
    }
  });
  it("VC-2 음수·숫자 아님 → 차단(주택 번호 표기)", () => {
    expect(validateHousingTransitionalCap(form("2025", [{}, { previousYearHousingBaseTax: "-5" }]))).toContain("주택 2");
    expect(validateHousingTransitionalCap(form("2025", [{ previousYearHousingBaseTax: "12.5" }]))).not.toBeNull();
  });
  it("VC-3 연도 밖·직접입력이면 무시(법인 여부와 무관)", () => {
    expect(validateHousingTransitionalCap(form("2022", [{ previousYearHousingBaseTax: "-5" }]))).toBeNull();
    expect(validateHousingTransitionalCap(form("2029", [{ previousYearHousingBaseTax: "-5" }]))).toBeNull();
    expect(validateHousingTransitionalCap(form("2025", [{ propertyTaxAmount: "1", previousYearHousingBaseTax: "-5" }]))).toBeNull();
  });
  it("VC-4 법인(§9②3호 일반법인)도 같은 검증을 받는다 — 면제 없음", () => {
    const fd = form("2025", [{ previousYearHousingBaseTax: "-5" }], { taxpayerType: "corporate", corporateHousingType: "general_corp" });
    expect(validateHousingTransitionalCap(fd)).not.toBeNull();
  });
});

describe("①②③ 폼 상태 — initial·normalize·이력 호환", () => {
  it("makeProperty 기본값은 빈 문자열(미입력)", () => {
    expect(makeProperty().previousYearHousingBaseTax).toBe("");
  });
  it("필드 없는 옛 세션·이력 → normalize가 빈 문자열로 보정, 기존 값은 보존", () => {
    const old = { ...makeProperty() } as Partial<PropertyEntry>;
    delete old.previousYearHousingBaseTax;
    const kept = { ...makeProperty(), previousYearHousingBaseTax: "0" };
    const fd = normalizeComprehensiveFormData({ ...defaultFormData, properties: [old as PropertyEntry, kept] });
    expect(fd.properties[0].previousYearHousingBaseTax).toBe("");
    expect(fd.properties[1].previousYearHousingBaseTax).toBe("0");
  });
});
