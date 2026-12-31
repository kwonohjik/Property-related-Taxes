/**
 * 사전증여 특례 행 관계 차단 — ⑧·⑫ 같은 술어 (RO2612 별건 2 · 사용자 결정 2 가)
 *
 * 법령(2026-12-09 KoreanLaw MCP 원문): 조특법 §30의5① 「60세 이상의 부모(증여 당시 아버지나 어머니가 사망한 경우에는
 * 그 사망한 아버지나 어머니의 부모를 포함한다. 이하 이 조부터 제30조의7까지에서 같다)로부터」 · §30의6① 「60세 이상의
 * 부모로부터」(2023.12.21. 시행본까지는 같은 뜻의 자체 괄호).
 *
 * 상속세 행: doneeId로 찾은 상속인이 피상속인의 자녀·자녀를 대신한 대습상속인(substituteRole descendant +
 *   substituteForRelation child)·세대생략 수유자가 아니면 차단. 손자녀 행은 막지 않고 안내만.
 * 증여세 행: 행의 증여자(donor)가 부·모·조부모가 아니면 차단.
 * 공용 priorGiftSchema에 넣지 않는다 — 모드마다 doneeRelation·donor 관점이 반대라 교차 오차단이 생긴다.
 *
 * 수정 전(origin/master 62d419a3e + 2a8112cf1): 아래 차단 사례가 모두 ⑧ null·⑫ 통과 — 형제자매 상속인의 12년 전 3억
 *   창업자금 행이 특례로 기간과 무관하게 가산되어 결정세액 163,445,000(같은 행을 일반 증여로 입력하면 86,330,000 —
 *   followupE 조사 probe, 2024-01-01 개시·현금 10억).
 */
import { describe, expect, it } from "vitest";

import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { PRIOR_SPECIAL_RELATION_MESSAGE } from "@/lib/calc/special-treatment-relation-rule";
import { inheritancePriorSpecialGrandchildNotice } from "@/lib/calc/special-treatment-relation-rule";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const MSG = PRIOR_SPECIAL_RELATION_MESSAGE;

it("차단 문구 — 결정 문언과 법령 상수", () => {
  expect(MSG).toBe(
    "창업자금·가업승계 증여세 과세특례는 60세 이상의 부모(증여 당시 사망한 아버지나 어머니의 부모 포함)로부터 받은 증여에만 " +
      "적용됩니다(조특법 §30의5①·조특법 §30의6①). 이 행은 일반 증여로 입력하세요.",
  );
});

// ── 상속 ─────────────────────────────────────────────
const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v });
// 카드마다 다른 주민번호 — 같은 번호 두 장은 「같은 사람」으로 막힌다(생년월일·성별은 앞 7자리라 그대로)
let rrnSeq = 0;
const H = (h: Partial<Heir> & Pick<Heir, "id" | "relation">): Heir => ({ name: h.id, residentNumber: `6001011${String(++rrnSeq).padStart(6, "0")}`, ...h }) as Heir;
const HEIRS: Heir[] = [
  H({ id: "child", relation: "child" }),
  H({ id: "spouse", relation: "spouse" }),
  H({ id: "sibling", relation: "sibling" }),
  H({ id: "ascendant", relation: "lineal_ascendant", residentNumber: "3001011234567" }),
  H({ id: "subDesc", relation: "other", isHeir: true, substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "descendant" }),
  H({ id: "subSpouse", relation: "other", isHeir: true, substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "spouse" }),
  H({ id: "nephew", relation: "other", isHeir: true, substituteGroupId: "g2", substituteForRelation: "sibling", substituteRole: "descendant" }),
  H({ id: "legatee", relation: "legatee", residentNumber: "9001011234567" }),
  H({ id: "genSkip", relation: "legatee", residentNumber: "9001011234568", isGenerationSkipBeneficiary: true }),
  { id: "corp", name: "법인", relation: "corporate", isForProfit: true } as Heir,
];
const heirGift = (doneeId: string, over: Partial<PriorGift> = {}): PriorGift => {
  const beneficiaryType = doneeId === "corp" ? "corporate" : doneeId === "legatee" || doneeId === "genSkip" ? "legatee" : "heir";
  return {
    giftDate: "2015-06-01",
    isHeir: beneficiaryType === "heir",
    beneficiaryType,
    doneeId,
    giftAmount: 300_000_000,
    giftTaxPaid: 0,
    specialTreatmentType: "startup",
    ...(beneficiaryType === "corporate" ? { corporateGiftComputedTax: 20_000_000 } : {}),
    ...over,
  };
};
const inhInput = (gifts: PriorGift[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: [cash(3_000_000_000)],
    heirs: HEIRS,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: HEIRS.filter((h) => h.relation !== "corporate" && h.relation !== "legatee"), deathDate: "2026-01-01" },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const inhZod = (i: InheritanceTaxInput) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
};

describe("상속 사전증여 특례 행 — ⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema", () => {
  it.each([
    ["형제자매", "sibling"],
    ["배우자", "spouse"],
    ["직계존속", "ascendant"],
    ["수유자(세대생략 아님)", "legatee"],
    ["영리법인", "corp"],
    ["대습상속인 — 피대습 자녀의 배우자", "subSpouse"],
    ["대습상속인 — 피대습 형제자매의 직계비속", "nephew"],
  ])("차단: %s", (_d, doneeId) => {
    const i = inhInput([heirGift(doneeId)]);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MSG}`);
    const issues = inhZod(i);
    expect(issues).toContainEqual({ path: "preGiftsWithin10Years.0.specialTreatmentType", message: MSG });
    expect(issues).toContainEqual({ path: "creditInput.priorGifts.0.specialTreatmentType", message: MSG });
  });

  it.each([
    ["자녀", "child"],
    ["대습 손자녀(자녀를 대신한 직계비속)", "subDesc"],
    ["세대생략 수유자", "genSkip"],
  ])("통과: %s", (_d, doneeId) => {
    const i = inhInput([heirGift(doneeId)]);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
    expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
  });

  it("가업승계 행도 같은 규칙", () => {
    const i = inhInput([heirGift("sibling", { specialTreatmentType: "family_business", giftDate: "2015-06-01" })]);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MSG}`);
    expect(inhZod(i)).toContainEqual({ path: "preGiftsWithin10Years.0.specialTreatmentType", message: MSG });
  });

  it("긍정 짝: 일반 증여 행·수증자 미선택 특례 행은 이 규칙 밖", () => {
    for (const g of [heirGift("sibling", { specialTreatmentType: undefined }), heirGift("sibling", { doneeId: undefined })]) {
      const i = inhInput([g]);
      expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
      expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
    }
  });

  it("교차: 이력에서 온 donor(수증자 관점 sibling 등)는 상속 행 판정에 쓰지 않는다", () => {
    const i = inhInput([heirGift("child", { donor: "sibling", doneeRelation: "lineal_descendant" })]);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
    expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
  });

  it("손자녀 행 안내 — 대습 손자녀·세대생략 수유자만", () => {
    expect(inheritancePriorSpecialGrandchildNotice(heirGift("subDesc"), HEIRS)).toContain("증여 당시 손자녀의 아버지나 어머니");
    expect(inheritancePriorSpecialGrandchildNotice(heirGift("genSkip"), HEIRS)).toContain("그 요건으로 과세특례를 받은 증여만 특례로 입력하세요");
    expect(inheritancePriorSpecialGrandchildNotice(heirGift("child"), HEIRS)).toBeNull();
    expect(inheritancePriorSpecialGrandchildNotice(heirGift("sibling"), HEIRS)).toBeNull();
    expect(inheritancePriorSpecialGrandchildNotice(heirGift("subDesc", { specialTreatmentType: undefined }), HEIRS)).toBeNull();
  });
});

// ── 증여 ─────────────────────────────────────────────
const DATE = "2025-01-15";
const prior = (donor: GiftDonorRelation | undefined, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2020-05-02",
  isHeir: false,
  giftAmount: 300_000_000,
  giftTaxPaid: 0,
  donor,
  specialTreatmentType: "startup",
  priorSpecialTaxPaid: 0,
  ...over,
});
const giftForm = (priors: PriorGift[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor: "father",
  giftItems: [cash(100_000_000)],
  priorGifts: priors,
});
const giftZod = (f: FormState) => {
  const z = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
};

const BLOCKED: GiftDonorRelation[] = ["spouse", "lineal_descendant", "sibling", "other_relative", "other"];
const PASSED: GiftDonorRelation[] = ["father", "mother", "grandparent"];

describe("증여세 사전증여 특례 행 — ⑧ priorGiftRowsError(validateStep 2) ↔ ⑫ giftTaxInputSchema", () => {
  it.each(BLOCKED)("차단: 증여자 %s", (donor) => {
    const f = giftForm([prior(donor)]);
    expect(validateStep(2, f)).toBe(`사전증여 1: ${MSG}`);
    expect(giftZod(f)).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
  });

  it.each(PASSED)("통과: 증여자 %s", (donor) => {
    const f = giftForm([prior(donor)]);
    expect(validateStep(2, f) ?? "").not.toContain(MSG);
    expect(giftZod(f).map((x) => x.message)).not.toContain(MSG);
  });

  it("긍정 짝: 일반 증여 행은 증여자와 무관", () => {
    const f = giftForm([prior("sibling", { specialTreatmentType: undefined, priorSpecialTaxPaid: undefined })]);
    expect(validateStep(2, f) ?? "").not.toContain(MSG);
    expect(giftZod(f).map((x) => x.message)).not.toContain(MSG);
  });

  // 이력 불러오기(증여세 모드) — doneeRelation은 수증자 관점 그대로(부 → lineal_ascendant_adult).
  // 피상속인 관점 술어였다면 이 정당한 행이 막혔다(prior-gift-marriage-birth-rule.ts 「관점 주의」).
  it("교차: 이력에서 불러온 부 행(doneeRelation lineal_ascendant_adult) 통과 · 형제자매 행 차단", () => {
    const fromHistory = (donor: GiftDonorRelation, doneeRelation: PriorGift["doneeRelation"]) =>
      prior(donor, { sourceCalculationId: "calc-1", doneeRelation, giftTaxBase: 250_000_000, computedTax: 40_000_000 });
    const ok = giftForm([fromHistory("father", "lineal_ascendant_adult")]);
    expect(validateStep(2, ok) ?? "").not.toContain(MSG);
    expect(giftZod(ok).map((x) => x.message)).not.toContain(MSG);
    const bad = giftForm([fromHistory("sibling", "other_relative")]);
    expect(validateStep(2, bad)).toBe(`사전증여 1: ${MSG}`);
    expect(giftZod(bad)).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
  });

  it("동시증여 추가 건의 사전증여 행도 같은 술어", () => {
    const sub = (donor: GiftDonorRelation): GiftSubFormState =>
      ({ ...INITIAL_FORM, giftDate: DATE, donor: "spouse", giftItems: [cash(100_000_000)], priorGifts: [prior(donor)] }) as GiftSubFormState;
    const withSub = (donor: GiftDonorRelation): FormState => ({ ...giftForm([]), simultaneousGiftForms: [sub(donor)] });
    const paths = (f: FormState) => {
      const [base, ...rest] = buildSimultaneousGiftInputs(f);
      const z = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })));
      return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
    };
    expect(validateStep(3, withSub("sibling"))).toBe(`동시증여 건 1: 사전증여 1: ${MSG}`);
    expect(paths(withSub("sibling"))).toContainEqual({ path: "simultaneousGiftForms.0.priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
    expect(validateStep(3, withSub("mother")) ?? "").not.toContain(MSG);
    expect(paths(withSub("mother")).map((x) => x.message)).not.toContain(MSG);
  });
});
