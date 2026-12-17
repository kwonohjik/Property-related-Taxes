/**
 * 「상속인에게 증여」를 끈 수동 사전증여 행이 1단계 카드와 이름이 같으면 막는다 — 사용자 결정 2026-12-17(「모든 카드」)
 *
 * 엔진은 그 행을 상속인·수유자가 아닌 사람의 증여로 본다(§13 합산 기간 5년·배부에서 비납부 자·§27 분모 차감).
 * 종전(master 11daeb7a0 실측, 상속재산 20억·배우자+장남+사위 수유자·증여 3억):
 *   - 사위 수유자 카드와 같은 이름 → 결정세액은 같지만 사위 ⑮ 91,273,320 → 17,406,516
 *   - 장남 카드와 같은 이름(2019-03-01 증여) → 5년 밖으로 빠져 결정세액 347,260,000 → 231,345,000
 * 종전에는 세대생략 카드가 있는 사건만 막았다. ⑧ ↔ ⑫(경로 doneeId) ↔ 단계 오류가 같은 술어·문구다.
 */
import { describe, it, expect } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { manualNameCardBlock } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualNameCardExcludedMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_HEIR_WITHOUT_DONEE_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "장남", relation: "child", birthDate: "1975-01-01", gender: "male" };
const LEG: Heir = { id: "leg", name: "사위", relation: "legatee", birthDate: "1975-01-01", legateeKinship: "other_relative" };
const DIL: Heir = { id: "dil", name: "며느리", relation: "other", birthDate: "1977-01-01" };
const HEIRS = [SPOUSE, CHILD, LEG, DIL];
const DEATH = "2026-05-21";

const offRow = (name: string, o: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2019-03-01", giftAmount: 300_000_000, giftTaxPaid: 0,
  isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant", doneeWasMinorAtGift: false,
  manualDoneeName: name, ...o,
});

function body(gifts: PriorGift[]) {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
    preGiftsWithin10Years: gifts,
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS, spouseActualAmount: 0 },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}
const v8 = (gifts: PriorGift[]) => validateInheritanceTaxInput(body(gifts) as unknown as InheritanceTaxInput);
const zodIssues = (gifts: PriorGift[]) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body(gifts))));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};
const step = (gifts: PriorGift[]) =>
  collectStepErrors(3, { ...INITIAL_FORM, deathDate: DEATH, heirs: HEIRS, priorGifts: gifts } as FormState);

describe("세대생략 카드 없는 사건 — 끈 수동 행이 카드와 같은 이름이면 ⑧ ↔ ⑫ ↔ 단계 오류가 막는다", () => {
  for (const [label, name] of [["상속인(장남)", "장 남"], ["수유자(사위)", "사위"], ["비납부(며느리)", "며느리"]] as const) {
    it(`${label} — 이름 공백 무시 · §13 5년 밖(2019)이어도 막는다`, () => {
      const g = [offRow(name)];
      const msg = manualNameCardExcludedMessage(name.trim());
      expect(manualNameCardBlock(g[0], HEIRS)?.kind).toBe("excluded");
      expect(v8(g)).toBe(`사전증여 1: ${msg}`);
      expect(zodIssues(g)).toContainEqual({ path: "preGiftsWithin10Years.0.doneeId", message: msg });
      expect(step(g)).toContain(`사전증여 1: ${msg}`);
    });
  }

  it("막지 않는 경우: 다른 이름 · 이름 없음 · 수증자를 고른 행", () => {
    expect(manualNameCardBlock(offRow("외손자"), HEIRS)).toBeNull();
    expect(manualNameCardBlock(offRow("", { manualDoneeName: undefined }), HEIRS)).toBeNull();
    expect(manualNameCardBlock(offRow("장남", { doneeId: "c" }), HEIRS)).toBeNull();
    expect(v8([offRow("외손자", { giftDate: "2024-03-01" })]) ?? "").not.toContain("1단계 카드와 같습니다");
  });

  it("「상속인에게 증여」 켠 행은 켠 행 차단 문구가 먼저(이름 차단 아님)", () => {
    const on = [offRow("장남", { isHeir: true, beneficiaryType: "heir" })];
    expect(manualNameCardBlock(on[0], HEIRS)).toBeNull();
    expect(v8(on)).toBe(`사전증여 1: ${MANUAL_HEIR_WITHOUT_DONEE_MESSAGE}`);
  });
});
