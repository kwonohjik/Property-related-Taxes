/**
 * 상속포기자(직계비속·직계존속 isHeir===false) — §21② 배우자 단독 · §19①1호 D 배우자 법정상속분.
 *
 * 근거:
 *  - 상증법 §2 4호: "상속인"에 「민법」 §1019① 에 따라 상속을 포기한 사람을 포함한다.
 *  - 상증법 §19①1호 D: 공동상속인 중 상속을 포기한 사람이 있으면 그 사람이 포기하지 아니한 경우의 배우자 법정상속분.
 *  - 재삼46014-2305(1997.9.29.) 요지: 상속포기·유증 등으로 배우자가 단독으로 상속받은 경우는 일괄공제 적용.
 *
 * 교재 문제 08(회계사 22): 2026.5.3. 사망 · 토지 11억 · 1년 내 차입 3억 용도 불명(추정 2.4억) · 소득세 미납 2천만 ·
 * 장례 400만(최소 500만) + 봉안 700만(한도 500만) · 배우자 + 자녀 3(상속포기) → 과세표준 10,000,000.
 * 수정 전: 포기 자녀를 isHeir:false 로 넣으면 §21② 일괄공제 배제 + 배우자 법정상속분 100% → 과세표준 0.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1968-01-01", isHeir: true };

function children(isHeir: boolean | undefined, n = 3): Heir[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i + 1}`,
    relation: "child",
    name: `자녀${i + 1}`,
    birthDate: `${1999 + i * 2}-01-01`,
    ...(isHeir === undefined ? {} : { isHeir }),
  })) as Heir[];
}

function build(heirs: Heir[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: "2026-05-03",
    estateItems: [
      { id: "land", category: "real_estate_land", name: "토지", marketValue: 1_100_000_000,
        heirAllocations: [{ heirId: "sp", amount: 1_100_000_000 }] },
    ],
    presumedItems: [
      { id: "pd", category: "financial_debt", amountWithin1Y: 300_000_000, amountWithin2Y: 0, verifiedUseAmount: 0,
        heirAllocations: [{ heirId: "sp", amount: 240_000_000 }] },
    ],
    debtItems: [
      { id: "bank", category: "financial", name: "은행차입금", amount: 300_000_000, heirAllocations: [{ heirId: "sp", amount: 300_000_000 }] },
      { id: "tax", category: "tax", name: "소득세", amount: 20_000_000, heirAllocations: [{ heirId: "sp", amount: 20_000_000 }] },
      { id: "fm", category: "funeral", name: "장례비", amount: 4_000_000, isBongan: false, heirAllocations: [{ heirId: "sp", amount: 4_000_000 }] },
      { id: "fb", category: "funeral", name: "봉안", amount: 7_000_000, isBongan: true, heirAllocations: [{ heirId: "sp", amount: 7_000_000 }] },
    ],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, spouseActualAmount: 780_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

describe("상속포기자 — §21② 배우자 단독·§19①1호 D (교재 문제 08)", () => {
  it("[RN-1] 자녀 3 상속포기(isHeir:false) → 일괄공제 5억 + 배우자공제 5억 → 과세표준 10,000,000", () => {
    const r = calcInheritanceTax(build([SPOUSE, ...children(false)] as Heir[]));
    expect(r.taxableEstateValue).toBe(1_010_000_000);
    expect(r.deductionDetail.chosenMethod).toBe("lump_sum");
    expect(r.deductionDetail.lumpSumDeduction).toBe(500_000_000);
    // 한도 (1,340M − 320M) × 1.5/4.5 = 340M < 실제 780M → 340M < 5억 → 5억
    expect(r.deductionDetail.spouseDeduction).toBe(500_000_000);
    expect(r.totalDeduction).toBe(1_000_000_000);
    expect(r.taxBase).toBe(10_000_000);
  });

  it("[RN-2] 자녀를 상속인으로 둔 입력(화면 경로)과 같은 값", () => {
    const a = calcInheritanceTax(build([SPOUSE, ...children(undefined)] as Heir[]));
    const b = calcInheritanceTax(build([SPOUSE, ...children(false)] as Heir[]));
    expect(b.taxBase).toBe(a.taxBase);
    expect(b.deductionDetail.spouseDeduction).toBe(a.deductionDetail.spouseDeduction);
  });

  it("[RN-3] 배우자 한도 = 포기 안 한 경우 몫 — 자녀 1명만 포기·1명 상속 → 1.5/3.5 (포기자 제외 1.5/2.5 아님)", () => {
    const heirs = [SPOUSE, { ...children(false, 1)[0] }, { ...children(undefined, 2)[1] }] as Heir[];
    const r = calcInheritanceTax(build(heirs));
    // (1,340M − 320M) × 1.5/3.5 = 437,142,857 < 5억 → 5억 (1.5/2.5면 612,000,000)
    expect(r.deductionDetail.spouseDeduction).toBe(500_000_000);
  });

  it("[RN-4] 배우자만 상속인(자녀 입력 없음) → §21② 그대로 — 기초 2억만, 일괄공제 배제", () => {
    const r = calcInheritanceTax(build([SPOUSE] as Heir[]));
    expect(r.deductionDetail.chosenMethod).toBe("itemized");
    expect(r.deductionDetail.lumpSumDeduction).toBe(0);
  });

  it("[RN-5] 배우자 + 비상속인 기타(며느리 isHeir:false) → §21② 그대로 배우자 단독", () => {
    const heirs = [SPOUSE, { id: "dil", relation: "other", name: "며느리", isHeir: false }] as Heir[];
    const r = calcInheritanceTax(build(heirs));
    expect(r.deductionDetail.chosenMethod).toBe("itemized");
  });
  it("[RN-6] 포기 자녀에게 배분한 재산은 §19 B·§24①1호 「상속인이 아닌 자 유증」이 아니다 — 상속인 입력과 같은 값", () => {
    // 토지 10억 중 배우자 7억·자녀 3억 배분(리뷰 probe B). 수정 전: 포기 입력 시 3억이 비상속인 유증으로 빠져 과세표준 3억.
    const mk = (childIsHeir: boolean | undefined) => {
      const heirs = [SPOUSE, children(childIsHeir, 1)[0]] as Heir[];
      const base = build(heirs);
      return calcInheritanceTax({
        ...base,
        estateItems: [
          { id: "land", category: "real_estate_land", name: "토지", marketValue: 1_000_000_000,
            heirAllocations: [{ heirId: "sp", amount: 700_000_000 }, { heirId: "c1", amount: 300_000_000 }] },
        ],
        presumedItems: [],
        debtItems: [],
        deductionInput: { ...base.deductionInput, spouseActualAmount: 700_000_000 },
      } as unknown as InheritanceTaxInput);
    };
    const renounced = mk(false);
    const heir = mk(undefined);
    expect(renounced.deductionDetail.spouseDeductionDetail?.legalShareTable?.legateeNonHeirDeducted).toBe(0);
    expect(renounced.taxBase).toBe(heir.taxBase);
    expect(renounced.totalDeduction).toBe(heir.totalDeduction);
  });
});
