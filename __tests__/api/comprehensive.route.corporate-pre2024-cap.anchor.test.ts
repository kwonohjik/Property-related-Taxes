/**
 * anchor — 귀속 2021~2023 법인 주택별 세부담상한(종전 지방세법 §122 본문 150%) 화면 파이프라인.
 * 폼(capMode auto + 직전 공시) → ④ callComprehensiveApi body → Route Zod(⑫) → 엔진(⑭).
 * 엔진 단위 anchor·법령 근거: __tests__/tax-engine/comprehensive-housing-cap-corporate-pre2024.test.ts.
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

import { POST } from "@/app/api/calc/comprehensive/route";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { defaultFormData, makeProperty } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";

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

type Detail = { capPct: number | null; capAmount: number | null; cappedTax: number };
async function run(form: ComprehensiveFormData): Promise<{ detail: Detail; propertyTax: number }> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/comprehensive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(await bodyOf(form)),
    }),
  );
  expect(res.status).toBe(200);
  const p = ((await res.json()) as { data: { properties: { housingTaxCapDetail: Detail; propertyTax: number }[] } }).data
    .properties[0];
  return { detail: p.housingTaxCapDetail, propertyTax: p.propertyTax };
}

// 단일 16억, 직전 공시 5억 (직전 표준 570,000 · 당해 표준 3,210,000)
const form = (year: string, corp: boolean): ComprehensiveFormData =>
  ({
    ...defaultFormData,
    assessmentYear: year,
    taxpayerType: corp ? "corporate" : "individual",
    corporateHousingType: "public_housing_operator",
    previousYearCapMode: "auto",
    properties: [{ ...makeProperty(), assessedValue: "1,600,000,000", priorAssessedValue: "500,000,000" }],
  }) as ComprehensiveFormData;

describe("화면 경로 — 법인 직전 공시 상한", () => {
  it("2022 법인: capPct 150 · 855,000 / 개인 130 · 741,000", async () => {
    expect(await run(form("2022", true))).toMatchObject({ detail: { capPct: 150, capAmount: 855_000, cappedTax: 855_000 }, propertyTax: 855_000 });
    expect(await run(form("2022", false))).toMatchObject({ detail: { capPct: 130, capAmount: 741_000, cappedTax: 741_000 }, propertyTax: 741_000 });
  });
  it("2023 법인 150 / 2021 법인 130(괄호 없는 시행본)", async () => {
    expect((await run(form("2023", true))).detail).toMatchObject({ capPct: 150, capAmount: 855_000 });
    expect((await run(form("2021", true))).detail).toMatchObject({ capPct: 130, capAmount: 741_000 });
  });
});
