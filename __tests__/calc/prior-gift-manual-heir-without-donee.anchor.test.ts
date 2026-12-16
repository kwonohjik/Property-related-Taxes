/**
 * 「상속인에게 증여」를 켠 수동 사전증여 행(수증자 미선택) 차단 — 사용자 결정 2026-12-17
 *
 * 받은 상속인을 알 수 없어 상속인별 배부(상증령 §3①1호 직접배부)와 §28② 후단 상속인별 한도를 낼 수 없다.
 * 종전(master 75012b34a 실측): 자녀가 받은 1억(증여세 2천만)을 이 행으로 넣으면 배부표 Σ⑮가 결정세액보다 15,695,942원 많았다.
 * ⑧(validateInheritanceTaxInput) ↔ ⑫(Zod refine, 경로 doneeId) ↔ 단계 오류(collectStepErrors)가 같은 술어·문구다.
 */
import { describe, it, expect } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { isManualHeirWithoutDonee } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_HEIR_WITHOUT_DONEE_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
const DEATH = "2026-05-21";

const onRow = (o: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 20_000_000,
  isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant", doneeWasMinorAtGift: false, ...o,
});

function body(gifts: PriorGift[]) {
  const heirs = [SPOUSE, CHILD];
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, spouseActualAmount: 0 },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}
const v8 = (gifts: PriorGift[]) => validateInheritanceTaxInput(body(gifts) as unknown as InheritanceTaxInput);
const zodIssues = (gifts: PriorGift[]) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(gifts))));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};
const stepErrors = (gifts: PriorGift[]) =>
  collectStepErrors(3, { ...INITIAL_FORM, deathDate: DEATH, heirs: [SPOUSE, CHILD], priorGifts: gifts } as FormState);

describe("켠 수동 행 — ⑧ ↔ ⑫ ↔ 단계 오류 같은 문구", () => {
  it.each([
    ["자동 도출 행", onRow()],
    ["과세표준 직접 입력 행", onRow({ giftTaxBase: 50_000_000 })],
    ["이력에서 불러온 행", onRow({ sourceCalculationId: "calc-1", doneeRelation: undefined, doneeWasMinorAtGift: undefined })],
  ])("%s도 막는다(배부는 과세표준과 무관)", (_, g) => {
    expect(v8([g])).toBe(`사전증여 1: ${MANUAL_HEIR_WITHOUT_DONEE_MESSAGE}`);
    expect(zodIssues([g])).toContainEqual({ path: "preGiftsWithin10Years.0.doneeId", message: MANUAL_HEIR_WITHOUT_DONEE_MESSAGE });
    expect(stepErrors([g])).toContain(`사전증여 1: ${MANUAL_HEIR_WITHOUT_DONEE_MESSAGE}`);
  });

  it("막지 않는 경우: 수증자 선택 · 「상속인에게 증여」 끔 · §13 합산 기간(상속인 10년) 밖 · 특례·영리법인 행(각자 규칙)", () => {
    expect(isManualHeirWithoutDonee(onRow({ doneeId: "c" }), DEATH)).toBe(false);
    expect(isManualHeirWithoutDonee(onRow({ isHeir: false, beneficiaryType: "legatee" }), DEATH)).toBe(false);
    expect(isManualHeirWithoutDonee(onRow({ giftDate: "2016-05-20" }), DEATH)).toBe(false);
    expect(isManualHeirWithoutDonee(onRow({ giftDate: "2016-05-22" }), DEATH)).toBe(true);
    expect(isManualHeirWithoutDonee(onRow({ specialTreatmentType: "startup" }), DEATH)).toBe(false);
    expect(isManualHeirWithoutDonee(onRow({ beneficiaryType: "corporate" }), DEATH)).toBe(false);
    // 상속개시일을 모르는 화면(입력 행)은 기간 판정 없이 안내
    expect(isManualHeirWithoutDonee(onRow({ giftDate: "2010-01-01" }), undefined)).toBe(true);
    expect(v8([onRow({ doneeId: "c" })]) ?? "").not.toContain("「상속인에게 증여」를 켤 수 없습니다");
  });
});
