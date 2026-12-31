/**
 * 증여세 이력 불러오기(상속 모드) — 그 회차 감정평가수수료 공제액을 사전증여 일반 행 `giftAppraisalFee`로 옮긴다.
 *
 * 행 과세표준 = 합산 ⑤ − 앞 회차 몫(직전 ⑤)이라 「가액 − 과세표준」에 섞인 수수료는 「이번 회차 수수료 − 직전 회차 수수료」다.
 * 직전 ⑤는 직전 수수료를 뺀 값이고 이번 합산 ⑤는 그것을 다시 빼지 않기 때문이다. 직전 수수료는 `giftPriorAppraisalFee`에 따로 담는다.
 *
 * 이력은 운영 경로로 만든다 — 폼 → ④ buildGiftTaxInput → calcGiftTax → resultData(JSON) → 후보 → candidateToPriorGifts.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";
import { inheritancePriorGiftTaxBaseIssue } from "@/lib/calc/prior-gift-tax-base-rule";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const DEATH = "2025-06-01";

const appraisedApt = (v: number): EstateItem =>
  ({ id: "apt", category: "real_estate_apartment", name: "아파트", appraisedValue: v }) as unknown as EstateItem;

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
function gift(date: string, items: EstateItem[], fee: number, priors: PriorGift[] = []): FormState {
  return {
    ...INITIAL_FORM,
    giftDate: date,
    donor: "father",
    donorRelation: "lineal_ascendant_adult",
    giftItems: items,
    priorGifts: priors,
    appraisalRealEstateFee: fee > 0 ? String(fee) : "",
  } as FormState;
}
function candidateOf(records: CalculationRecord[], id: string): PriorGiftCandidate {
  const { candidates, warnings } = filterInheritancePriorGiftCandidates(records, DEATH, [], "male");
  const c = candidates.find((x) => x.calculationId === id);
  if (!c) throw new Error(`상속 모드 후보 없음: ${id} ${JSON.stringify(warnings)}`);
  return c;
}
const inhRows = (records: CalculationRecord[], id: string): PriorGift[] =>
  candidateToPriorGifts(candidateOf(records, id), { forInheritance: true });
const giftRows = (records: CalculationRecord[], date: string, id: string): PriorGift[] => {
  const c = filterPriorGiftCandidates(records, date, null, [], "father").candidates.find((x) => x.calculationId === id)!;
  return candidateToPriorGifts(c);
};

/** T1 증여 — 감정가 6억·수수료 500만 → 과세표준 5.45억 */
const A = rec("A", gift("2020-01-01", [appraisedApt(6 * E)], 5_000_000));

describe("[T9] 상속 모드 일반 행", () => {
  it("giftAppraisalFee 5,000,000 · 과세표준 545,000,000 → 3호 공제 50,000,000", () => {
    const rows = inhRows([A], "A");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ giftTaxBase: 545_000_000, giftAppraisalFee: 5_000_000 });
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
  });

  it("영리법인으로 불러오기·증여 모드에는 필드가 없다", () => {
    const corp = candidateToPriorGifts(candidateOf([A], "A"), { asCorporate: true });
    expect("giftAppraisalFee" in corp[0]).toBe(false);
    expect("giftAppraisalFee" in giftRows([A], "2021-01-01", "A")[0]).toBe(false);
  });

  it("수수료 echo가 없는 옛 이력은 채우지 않는다", () => {
    const { appraisalFeeDeduction: _f, ...noEcho } = A.resultData as unknown as Record<string, unknown>;
    void _f;
    const old = { ...A, resultData: noEcho } as unknown as CalculationRecord;
    expect("giftAppraisalFee" in inhRows([old], "A")[0]).toBe(false);
  });

  it("특례 2-스트림 — 일반 행에만 옮긴다", () => {
    const c: PriorGiftCandidate = {
      ...candidateOf([A], "A"),
      special: { type: "startup", currentValue: 3 * E, taxPaid: 0, ordinaryOutsideWindow: false, priorSpecialRowCount: 0 },
    };
    const rows = candidateToPriorGifts(c, { forInheritance: true });
    expect(rows.map((r) => [r.specialTreatmentType, r.giftAppraisalFee])).toEqual([
      ["startup", undefined],
      [undefined, 5_000_000],
    ]);
  });

  it("과세표준이 가액까지 잘린 행은 가액 − 과세표준까지만 → ⑧ 통과", () => {
    const c: PriorGiftCandidate = { ...candidateOf([A], "A"), roundTaxBase: 597_000_000 };
    const [r] = candidateToPriorGifts(c, { forInheritance: true });
    expect(r.giftAppraisalFee).toBe(3_000_000);
    expect(inheritancePriorGiftTaxBaseIssue(r)).toBeNull();
    const [full] = candidateToPriorGifts({ ...c, roundTaxBase: 6 * E }, { forInheritance: true });
    expect("giftAppraisalFee" in full).toBe(false);
  });
});

describe("[T9] 앞 회차를 합산한 이력 — 직전 회차 수수료", () => {
  /** 1차: 미성년 직계존속 2억 감정·수수료 500만 → 과세표준 1.75억 */
  const M = rec("M", {
    ...gift("2018-01-01", [appraisedApt(2 * E)], 5_000_000),
    isMinorDonee: true,
  } as FormState);
  /** 2차(성년): 1억 감정·수수료 500만, 1차 합산 → ⑤ 3억 − 5천만 − 500만 = 2.45억 */
  const N = rec("N", gift("2020-01-01", [appraisedApt(1 * E)], 5_000_000, giftRows([M], "2020-01-01", "M")));

  it("직전·이번 수수료가 같아도 둘 다 옮긴다 → 3호 공제 합계 = 실제 §53 공제 50,000,000", () => {
    const rows = [...inhRows([M, N], "M"), ...inhRows([M, N], "N")];
    expect(rows.map((r) => [r.giftTaxBase, r.giftAppraisalFee, r.giftPriorAppraisalFee])).toEqual([
      [175_000_000, 5_000_000, undefined],
      [70_000_000, 5_000_000, 5_000_000],
    ]);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
  });

  it("직전 회차 수수료가 없으면 이번 회차 수수료를 그대로 옮긴다", () => {
    const M0 = rec("M0", {
      ...gift("2018-01-01", [appraisedApt(2 * E)], 0),
      isMinorDonee: true,
    } as FormState);
    const N5 = rec("N5", gift("2020-01-01", [appraisedApt(1 * E)], 5_000_000, giftRows([M0], "2020-01-01", "M0")));
    const rows = [...inhRows([M0, N5], "M0"), ...inhRows([M0, N5], "N5")];
    expect(rows.map((r) => r.giftAppraisalFee)).toEqual([undefined, 5_000_000]);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
  });

  it("직전 회차에만 수수료가 있어도 3호 공제 합계 = 50,000,000 (순 수수료가 음수인 행)", () => {
    const N0 = rec("N0", gift("2020-01-01", [appraisedApt(1 * E)], 0, giftRows([M], "2020-01-01", "M")));
    const rows = [...inhRows([M, N0], "M"), ...inhRows([M, N0], "N0")];
    expect(rows.map((r) => [r.giftTaxBase, r.giftAppraisalFee, r.giftPriorAppraisalFee])).toEqual([
      [175_000_000, 5_000_000, undefined],
      [75_000_000, undefined, 5_000_000],
    ]);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
    expect(rows.map(inheritancePriorGiftTaxBaseIssue)).toEqual([null, null]);
  });

  it("상한에 잘린 행(2차에 새 공제 없음)에는 직전 수수료를 더하지 않는다 → 50,000,000", () => {
    const P = rec("P", gift("2018-01-01", [appraisedApt(2 * E)], 5_000_000));
    const Q = rec("Q", gift("2020-01-01", [appraisedApt(1 * E)], 0, giftRows([P], "2020-01-01", "P")));
    const rows = [...inhRows([P, Q], "P"), ...inhRows([P, Q], "Q")];
    expect(rows.map((r) => [r.giftTaxBase, r.giftPriorAppraisalFee])).toEqual([
      [145_000_000, undefined],
      [100_000_000, undefined],
    ]);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
  });

  it("10년 밖으로 탈락한 1회차의 수수료는 음수 직전분 — 이번 회차 칸은 그 회차 금액 그대로", () => {
    const A1 = rec("A1", gift("2012-01-01", [appraisedApt(2 * E)], 5_000_000));
    const B1 = rec("B1", gift("2018-01-01", [appraisedApt(1 * E)], 0, giftRows([A1], "2018-01-01", "A1")));
    // 2012년 회차는 2024년 증여의 10년 밖 — 탈락 회차 판정을 위해 2018년 때 불러온 행을 함께 둔다
    const C1 = rec(
      "C1",
      gift("2024-01-01", [appraisedApt(1 * E)], 5_000_000, [
        ...giftRows([A1], "2018-01-01", "A1"),
        ...giftRows([A1, B1], "2024-01-01", "B1"),
      ]),
    );
    const rows = [...inhRows([A1, B1, C1], "B1"), ...inhRows([A1, B1, C1], "C1")];
    expect(rows[1].giftAppraisalFee).toBe(5_000_000);
    expect(rows[1].giftPriorAppraisalFee).toBe(-5_000_000);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
    expect(rows.map(inheritancePriorGiftTaxBaseIssue)).toEqual([null, null]);
  });

  it("직접 입력 — 두 회차 수수료를 모두 넣으면 ⑧을 통과하고 50,000,000", () => {
    const base = { isHeir: true, donor: "father", doneeRelation: "lineal_descendant", giftTaxPaid: 0 } as const;
    const rows = [
      { ...base, giftDate: "2018-01-01", giftAmount: 2 * E, giftTaxBase: 145_000_000, giftAppraisalFee: 5_000_000 },
      { ...base, giftDate: "2020-01-01", giftAmount: 1 * E, giftTaxBase: 1 * E, giftAppraisalFee: 5_000_000 },
    ] as PriorGift[];
    expect(inheritancePriorGiftTaxBaseIssue(rows[1])).toContain("직전 회차 감정평가수수료");
    rows[1] = { ...rows[1], giftPriorAppraisalFee: 5_000_000 };
    expect(rows.map(inheritancePriorGiftTaxBaseIssue)).toEqual([null, null]);
    expect(computePriorGiftDeductionForLimit(rows, DEATH)).toBe(50_000_000);
  });

  it("다른 이력 링크 없이 직접 넣은 앞 회차는 직전 수수료를 알 수 없어 이번 수수료를 옮긴다", () => {
    const manual = giftRows([M], "2020-01-01", "M").map((g) => ({ ...g, sourceCalculationId: undefined, giftDate: "2018-01-02" }));
    const H = rec("H", gift("2020-01-01", [appraisedApt(1 * E)], 5_000_000, manual));
    expect(inhRows([M, H], "H")[0].giftAppraisalFee).toBe(5_000_000);
  });
});
