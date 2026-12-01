/**
 * 부표2 — 상속포기자(직계비속 isHeir:false) 법정상속지분율·시트.
 *
 * 작성방법 #3 법정상속재산가액 base는 엔진 §19①1호 (A−B+C) echo(legalShareTable.numerator)라
 * #2 법정상속지분율도 §19①1호 D 「포기하지 아니한 경우」 기준이어야 base × 지분이 엔진 한도와 맞는다.
 * 상속포기자는 상속인(상증법 §2 4호)·§3의2① 납부의무자 → 사전증여 가산분 시트를 둔다.
 * 수정 전: 포기자를 분모에서 빼 배우자 1/1·base 전액, 포기자 시트 없음.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import type { InheritanceTaxInput, Heir, PriorGift, EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1965-01-01" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01" },
  { id: "c2", relation: "child", name: "자녀2", birthDate: "1992-01-01", isHeir: false },
] as Heir[];
const GIFTS = [
  { giftDate: "2020-03-01", isHeir: true, giftAmount: 500_000_000, giftTaxBase: 450_000_000,
    giftTaxPaid: 80_000_000, doneeId: "c2", beneficiaryType: "heir" },
] as PriorGift[];
const ESTATE = [
  { id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
    heirAllocations: [{ heirId: "sp", amount: 1_800_000_000 }, { heirId: "c1", amount: 1_200_000_000 }] },
] as EstateItem[];

const input = {
  decedentType: "resident", deathDate: "2026-05-03", estateItems: ESTATE, debtItems: [],
  funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
  preGiftsWithin10Years: GIFTS, heirs: HEIRS,
  deductionInput: { heirs: HEIRS, spouseActualAmount: 1_800_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
  creditInput: { priorGifts: GIFTS, isFiledOnTime: true },
} as unknown as InheritanceTaxInput;

describe("부표2 — 상속포기자 법정상속지분율·시트", () => {
  const result = calcInheritanceTax(input);
  const data = buildBuppyo2Data(result, HEIRS, ESTATE, GIFTS);
  const byId = Object.fromEntries(data.map((d) => [d.heirId, d]));
  const table = result.deductionDetail.spouseDeductionDetail!.legalShareTable!;

  it("[BR-1] 배우자 법정상속지분율 3/7 = 엔진 §19 D 비율 · 법정상속재산가액 = base × 3/7", () => {
    expect(byId.sp.sectionA.legalShareLabel).toBe("3/7");
    expect(table.spouseRatio).toBeCloseTo(3 / 7, 10);
    expect(byId.sp.sectionA.legalShareAmount).toBe(Math.floor((table.numerator * 3) / 7));
  });

  it("[BR-2] 포기 자녀 시트 — 지분 2/7 · 실제상속 = 본래 0 + 가산증여 5억 · 가산증여 5억 = 계 합계(엔진 taxableValueShare)", () => {
    expect(data.map((d) => d.heirId)).toEqual(["sp", "c1", "c2"]);
    expect(byId.c2.sectionA.legalShareLabel).toBe("2/7");
    // 어댑터 규칙: 실제상속재산가액 = 본래 상속(grossInheritance 0) + 추정 + 가산증여(§13)
    expect(result.heirAllocationResult!.perHeir.c2.grossInheritance ?? 0).toBe(0);
    expect(byId.c2.sectionA.actualShareAmount).toBe(500_000_000);
    expect(byId.c2.sectionTotal.priorGift13).toBe(500_000_000);
    expect(byId.c2.sectionTotal.total).toBe(result.heirAllocationResult!.perHeir.c2.taxableValueShare);
  });
});
