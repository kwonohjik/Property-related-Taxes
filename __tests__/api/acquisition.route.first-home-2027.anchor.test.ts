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

describe("소형주택 토글 위반 안내 — ⑧·⑫가 같은 취득일·같은 해결 방법", () => {
  const message = async (f: FormState) => {
    const r = await post(buildAcquisitionTaxBody(f));
    expect(r.status).toBe(400);
    return JSON.stringify(r.json);
  };
  it("잔금일 없이 등기일만 2027-03-02 → ⑫도 마목·바목 안내(라목 아님)", async () => {
    const f = form({ balancePaymentDate: "", registrationDate: "2027-03-02", isSmallHouseFirstHome: true });
    expect(validateStep(5, f)).toContain("(마목)");
    const m = await message(f);
    expect(m).toContain("(마목)");
    expect(m).not.toContain("(라목)");
  });
  it("84㎡ + 40세 미만·소형주택 둘 다 켬 → 「소형주택」 토글을 끄라고 안내 · 끄면 통과", async () => {
    const f = form({ isSmallHouseFirstHome: true, isUnder40FirstHome: true });
    expect(validateStep(5, f)).toContain("「소형주택」 토글을 끄세요");
    expect(await message(f)).toContain("「소형주택」 토글을 끄세요");
    // 끄면 소형주택 차단이 풀린다(그 뒤 ⑧은 이 폼의 농특세 서민주택 칸을 본다)
    expect(validateStep(5, { ...f, isSmallHouseFirstHome: false }) ?? "").not.toContain("소형주택");
    expect((await post(buildAcquisitionTaxBody({ ...f, isSmallHouseFirstHome: false }))).status).toBe(200);
  });
});
