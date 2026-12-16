/**
 * 수증자를 고르지 않은 사전증여 행(수동 경로)의 §53 입력 차단 — ⑧ ↔ ⑫ 같은 술어 (사용자 결정 2026-12-16)
 *
 * 종전: 관계 미선택 → 공제 0 · 직계비속 행 「증여 당시 미성년」 미선택 → 성년으로 조용히 계산(⑧·⑫ 통과).
 * 1억 단건(2023-03-01) 행 과세표준 — 성년 50,000,000 / 미성년 80,000,000, 화면 자동 기납부 5,000,000 / 8,000,000.
 * 어느 쪽이 결정세액을 낮추는지는 §28·§24 중 무엇이 결과를 정하느냐로 갈려 기본값을 두지 않고 막는다.
 */
import { describe, expect, it } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { MANUAL_MINOR_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_RELATION_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1980-01-01", residentNumber: "8001011000000" };
const row = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01",
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  isHeir: false,
  beneficiaryType: "legatee",
  doneeRelation: "lineal_descendant",
  ...over,
});
const input = (gifts: PriorGift[]) =>
  ({
    decedentType: "resident",
    deathDate: "2026-05-21",
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    heirs: [CHILD],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [CHILD] },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zod = (i: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};

describe("⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema", () => {
  it("차단: 관계 미선택", () => {
    const i = input([row({ doneeRelation: undefined })]);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MANUAL_RELATION_MISSING_MESSAGE}`);
    expect(zod(i)).toContainEqual({ path: "preGiftsWithin10Years.0.doneeRelation", message: MANUAL_RELATION_MISSING_MESSAGE });
    expect(zod(i)).toContainEqual({ path: "creditInput.priorGifts.0.doneeRelation", message: MANUAL_RELATION_MISSING_MESSAGE });
  });

  it("차단: 합산 기간 경계 안(비상속인 2021-05-21 증여 — 경계 포함)", () => {
    const i = input([row({ giftDate: "2021-05-21", doneeRelation: undefined })]);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MANUAL_RELATION_MISSING_MESSAGE}`);
  });

  it("차단: 직계비속 행의 증여 당시 미성년 여부 미선택", () => {
    const i = input([row()]);
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MANUAL_MINOR_MISSING_MESSAGE}`);
    expect(zod(i)).toContainEqual({ path: "preGiftsWithin10Years.0.doneeWasMinorAtGift", message: MANUAL_MINOR_MISSING_MESSAGE });
  });

  it.each([
    ["성년 선택", { doneeWasMinorAtGift: false }],
    ["미성년 선택", { doneeWasMinorAtGift: true }],
    ["직계비속 아닌 관계(기타 친족)", { doneeRelation: "other_relative" as const }],
    ["비친족", { doneeRelation: "none" as const }],
    ["과세표준 직접 입력(이력 행 등)", { giftTaxBase: 50_000_000 }],
    ["수증자 선택(상속인 카드에서 도출)", { doneeId: "c", isHeir: true, beneficiaryType: "heir" as const }],
    ["조특법 특례 행", { specialTreatmentType: "startup" as const, doneeRelation: undefined }],
    // §13①2호 비상속인 5년 밖(2026-05-21 개시 → 2021-05-21 전) — 가산되지 않아 §53이 세액에 쓰이지 않는다
    ["합산 기간 밖(비상속인 2021-05-20 증여)", { giftDate: "2021-05-20", doneeRelation: undefined }],
  ])("통과: %s", (_d, over) => {
    const i = input([row(over as Partial<PriorGift>)]);
    const v = validateInheritanceTaxInput(i) ?? "";
    expect(v).not.toContain(MANUAL_RELATION_MISSING_MESSAGE);
    expect(v).not.toContain(MANUAL_MINOR_MISSING_MESSAGE);
    const msgs = zod(i).map((e) => e.message);
    expect(msgs).not.toContain(MANUAL_RELATION_MISSING_MESSAGE);
    expect(msgs).not.toContain(MANUAL_MINOR_MISSING_MESSAGE);
  });
});

describe("답에 따라 갈리는 값 — 1억(2023-03-01) 단건", () => {
  it.each([
    ["성년", false, 50_000_000, 5_000_000],
    ["미성년", true, 80_000_000, 8_000_000],
  ] as const)("%s → 행 과세표준·자동 기납부", (_d, minor, taxBase, tax) => {
    const g = [row({ doneeWasMinorAtGift: minor })];
    expect(derivePriorGiftTaxBase(g, [CHILD])[0].giftTaxBase).toBe(taxBase);
    expect(autoComputePriorGiftTaxInList(g, 0, [CHILD])).toBe(tax);
  });
});
