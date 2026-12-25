/**
 * anchor: 상속세 사전증여 이력 불러오기 — 피상속인 성별로 반대편 부모 이력 제외 (RO2612 별건 4, 2026-12-10).
 *
 * 상증법 §13①: 「1. 상속개시일 전 10년 이내에 피상속인이 상속인에게 증여한 재산가액 2. 상속개시일 전 5년 이내에
 * 피상속인이 상속인이 아닌 자에게 증여한 재산가액」 — 가산 대상은 「피상속인이」 증여한 재산뿐이다.
 *
 * 사용자 결정 4-1(B안): 피상속인 주민등록번호 → parseResidentNumber 성별 → filterInheritancePriorGiftCandidates의
 * decedentGender. 남성이면 모 이력, 여성이면 부 이력을 제외 목록으로 옮긴다. 목록 필터일 뿐 엔진·⑧·⑫는 바꾸지 않는다 —
 * 아래 결정세액은 조사 probe(scratchpad inh-donor-probe.txt I1·I2·J1)와 같은 값이어야 한다.
 *
 * 사례: 피상속인 = 부, 2025-06-01 사망. 상속인 배우자(모)·자녀A. 상속재산 현금 20억.
 *   R_M 2020-03-01 모→자녀 1억 / R_F 2021-03-01 부→자녀 2억(R_M 합산) / R_G 2019-03-01 조부모→자녀 1억 /
 *   R_S 2022-03-01 부→배우자 8억 / R_SIB 2023-03-01 형제→자녀 5천만
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { parseResidentNumber } from "@/lib/calc/resident-number";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";
const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;

function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id,
    taxType: "gift",
    clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
    createdAt: "2026-01-01T00:00:00Z",
    title: id,
  } as unknown as CalculationRecord;
}

function gen(date: string, donor: FormState["donor"], v: number, priors: PriorGift[] = []): FormState {
  const donorRelation =
    donor === "spouse" ? "spouse" : donor === "sibling" ? "other_relative" : "lineal_ascendant_adult";
  return { ...INITIAL_FORM, giftDate: date, donor, donorRelation, giftItems: [cash(`g${date}`, v)], priorGifts: priors } as FormState;
}

const rM = rec("R_M", gen("2020-03-01", "mother", 1 * EOK));
const rMRows = (() => {
  const { candidates } = filterPriorGiftCandidates([rM], "2021-03-01", null, [], "father");
  return candidates.flatMap((c) => candidateToPriorGifts(c));
})();
const rF = rec("R_F", gen("2021-03-01", "father", 2 * EOK, rMRows));
const rG = rec("R_G", gen("2019-03-01", "grandparent", 1 * EOK));
const rS = rec("R_S", gen("2022-03-01", "spouse", 8 * EOK));
const rSib = rec("R_SIB", gen("2023-03-01", "sibling", 50_000_000));
const RECORDS = [rM, rF, rG, rS, rSib];

const S: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "6001012234567" } as Heir;
const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8501011234567" } as Heir;
const HEIRS = [S, A];

function finalTax(rows: PriorGift[]): number {
  const input = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [cash("c", 20 * EOK)],
    heirs: HEIRS,
    preGiftsWithin10Years: rows,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: 3_000_000_000, deathDate: DEATH },
    creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  return calcInheritanceTax(input).finalTax;
}

function lookup(decedentResidentNumber: string) {
  const gender = parseResidentNumber(decedentResidentNumber)?.gender;
  const result = filterInheritancePriorGiftCandidates(RECORDS, DEATH, [], gender);
  const row = (id: string, donee: Heir): PriorGift[] => {
    const c = result.candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`후보 없음: ${id}`);
    return candidateToPriorGifts(c, { forInheritance: true }).map((g) => ({
      ...g,
      doneeId: donee.id,
      beneficiaryType: "heir" as const,
      isHeir: true,
    }));
  };
  return { ...result, row };
}

describe("상속세 이력 불러오기 — 피상속인 성별로 반대편 부모 이력 제외 (상증법 §13①)", () => {
  it("피상속인 = 부(주민등록번호 7번째 자리 1): 모 이력만 제외 목록, 나머지 4건 후보 · 올바른 선택 결정세액 147,278,334", () => {
    const r = lookup("5501011234567");
    expect(r.candidates.map((c) => c.calculationId).sort()).toEqual(["R_F", "R_G", "R_S", "R_SIB"]);
    expect(r.warnings.map((w) => [w.calculationId, w.reason])).toEqual([["R_M", "not_decedent_parent"]]);
    expect(finalTax([...r.row("R_F", A), ...r.row("R_S", S)])).toBe(147_278_334);
  });

  it("피상속인 = 모(7번째 자리 2): 부 이력(R_F)만 제외 — 모 이력만 불러오면 결정세액 50,440,000", () => {
    const r = lookup("5501012234567");
    expect(r.candidates.map((c) => c.calculationId).sort()).toEqual(["R_G", "R_M", "R_S", "R_SIB"]);
    expect(r.warnings.map((w) => [w.calculationId, w.reason])).toEqual([["R_F", "not_decedent_parent"]]);
    expect(finalTax(r.row("R_M", A))).toBe(50_440_000);
  });

  it("성별 모름(주민등록번호 없음·읽을 수 없음): 현행 그대로 전부 후보 — 모 이력까지 더하면 154,068,334(산식 불변)", () => {
    for (const rn of ["", "550101", "5513011234567"]) {
      const r = lookup(rn);
      expect(r.candidates).toHaveLength(5);
      expect(r.warnings).toEqual([]);
    }
    const r = lookup("");
    expect(finalTax([...r.row("R_F", A), ...r.row("R_S", S), ...r.row("R_M", A)])).toBe(154_068_334);
  });
});
