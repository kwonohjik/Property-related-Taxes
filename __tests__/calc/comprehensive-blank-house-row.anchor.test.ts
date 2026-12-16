/**
 * anchor: 빈 주택 칸(공시가격 미입력) — 0원 주택 1채로 엔진에 가던 결함 (2026-12-17)
 *
 * - 화면은 처음부터 빈 주택 칸 1개를 둔다. ⑧·Zod가 막지 않아 0원 주택이 세율 주택 수에 들어갔다.
 *   실측(2025): 30억+20억 2채 + 빈 칸 → 3주택 이상 세율 2.0% · 결정 20,403,135 → 29,223,135.
 * - 모든 칸이 비면 주택 0채로 보낸다(토지만 계산하는 흐름 유지) · 일부만 비면 ⑧·Zod가 막는다.
 * - 주택분 납세의무가 없으면 §10 세부담 상한 안내, 주택 0채면 단독명의 안내를 띄우지 않는다.
 */
import { describe, it, expect, vi } from "vitest";
import { callComprehensiveApi, validateBlankHouseRows } from "@/lib/calc/comprehensive-api";
import { defaultFormData, makeProperty } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";
import { comprehensiveTaxInputSchema } from "@/lib/validators/comprehensive-input";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const house = (v: string) => ({ ...makeProperty(), assessedValue: v });
const SEP = [{ id: "s1", publicPrice: "20000000000", propertyTaxBase: "14000000000", propertyTaxAmount: "54800000" }];
const form = (properties: ComprehensiveFormData["properties"], land = false): ComprehensiveFormData => ({
  ...defaultFormData,
  assessmentYear: "2025",
  properties,
  ...(land ? { hasSeparateLand: true, landSeparateMode: "summary" as const, landSeparate: SEP } : {}),
});

async function bodyOf(f: ComprehensiveFormData): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    }),
  );
  try {
    await callComprehensiveApi(f).catch(() => undefined);
  } finally {
    vi.unstubAllGlobals();
  }
  return body;
}

describe("⑧ validateBlankHouseRows", () => {
  it("일부만 비면 몇 번째 칸인지 알려 막는다", () => {
    expect(validateBlankHouseRows(form([house("3000000000"), house("2000000000"), house("")]))).toMatch(/^3번째 주택의 공시가격/);
  });
  it("모든 칸이 비면 통과(토지만 계산)", () => {
    expect(validateBlankHouseRows(form([house("")], true))).toBeNull();
  });
  it("모두 입력하면 통과", () => {
    expect(validateBlankHouseRows(form([house("3000000000"), house("2000000000")]))).toBeNull();
  });
});

describe("④ API 변환 · ⑫ Zod", () => {
  it("모든 칸이 비면 주택 0채로 보내고 Zod 통과", async () => {
    const body = await bodyOf(form([house("")], true));
    expect(body.properties).toEqual([]);
    expect(comprehensiveTaxInputSchema.safeParse(body).success).toBe(true);
  });
  it("입력한 주택은 그대로 보낸다", async () => {
    const body = await bodyOf(form([house("3000000000"), house("2000000000")]));
    expect((body.properties as { assessedValue: number }[]).map((p) => p.assessedValue)).toEqual([3_000_000_000, 2_000_000_000]);
  });
  it("0원 주택이 섞인 본문은 Zod가 거부(⑧과 같은 판정)", async () => {
    const body = await bodyOf(form([house("3000000000"), house("2000000000"), house("")]));
    const z = comprehensiveTaxInputSchema.safeParse(body);
    expect(z.success).toBe(false);
    expect(z.error?.issues.some((i) => i.path.join(".") === "properties.2.assessedValue")).toBe(true);
  });
});

describe("엔진 경고 — 주택분 납세의무가 없으면 주택 안내를 띄우지 않는다", () => {
  const LAND = { landId: "s1", publicPrice: 20_000_000_000, propertyTaxBase: 14_000_000_000, propertyTaxAmount: 54_800_000 };
  const H = (v: number) => ({ propertyId: "p1", assessedValue: v, exclusionType: "none" });
  const warn = (properties: unknown[]) =>
    calculateComprehensiveTax({ assessmentYear: 2025, isOneHouseOwner: false, properties, landSeparate: [LAND] } as ComprehensiveTaxInput).warnings.join("\n");
  it("주택 0채: §10 상한 안내·단독명의 안내 없음", () => {
    const w = warn([]);
    expect(w).not.toMatch(/세부담 상한\(§10\)/);
    expect(w).not.toMatch(/개인 단독명의 기준/);
  });
  it("기본공제 이하 1채: §10 상한 안내 없음 · 단독명의 안내는 남는다", () => {
    const w = warn([H(500_000_000)]);
    expect(w).not.toMatch(/세부담 상한\(§10\)/);
    expect(w).toMatch(/개인 단독명의 기준/);
  });
  it("과세 1채·직전 미입력: §10 상한 안내 그대로", () => {
    expect(warn([H(2_000_000_000)])).toMatch(/세부담 상한\(§10\)/);
  });
});
