/**
 * anchor: 상속개시일 2027.7.1. 이후 + 가업상속공제 입력 = 계산 차단 (사용자 결정 2026-12-26)
 *
 * 법률 제22150호(2026.12.22.) 부칙 §1 1호·§2②: §18의2(⑩ 제외) 개정규정은 2027.7.1. 시행, 그 전 상속개시분은 종전 규정.
 * 개정 규정(경영 20년 이상·새 한도·사후관리 10년)은 반영하지 않았으므로 ⑧·⑫·4단계 진행·route가 같은 술어·문구로 막는다.
 *
 * 손계산(현금 40억, 자녀 1명, 기한 내 신고, 장례비 500만, 일괄공제 5억, 신고세액공제 3%):
 *   가업 없음   — 과세표준 34.95억 → 산출 12.875억 → 1,248,875,000
 *   직접 10억   — 과세표준 24.95억 → 산출 8.38억  → 812,860,000
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type {
  FamilyBusinessInheritanceInput,
  Heir,
  InheritanceDeductionInput,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD = { id: "c1", name: "자녀", relation: "child", birthDate: "1980-01-01", gender: "male" } as Heir;
const CASH = { id: "e1", category: "cash", name: "현금", marketValue: 4_000_000_000 };
const FB: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 100_000_000_000,
  isEligibleIndustry: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
  postManagementAcknowledged: true,
};

function input(
  deathDate: string,
  deduction: Partial<InheritanceDeductionInput> = {},
  over: Partial<InheritanceTaxInput> = {},
): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [CASH],
    heirs: [CHILD],
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [CHILD], deathDate, ...deduction },
    creditInput: { isFiledOnTime: true },
    ...over,
  } as unknown as InheritanceTaxInput;
}

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const zodMessages = (body: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(body);
  return z.success ? [] : z.error.issues.map((i) => i.message);
};

const DIRECT = { familyBusinessDirectAmount: 1_000_000_000, familyBusinessYears: 25 };

describe("2027.6.30. 상속 — 종전 규정으로 계산", () => {
  it("직접 입력 10억 — ⑧ null · ⑫ 성공 · 공제 10억 · 결정세액 812,860,000", async () => {
    const i = input("2027-06-30", DIRECT);
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(i).success).toBe(true);
    const r = await post(i);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.deductionDetail.familyBusinessDeduction).toBe(1_000_000_000);
    expect(r.json.result.finalTax).toBe(812_860_000);
  });
});

describe("2027.7.1. 상속 + 가업상속공제 입력 — 차단", () => {
  it("⑧ 최종 검증", () => {
    expect(validateInheritanceTaxInput(input("2027-07-01", DIRECT))).toBe(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("⑫ Zod — path deductionInput.familyBusiness", () => {
    const z = inheritanceTaxInputSchema.safeParse(input("2027-07-01", DIRECT));
    expect(z.success).toBe(false);
    const hit = z.success ? [] : z.error.issues.filter((i) => i.path.join(".") === "deductionInput.familyBusiness");
    expect(hit.map((i) => i.message)).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("route 400", async () => {
    const r = await post(input("2027-07-01", DIRECT));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it.each([
    ["가업상속재산가액 + 영위 25년", { familyBusinessValue: 1_000_000_000, familyBusinessYears: 25 }],
    ["요건 객체만(금액 입력 없음)", { familyBusiness: FB }],
  ])("%s", (_name, deduction) => {
    expect(validateInheritanceTaxInput(input("2027-07-01", deduction))).toBe(FAMILY_BUSINESS_AMENDED_MESSAGE);
    expect(zodMessages(input("2027-07-01", deduction))).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("⑧ 순서 — 가업 요건 입력 오류보다 차단 사유가 먼저 나온다(화면에서 그 칸을 숨긴다)", () => {
    const second = { ...CHILD, id: "c2", name: "둘째" } as Heir;
    const incomplete = { familyBusiness: { ...FB, operatingYears: 25.5 } };
    const i = input("2027-07-01", { ...incomplete, heirs: [CHILD, second] }, { heirs: [CHILD, second] });
    expect(validateInheritanceTaxInput(i)).toBe(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });
});

describe("2027.7.1. 상속 — 가업상속공제 입력이 아니면 막지 않는다", () => {
  it("가업 입력 없음 — ⑧ null · ⑫ 성공 · 결정세액 1,248,875,000", async () => {
    const i = input("2027-07-01");
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(i).success).toBe(true);
    const r = await post(i);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.finalTax).toBe(1_248_875_000);
  });

  it.each([
    ["영위 연수만", input("2027-07-01", { familyBusinessYears: 25 })],
    [
      "재산 분류(familyBusinessCategory)만",
      input("2027-07-01", {}, {
        estateItems: [{ ...CASH, category: "real_estate_building", familyBusinessCategory: "business_real_estate" }],
      } as unknown as Partial<InheritanceTaxInput>),
    ],
    ["비거주자 + 직접 입력(§18의2는 거주자만)", input("2027-07-01", DIRECT, { decedentType: "non_resident" })],
  ])("%s", (_name, i) => {
    expect(validateInheritanceTaxInput(i)).not.toBe(FAMILY_BUSINESS_AMENDED_MESSAGE);
    expect(zodMessages(i)).not.toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });
});

describe("4단계 진행 — ④와 같은 게이트", () => {
  const form = (over: Partial<FormState>): FormState => ({
    ...INITIAL_FORM,
    deathDate: "2027-07-01",
    heirs: [CHILD],
    familyBusinessDirectAmount: "1000000000",
    deductionChecklistOverrides: { familyBusiness: true },
    ...over,
  });

  it("칩 켜짐 — 차단 문구", () => {
    expect(collectStepErrors(4, form({}))).toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("칩 꺼짐 — 값이 남아 있어도 통과", () => {
    expect(
      collectStepErrors(4, form({ familyBusiness: FB, deductionChecklistOverrides: { familyBusiness: false } })),
    ).not.toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });

  it("2027-06-30 — 통과", () => {
    expect(collectStepErrors(4, form({ deathDate: "2027-06-30" }))).not.toContain(FAMILY_BUSINESS_AMENDED_MESSAGE);
  });
});
