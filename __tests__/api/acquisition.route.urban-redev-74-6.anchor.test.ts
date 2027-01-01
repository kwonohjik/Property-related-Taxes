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

// 2029년 취득은 인가일 값이 감면 기한(2028.12.31. ↔ 2029.12.31.)을 가른다 — 칸이 사라지면 잘못 넣은 날짜를 고칠 수 없다
describe("§74⑥ — 2029년 취득에서 인가일 때문에 기한이 지난 경우", () => {
  const cases = [
    ["관리처분 인가 2026.8.13. 전", { urbanRedevMgmtPlanDate: "2026-08-12" }],
    ["사업시행인가 2020.1.1. 전", { urbanRedevPlanApprovalDate: "2019-05-01" }],
  ] as const;
  it.each(cases)("%s — 인가일 칸 유지 · body 전송 · 엔진은 일몰 불성립", async (_n, patch) => {
    const f = form({ balancePaymentDate: "2029-03-02", ...patch });
    expect(urbanRedevFieldFlags(f)).toMatchObject({ planDate: true, mgmtDate: true, routeKnown: false, sunsetByPlanDates: true });
    const body = buildAcquisitionTaxBody(f);
    expect(body).toMatchObject({ urbanRedevMgmtPlanDate: f.urbanRedevMgmtPlanDate, urbanRedevPlanApprovalDate: f.urbanRedevPlanApprovalDate });
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount ?? 0).toBe(0);
    expect(JSON.stringify(r.json.data)).toContain("2028.12.31.) 뒤");
    expect(validateStep(5, f)).toBeNull();
  });
  it("2030년 취득은 날짜와 무관한 일몰 — 칸을 열지 않는다", () => {
    expect(urbanRedevFieldFlags(form({ balancePaymentDate: "2030-01-02", urbanRedevMgmtPlanDate: "2026-08-12" })))
      .toMatchObject({ planDate: false, mgmtDate: false, sunsetByPlanDates: false });
  });
});
