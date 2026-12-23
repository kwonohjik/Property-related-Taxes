/**
 * 취득세 — 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) ⑫·⑭ 경로 (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §8.2 · 결정 §15 Q9)
 * - 유형 미전송: 400 아님(현행 + 확인 필요 고지) · 유형을 보냈는데 하위 답 누락·모순: 400 (엔진과 같은 판정 함수)
 * - ⑭ Route는 Zod 결과를 엔진에 그대로 넘긴다 — 새 필드가 도달해 6호가 바뀐다
 * - 엔진 방어(INVALID_INPUT)는 Route가 422로 바꾼다 — 비서민 > 과세표준은 Zod가 과세표준을 몰라 엔진이 막는다
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/acquisition/route";

type Json = { data?: { ruralSpecialTax: number; totalTax: number; warnings: string[]; natHousingScope?: { mode: string } }; error?: { code?: string; message?: string; details?: Record<string, string[]> } };
async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/acquisition", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: (await res.json()) as Json };
}
const B = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000, balancePaymentDate: "2026-06-01",
  houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: true, areaSqm: 84,
};

describe("⑫ Zod · ⑭ Route", () => {
  it("유형 미전송 → 200 · 현행 6호 0 + 확인 필요 고지(legacy)", async () => {
    const r = await post(B);
    expect(r.status).toBe(200);
    expect(r.json.data?.ruralSpecialTax).toBe(0);
    expect(r.json.data?.natHousingScope?.mode).toBe("legacy");
    expect(r.json.data?.warnings.join(" ")).toContain("주택 유형");
  });
  it("완전한 partial → 200 · 새 필드가 엔진에 도달(6호 200,000 · 합계 5,700,000)", async () => {
    const r = await post({ ...B, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 });
    expect(r.status).toBe(200);
    expect(r.json.data?.ruralSpecialTax).toBe(200_000);
    expect(r.json.data?.totalTax).toBe(5_700_000);
  });
  it("유형을 보냈는데 배율 답 누락 → 400(natHousingLandOverRatio) · 공동주택 + 모순 하위 답 → 400", async () => {
    const a = await post({ ...B, natHousingKind: "single_family" });
    expect(a.status).toBe(400);
    expect(Object.keys(a.json.error?.details ?? {})).toContain("natHousingLandOverRatio");
    const b = await post({ ...B, natHousingKind: "collective", natHousingNonScaleTaxBase: 1_000_000 });
    expect(b.status).toBe(400);
  });
  it("모르는 유형 값 · 소수 금액 → 400", async () => {
    expect((await post({ ...B, natHousingKind: "apartment" })).status).toBe(400);
    expect((await post({ ...B, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 1.5 })).status).toBe(400);
  });
  it("비서민 > 과세표준 → 엔진 INVALID_INPUT → 422", async () => {
    const r = await post({ ...B, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 600_000_000 });
    expect(r.status).toBe(422);
    expect(r.json.error?.code).toBe("INVALID_INPUT");
  });
  it("부담부증여 무상분 몫 > 무상분 과세표준(시가인정액 없음 — 화면 ⑧이 전체 가액을 몰라 못 막는 경로) → 422 + 사용자에게 보이는 문구", async () => {
    // 전체 가액 = 시가표준액 5억 · 채무 2억 → 무상분 과세표준 3억. 화면은 이 메시지를 계산 오류로 그대로 보인다(`callAcquisitionTaxAPI` → setError)
    const r = await post({
      ...B, acquisitionCause: "burdened_gift", reportedPrice: 0, standardValue: 500_000_000, encumbrance: 200_000_000, giftRelation: "other",
      contractDate: "2026-06-01", natHousingKind: "single_family", natHousingLandOverRatio: true,
      natHousingNonScaleTaxBase: 300_000_001, natHousingNonScaleOnerousTaxBase: 0,
    });
    expect(r.status).toBe(422);
    expect(r.json.error?.message).toContain("무상분 과세표준(300,000,000원)보다 큽니다");
  });
});
