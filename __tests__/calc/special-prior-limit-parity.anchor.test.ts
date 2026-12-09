/**
 * 사전증여 특례 행 한도 초과 — ⑧·⑫ 같은 술어로 차단 (RO2612 확인 필요 2 · 사용자 결정 2-1 ①)
 *
 * 법령(2026-12-09 KoreanLaw MCP 원문):
 *   - 조특법 §30의5①(현행) 「…창업자금[증여세 과세가액 50억원(창업을 통하여 10명 이상을 신규 고용한 경우에는 100억원)을
 *     한도로 하며…]」 · 후단 「창업자금을 2회 이상 증여받거나 부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을
 *     합산하여 적용한다」.
 *   - 조특법 §30의6①(현행) 「…가업자산상당액에 대한 증여세 과세가액(다음 각 호의 구분에 따른 금액을 한도로 한다)…」
 *     1호 300억원·2호 400억원·3호 600억원. 증여일 시행본 한도는 연혁표(special-treatment-eras.ts).
 *   한도를 넘는 부분은 특례가 아니라 일반 증여다(재산세과-1066, 2009.12.21. — 조사 verdict 인용, 본문 재확인은 하지 않음).
 *
 * 판정: 같은 수증자·같은 유형 특례 증여를 증여일 순으로 더한 금액 > 그 회차 증여일 구간에서 가능한 가장 큰 한도
 *   (창업 10명 이상 신규 고용 한도, 가업 영위 30년 한도). 가장 작은 한도와 가장 큰 한도 사이는 막지 않는다.
 * 수정 전(origin/master 36eed82c4): 아래 차단 사례가 모두 ⑧ null·⑫ 통과 — 넘는 부분까지 특례(§13 기간 무관 가산·§24 3호
 *   제외·§28② 배제)로 계산됐다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { checkSpecialTreatmentLimitRule } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentMaxLimit } from "@/lib/calc/special-treatment-era-rule";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type Kind = "startup" | "family_business";
const EOK = 100_000_000;

describe("가장 큰 한도 — 연혁표", () => {
  it.each([
    ["startup", "2010-06-01", 30 * EOK],
    ["startup", "2016-06-01", 50 * EOK],
    ["startup", "2023-06-01", 100 * EOK],
    ["family_business", "2012-06-01", 30 * EOK],
    ["family_business", "2016-06-01", 100 * EOK],
    ["family_business", "2023-06-01", 600 * EOK],
  ] as [Kind, string, number][])("%s %s → %d", (kind, date, limit) => {
    expect(specialTreatmentMaxLimit(kind, date)).toBe(limit);
  });
});

// ── 상속 ─────────────────────────────────────────────
const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v });
const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
const child2 = { id: "c2", name: "자녀2", relation: "child", residentNumber: "6201011234567" } as Heir;
const heirGift = (giftDate: string, giftAmount: number, kind: Kind, doneeId = "c1"): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId,
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxPaid: 0,
  specialTreatmentType: kind,
});
const input = (gifts: PriorGift[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: [cash(3_000_000_000)],
    heirs: [child, child2],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [child, child2], deathDate: "2026-01-01" },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zodIssuesInh = (i: InheritanceTaxInput) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
};

// [설명, 사전증여, 차단 회차(없으면 null)]
const INH: [string, PriorGift[], number | null][] = [
  ["가업 2012 50억 — 한도 30억 초과", [heirGift("2012-06-01", 50 * EOK, "family_business")], 0],
  ["창업 2016 40억 — 30억과 50억 사이는 통과", [heirGift("2016-06-01", 40 * EOK, "startup")], null],
  ["가업 2023 500억 — 600억 이하 통과", [heirGift("2023-06-01", 500 * EOK, "family_business")], null],
  ["창업 2010 30억 — 한도와 같으면 통과", [heirGift("2010-06-01", 30 * EOK, "startup")], null],
  [
    "가업 2012 30억 + 2013 20억 — 2회차 누적 50억 초과",
    [heirGift("2012-06-01", 30 * EOK, "family_business"), heirGift("2013-06-01", 20 * EOK, "family_business")],
    1,
  ],
  [
    "가업 2012 30억 + 2016 70억 — 2016 한도 100억 안",
    [heirGift("2012-06-01", 30 * EOK, "family_business"), heirGift("2016-06-01", 70 * EOK, "family_business")],
    null,
  ],
  [
    "가업 2012 50억 + 2016 10억 — 1회차에서 이미 초과",
    [heirGift("2012-06-01", 50 * EOK, "family_business"), heirGift("2016-06-01", 10 * EOK, "family_business")],
    0,
  ],
  [
    "다른 수증자는 더하지 않는다 — 창업 2012 30억(c1) + 2013 20억(c2)",
    [heirGift("2012-06-01", 30 * EOK, "startup"), heirGift("2013-06-01", 20 * EOK, "startup", "c2")],
    null,
  ],
  [
    "입력 순서가 아니라 증여일 순 — 2013 20억을 먼저 입력해도 2013 회차가 초과",
    [heirGift("2013-06-01", 20 * EOK, "startup"), heirGift("2012-06-01", 30 * EOK, "startup")],
    0,
  ],
];

describe("상속 사전증여 — ⑧ validateInheritanceTaxInput = ⑫ preGiftsWithin10Years·creditInput.priorGifts", () => {
  it.each(INH)("%s", (_d, gifts, blockedAt) => {
    const i = input(gifts);
    if (blockedAt === null) {
      expect(validateInheritanceTaxInput(i) ?? "").not.toContain("한도를 넘는 부분은 일반 증여");
      expect(zodIssuesInh(i).map((x) => x.message).join()).not.toContain("한도를 넘는 부분은 일반 증여");
      return;
    }
    const msg = checkSpecialTreatmentLimitRule(gifts, blockedAt)!;
    expect(msg).toContain("「일반 증여」 행으로 나눠 입력하세요");
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${blockedAt + 1}: ${msg}`);
    const issues = zodIssuesInh(i);
    expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${blockedAt}.specialTreatmentType`, message: msg });
    expect(issues).toContainEqual({ path: `creditInput.priorGifts.${blockedAt}.specialTreatmentType`, message: msg });
  });

  it("문구는 증여일 시행본의 가장 큰 한도와 누적 금액을 보여 준다", () => {
    const m = checkSpecialTreatmentLimitRule([heirGift("2012-06-01", 50 * EOK, "family_business")], 0)!;
    expect(m).toContain("조특법 §30의6①");
    expect(m).toContain("5,000,000,000원");
    expect(m).toContain("30억원");
    const s = checkSpecialTreatmentLimitRule([heirGift("2016-06-01", 60 * EOK, "startup")], 0)!;
    expect(s).toContain("조특법 §30의5①");
    expect(s).toContain("50억원(10명 이상 신규 고용 기준)");
  });
});

// ── 증여 계산기 사전증여 행 ─────────────────────────────
const plainForm = (over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2025-06-01",
  donor: "father",
  giftItems: [cash(1_000_000_000)],
  ...over,
});
const giftPrior = (giftDate: string, giftAmount: number, kind: Kind, donor: PriorGift["donor"] = "father"): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount,
  giftTaxPaid: 0,
  donor,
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

describe("증여 사전증여 행 — ⑧ Step 2·Step 3 = ⑫ priorGiftsWithin10Years.i.specialTreatmentType (사전증여는 모두 이번 수증자)", () => {
  it("창업 2012 부 20억 + 2013 모 20억 — 부모 각각도 합산(§30의5① 후단) → 2회차 차단", () => {
    const priors = [giftPrior("2012-06-01", 20 * EOK, "startup"), giftPrior("2013-06-01", 20 * EOK, "startup", "mother")];
    const msg = checkSpecialTreatmentLimitRule(priors, 1, true)!;
    expect(msg).not.toBeNull();
    const f = plainForm({ priorGifts: priors });
    expect(validateStep(2, f)).toBe(`사전증여 2: ${msg}`);
    expect(validateStep(3, f)).toBe(`사전증여 2: ${msg}`);
    expect(zodIssues(body(f))).toContainEqual({ path: "priorGiftsWithin10Years.1.specialTreatmentType", message: msg });
  });

  it("한도 안이면 이 문구로 막지 않는다", () => {
    const f = plainForm({ priorGifts: [giftPrior("2016-06-01", 40 * EOK, "startup")] });
    expect(validateStep(2, f) ?? "").not.toContain("한도를 넘는 부분은 일반 증여");
    expect(validateStep(3, f) ?? "").not.toContain("한도를 넘는 부분은 일반 증여");
    expect(zodIssues(body(f)).map((i) => i.message).join()).not.toContain("한도를 넘는 부분은 일반 증여");
  });
});
