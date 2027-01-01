/**
 * A-5 — 저가 건축물 부속토지(영 §101①2호 나목·다목) 입력의 입구: ④ 변환 → ⑫ Zod → ⑭ route → 엔진, ⑧↔⑫ 대조.
 * 화면은 targetDate를 보내지 않는다(과세기준일 = 올해 6.1. — 2027년 이후 다목 적용).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn().mockRejectedValue(new Error("offline")) };
});

import { POST } from "@/app/api/calc/property/route";
import { propertyTaxInputSchema } from "@/lib/validators/property-input";
import {
  INITIAL_FORM,
  buildPropertyTaxRequestBody,
  validateStep,
  type FormState,
} from "@/components/calc/property/shared";

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/property", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const FORM: FormState = {
  ...INITIAL_FORM,
  objectType: "land",
  landTaxType: "separate_aggregate",
  publishedPrice: "5,000,000,000",
  saLandArea: "1000",
  saBuildingPermit: "yes",
  saZoningDistrict: "commercial",
  saBuildingFloorArea: "300",
  saBuildingStdValue: "150,000,000",
  saCorporateOwned: "yes",
  saUsedAsWorkplace: "no",
  otherSeparateAggregateValue: "0",
  otherComprehensiveValue: "0",
};
const itemOf = (f: FormState) =>
  (buildPropertyTaxRequestBody(f) as { separateAggregateItem: Record<string, unknown> }).separateAggregateItem;

describe("PT5 — ④ → ⑫ → 엔진", () => {
  it("PT5-A1 폼 값이 본문에 실리고 본세 15,000,000", async () => {
    expect(itemOf(FORM)).toMatchObject({
      buildingStandardValue: 150_000_000,
      corporateOwned: "yes",
      usedAsWorkplace: "no",
    });
    expect(validateStep(2, FORM)).toBeNull();
    const r = await post(buildPropertyTaxRequestBody(FORM));
    expect(r.status).toBe(200);
    expect(r.json.data.determinedTax).toBe(15_000_000);
  });

  it.each([
    ["buildingStandardValue", { saBuildingStdValue: "" }],
    ["corporateOwned", { saCorporateOwned: "" as const }],
    ["usedAsWorkplace", { saUsedAsWorkplace: "" as const }],
  ])("PT5-A2 %s 빈칸 → ⑧ 차단과 ⑫ 400이 같은 필드·같은 문구", async (field, over) => {
    const form = { ...FORM, ...over };
    const message = validateStep(2, form);
    expect(message).toBeTruthy();
    const r = await post(buildPropertyTaxRequestBody(form));
    expect(r.status).toBe(400);
    const issues = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form)).error?.issues ?? [];
    expect(issues.map((i) => [i.path.join("."), i.message])).toEqual([[`separateAggregateItem.${field}`, message]]);
  });

  it("PT5-A3 5% 이상이면 남은 법인·사업장 답은 싣지 않는다", async () => {
    const form = { ...FORM, saBuildingStdValue: "250,000,000" };
    const item = itemOf(form);
    expect(item.corporateOwned).toBeUndefined();
    expect(item.usedAsWorkplace).toBeUndefined();
    const r = await post(buildPropertyTaxRequestBody(form));
    expect(r.status).toBe(200);
    expect(r.json.data.determinedTax).toBe(12_900_000);
  });

  it("PT5-A4 공업지역 공장 — 본문에 실려 15,000,000 · 빈칸은 ⑧·⑫ 모두 차단", async () => {
    const form = { ...FORM, saIsFactory: true, saZoningDistrict: "industrial" };
    expect(itemOf(form).buildingStandardValue).toBe(150_000_000);
    const r = await post(buildPropertyTaxRequestBody(form));
    expect(r.status).toBe(200);
    expect(r.json.data.determinedTax).toBe(15_000_000);
    const empty = { ...form, saBuildingStdValue: "" };
    const message = validateStep(2, empty);
    expect(message).toBeTruthy();
    const blocked = await post(buildPropertyTaxRequestBody(empty));
    expect(blocked.status).toBe(400);
    const issues = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(empty)).error?.issues ?? [];
    expect(issues.map((i) => [i.path.join("."), i.message])).toEqual([["separateAggregateItem.buildingStandardValue", message]]);
  });

  it.each([
    ["공업지역이 아닌 공장용지", { saIsFactory: true }],
    ["토지면적 ≤ 바닥면적", { saLandArea: "300" }],
    ["허가 아니오", { saBuildingPermit: "no" as const }],
  ])("%s — 시가표준액을 묻지 않는다(⑧ 통과 · 미전송)", (_n, over) => {
    const form = { ...FORM, saBuildingStdValue: "", ...over };
    expect(validateStep(2, form)).toBeNull();
    expect(itemOf(form).buildingStandardValue).toBeUndefined();
  });

  it("900㎡(바닥 × 배율 안) 다목 → ⑧ Step 3와 ⑫가 종합합산 칸을 요구한다", async () => {
    const form = { ...FORM, saLandArea: "900", publishedPrice: "4,500,000,000", otherComprehensiveValue: "" };
    expect(validateStep(3, form)).toBeTruthy();
    const r = await post(buildPropertyTaxRequestBody(form));
    expect(r.status).toBe(400);
    expect(r.json.error.details.otherComprehensiveValue).toEqual([validateStep(3, form)]);
  });
});
