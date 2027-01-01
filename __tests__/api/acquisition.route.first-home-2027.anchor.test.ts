/**
 * 생애최초 2027 개정 — 폼 → ④⑬ 요청 본문 → ⑫ Zod → ⑭ Route → 엔진 경로 (지특법 §36의3)
 * (계획: docs/00-pm/2027-amendment-gap-fix.plan.md B-3·B-4 · probe P-5)
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/acquisition/route";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

type Json = { data?: { reductionAmount: number; totalTaxAfterReduction: number; warnings: string[] } };
async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/acquisition", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: (await res.json()) as Json };
}

const form = (x: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "400,000,000", balancePaymentDate: "2027-01-01", areaSqm: "84",
  isMetropolitanRegion: true, isFirstHome: true,
  ...x,
});

describe("40세 미만 — route 경유 (A3-2)", () => {
  it("폼 토글 → 본문 → 200 · 감면 3,000,000 · 합계 1,400,000", async () => {
    const r = await post(buildAcquisitionTaxBody(form({ isUnder40FirstHome: true } as Partial<FormState>)));
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount).toBe(3_000_000);
    expect(r.json.data?.totalTaxAfterReduction).toBe(1_400_000);
  });
  it("토글 끔 → 합계 2,400,000", async () => {
    const r = await post(buildAcquisitionTaxBody(form({})));
    expect(r.json.data?.totalTaxAfterReduction).toBe(2_400_000);
  });
});
