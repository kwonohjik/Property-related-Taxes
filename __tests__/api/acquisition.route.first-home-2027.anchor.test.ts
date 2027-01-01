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
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";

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

const office = (x: Partial<FormState> = {}) =>
  form({
    propertyType: "building", reportedPrice: "200,000,000", balancePaymentDate: "2027-03-02", areaSqm: "40",
    isMetropolitanRegion: false, isOfficetelFirstHome: true, ...x,
  });

describe("오피스텔 — route 경유 (A4-1) · ⑧ · ⑫", () => {
  it("폼 → 본문(면적·수도권·토글) → 200 · 감면 3,000,000 · 합계 6,500,000", async () => {
    const body = buildAcquisitionTaxBody(office());
    expect(body).toMatchObject({ isFirstHome: true, isOfficetelFirstHome: true, areaSqm: 40, isMetropolitanRegion: false });
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount).toBe(3_000_000);
    expect(r.json.data?.totalTaxAfterReduction).toBe(6_500_000);
  });
  it("84㎡ 3억 + 40세 미만 · 인구감소지역 토글 전송 → 각각 300만", async () => {
    for (const x of [{ isUnder40FirstHome: true }, { isDepopulationAreaFirstHome: true }] as Partial<FormState>[]) {
      const r = await post(buildAcquisitionTaxBody(office({ reportedPrice: "300,000,000", areaSqm: "84", ...x })));
      expect(r.json.data?.reductionAmount).toBe(3_000_000);
    }
  });
  it("지분 50% → 지분율 전송 · 한도 1,500,000", async () => {
    const r = await post(buildAcquisitionTaxBody(office({ reportedPrice: "100,000,000", acquisitionOwnershipShare: "0.5" })));
    expect(r.json.data?.reductionAmount).toBe(1_500_000);
  });
  it("면적 미입력 → ⑧ 차단 · ⑫ 400 (같은 술어) · 2026 취득은 차단하지 않는다", async () => {
    expect(validateStep(5, office({ areaSqm: "" }))).toContain("전용면적");
    expect((await post(buildAcquisitionTaxBody(office({ areaSqm: "" })))).status).toBe(400);
    expect(validateStep(5, office())).toBeNull();
    expect(validateStep(5, office({ areaSqm: "", balancePaymentDate: "2026-12-31" }))).toBeNull();
  });
  it("3억 초과 6억 이하 · 수도권 여부 미전송 → 400", async () => {
    const body = buildAcquisitionTaxBody(office({ reportedPrice: "500,000,000" }));
    delete (body as Record<string, unknown>).isMetropolitanRegion;
    expect((await post(body)).status).toBe(400);
  });
});
