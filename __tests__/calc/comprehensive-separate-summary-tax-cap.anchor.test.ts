/**
 * anchor: 별도합산 「합계 입력」 모드 세부담 상한 (종부세법 §15② · 시행령 §7② · 집행기준 15-7-4)
 *
 * 합계 입력 모드에는 「전년도 세액」 칸이 없어 §15② 150% 상한이 늘 빠졌다(종합합산 합계 입력 모드는 있음).
 * 실측(2026·공시 200억·ⓐ 54,800,000·직전 140억 상당액 51,200,000): 결정 26,400,000 → 22,000,000.
 */
import { describe, it, expect, vi } from "vitest";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { defaultFormData } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const LAND = { landId: "s1", publicPrice: 20_000_000_000, propertyTaxBase: 14_000_000_000, propertyTaxAmount: 54_800_000 };

const calc = (prev?: number) =>
  calculateComprehensiveTax({
    assessmentYear: 2026,
    isOneHouseOwner: false,
    properties: [],
    landSeparate: [LAND],
    landSeparatePreviousYearTotalTax: prev,
  } as ComprehensiveTaxInput).separateLandTax!;

describe("엔진 — 합계 입력 모드도 직전 총세액이 있으면 §15② 상한 적용", () => {
  it("직전 51,200,000 → 상한 76,800,000 − ⓐ 54,800,000 = 22,000,000", () => {
    const r = calc(51_200_000);
    expect(r.taxBeforeCap).toBe(26_400_000);
    expect(r.taxCap?.capAmount).toBe(76_800_000);
    expect(r.determinedTax).toBe(22_000_000);
    expect(r.totalTax).toBe(26_400_000);
  });
  it("미입력이면 상한 생략(종전과 같음)", () => {
    const r = calc(undefined);
    expect(r.taxCap).toBeUndefined();
    expect(r.determinedTax).toBe(26_400_000);
  });
});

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

const summaryForm = (prev: string): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2026",
  properties: [],
  hasSeparateLand: true,
  landSeparateMode: "summary",
  landSeparate: [{ id: "s1", publicPrice: "20000000000", propertyTaxBase: "14000000000", propertyTaxAmount: "54800000" }],
  landSeparatePreviousYearTotalTax: prev,
});

describe("④ API 변환 — 합계 입력 모드의 「전년도 세액」을 보낸다", () => {
  it("입력값이 landSeparatePreviousYearTotalTax로 전송", async () => {
    const body = await bodyOf(summaryForm("51200000"));
    expect(body.landSeparate).toHaveLength(1);
    expect(body.landSeparatePreviousYearTotalTax).toBe(51_200_000);
  });
  it("빈 칸이면 보내지 않는다", async () => {
    const body = await bodyOf(summaryForm(""));
    expect(body.landSeparatePreviousYearTotalTax).toBeUndefined();
  });
  it("필지 모드 + 미적용(none) 서브모드면 남아 있는 값을 보내지 않는다", async () => {
    const body = await bodyOf({ ...summaryForm("51200000"), landSeparateMode: "parcels", landSeparatePriorMode: "none" });
    expect(body.landSeparatePreviousYearTotalTax).toBeUndefined();
  });
});
