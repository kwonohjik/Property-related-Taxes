/**
 * 사전증여 감정평가수수료 공제액(`PriorGift.giftAppraisalFee`) — §24 3호·§53 한도 소비에서 증여재산공제와 구분한다.
 *
 * 상증법 §24 3호는 「제53조, 제53조의2 또는 제54조에 따라 공제받은 금액」만 뺀다. 증여세 과세표준은 §55① 감정평가수수료까지
 * 뺀 값이라 「가액 − 과세표준」을 전부 공제로 읽으면 수수료만큼 §24 한도가 커진다.
 *
 * 증여: 직계존속 → 성년 자녀, 감정가 6억, 수수료 500만 → 과세표준 5.45억, 산출세액 103,500,000.
 * 상속: 2025-06-01 개시, 토지 5억, 배우자·자녀, 장례비 최소 500만 → 과세가액 10.95억.
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritancePriorGiftTaxBaseIssue } from "@/lib/calc/prior-gift-tax-base-rule";
import { priorGiftSchema } from "@/lib/validators/prior-gift-schema";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const DEATH = "2025-06-01";
const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1960-01-01" } as Heir;
const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1985-01-01" };
const HEIRS = [SPOUSE, CHILD];

const row = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});

/** T1 행 — 감정가 6억·과세표준 5.45억 직접 입력·기납부 103,500,000 */
const t1Row = (over: Partial<PriorGift> = {}) =>
  row("2024-01-01", 6 * E, { giftTaxBase: 545_000_000, giftTaxPaid: 103_500_000, giftAppraisalFee: 5_000_000, ...over });

function inputOf(gifts: PriorGift[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 5 * E }],
    heirs: HEIRS,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs: HEIRS,
      deathDate: DEATH,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
      legateeAmountNonHeir: 0,
    },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

function view(gifts: PriorGift[]) {
  const r = calcInheritanceTax(inputOf(gifts));
  return {
    deduction: r.totalDeduction,
    taxBase: r.taxBase,
    computedTax: r.computedTax,
    finalTax: r.finalTax,
  };
}

describe("[T1] §24 3호 — 감정평가수수료는 증여재산공제가 아니다", () => {
  it("3호 차감 공제 50,000,000 (수정 전 55,000,000)", () => {
    expect(computePriorGiftDeductionForLimit([t1Row()], DEATH)).toBe(50_000_000);
  });

  it("공제합계 545,000,000 · 과세표준 550,000,000 · 산출세액 105,000,000 · 결정세액 1,455,000 (수정 전 0)", () => {
    expect(view([t1Row()])).toEqual({
      deduction: 545_000_000,
      taxBase: 550_000_000,
      computedTax: 105_000_000,
      finalTax: 1_455_000,
    });
  });
});

describe("[T2] 회귀 — 수수료 미입력은 종전 값", () => {
  it("3호 공제 55,000,000 · 과세표준 545,000,000 · 결정세액 0", () => {
    const g = t1Row({ giftAppraisalFee: undefined });
    expect(computePriorGiftDeductionForLimit([g], DEATH)).toBe(55_000_000);
    expect(view([g])).toMatchObject({ deduction: 550_000_000, taxBase: 545_000_000, finalTax: 0 });
  });
});

describe("[T3] 과세표준 0 — 가액 전액이 공제", () => {
  it("가액 4천만·과세표준 0·수수료 500만 → 공제 40,000,000 (35,000,000 아님)", () => {
    const g = row("2024-01-01", 40_000_000, { giftTaxBase: 0, giftAppraisalFee: 5_000_000 });
    expect(computePriorGiftDeductionForLimit([g], DEATH)).toBe(40_000_000);
  });
});

describe("[T4] 자동 도출 행에 남은 수수료", () => {
  const g = t1Row({ giftTaxBase: undefined });

  it("파생 행은 giftAppraisalFee를 떼고 과세표준 550,000,000 · 3호 공제 50,000,000", () => {
    const derived = derivePriorGiftTaxBase([g], HEIRS);
    expect(derived[0].giftTaxBase).toBe(550_000_000);
    expect("giftAppraisalFee" in derived[0]).toBe(false);
    expect(computePriorGiftDeductionForLimit(derived, DEATH)).toBe(50_000_000);
    expect(g.giftAppraisalFee).toBe(5_000_000); // 원본 불변
  });

  it("특례 자동 도출 행도 뗀다", () => {
    const derived = derivePriorGiftTaxBase([{ ...g, specialTreatmentType: "startup" }], HEIRS);
    expect(derived[0].giftTaxBase).toBe(1 * E);
    expect("giftAppraisalFee" in derived[0]).toBe(false);
  });
});

describe("[T5] §53 한도 소비 — 수수료는 한도를 쓰지 않는다", () => {
  const rows = () => [
    row("2020-01-01", 1 * E, { giftTaxBase: 65_000_000, giftAppraisalFee: 5_000_000 }),
    row("2023-01-01", 1 * E),
  ];

  it("2023년 자동 행 과세표준 80,000,000 (수정 전 85,000,000) · 3호 합계 50,000,000 불변", () => {
    const derived = derivePriorGiftTaxBase(rows(), HEIRS);
    expect(derived[1].giftTaxBase).toBe(80_000_000);
    expect(computePriorGiftDeductionForLimit(derived, DEATH)).toBe(50_000_000);
    expect(computePriorGiftDeductionForLimit(rows(), DEATH)).toBe(50_000_000);
  });
});

describe("[T6] 영리법인·특례 행에 남은 수수료 — 계산 불변·차단 없음", () => {
  const corp = (fee?: number) =>
    row("2024-01-01", 6 * E, {
      isHeir: false,
      doneeId: "corp1",
      doneeRelation: undefined,
      beneficiaryType: "corporate",
      giftTaxBase: 6 * E,
      corporateGiftComputedTax: 120_000_000,
      giftAppraisalFee: fee,
    });
  const special = (fee?: number) => t1Row({ specialTreatmentType: "startup", giftAppraisalFee: fee });

  it("계산 값이 수수료 유무와 같다", () => {
    expect(view([corp(5_000_000)])).toEqual(view([corp()]));
    expect(view([special(5_000_000)])).toEqual(view([special()]));
  });

  it("⑧·⑫ 모두 막지 않는다 (가액 − 과세표준 < 수수료여도)", () => {
    for (const g of [corp(5_000_000), special(100_000_000)]) {
      expect(inheritancePriorGiftTaxBaseIssue(g)).toBeNull();
      expect(priorGiftSchema.safeParse(g).error?.issues).toBeUndefined();
    }
  });
});

describe("[T7] ⑧·⑫ — 과세표준 + 수수료 > 증여재산가액", () => {
  const MSG = "과세표준과 감정평가수수료의 합이 증여재산가액보다 큽니다";
  const g = (fee: number) => t1Row({ giftAppraisalFee: fee });
  const parse = (fee: number) => inheritanceTaxInputSchema.safeParse(inputOf([g(fee)]));

  it("55,000,000은 통과 · 55,000,001은 두 목록 모두 같은 문구로 차단", () => {
    expect(inheritancePriorGiftTaxBaseIssue(g(55_000_000))).toBeNull();
    expect(parse(55_000_000).success).toBe(true);

    expect(inheritancePriorGiftTaxBaseIssue(g(55_000_001))).toContain(MSG);
    const r = parse(55_000_001);
    expect(r.success).toBe(false);
    const issues = r.error!.issues.filter((i) => i.message.includes(MSG));
    expect(issues.map((i) => i.path[0]).sort()).toEqual(["creditInput", "preGiftsWithin10Years"]);
  });

  it("음수는 ⑫가 거부", () => {
    expect(priorGiftSchema.safeParse(g(-1)).success).toBe(false);
  });
});

describe("[T8] ⑫ — 두 목록에서 지워지지 않는다", () => {
  it("parse 결과에 giftAppraisalFee 5,000,000", () => {
    const parsed = inheritanceTaxInputSchema.parse(inputOf([t1Row()]));
    expect(parsed.preGiftsWithin10Years?.[0].giftAppraisalFee).toBe(5_000_000);
    expect(parsed.creditInput?.priorGifts?.[0].giftAppraisalFee).toBe(5_000_000);
  });
});
