/**
 * anchor: 가업상속공제 직접 입력 두 방식(가업상속재산가액 · 공제 직접 입력액) 모두 경영 연수 필수 (사용자 결정 2026-12-26)
 *
 * 한도 — §18의2①(2023~) 10/20/30년 300·400·600억 / 구 §18②1호(2018~2022) 200·300·500억 / 2017 200·(15년)300·(20년)500억.
 * 손계산 공통: 현금 1,000억, 자녀 1명, 장례비 500만(최소), 일괄공제 5억, 기한 내 신고, 공제 신청 550억.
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
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type {
  FamilyBusinessInheritanceInput,
  Heir,
  InheritanceDeductionInput,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const CHILD = { id: "c1", name: "자녀", relation: "child", birthDate: "1990-01-01", gender: "male" } as Heir;
const CASH = { id: "e1", category: "cash", name: "현금", marketValue: 100_000_000_000 };
const EOK = 100_000_000;
const CLAIM = 550 * EOK;
const MESSAGE =
  "가업 경영 연수를 입력하세요 — 직접 입력한 금액에도 경영기간별 공제한도를 적용합니다 (상증법 §18의2①).";
const FB: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 12, enterpriseSize: "sme", totalAssets: 100_000_000_000,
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

const zodIssues = (body: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(body);
  return z.success ? [] : z.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};

async function calc(body: InheritanceTaxInput) {
  expect(validateInheritanceTaxInput(body)).toBeNull();
  const r = await post(body);
  expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  return r.json.result;
}

type Row = [deathDate: string, years: number, deduction: number, finalTax: number];
const ROWS: Row[] = [
  ["2017-06-01", 9, 0, 45_837_375_000],
  ["2017-06-01", 12, 200 * EOK, 36_537_375_000],
  ["2017-06-01", 17, 300 * EOK, 31_887_375_000],
  ["2017-06-01", 25, 500 * EOK, 22_587_375_000],
  ["2020-06-01", 12, 200 * EOK, 38_108_875_000],
  ["2020-06-01", 25, 300 * EOK, 33_258_875_000],
  ["2020-06-01", 32, 500 * EOK, 23_558_875_000],
  ["2026-06-01", 12, 300 * EOK, 33_258_875_000],
  ["2026-06-01", 25, 400 * EOK, 28_408_875_000],
  ["2026-06-01", 32, 550 * EOK, 21_133_875_000],
];

describe("공제 직접 입력액 550억 — 경영 연수별 한도", () => {
  it.each(ROWS)("%s · %i년 → 공제 %i · 결정세액 %i", async (deathDate, years, deduction, finalTax) => {
    const r = await calc(input(deathDate, { familyBusinessDirectAmount: CLAIM, familyBusinessYears: years }));
    expect(r.deductionDetail.familyBusinessDeduction).toBe(deduction);
    expect(r.finalTax).toBe(finalTax);
    const d = r.deductionDetail.familyBusinessDetail;
    expect(d.usedDirectInput).toBe(true);
    expect(d.operatingYears).toBe(years);
    if (years < 10) {
      expect(d.eligible).toBe(false);
      expect(d.ineligibleReasons).toEqual(["operating_years_below_10"]);
    }
  });

  it("가업상속재산가액 방식도 같은 금액", async () => {
    const r = await calc(input("2020-06-01", { familyBusinessValue: CLAIM, familyBusinessYears: 25 }));
    expect(r.finalTax).toBe(33_258_875_000);
  });

  it("객체 12년 + 추가 가업 30년 + 직접 550억 — 가장 긴 연수의 한도 600억", async () => {
    const familyBusiness = { ...FB, additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 30, businessValue: 100 * EOK }] };
    // 화면에 안 보이는 familyBusinessYears는 객체가 있으면 쓰지 않는다
    const r = await calc(input("2026-06-01", { familyBusiness, familyBusinessDirectAmount: CLAIM, familyBusinessYears: 1 }));
    const d = r.deductionDetail.familyBusinessDetail;
    expect([d.operatingYears, d.appliedCap, d.deduction]).toEqual([30, 600 * EOK, CLAIM]);
  });
});

describe("경영 연수 빈칸 — ⑧·⑫ 같은 문구", () => {
  it.each([
    ["공제 직접 입력액", { familyBusinessDirectAmount: CLAIM }],
    ["가업상속재산가액(요건 객체 없음)", { familyBusinessValue: CLAIM }],
  ])("%s", async (_name, deduction) => {
    const i = input("2026-06-01", deduction);
    expect(validateInheritanceTaxInput(i)).toBe(MESSAGE);
    expect(zodIssues(i)).toContainEqual({ path: "deductionInput.familyBusinessYears", message: MESSAGE });
    expect((await post(i)).status).toBe(400);
  });

  it("객체 있음 + 연수 0 + 직접 입력 — 객체의 연수 칸을 가리킨다(familyBusinessYears로 되돌아가지 않는다)", () => {
    const i = input("2026-06-01", {
      familyBusiness: { ...FB, operatingYears: 0 },
      familyBusinessDirectAmount: CLAIM,
      familyBusinessYears: 25,
    });
    expect(validateInheritanceTaxInput(i)).toBe(MESSAGE);
    expect(zodIssues(i)).toContainEqual({ path: "deductionInput.familyBusiness.operatingYears", message: MESSAGE });
  });

  it("연수 0을 직접 넣은 가액 방식은 빈칸이 아니다 — 공제 0으로 계산", async () => {
    const r = await calc(input("2026-06-01", { familyBusinessValue: CLAIM, familyBusinessYears: 0 }));
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
  });

  it.each([
    ["비거주자", input("2026-06-01", { familyBusinessDirectAmount: CLAIM }, { decedentType: "non_resident" })],
    ["객체만(금액 직접 입력 없음)", input("2026-06-01", { familyBusiness: FB })],
    ["가업 입력 없음", input("2026-06-01")],
  ])("%s — 묻지 않는다", (_name, i) => {
    expect(validateInheritanceTaxInput(i)).not.toBe(MESSAGE);
    expect(zodIssues(i).map((x) => x.message)).not.toContain(MESSAGE);
  });
});

describe("4단계 진행 — ④와 같은 게이트", () => {
  const form = (over: Partial<FormState>): FormState => ({
    ...INITIAL_FORM,
    deathDate: "2026-06-01",
    heirs: [CHILD],
    familyBusinessDirectAmount: "55000000000",
    deductionChecklistOverrides: { familyBusiness: true },
    ...over,
  });

  it.each([
    ["직접 입력액", form({})],
    ["가액 방식", form({ familyBusinessDirectAmount: "", familyBusinessValue: "55000000000" })],
    ["객체 연수 0", form({ familyBusiness: { ...FB, operatingYears: 0 }, familyBusinessYears: "25" })],
  ])("%s 빈 연수 — 막는다", (_name, f) => {
    expect(collectStepErrors(4, f)).toContain(MESSAGE);
  });

  it.each([
    ["연수 입력", form({ familyBusinessYears: "25" })],
    ["객체 연수", form({ familyBusiness: FB })],
    ["칩 꺼짐", form({ deductionChecklistOverrides: { familyBusiness: false } })],
    ["비거주자", form({ decedentType: "non_resident" })],
    ["2027-07-01 — 개정 차단만 알린다", form({ deathDate: "2027-07-01" })],
  ])("%s — 연수를 묻지 않는다", (_name, f) => {
    expect(collectStepErrors(4, f)).not.toContain(MESSAGE);
  });
});
