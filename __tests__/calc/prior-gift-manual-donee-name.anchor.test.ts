/**
 * 수증자를 고르지 않은 사전증여 행의 「수증자 이름」 — 같은 이름끼리 §53·§53의2 한도 통산 (사용자 결정 2026-12-16)
 *
 * 상증법 §53 「수증자가 그 증여를 받기 전 10년 이내에 공제받은 금액」 — 같은 수증자끼리 통산한다.
 * 종전: 수동 행은 행마다 단건 키(`__rel_${idx}__`)라 같은 사람 2회 1억씩이 과세표준 [5천만, 5천만](공제 두 번).
 * 고친 뒤: 같은 이름이면 [5천만, 1억]. 수동 행이 2개 이상이면 이름 필수 · 같은 이름인데 관계·상속인 여부가 다르면 차단(⑧·⑫·단계 오류).
 */
import { describe, expect, it } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { MANUAL_NAME_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_RELATION_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_MINOR_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualNameRelationConflictMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualNameHeirConflictMessage } from "@/lib/calc/prior-gift-manual-row-rule";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1955-01-01", residentNumber: "5501012000000" };
const DEATH = "2026-05-21";
const row = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01",
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  isHeir: false,
  beneficiaryType: "legatee",
  doneeRelation: "lineal_descendant",
  doneeWasMinorAtGift: false,
  ...over,
});
const two = (a: Partial<PriorGift>, b: Partial<PriorGift>) => [row(a), row({ giftDate: "2024-03-01", ...b })];
const taxBases = (g: PriorGift[]) => derivePriorGiftTaxBase(g, [SPOUSE]).map((x) => x.giftTaxBase);
/** 화면 순서대로 자동 기납부를 채운다(앞 회차 값이 뒤 회차 합산에 쓰인다) */
const autoTaxes = (g: PriorGift[]) => {
  const out = g.map((x) => ({ ...x }));
  out.forEach((_, i) => (out[i] = { ...out[i], giftTaxPaid: autoComputePriorGiftTaxInList(out, i, [SPOUSE]) }));
  return out.map((x) => x.giftTaxPaid);
};

describe("묶음 키 priorGiftDoneeKey", () => {
  it("공백·NFD 차이는 같은 사람, doneeId가 있으면 이름 무시, 특례·영리법인은 이름으로 묶지 않음", () => {
    expect(priorGiftDoneeKey(row({ manualDoneeName: "홍 길동 " }))).toBe(priorGiftDoneeKey(row({ manualDoneeName: "홍길동" })));
    expect(priorGiftDoneeKey(row({ manualDoneeName: "홍길동".normalize("NFD") }))).toBe("__name_홍길동__");
    expect(priorGiftDoneeKey(row({ manualDoneeName: "홍길동", doneeId: "c" }))).toBe("c");
    expect(priorGiftDoneeKey(row({ manualDoneeName: "홍길동", specialTreatmentType: "startup" }))).toBeUndefined();
    expect(priorGiftDoneeKey(row({ manualDoneeName: "홍길동", beneficiaryType: "corporate" }))).toBeUndefined();
    expect(priorGiftDoneeKey(row({ manualDoneeName: "  " }))).toBeUndefined();
  });
});

describe("§53 통산 — 성년 직계비속 1억 × 2회(2023·2024)", () => {
  it("같은 이름 → 과세표준 [5천만, 1억] · 자동 기납부 [5,000,000, 15,000,000]", () => {
    const g = two({ manualDoneeName: "손자A" }, { manualDoneeName: "손자 A" });
    expect(taxBases(g)).toEqual([50_000_000, 100_000_000]);
    expect(autoTaxes(g)).toEqual([5_000_000, 15_000_000]);
  });
  it("다른 이름(다른 사람) → 각자 [5천만, 5천만] · [5,000,000, 5,000,000]", () => {
    const g = two({ manualDoneeName: "손자A" }, { manualDoneeName: "손자B" });
    expect(taxBases(g)).toEqual([50_000_000, 50_000_000]);
    expect(autoTaxes(g)).toEqual([5_000_000, 5_000_000]);
  });
  it("과세표준 직접 입력 앞 회차(5천만 — 공제 5천만 받음)도 같은 이름 뒤 회차 한도를 쓴다 → 뒤 회차 1억", () => {
    const g = two({ manualDoneeName: "손자A", giftTaxBase: 50_000_000, giftTaxPaid: 5_000_000 }, { manualDoneeName: "손자A" });
    expect(taxBases(g)).toEqual([50_000_000, 100_000_000]);
  });
});

describe("관계가 빈 이력 행 — 엔진·화면 모두 묶음에서 뺀다(같은 값)", () => {
  it("이력 행(관계 없음, 과세표준 5천만) + 같은 이름 자동 행 → 엔진 뒤 회차 5천만 · 화면 자동 기납부 5,000,000", () => {
    const g = two(
      { manualDoneeName: "손자A", doneeRelation: undefined, giftTaxBase: 50_000_000, giftTaxPaid: 5_000_000, sourceCalculationId: "h1" },
      { manualDoneeName: "손자A" },
    );
    expect(taxBases(g)[1]).toBe(50_000_000);
    expect(autoComputePriorGiftTaxInList(g, 1, [SPOUSE])).toBe(5_000_000);
  });
});

describe("§53의2 1억 캡 통산 — 2억 × 2회, 혼인 공제 1억씩", () => {
  it("같은 이름 → [1억, 0]", () => {
    const g = [
      row({ giftDate: "2024-03-01", giftAmount: 200_000_000, marriageBirthDeduction: 100_000_000, manualDoneeName: "손자A" }),
      row({ giftDate: "2025-03-01", giftAmount: 200_000_000, marriageBirthDeduction: 100_000_000, manualDoneeName: "손자A" }),
    ];
    expect(marriageBirthDeductionsByDate(g, () => true)).toEqual([100_000_000, 0]);
    const other = g.map((x, i) => ({ ...x, manualDoneeName: i ? "손자B" : "손자A" }));
    expect(marriageBirthDeductionsByDate(other, () => true)).toEqual([100_000_000, 100_000_000]);
  });
});

// ── ⑧ ↔ ⑫ ──
const input = (gifts: PriorGift[]) =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    heirs: [SPOUSE],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [SPOUSE] },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zod = (i: unknown) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((e) => ({ path: e.path.join("."), message: e.message }));
};

describe("⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema", () => {
  it("수동 행 1개 — 이름 없어도 통과(종전과 같다)", () => {
    const i = input([row()]);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain("수증자 이름");
    expect(zod(i)).toEqual([]);
  });

  it("수동 행 2개 — 이름 누락 차단(경로 manualDoneeName)", () => {
    const i = input(two({ manualDoneeName: "손자A" }, {}));
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 2: ${MANUAL_NAME_MISSING_MESSAGE}`);
    expect(zod(i)).toContainEqual({ path: "preGiftsWithin10Years.1.manualDoneeName", message: MANUAL_NAME_MISSING_MESSAGE });
  });

  it("⑫ 이름이 서버에서 지워지지 않는다(strip 방지) — 같은 이름 2회는 통과", () => {
    const i = input(two({ manualDoneeName: "손자A" }, { manualDoneeName: "손자A" }));
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(zod(i)).toEqual([]);
    const parsed = inheritanceTaxInputSchema.parse(JSON.parse(JSON.stringify(i)));
    expect(parsed.preGiftsWithin10Years[1].manualDoneeName).toBe("손자A");
  });

  it("같은 이름인데 관계가 다르면 차단(경로 doneeRelation)", () => {
    const i = input(two({ manualDoneeName: "손자A" }, { manualDoneeName: "손자A", doneeRelation: "other_relative" }));
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${manualNameRelationConflictMessage("손자A")}`);
    expect(zod(i)).toContainEqual({ path: "preGiftsWithin10Years.1.doneeRelation", message: manualNameRelationConflictMessage("손자A") });
  });

  it("같은 이름인데 「상속인에게 증여」가 다르면 차단(경로 isHeir)", () => {
    const i = input(two({ manualDoneeName: "손자A" }, { manualDoneeName: "손자A", isHeir: true, beneficiaryType: "heir" }));
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${manualNameHeirConflictMessage("손자A")}`);
  });

  it("수동 행 2개 — 과세표준 직접 입력·합산 기간 밖 행도 관계·미성년을 요구한다(같은 수증자 한도에 쓰인다)", () => {
    const outOfWindow = input(two({ manualDoneeName: "손자A", giftDate: "2019-01-01", doneeRelation: undefined }, { manualDoneeName: "손자A" }));
    expect(validateInheritanceTaxInput(outOfWindow)).toBe(`사전증여 1: ${MANUAL_RELATION_MISSING_MESSAGE}`);
    const explicit = input(two({ manualDoneeName: "손자A", giftTaxBase: 50_000_000, doneeWasMinorAtGift: undefined }, { manualDoneeName: "손자A" }));
    expect(validateInheritanceTaxInput(explicit)).toBe(`사전증여 1: ${MANUAL_MINOR_MISSING_MESSAGE}`);
  });

  it("이력에서 불러온 행의 관계는 묻지 않는다(관계를 고치면 이력 연결이 풀린다)", () => {
    const i = input(
      two({ manualDoneeName: "손자A", giftTaxBase: 50_000_000, doneeRelation: undefined, sourceCalculationId: "h1" }, { manualDoneeName: "손자A" }),
    );
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MANUAL_RELATION_MISSING_MESSAGE);
  });
});
