/**
 * 재산세 비주택 도시지역분 §122 각각 상한 — 화면 → ④ → ⑫ → ⑭ → 엔진 5단 파이프라인 anchor (RO2612 prop-122-urban-cap).
 *
 * 지방세법 §122 괄호 「제112조제1항 각 호 및 같은 조 제2항에 따른 각각의 세액」·시행령 §118 「각각 산출한 세액」.
 * 공시가 15억 건축물·도시지역·직전 본세 1,000,000 + 직전 도시지역분 700,000 → 도시지역분 1,050,000 · 총납부세액 4,622,300.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
// .env.local의 NEXT_PUBLIC_SUPABASE_URL이 있어도 네트워크로 나가지 않는다 — 실패 시 내부 상수 경로.
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn().mockRejectedValue(new Error("offline")) };
});

import { POST } from "@/app/api/calc/property/route";
import { INITIAL_FORM, buildPropertyTaxRequestBody, validateStep, type FormState } from "@/components/calc/property/shared";
import { PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE } from "@/lib/calc/property-required-inputs";
import { NON_HOUSING_URBAN_CAP_ZERO_NOTICE } from "@/lib/tax-engine/property-tax-urban-cap";

async function post(body: Record<string, unknown>) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/property", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const FORM: FormState = {
  ...INITIAL_FORM,
  objectType: "building",
  buildingType: "general",
  publishedPrice: "1,500,000,000",
  isUrbanArea: true,
  taxCapMode: "direct",
  previousYearTax: "1,000,000",
};

describe("비주택 도시지역분 §122 각각 상한 — 화면에서 엔진까지", () => {
  it("직전 도시지역분 700,000 → body에 실리고 200 · 도시지역분 1,050,000 · 총납부세액 4,622,300 · echo", async () => {
    const form = { ...FORM, previousYearUrbanTax: "700,000" };
    expect(validateStep(3, form)).toBeNull();
    const body = buildPropertyTaxRequestBody(form);
    expect(body.previousYearUrbanTax).toBe(700_000);
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(1_050_000);
    expect(r.json.data.totalPayable).toBe(4_622_300);
    expect(r.json.data.nonHousingUrbanCap).toMatchObject({ mode: "direct", priorUrbanTax: 700_000, urbanCapLimit: 1_050_000, capped: true });
    expect(r.json.data.installment.secondPayment).toBe(50_000);
  });

  it("직전 도시지역분 빈칸 → ⑧ 차단 · ⑫ 400 — 같은 문구", async () => {
    expect(validateStep(3, FORM)).toBe(PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE);
    const r = await post({ ...buildPropertyTaxRequestBody(FORM) });
    expect(r.status).toBe(400);
    expect(r.json.error.details.previousYearUrbanTax).toEqual([PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE]);
  });

  it("직전 본세 빈칸 + 직전 도시지역분 700,000만 — ④가 버리지 않고 실어 200 · 도시지역분만 상한 1,050,000(본세 상한 없음 · 총납부세액 5,972,300)", async () => {
    // 리뷰 지적 재현: 수정 전에는 body에 안 실려 도시지역분 1,470,000(총납부세액 6,392,300) — 안내 없이 420,000원 과대
    const form = { ...FORM, previousYearTax: "", previousYearUrbanTax: "700,000" };
    expect(validateStep(3, form)).toBeNull();
    const body = buildPropertyTaxRequestBody(form);
    expect(body.previousYearTax).toBeUndefined();
    expect(body.previousYearUrbanTax).toBe(700_000);
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(1_050_000);
    expect(r.json.data.totalPayable).toBe(5_972_300);
  });

  it("직전 도시지역분 0원(직전 연도 도시지역분 없음) — ⑧·⑫ 통과 · body에 0 · 200 · 상한 없음 + 확인 필요 안내", async () => {
    const form = { ...FORM, previousYearUrbanTax: "0" };
    expect(validateStep(3, form)).toBeNull();
    const body = buildPropertyTaxRequestBody(form);
    expect(body.previousYearUrbanTax).toBe(0);
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(1_470_000);
    expect(r.json.data.totalPayable).toBe(5_042_300);
    expect(r.json.data.warnings).toContain(NON_HOUSING_URBAN_CAP_ZERO_NOTICE);
    expect(r.json.data.nonHousingUrbanCap).toBeUndefined();
  });

  it("recompute — 칸 없이 200 · 엔진이 직전 과세표준 × 1천분의 1.4로 재산정(도시지역분 1,260,000 · 총납부세액 5,732,300)", async () => {
    const form = { ...FORM, taxCapMode: "recompute" as const, previousYearTaxBase: "600,000,000", previousYearUrbanTax: "700,000" };
    expect(validateStep(3, form)).toBeNull();
    const body = buildPropertyTaxRequestBody(form);
    expect(body.previousYearUrbanTax).toBeUndefined();
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(1_260_000);
    expect(r.json.data.totalPayable).toBe(5_732_300);
    expect(r.json.data.nonHousingUrbanCap.mode).toBe("recompute");
  });

  it("이력 재계산 — 칸이 없는 옛 폼({...INITIAL_FORM, ...saved})은 새 칸이 빈칸으로 채워져 Step 3에서 막힌다", () => {
    const saved = { ...FORM } as Partial<FormState>;
    delete saved.previousYearUrbanTax;
    const restored = { ...INITIAL_FORM, ...saved } as FormState;
    expect(restored.previousYearUrbanTax).toBe("");
    expect(validateStep(3, restored)).toBe(PRIOR_NON_HOUSING_URBAN_TAX_MISSING_MESSAGE);
  });
});
