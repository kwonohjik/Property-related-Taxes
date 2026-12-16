/**
 * 종부세 §8④2~4호 1세대 1주택자 의제 요건 (시행령 §4의2 · 집행기준 8-4의2-1) — anchor
 *
 * 엔진은 지정(`section8para4Type`)만 보고 의제한다. 요건 판정은 `section8para4RequirementIssue` 단일 소스를
 * 화면 ⑧(`validateSection8para4Requirements`)과 Zod superRefine이 같이 쓴다.
 *
 * 2026-12-16 실측(수정 전): 2021 귀속 일시적 2주택 지정 → 세액 7,534,360(미지정 13,173,190) ·
 * 2026 귀속 신규주택 10년 전 취득 · 상속 20년 전 지분 100% 공시 9억 · 2022 지방 저가 3.5억 — 전부 Zod 통과·의제 적용.
 */
import { describe, it, expect, vi } from "vitest";
import {
  section8para4RequirementIssue,
  type Section8Para4RequirementInput,
} from "@/lib/tax-engine/comprehensive-s84-requirements";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { callComprehensiveApi, validateSection8para4Requirements } from "@/lib/calc/comprehensive-api";
import { defaultFormData, makeProperty } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

const issue = (p: Section8Para4RequirementInput, year: number, base = `${year}-06-01`) =>
  section8para4RequirementIssue(p, year, base);

describe("연도 — §8④2~4호는 2022 귀속부터 (법 §8④ 2022.9.15. 개정)", () => {
  // 2021 상속 지정은 의제가 아니라 구 §4의2③1호 단서 세율 주택 수 제외 — comprehensive-house-count-corp-era.anchor.test.ts
  it.each(["temporary_two_house", "regional_low_price"])("2021 귀속 %s → 차단", (t) => {
    expect(issue({ section8para4Type: t, assessedValue: 100_000_000, location: "non_metro", newHouseAcquisitionDate: "2021-01-01", inheritanceOpenDate: "2021-01-01", inheritanceShareRatio: 10 }, 2021)).toMatch(/2022 귀속부터/);
  });
  it("1호(부속토지)·미지정은 연도와 무관하게 통과", () => {
    expect(issue({ section8para4Type: "appurtenant_land_only", assessedValue: 1 }, 2021)).toBeNull();
    expect(issue({ section8para4Type: "none", assessedValue: 1 }, 2021)).toBeNull();
    expect(issue({ assessedValue: 1 }, 2026)).toBeNull();
  });
});

describe("2호 일시적 2주택 — 2022 귀속 2년 · 2023 귀속부터 3년 (령 §4의2①), 만료일 당일은 미경과", () => {
  const t2 = (d: string | undefined) => ({ section8para4Type: "temporary_two_house", assessedValue: 300_000_000, location: "metro" as const, newHouseAcquisitionDate: d });
  it("취득일 미입력 → 차단", () => expect(issue(t2(undefined), 2026)).toMatch(/취득일을 입력/));
  it("취득일이 과세기준일 뒤 → 차단", () => expect(issue(t2("2026-06-02"), 2026)).toMatch(/과세기준일\(2026-06-01\) 뒤/));
  it("2022: 2020-06-01 통과 · 2020-05-31 차단", () => {
    expect(issue(t2("2020-06-01"), 2022)).toBeNull();
    expect(issue(t2("2020-05-31"), 2022)).toMatch(/2년이 지났습니다/);
  });
  it("2023: 2020-06-01 통과(3년) · 2020-05-31 차단", () => {
    expect(issue(t2("2020-06-01"), 2023)).toBeNull();
    expect(issue(t2("2020-05-31"), 2023)).toMatch(/3년이 지났습니다/);
  });
  it("2026: 10년 전 취득 → 차단 (수정 전 통과하던 실측 사례)", () => {
    expect(issue(t2("2016-01-01"), 2026)).toMatch(/3년/);
  });
  it("targetDate가 과세기준일을 대신한다", () => {
    expect(issue(t2("2023-06-01"), 2026, "2026-06-01")).toBeNull();
    expect(issue(t2("2023-06-01"), 2026, "2026-06-02")).toMatch(/지났습니다/);
  });
});

describe("3호 상속주택 — 5년 미경과 · 지분 40% 이하 · 지분 공시 6억(수도권 밖 3억) 이하 중 하나 (령 §4의2②)", () => {
  const t3 = (p: Partial<Section8Para4RequirementInput>) =>
    ({ section8para4Type: "inherited_house", assessedValue: 1_000_000_000, location: "metro", inheritanceOpenDate: "2010-01-01", inheritanceShareRatio: 100, ...p }) as Section8Para4RequirementInput;
  it("두 칸 미입력 → 차단", () => {
    expect(issue(t3({ inheritanceOpenDate: undefined }), 2026)).toMatch(/상속개시일을 입력/);
    expect(issue(t3({ inheritanceShareRatio: undefined }), 2026)).toMatch(/지분율을 입력/);
  });
  it("셋 다 불충족 → 차단 (수정 전 통과하던 20년 전·100%·9억)", () => {
    expect(issue(t3({ inheritanceOpenDate: "2006-01-01", assessedValue: 900_000_000 }), 2026)).toMatch(/셋 다 해당하지 않습니다/);
  });
  it("5년 경계 — 2021-06-01 개시 통과 · 2021-05-31 개시는 다른 요건 없으면 차단", () => {
    expect(issue(t3({ inheritanceOpenDate: "2021-06-01" }), 2026)).toBeNull();
    expect(issue(t3({ inheritanceOpenDate: "2021-05-31" }), 2026)).not.toBeNull();
  });
  it("지분 40% 경계", () => {
    // 공시 20억 — 지분 상당 공시(8억대)가 6억을 넘어 지분율만으로 갈린다
    expect(issue(t3({ assessedValue: 2_000_000_000, inheritanceShareRatio: 40 }), 2026)).toBeNull();
    expect(issue(t3({ assessedValue: 2_000_000_000, inheritanceShareRatio: 40.01 }), 2026)).not.toBeNull();
  });
  it("지분 상당 공시 — 수도권 6억 · 수도권 밖 3억 · 소재지 미전송은 3억", () => {
    expect(issue(t3({ assessedValue: 1_200_000_000, inheritanceShareRatio: 50 }), 2026)).toBeNull();
    expect(issue(t3({ assessedValue: 1_200_000_002, inheritanceShareRatio: 50 }), 2026)).not.toBeNull();
    expect(issue(t3({ location: "non_metro", assessedValue: 600_000_000, inheritanceShareRatio: 50 }), 2026)).toBeNull();
    expect(issue(t3({ location: "non_metro", assessedValue: 600_000_002, inheritanceShareRatio: 50 }), 2026)).toMatch(/3억원 이하/);
    expect(issue(t3({ location: undefined, assessedValue: 1_200_000_000, inheritanceShareRatio: 50 }), 2026)).not.toBeNull();
  });
});

describe("4호 지방 저가주택 — 공시 3억(2024까지)·4억(2025~) · 수도권은 라목 4개 군 (령 §4의2③·칙 §4의6)", () => {
  const t4 = (p: Partial<Section8Para4RequirementInput>) =>
    ({ section8para4Type: "regional_low_price", assessedValue: 200_000_000, location: "non_metro", ...p }) as Section8Para4RequirementInput;
  it("공시가격 기준액 연도별 경계", () => {
    expect(issue(t4({ assessedValue: 300_000_000 }), 2024)).toBeNull();
    expect(issue(t4({ assessedValue: 300_000_001 }), 2024)).toMatch(/3억원 이하/);
    expect(issue(t4({ assessedValue: 350_000_000 }), 2022)).toMatch(/3억원 이하/); // 수정 전 통과하던 실측 사례
    expect(issue(t4({ assessedValue: 400_000_000 }), 2025)).toBeNull();
    expect(issue(t4({ assessedValue: 400_000_001 }), 2025)).toMatch(/4억원 이하/);
  });
  it("수도권 — 군 미선택 차단 · 연천·강화·옹진 2023~ · 가평 2025~", () => {
    expect(issue(t4({ location: "metro" }), 2026)).toMatch(/소재 군을 고르거나/);
    expect(issue(t4({ location: "metro", regionalLowPriceMetroArea: "yeoncheon_ganghwa_ongjin" }), 2022)).toMatch(/2023 귀속부터/);
    expect(issue(t4({ location: "metro", regionalLowPriceMetroArea: "yeoncheon_ganghwa_ongjin" }), 2023)).toBeNull();
    expect(issue(t4({ location: "metro", regionalLowPriceMetroArea: "gapyeong" }), 2024)).toMatch(/2025 귀속부터/);
    expect(issue(t4({ location: "metro", regionalLowPriceMetroArea: "gapyeong" }), 2025)).toBeNull();
  });
  it("소재지 미전송 → 차단", () => {
    expect(issue(t4({ location: undefined }), 2026)).toMatch(/소재지/);
  });
});

// ── ⑧ 화면 ↔ ⑫ Zod 정합: 화면이 보내는 본문 그대로 Zod에 넣어 같은 판정인지 본다 ──

async function bodyOf(form: ComprehensiveFormData): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    }),
  );
  try {
    await callComprehensiveApi(form).catch(() => undefined);
  } finally {
    vi.unstubAllGlobals();
  }
  return body;
}

function formOf(year: string, special: Partial<PropertyEntry>, taxpayerType: "individual" | "corporate" = "individual"): ComprehensiveFormData {
  return {
    ...defaultFormData,
    assessmentYear: year,
    taxpayerType,
    properties: [
      { ...makeProperty(), id: "a", assessedValue: "1,500,000,000", location: "metro" },
      { ...makeProperty(), id: "b", assessedValue: "300,000,000", ...special },
    ],
  } as ComprehensiveFormData;
}

const GRID: [string, string, Partial<PropertyEntry>][] = [
  ["2021 일시적 2주택", "2021", { location: "metro", section8para4Type: "temporary_two_house", newHouseAcquisitionDate: "2020-01-01" }],
  ["2026 일시적 2주택 2024 취득", "2026", { location: "metro", section8para4Type: "temporary_two_house", newHouseAcquisitionDate: "2024-01-01" }],
  ["2026 일시적 2주택 10년 전", "2026", { location: "metro", section8para4Type: "temporary_two_house", newHouseAcquisitionDate: "2016-01-01" }],
  ["2026 상속 지분 30%", "2026", { location: "metro", section8para4Type: "inherited_house", inheritanceOpenDate: "2006-01-01", inheritanceShareRatio: "30" }],
  ["2026 상속 20년 전 100%", "2026", { assessedValue: "900,000,000", location: "metro", section8para4Type: "inherited_house", inheritanceOpenDate: "2006-01-01", inheritanceShareRatio: "100" }],
  ["2022 지방 저가 3.5억", "2022", { assessedValue: "350,000,000", location: "non_metro", section8para4Type: "regional_low_price" }],
  ["2025 지방 저가 수도권 가평", "2025", { location: "metro", section8para4Type: "regional_low_price", regionalLowPriceMetroArea: "gapyeong" }],
  ["2024 지방 저가 수도권 가평", "2024", { location: "metro", section8para4Type: "regional_low_price", regionalLowPriceMetroArea: "gapyeong" }],
  ["2026 지방 저가 수도권 군 미선택", "2026", { location: "metro", section8para4Type: "regional_low_price" }],
  ["2026 지방 저가 수도권 밖인데 남은 가평 값", "2026", { location: "non_metro", section8para4Type: "regional_low_price", regionalLowPriceMetroArea: "gapyeong" }],
];
const EXPECT_BLOCKED = new Set([
  "2021 일시적 2주택", "2026 일시적 2주택 10년 전", "2026 상속 20년 전 100%", "2022 지방 저가 3.5억",
  "2024 지방 저가 수도권 가평", "2026 지방 저가 수도권 군 미선택",
]);

describe("⑧ 화면 검증 ↔ Zod — 같은 본문에 같은 판정", () => {
  it.each(GRID)("%s", async (label, year, special) => {
    const form = formOf(year, special);
    const clientIssue = validateSection8para4Requirements(form);
    const body = await bodyOf(form);
    const parsed = comprehensiveTaxInputSchema.safeParse(body);
    const s84Issues = parsed.success ? [] : parsed.error.issues.filter((i) => i.path.join(".") === "properties.1.section8para4Type");
    const otherIssues = parsed.success ? [] : parsed.error.issues.filter((i) => i.path.join(".") !== "properties.1.section8para4Type");
    expect(otherIssues, JSON.stringify(otherIssues)).toEqual([]);
    expect(clientIssue !== null).toBe(EXPECT_BLOCKED.has(label));
    expect(s84Issues.length > 0).toBe(EXPECT_BLOCKED.has(label));
    if (clientIssue) expect(clientIssue).toContain(s84Issues[0].message);
  });

  it("법인은 ④가 지정을 빼므로 둘 다 통과", async () => {
    const form = formOf("2021", { location: "metro", section8para4Type: "temporary_two_house", newHouseAcquisitionDate: "2020-01-01" }, "corporate");
    expect(validateSection8para4Requirements(form)).toBeNull();
  });

  it("합산배제 신청 주택은 §8④ 카드가 없으므로 둘 다 보지 않는다", () => {
    const body = {
      assessmentYear: 2021,
      properties: [
        { propertyId: "a", assessedValue: 1_500_000_000, location: "metro", exclusionType: "none" },
        { propertyId: "b", assessedValue: 300_000_000, location: "metro", exclusionType: "employee_housing", section8para4Type: "temporary_two_house" },
      ],
    };
    const r = comprehensiveTaxInputSchema.safeParse(body);
    const s84 = r.success ? [] : r.error.issues.filter((i) => i.path.join(".") === "properties.1.section8para4Type");
    expect(s84).toEqual([]);
  });
});

describe("④ 전송 — 수도권 소재 군은 지방 저가주택 + 수도권일 때만", () => {
  it("수도권 → 보냄 · 수도권 밖 → 안 보냄 · 다른 유형 → 안 보냄", async () => {
    const pick = async (special: Partial<PropertyEntry>) =>
      ((await bodyOf(formOf("2026", special))).properties as Record<string, unknown>[])[1].regionalLowPriceMetroArea;
    expect(await pick({ location: "metro", section8para4Type: "regional_low_price", regionalLowPriceMetroArea: "gapyeong" })).toBe("gapyeong");
    expect(await pick({ location: "non_metro", section8para4Type: "regional_low_price", regionalLowPriceMetroArea: "gapyeong" })).toBeUndefined();
    expect(await pick({ location: "metro", section8para4Type: "temporary_two_house", newHouseAcquisitionDate: "2025-01-01", regionalLowPriceMetroArea: "gapyeong" })).toBeUndefined();
  });
});
