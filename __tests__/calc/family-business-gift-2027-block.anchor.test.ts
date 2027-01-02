/**
 * 가업승계 증여세 과세특례(조특법 §30의6) 2027.7.1. 개정 — 금번 증여 특례 차단 (계획서 C-1 · FB27-1~4, 사용자 결정 Q-5)
 *
 * 법령(KoreanLaw MCP 원문 실독): 법률 제22152호(2026.12.22.) — §30의6① 가업 요건 「상증법 §18의2①1호」(20년 이상),
 * 한도 경영 연수 × 20억(50년 이상 1,000억). 부칙 §1 1호(2027.7.1. 시행)·§49(2027.7.1. 전 증여분은 종전 규정).
 * 후속 시행령(업종 안분 등)이 없어 금번 증여는 계산하지 않는다.
 *
 * 격자: {금번 증여 · 동시증여 추가 건} × {2027-06-30 · 2027-07-01} 을 ⑧·⑫·route 에서 같은 문구로, 창업자금은 불변.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const BLOCK = "2027.7.1. 이후 증여의 가업승계";

const fbStock = {
  id: "s",
  category: "unlisted_stock",
  name: "가업주식",
  marketValue: 35_000_000_000,
  unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 35_000_000_000 },
  corporateTotalAssets: 35_000_000_000,
} as EstateItem;

const fbForm = (giftDate: string): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: "family_business",
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  familyBusinessYears: "15",
  giftItems: [fbStock],
});

const body = (f: FormState) => {
  const [first, ...rest] = buildSimultaneousGiftInputs(f);
  return JSON.parse(JSON.stringify(rest.length ? { ...first, simultaneousGiftForms: rest } : first));
};
const zodIssues = (b: unknown) => {
  const r = giftSimultaneousRequestSchema.safeParse(b);
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const post = async (b: unknown) => {
  const res = await GIFT(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b),
    }),
  );
  return { status: res.status, json: await res.json() };
};

describe("FB27-1·2 — 금번 증여 350억·영위 15년", () => {
  it("FB27-1 2027-07-01: ⑧·⑫·API 모두 차단 문구, 세액 없음", async () => {
    const f = fbForm("2027-07-01");
    const msg = specialTreatmentEraMessage("family_business", "2027-07-01")!;
    expect(msg).toContain(BLOCK);
    expect(msg).toContain("일반 증여세로 계산");
    expect(validateStep(3, f)).toBe(msg);
    expect(zodIssues(body(f))).toEqual([{ path: "creditInput.specialTreatment", message: msg }]);
    const r = await post(body(f));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(BLOCK);
    expect(JSON.stringify(r.json)).not.toContain("finalTax");
  });

  it("FB27-2 2027-06-30: 종전 규정 그대로 6,554,550,000원", async () => {
    const f = fbForm("2027-06-30");
    expect(specialTreatmentEraMessage("family_business", "2027-06-30")).toBeNull();
    expect([0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null).toBeNull();
    const r = await post(body(f));
    expect(r.status).toBe(200);
    expect(r.json.result.finalTax).toBe(6_554_550_000);
  });

  it("FB27-4 창업자금 특례 2027-07-15는 막지 않는다", () => {
    expect(specialTreatmentEraMessage("startup", "2027-07-15")).toBeNull();
  });

  it("동시증여 추가 건 — 첫 건 증여일이 2027-07-01이면 추가 건 가업승계도 차단", () => {
    const { simultaneousGiftForms: _omit, ...sub } = fbForm("2025-06-01");
    const f: FormState = {
      ...INITIAL_FORM,
      giftDate: "2027-07-01",
      donor: "sibling",
      giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }],
      simultaneousGiftForms: [sub as GiftSubFormState],
    };
    const msg = specialTreatmentEraMessage("family_business", "2027-07-01")!;
    expect(validateStep(3, f)).toBe(`동시증여 건 1: ${msg}`);
    expect(zodIssues(body(f))).toContainEqual({
      path: "simultaneousGiftForms.0.creditInput.specialTreatment",
      message: msg,
    });
  });
});
