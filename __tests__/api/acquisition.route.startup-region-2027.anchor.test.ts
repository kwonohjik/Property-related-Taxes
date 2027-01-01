/**
 * 창업중소기업 감면 2027 지역 칸 — ③⑤ 술어 → ④⑬ body → ⑫ Zod → ⑭ Route → 엔진 (지특법 §58의3 · 법률 제22178호)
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
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";

const form = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "1000000000", balancePaymentDate: "2027-02-01",
  isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: "yes", startupOutsideCongestion: "yes",
  startupIndustry: "manufacturing", startupIndustryExcluded: "no", startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true,
  startupDirectUseWhole: true, startupFoundedRegionCode: "51150", startupPropertyRegionCode: "51230", minTaxSameOwnerPriorTax: "0",
  ...p,
});

async function post(body: unknown) {
  const res = await POST(new NextRequest("http://localhost/api/calc/acquisition", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: (await res.json()) as { data?: { totalTaxAfterReduction?: number; reductionAmount?: number } } };
}
const startupError = (f: FormState) => validateStep(5, f);

describe("창업중소기업 2027 지역 칸 — 폼에서 엔진까지", () => {
  it("인구감소지역 취득 → body에 두 코드·합산 세액 · Route 결과 85% 6,900,000", async () => {
    const body = buildAcquisitionTaxBody(form());
    expect(body).toMatchObject({ startupFoundedRegionCode: "51150", startupPropertyRegionCode: "51230", minTaxSameOwnerPriorTax: 0 });
    const r = await post(body);
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount).toBe(34_000_000);
    expect(r.json.data?.totalTaxAfterReduction).toBe(6_900_000);
  });
  it("수도권 취득 → Route 결과 감면 없음 46,000,000 (코드가 Zod에서 빠지면 「입력 필요」로 사유가 달라진다)", async () => {
    const r = await post(buildAcquisitionTaxBody(form({ startupPropertyRegionCode: "41111" })));
    expect(r.status).toBe(200);
    expect(r.json.data?.reductionAmount ?? 0).toBe(0);
    expect(JSON.stringify(r.json.data)).toContain("수도권 외의 지역에서 취득");
  });
  it("2026-12-31 취득 → 지역 칸 숨김 · body에 싣지 않고 ⑧도 묻지 않는다", () => {
    const f = form({ balancePaymentDate: "2026-12-31", startupFoundedRegionCode: "", startupPropertyRegionCode: "" });
    expect(startupFlags(f)).toMatchObject({ regionInputs: false, minTaxPrior: false, outsideCongestion: true });
    const body = buildAcquisitionTaxBody(f);
    expect(body).not.toHaveProperty("startupFoundedRegionCode");
    expect(body).not.toHaveProperty("startupPropertyRegionCode");
    expect(startupError(f)).toBeNull();
  });
  it("⑧ — 2027 취득은 창업지·취득지·합산 세액 필수 · 2027 창업은 과밀억제권역 질문 없음", () => {
    expect(startupError(form())).toBeNull();
    expect(startupError(form({ startupFoundedRegionCode: "" }))).toMatch(/창업한 곳의 시·군·구/);
    expect(startupError(form({ startupPropertyRegionCode: "" }))).toMatch(/취득 부동산이 있는 시·군·구/);
    expect(startupError(form({ minTaxSameOwnerPriorTax: "" }))).toMatch(/취득세 합계/);
    expect(startupError(form({ startupPropertyRegionCode: "51150", minTaxSameOwnerPriorTax: "" }))).toBeNull();
    const fresh = form({ startupDate: "2027-01-04", startupOutsideCongestion: "" });
    expect(startupFlags(fresh).outsideCongestion).toBe(false);
    expect(startupError(fresh)).toBeNull();
    expect(buildAcquisitionTaxBody(fresh)).not.toHaveProperty("startupOutsideCongestion");
  });
  it("③ 저장본에 없는 칸은 빈 문자열 · 저장 값은 보존", () => {
    expect(normalizeAcquisitionForm({}).startupFoundedRegionCode).toBe("");
    expect(normalizeAcquisitionForm({ startupPropertyRegionCode: "51230" }).startupPropertyRegionCode).toBe("51230");
  });
});
