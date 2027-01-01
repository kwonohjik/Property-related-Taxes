/**
 * §74⑥ 재개발 시행자 협의·수용·매도청구 취득 — 폼(⑤ 술어·⑧) → ④⑬ body → ⑫ Zod → ⑭ Route → 엔진
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/acquisition/route";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";

const form = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "500000000", balancePaymentDate: "2027-03-02",
  isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "developer_compulsory",
  urbanRedevPlanApprovalDate: "2025-05-01", urbanRedevMgmtPlanDate: "2026-09-01",
  ...p,
});
async function post(body: unknown) {
  const res = await POST(new NextRequest("http://localhost/api/calc/acquisition", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: (await res.json()) as { data?: { totalTaxAfterReduction?: number; reductionAmount?: number } } };
}

describe("§74⑥ — 폼에서 엔진까지", () => {
  it("2027 취득 → body에 호·관리처분 인가일 · Route 결과 85% 17,000,000 · 합계 6,850,000", async () => {
    const body = buildAcquisitionTaxBody(form());
    expect(body).toMatchObject({ urbanRedevClause: "developer_compulsory", urbanRedevMgmtPlanDate: "2026-09-01" });
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount).toBe(17_000_000);
    expect(r.json.data?.totalTaxAfterReduction).toBe(6_850_000);
  });
  it("⑧ — 관리처분 인가일 필수(2027 이후) · 2027 면제 구간은 합산 세액 칸 노출", () => {
    expect(validateStep(5, form({ urbanRedevMgmtPlanDate: "" }))).toMatch(/§74⑥ 대상/);
    expect(urbanRedevFieldFlags(form())).toMatchObject({ mgmtDate: true, minTaxPrior: true });
    expect(urbanRedevFieldFlags(form({ balancePaymentDate: "2028-03-02" })).minTaxPrior).toBe(false);
    expect(urbanRedevFieldFlags(form({ balancePaymentDate: "2026-12-31" })).mgmtDate).toBe(false);
    expect(urbanRedevFieldFlags(form({ balancePaymentDate: "2029-03-02" })).regime.outOfRange).toBeUndefined();
    expect(validateStep(5, form({ minTaxSameOwnerPriorTax: "0" }))).toBeNull();
    expect(validateStep(5, form({ balancePaymentDate: "2028-03-02" }))).toBeNull();
  });
});
