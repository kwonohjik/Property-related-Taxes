/**
 * 재산세 도시지역 종합합산·별도합산 지목 질문(시행령 §111 1호 · RO2612 별건 3) — 화면 → ④ → ⑫ → ⑭ → 엔진 5단 파이프라인 anchor.
 * 종합합산 10억·도시지역: 「예」 도시지역분 0 · 총 3,900,000 / 「아니오」 980,000 · 총 4,880,000.
 * ⚠️ ⑫에 `urbanExcludedLandCategory`가 선언되지 않으면 Zod가 키를 조용히 지워 「예」여도 980,000이 나온다 — 아래 200 + 0원 단언이 그 가드다.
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
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn().mockRejectedValue(new Error("offline")) };
});

import { POST } from "@/app/api/calc/property/route";
import { INITIAL_FORM, buildPropertyTaxRequestBody, validateStep, firstInvalidStep, type FormState } from "@/components/calc/property/shared";
import { URBAN_LAND_CATEGORY_MISSING_MESSAGE } from "@/lib/calc/property-required-inputs";
import { propertyTaxInputSchema } from "@/lib/validators/property-input";

async function post(body: Record<string, unknown>) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/property", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, targetDate: "2026-06-01" }),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const FORM: FormState = {
  ...INITIAL_FORM,
  objectType: "land",
  landTaxType: "comprehensive_aggregate",
  publishedPrice: "1,000,000,000",
  isUrbanArea: true,
  otherComprehensiveValue: "0",
};

describe("⑧ ↔ ⑫ — 미선택은 둘 다 같은 문구로 막는다", () => {
  it("도시지역 종합합산·별도합산 + 미선택 → ⑧ Step 1 차단 · ⑫ 400(urbanExcludedLandCategory) · 같은 문구", async () => {
    for (const landTaxType of ["comprehensive_aggregate", "separate_aggregate"] as const) {
      const form = { ...FORM, landTaxType };
      expect(validateStep(1, form)).toBe(URBAN_LAND_CATEGORY_MISSING_MESSAGE);
      expect(firstInvalidStep(form)?.step).toBe(1);
      const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
      expect(z.success).toBe(false);
      if (!z.success) expect(z.error.flatten().fieldErrors.urbanExcludedLandCategory).toEqual([URBAN_LAND_CATEGORY_MISSING_MESSAGE]);
    }
    const r = await post(buildPropertyTaxRequestBody(FORM));
    expect(r.status).toBe(400);
  });

  it("도시지역 아님·분리과세 → 묻지 않는다(⑧ 통과 · 본문에 키 없음)", () => {
    for (const form of [
      { ...FORM, isUrbanArea: false },
      { ...FORM, landTaxType: "separated" as const, stSeparatedType: "farmland", otherComprehensiveValue: "" },
    ]) {
      expect(validateStep(1, form)).toBeNull();
      expect("urbanExcludedLandCategory" in buildPropertyTaxRequestBody(form)).toBe(false);
    }
  });
});

describe("④ → ⑫ → ⑭ → 엔진", () => {
  it("예 → 본문에 실리고 200 · 도시지역분 0 · 총 3,900,000(침묵 stripping 가드)", async () => {
    const body = buildPropertyTaxRequestBody({ ...FORM, urbanExcludedLandCategory: "yes" });
    expect(body.urbanExcludedLandCategory).toBe("yes");
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(0);
    expect(r.json.data.totalPayable).toBe(3_900_000);
  });

  it("아니오 → 200 · 도시지역분 980,000 · 총 4,880,000", async () => {
    const r = await post(buildPropertyTaxRequestBody({ ...FORM, urbanExcludedLandCategory: "no" }));
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(980_000);
    expect(r.json.data.totalPayable).toBe(4_880_000);
  });

  it("예 → 직전 도시지역분은 보내지 않는다(④ 술어 연동) · ⑧ Step 3도 묻지 않는다", () => {
    const form = { ...FORM, urbanExcludedLandCategory: "yes" as const, previousYearTax: "2,000,000", previousYearUrbanTax: "500,000" };
    const body = buildPropertyTaxRequestBody(form);
    expect(body.previousYearUrbanTax).toBeUndefined();
    expect(firstInvalidStep({ ...form, previousYearUrbanTax: "" })).toBeNull();
  });

  it("도시지역 OFF·분리과세로 바꾼 뒤 남은 「예」(stale) → 미전송", () => {
    expect(buildPropertyTaxRequestBody({ ...FORM, isUrbanArea: false, urbanExcludedLandCategory: "yes" }).urbanExcludedLandCategory).toBeUndefined();
    expect(
      buildPropertyTaxRequestBody({ ...FORM, landTaxType: "separated", stSeparatedType: "farmland", urbanExcludedLandCategory: "yes" }).urbanExcludedLandCategory,
    ).toBeUndefined();
  });
});

describe("⑫ — 묻지 않는 경우 들어온 값은 무시(400 회귀 금지)", () => {
  it("도시지역 OFF + 「예」 + 직전 도시지역분 직접 호출 → 200(종전과 같음 · 술어가 도시지역일 때만 답을 읽는다)", async () => {
    const r = await post({
      objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, isUrbanArea: false,
      otherComprehensiveValue: 0, previousYearTax: 2_000_000, previousYearUrbanTax: 100_000, urbanExcludedLandCategory: "yes",
    });
    expect(r.status).toBe(200);
    expect(r.json.data.surtax.urbanAreaTax).toBe(0);
  });

  it("도시지역 + 「예」 + 직전 도시지역분 직접 호출 → 400(상한 대상 아님 — 분리과세 저율 토지와 같은 거부)", async () => {
    const r = await post({
      objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, isUrbanArea: true,
      otherComprehensiveValue: 0, previousYearTax: 2_000_000, previousYearUrbanTax: 100_000, urbanExcludedLandCategory: "yes",
    });
    expect(r.status).toBe(400);
  });

  it("3지선다 밖의 값 → 400", async () => {
    const r = await post({
      objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, isUrbanArea: true,
      otherComprehensiveValue: 0, urbanExcludedLandCategory: "maybe",
    });
    expect(r.status).toBe(400);
  });
});
