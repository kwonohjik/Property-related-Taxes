/**
 * 상속포기자 세액 배부 — §3의2① 납부의무 (상속포기자도 상속인 · 사전증여분 기준 납부).
 *
 * 근거:
 *  - 상증법 §3의2①: 상속인·수유자는 상속재산(§13에 따라 가산하는 증여재산 중 상속인이나 수유자가 받은
 *    증여재산 포함) 중 각자가 받았거나 받을 재산을 기준으로 상속세를 납부할 의무.
 *  - 상증법 §2 4호: 「상속인」에 상속을 포기한 사람 포함.
 *  - 서면-2019-상속증여-1034: 상속을 포기한 자도 각자가 받았거나 받을 재산의 비율에 따른 납부의무.
 *
 * 수정 전: 사전증여받은 포기 자녀(isHeir:false)를 비상속인으로 보아 ⑪ 배부·⑫ 공제 제외 →
 *   상속인별 결정세액 합 < 전체 결정세액 (리뷰 probe 77,600,000 차).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1965-01-01" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01" },
  { id: "c2", relation: "child", name: "자녀2(포기)", birthDate: "1992-01-01", isHeir: false },
] as Heir[];

const GIFTS: PriorGift[] = [
  { giftDate: "2020-03-01", isHeir: true, giftAmount: 500_000_000, giftTaxBase: 450_000_000,
    giftTaxPaid: 80_000_000, doneeId: "c2", beneficiaryType: "heir" } as PriorGift,
];

function build(heirs: Heir[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: "2026-05-03",
    estateItems: [
      { id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
        heirAllocations: [{ heirId: "sp", amount: 1_800_000_000 }, { heirId: "c1", amount: 1_200_000_000 }] },
    ],
    debtItems: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: GIFTS,
    heirs,
    deductionInput: { heirs, spouseActualAmount: 1_800_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: GIFTS, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

describe("상속포기자 세액 배부 — §3의2① (사전증여 포기 자녀)", () => {
  it("[RA-1] 포기 자녀도 납부의무자 — 상속인별 결정세액 합 = 전체 결정세액", () => {
    const r = calcInheritanceTax(build(HEIRS));
    const per = r.heirAllocationResult!.perHeir;
    expect(per.c2.isTaxPayer).toBe(true);
    const sum = Object.values(per).reduce((s, h) => s + h.finalTax, 0);
    expect(sum).toBe(r.finalTax);
  });

  it("[RA-2] 전체 결정세액은 상속인 입력과 같고, 포기 자녀 몫 = 사전증여 5억뿐(장례비 부담 0) · 증여세액공제 8천만", () => {
    const renounced = calcInheritanceTax(build(HEIRS));
    const asHeir = calcInheritanceTax(build(HEIRS.map((h) => ({ ...h, isHeir: undefined })) as Heir[]));
    expect(renounced.finalTax).toBe(asHeir.finalTax);
    expect(renounced.finalTax).toBe(347_260_000);
    const c2 = renounced.heirAllocationResult!.perHeir.c2;
    // 포기자는 상속재산·채무를 승계하지 않는다(민법 §1042) — 장례비 법정상속분 배부 0.
    //   (상속인 입력이면 장례비 500만 중 1,428,571 부담 → 498,571,429 — 그래서 상속인별 값은 다르다)
    expect(c2.debtShare).toBe(0);
    expect(c2.taxableValueShare).toBe(500_000_000);
    expect(c2.priorGiftCredit).toBe(80_000_000); // §28② 후단(상속인별 한도) 경로
    expect(c2.nonHeirGiftCredit ?? 0).toBe(0); // 비상속인 §28② 본문 경로 아님
  });
});
