/**
 * 조특법 §30의5(창업자금)·§30의6(가업승계) 신설 전 증여일 + 특례 선택 — ⑧·⑫ 같은 술어로 차단 (RO2612 별건 4-1)
 *
 * 법령(2026-12-09 KoreanLaw MCP 원문 실독):
 *   - §30의5 — 법률 제7839호(2006.1.1. 시행, MST 72568) 신설. 2005.12.30. 시행 중이던 MST 70281에는 조문 없음.
 *   - §30의6 — 법률 제8827호(2008.1.1. 시행, MST 82345) 신설. 2007.12.31. 시행 중이던 MST 79043에는 조문 없음.
 *   - 두 법률 부칙 §2④ 「이 법 중 상속세 및 증여세에 관한 개정규정은 이 법 시행 후 최초로 상속이 개시되거나
 *     증여하는 분부터 적용한다」 — 조문별 적용례 없음.
 *
 * 격자: {금번 증여 · 증여 사전증여 행 · 동시증여 추가 건 · 상속 사전증여 행} × {신설 전날 · 신설 당일} × {창업 · 가업}.
 * 각 칸에서 ⑧ 문구 = ⑫ issue 문구(경로 포함). 일반 증여(특례 없음)는 같은 날짜에 막지 않는다.
 *
 * 수정 전 실측(6b3efe83f probe): 2000-06-01 창업 10억 → ⑧ null·Zod ok·결정세액 50,000,000(일반 증여면 207,900,000).
 * 상속 2026-01-01 개시 · 2000-06-01 창업 표시 5억 → 결정세액 424,860,000(일반 증여면 10년 밖이라 231,345,000 — probe 입력 기준).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type Kind = "startup" | "family_business";
const CASES: [Kind, string, string][] = [
  ["startup", "2005-12-31", "2006-01-01"],
  ["family_business", "2007-12-31", "2008-01-01"],
];

const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v });
const fbStock = (): EstateItem =>
  ({
    id: "s",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: 2_000_000_000,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
    corporateTotalAssets: 2_000_000_000,
  }) as EstateItem;

/** 금번 증여에 특례를 고른 폼 — 특례 요건 입력은 채워 둔다(신설 후 날짜는 통과해야 한다) */
const specialForm = (kind: Kind, giftDate: string): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: kind,
  // 연령 요건(§30의5①·§30의6①) — 2006~2007 창업(30세·65세)까지 전 구간 충족값
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  ...(kind === "startup"
    ? { startupInvestmentCompleted: true, giftItems: [cash(1_000_000_000)] }
    : { familyBusinessYears: "15", giftItems: [fbStock()] }),
});
const plainForm = (giftDate: string, over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  giftItems: [cash(1_000_000_000)],
  ...over,
});
const sub = (over: Partial<GiftSubFormState>): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, ...over } as GiftSubFormState;
};
const specialPrior = (kind: Kind, giftDate: string): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: 300_000_000,
  giftTaxPaid: 25_000_000,
  donor: "father",
  specialTreatmentType: kind,
});

const body = (f: FormState) => {
  const [first, ...rest] = buildSimultaneousGiftInputs(f);
  return JSON.parse(JSON.stringify(rest.length ? { ...first, simultaneousGiftForms: rest } : first));
};
const zodIssues = (b: unknown) => {
  const r = giftSimultaneousRequestSchema.safeParse(b);
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const fe8 = (f: FormState) => [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;

describe("술어 — 특례 표시가 있을 때만, 신설 전날까지", () => {
  it.each(CASES)("%s: 전날 %s 문구 · 당일 %s null · 특례 없음 null", (kind, before, from) => {
    expect(specialTreatmentEraMessage(kind, before)).toContain("최초로 증여하는 분부터");
    expect(specialTreatmentEraMessage(kind, before)).toContain("일반 증여로 입력하세요");
    expect(specialTreatmentEraMessage(kind, from)).toBeNull();
    expect(specialTreatmentEraMessage(undefined, before)).toBeNull();
    expect(specialTreatmentEraMessage("", before)).toBeNull();
  });
  it("창업자금 문구는 법률 제7839호, 가업승계 문구는 법률 제8827호 부칙 §2④를 인용한다", () => {
    expect(specialTreatmentEraMessage("startup", "2005-12-31")).toContain("조특법 법률 제7839호 부칙 §2④");
    expect(specialTreatmentEraMessage("family_business", "2007-12-31")).toContain("조특법 법률 제8827호 부칙 §2④");
  });
  it("가업승계 특례는 §30의5보다 늦게 생겼다 — 2006·2007 가업승계는 차단, 같은 날 창업자금은 통과", () => {
    expect(specialTreatmentEraMessage("family_business", "2007-06-01")).not.toBeNull();
    expect(specialTreatmentEraMessage("startup", "2007-06-01")).toBeNull();
  });
});

describe("금번 증여 — ⑧ validateStep(3) = ⑫ creditInput.specialTreatment", () => {
  it.each(CASES)("%s: 전날 %s 차단(앞 단계는 막지 않는다) · 당일 %s 통과", (kind, before, from) => {
    const msg = specialTreatmentEraMessage(kind, before)!;
    const blocked = specialForm(kind, before);
    // 특례는 Step 3에서 고른다 — 앞 단계에서 막으면 「다음」으로 넘어가지 못한다
    expect([0, 1, 2].map((s) => validateStep(s, blocked))).toEqual([null, null, null]);
    expect(validateStep(3, blocked)).toBe(msg);
    expect(zodIssues(body(blocked))).toEqual([{ path: "creditInput.specialTreatment", message: msg }]);

    const ok = specialForm(kind, from);
    expect(fe8(ok)).toBeNull();
    expect(zodIssues(body(ok))).toEqual([]);
  });

  it("같은 전날이라도 일반 증여는 막지 않는다", () => {
    for (const d of ["2000-06-01", "2005-12-31", "2007-12-31"]) {
      expect(fe8(plainForm(d))).toBeNull();
      expect(zodIssues(body(plainForm(d)))).toEqual([]);
    }
  });
});

describe("증여 사전증여 행 — ⑧ Step 2·Step 3(단계 표시줄로 건너뛰는 경로) = ⑫ priorGiftsWithin10Years.i.specialTreatmentType", () => {
  it.each(CASES)("%s: 전날 %s 회차 차단 · 당일 %s 회차는 이 문구로 막지 않는다", (kind, before, from) => {
    const msg = specialTreatmentEraMessage(kind, before)!;
    const blocked = plainForm("2025-06-01", { priorGifts: [specialPrior(kind, before)] });
    expect(validateStep(2, blocked)).toBe(`사전증여 1: ${msg}`);
    expect(validateStep(3, blocked)).toBe(`사전증여 1: ${msg}`);
    expect(zodIssues(body(blocked))).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: msg });

    const ok = plainForm("2025-06-01", { priorGifts: [specialPrior(kind, from)] });
    expect(validateStep(2, ok) ?? "").not.toContain("최초로 증여하는 분부터");
    expect(validateStep(3, ok) ?? "").not.toContain("최초로 증여하는 분부터");
    expect(zodIssues(body(ok)).map((i) => i.message).join()).not.toContain("최초로 증여하는 분부터");
  });
});

describe("동시증여 추가 건 — ⑧ 「동시증여 건 i:」 = ⑫ simultaneousGiftForms.i.*", () => {
  it.each(CASES)("%s: 금번 특례 — 첫 건 증여일 %s 차단 · %s 통과", (kind, before, from) => {
    const msg = specialTreatmentEraMessage(kind, before)!;
    const special = specialForm(kind, before);
    // 추가 건(부)의 증여일은 첫 건(형제)의 것(④·⑧) — 추가 건에 남은 날짜(2025)로 판정하지 않는다
    const subForm = sub({ ...special, giftDate: "2025-06-01" });
    const blocked = plainForm(before, { donor: "sibling", simultaneousGiftForms: [subForm] });
    expect(validateStep(3, blocked)).toBe(`동시증여 건 1: ${msg}`);
    expect(zodIssues(body(blocked))).toContainEqual({ path: "simultaneousGiftForms.0.creditInput.specialTreatment", message: msg });

    const ok = plainForm(from, { donor: "sibling", simultaneousGiftForms: [sub(specialForm(kind, from))] });
    expect(validateStep(3, ok) ?? "").not.toContain("최초로 증여하는 분부터");
    expect(zodIssues(body(ok)).map((i) => i.message).join()).not.toContain("최초로 증여하는 분부터");
  });

  it.each(CASES)("%s: 추가 건 사전증여 행 %s 차단", (kind, before) => {
    const msg = specialTreatmentEraMessage(kind, before)!;
    const subForm = sub({ ...plainForm("2025-06-01"), priorGifts: [specialPrior(kind, before)] });
    const blocked = plainForm("2025-06-01", { donor: "sibling", simultaneousGiftForms: [subForm] });
    expect(validateStep(3, blocked)).toBe(`동시증여 건 1: 사전증여 1: ${msg}`);
    expect(zodIssues(body(blocked))).toContainEqual({
      path: "simultaneousGiftForms.0.priorGiftsWithin10Years.0.specialTreatmentType",
      message: msg,
    });
  });
});

describe("상속 사전증여 행 — ⑧ validateInheritanceTaxInput = ⑫ preGiftsWithin10Years·creditInput.priorGifts", () => {
  const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
  const heirGift = (giftDate: string, kind?: Kind): PriorGift => ({
    giftDate,
    isHeir: true,
    beneficiaryType: "heir",
    doneeId: "c1",
    doneeRelation: "lineal_descendant",
    giftAmount: 500_000_000,
    giftTaxPaid: 0,
    ...(kind ? { specialTreatmentType: kind } : {}),
  });
  const input = (gifts: PriorGift[]): InheritanceTaxInput =>
    ({
      decedentType: "resident",
      deathDate: "2026-01-01",
      estateItems: [cash(3_000_000_000)],
      heirs: [child],
      preGiftsWithin10Years: gifts,
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      deductionInput: { heirs: [child], deathDate: "2026-01-01" },
      creditInput: { priorGifts: gifts, isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;
  const zodIssuesInh = (i: InheritanceTaxInput) => {
    const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
    return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
  };

  it.each(CASES)("%s: 전날 %s 차단 · 당일 %s 통과", (kind, before, from) => {
    const msg = specialTreatmentEraMessage(kind, before)!;
    const blocked = input([heirGift(before, kind)]);
    expect(validateInheritanceTaxInput(blocked)).toBe(msg);
    const issues = zodIssuesInh(blocked);
    expect(issues).toContainEqual({ path: "preGiftsWithin10Years.0.specialTreatmentType", message: msg });
    expect(issues).toContainEqual({ path: "creditInput.priorGifts.0.specialTreatmentType", message: msg });

    const ok = input([heirGift(from, kind)]);
    expect(validateInheritanceTaxInput(ok)).toBeNull();
    expect(zodIssuesInh(ok)).toEqual([]);
  });

  /**
   * 손계산(상속인 자녀 1명·현금 30억·일괄공제 5억):
   *   과세가액 30억 − 장례비 최소 500만 = 2,995,000,000 (2000-06-01 회차는 10년 밖 — 가산 안 함)
   *   과세표준 2,995,000,000 − 500,000,000 = 2,495,000,000
   *   산출세액 2,495,000,000 × 40% − 160,000,000 = 838,000,000, 신고세액공제 3% 25,140,000 → 결정세액 812,860,000
   */
  it("I1 회귀 — 2000-06-01 창업 표시는 막히고, 같은 회차를 일반 증여로 입력하면 통과·10년 밖이라 가산하지 않는다", () => {
    expect(validateInheritanceTaxInput(input([heirGift("2000-06-01", "startup")]))).toBe(
      specialTreatmentEraMessage("startup", "2000-06-01"),
    );
    const ordinary = input([heirGift("2000-06-01")]);
    expect(validateInheritanceTaxInput(ordinary)).toBeNull();
    expect(zodIssuesInh(ordinary)).toEqual([]);
    const r = calcInheritanceTax(ordinary);
    expect(r.taxableEstateValue).toBe(2_995_000_000);
    expect(r.taxBase).toBe(2_495_000_000);
    expect(r.finalTax).toBe(812_860_000);
  });
});
