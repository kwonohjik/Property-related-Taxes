/**
 * 상속세 엔진 「금액 × 금액 ÷ 금액」 정밀도 anchor — §28① 한도와 같은 원인의 지점들 (2026-12-14 리뷰 5번 후속).
 *
 * 두 금액의 곱이 2^53을 넘으면 JS double 곱이 반올림되어, 정확한 몫이 정수인 입력에서 floor가 1원 적게 나왔다.
 * 비율(double)을 먼저 만들어 곱하는 형태(a × (b ÷ c))는 곱이 작아도 같은 입력에서 1원 적게 나왔다.
 * 수정: safeMultiplyThenDivide(정수면 BigInt 단일 floor). 각 사례는 종전 값 → 정확값.
 * 반례는 검증 워크플로 probe 실측값(2026-12-14).
 */
import { describe, it, expect } from "vitest";
import { calcHeirAllocation, type HeirAllocationParams } from "@/lib/tax-engine/inheritance-allocation";
import { calcCorporateExemption } from "@/lib/tax-engine/inheritance-corporate-exemption";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcInheritanceGiftTax } from "@/lib/tax-engine/inheritance-gift-common";
import { scaleAllocations } from "@/lib/tax-engine/inheritance-collateral-debt";
import { scaleMapToTotal } from "@/lib/tax-engine/inheritance-allocation-deductions";
import { calcInstallmentSchedule } from "@/lib/tax-engine/credits/installment-schedule";
import { computeTaxIfNoFamilyBusinessDeduction } from "@/lib/tax-engine/deductions/family-business-200pct-guard";
import { calcVacantPortionStandardPrice } from "@/lib/tax-engine/property-valuation";
import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { evaluateExemptions } from "@/lib/tax-engine/exemption-evaluator";
import type {
  EstateItem,
  FamilyBusinessInheritanceInput,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const exactFloor = (a: number, b: number, c: number) => Number((BigInt(a) * BigInt(b)) / BigInt(c));

function allocParams(over: Partial<HeirAllocationParams>): HeirAllocationParams {
  return {
    heirs: [],
    estateItems: [],
    presumedItems: [],
    debtItems: [],
    funeralDeduction: 0,
    priorGifts: [],
    presumedAddedById: new Map(),
    valuatedAmountById: new Map(),
    taxBase: 0,
    computedTax: 0,
    generationSkipSurcharge: 0,
    corporateExemption: 0,
    corporateGiftTaxBase: 0,
    grossEstateWithGifts: 0,
    isFiledOnTime: true,
    filingCreditRate: 0.03,
    giftCreditExcludedByThreshold: false,
    ...over,
  };
}

describe("상속인별 배부 (inheritance-allocation)", () => {
  it("상속인 외 자연인 §28 한도: 9,746,369,999 → 9,746,370,000", () => {
    const taxBase = 33_407_900_000;
    const computedTax = 16_243_950_000;
    const gtb = 20_044_740_000;
    const r = calcHeirAllocation(
      allocParams({
        heirs: [
          { id: "c1", relation: "child", name: "자녀" } as Heir,
          { id: "gc", relation: "other", name: "손자" } as Heir,
        ],
        priorGifts: [
          { giftDate: "2020-03-01", isHeir: false, giftAmount: gtb, giftTaxBase: gtb, giftTaxPaid: 12_000_000_000, doneeId: "gc" } as PriorGift,
        ],
        taxBase,
        computedTax,
        grossEstateWithGifts: taxBase + 2_000_000_000,
      }),
    );
    const row = r.perHeir["gc"] as { nonHeirGiftCreditLimit?: number; nonHeirGiftCredit?: number };
    expect(row.nonHeirGiftCreditLimit).toBe(9_746_370_000);
    expect(row.nonHeirGiftCredit).toBe(9_746_370_000);
  });

  it("영리법인 ⑩b 한도 echo: 15,677,394,999 → 15,677,395,000", () => {
    const taxBase = 157_693_950_000;
    const computedTax = 78_386_975_000;
    const gtb = 31_538_790_000;
    const r = calcHeirAllocation(
      allocParams({
        heirs: [
          { id: "c1", relation: "child", name: "자녀" } as Heir,
          { id: "corp", relation: "corporate", name: "법인", isForProfit: true } as unknown as Heir,
        ],
        priorGifts: [
          {
            giftDate: "2020-03-01", isHeir: false, giftAmount: gtb, giftTaxBase: gtb, giftTaxPaid: 0,
            corporateGiftComputedTax: 6_000_000_000, doneeId: "corp", beneficiaryType: "corporate",
          } as PriorGift,
        ],
        taxBase,
        computedTax,
        corporateGiftTaxBase: gtb,
        grossEstateWithGifts: taxBase + 2_000_000_000,
      }),
    );
    expect((r.perHeir["corp"] as { priorGiftCreditLimit?: number }).priorGiftCreditLimit).toBe(15_677_395_000);
  });

  it("추정상속 협의분할: 입력한 분배액이 그대로 나온다 (종전 1원이 뒤 상속인으로 옮겨 감)", () => {
    const added = 7_121_320_000;
    const a1 = 3_248_340_000;
    const a2 = added - a1;
    const r = calcHeirAllocation(
      allocParams({
        heirs: [
          { id: "c1", relation: "child", name: "자녀1" } as Heir,
          { id: "c2", relation: "child", name: "자녀2" } as Heir,
        ],
        presumedItems: [
          {
            id: "p1", category: "deposit", amountWithin1Y: 0, amountWithin2Y: 0, verifiedUseAmount: 0,
            heirAllocations: [{ heirId: "c1", amount: a1 }, { heirId: "c2", amount: a2 }],
          } as unknown as HeirAllocationParams["presumedItems"][number],
        ],
        presumedAddedById: new Map([["p1", added]]),
      }),
    );
    expect(r.perHeir["c1"]?.presumedAmount).toBe(3_248_340_000);
    expect(r.perHeir["c2"]?.presumedAmount).toBe(3_872_980_000);
  });
});

describe("영리법인 면제 §3의2② (inheritance-corporate-exemption)", () => {
  const input = {
    corporateGiftComputedTax: 3_000_000_000,
    corporateGiftTaxBase: 6_213_296_000,
    totalComputedTax: 3_423_310_000,
    totalTaxBase: 7_766_620_000,
  };

  it("집계 한도·면제액: 2,738,647,999 → 2,738,648,000", () => {
    const r = calcCorporateExemption(input);
    expect(r.limit).toBe(2_738_648_000);
    expect(r.amount).toBe(2_738_648_000);
  });

  it("법인별 한도·면제액: 2,738,647,999 → 2,738,648,000", () => {
    const r = calcCorporateExemption(input, {
      perCorporateInputs: [
        { corporateId: "corp", inheritedAmount: 6_213_296_000, taxBase: 6_213_296_000, computedTax: 3_000_000_000, shareholders: [] },
      ],
    });
    expect(r.perCorporateBreakdown?.[0].exemptionAmount).toBe(2_738_648_000);
    expect(r.amount).toBe(2_738_648_000);
  });

  it("결과 요약표 영리법인 면제 한도 표시: 3,753,499,999 → 3,753,500,000", () => {
    const heirs = [
      { id: "child1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true },
      { id: "corp1", relation: "corporate", name: "영리법인", isHeir: false, isForProfit: true },
    ] as unknown as Heir[];
    const corpBase = 8_427_000_000;
    const r = calcInheritanceTax({
      decedentType: "resident",
      deathDate: "2026-05-21",
      estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 300_000_000 }],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [
        {
          giftDate: "2023-05-21", giftAmount: corpBase, giftTaxBase: corpBase, giftTaxPaid: 0, isHeir: false,
          beneficiaryType: "corporate", corporateGiftComputedTax: calcInheritanceGiftTax(corpBase), doneeId: "corp1",
        },
      ],
      heirs,
      deductionInput: { heirs, deathDate: "2026-05-21" },
      creditInput: { isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    expect(r.taxBase).toBe(8_427_000_000);
    expect(r.computedTax).toBe(3_753_500_000);
    expect(r.summaryTable?.corporateExemptionLimitDisplay).toBe(3_753_500_000);
  });
});

describe("분배 비율 환산 (잔액 흡수 헬퍼)", () => {
  it("담보채무 분배 scaleAllocations: [1,500,000,004 / …006] → [1,500,000,005 / …005]", () => {
    const r = scaleAllocations(
      [{ heirId: "h1", amount: 3_333_330_000 }, { heirId: "h2", amount: 3_333_330_000 }],
      3_000_000_010,
    );
    expect(r?.map((a) => a.amount)).toEqual([1_500_000_005, 1_500_000_005]);
  });

  it("목표 총액 환산 scaleMapToTotal: 분모 = 목표면 입력값 그대로", () => {
    const r = scaleMapToTotal(new Map([["A", 1_703_290_000], ["B", 20_716_710_000]]), 22_420_000_000);
    expect(r.get("A")).toBe(1_703_290_000);
    expect(r.get("B")).toBe(20_716_710_000);
  });
});

describe("연부연납 가업상속재산분 세액 안분 §68②", () => {
  it("가업분 원금 합: 6,965,950,999 → 6,965,951,000", () => {
    const finalTax = 32_996_610_000;
    const ded = 30_000_000_000;
    const r = calcInstallmentSchedule({
      finalTax,
      eventDate: new Date(Date.UTC(2025, 0, 15)),
      filingDeadline: new Date(Date.UTC(2025, 6, 31)),
      requestedYears: 10,
      familyBusiness: {
        familyBusinessValue: ded + 5_795_000_000,
        familyBusinessDeduction: ded,
        grossEstateValue: ded + 27_450_000_000,
        mode: "straight20",
      },
      today: new Date(Date.UTC(2025, 0, 20)),
    } as Parameters<typeof calcInstallmentSchedule>[0]);
    const sum = (seg: string) => r.rows.filter((x) => x.segment === seg).reduce((s, x) => s + x.principal, 0);
    expect(sum("family_business")).toBe(6_965_951_000);
    expect(sum("general") + sum("family_business")).toBe(finalTax);
  });
});

describe("가업상속 200% 가드 — 공제 미적용 시 가업상속인 세액 §15⑦", () => {
  it("taxIfNoFBD = 산출세액 × 순상속분 ÷ 과세가액 (곱셈 먼저 정확 floor)", () => {
    const fb: FamilyBusinessInheritanceInput = {
      businessType: "corporate", operatingYears: 20, enterpriseSize: "medium", averageRevenue3Y: 400_000_000_000,
      isEligibleIndustry: true, decedentMajorShareholdingMet: true, isListedOnExchange: false, decedentCEORequirementMet: true,
      heirIsAdult: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true,
      unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true, heirOtherEstateValue: 0,
    } as FamilyBusinessInheritanceInput;
    const heirs = [{ id: "c1", relation: "child", name: "자녀1", isHeir: true }] as Heir[];
    let checked = 0;
    for (let V = 50 * 1e8; V <= 300 * 1e8; V += 7_770_000) {
      for (const ratio of [0.7, 0.5, 0.35, 0.8, 0.6, 0.25]) {
        const fbGross = Math.floor((V * ratio) / 10_000) * 10_000;
        const r = computeTaxIfNoFamilyBusinessDeduction({
          deductionInput: { heirs, familyBusiness: fb } as never,
          deathDate: "2024-06-01",
          taxableEstateValue: V,
          priorGiftToHeirTotal: 0,
          limitParams: {},
          estateItems: [],
          brackets: undefined as never,
          familyBusinessGross: fbGross,
          otherEstateNet: 0,
        });
        expect(r.taxIfNoFBD).toBe(exactFloor(r.computedTaxNoFBD, r.heirEstateShare, V));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

describe("1동 일부 임대 미임대분 토지 기준시가 §61⑤ (property-valuation)", () => {
  it("정수 면적: 53,052,801,556 → 53,052,801,557", () => {
    const item = {
      id: "b", category: "real_estate_building", name: "건물", marketValue: 0,
      appurtenantLandStandardPrice: 98_526_631_463,
      vacantBuildingArea: 126_315,
      totalBuildingArea: 234_585,
      vacantBuildingStandardPrice: 0,
    } as unknown as EstateItem;
    expect(calcVacantPortionStandardPrice(item)).toBe(53_052_801_557);
  });

  it("소수 면적: 종전 safeMultiply가 면적을 절사해 499,995,833,368 → 500,000,000,000", () => {
    const item = {
      id: "b", category: "real_estate_building", name: "건물", marketValue: 0,
      appurtenantLandStandardPrice: 1_000_000_000_000,
      vacantBuildingArea: 60_000.5,
      totalBuildingArea: 120_001,
      vacantBuildingStandardPrice: 0,
    } as unknown as EstateItem;
    expect(calcVacantPortionStandardPrice(item)).toBe(500_000_000_000);
  });
});

describe("금양임야·묘토 합산 2억 한도 안분 (상증령 §8③ 단서)", () => {
  it("금양임야 100,000,001 → 100,000,000 · 묘토 99,999,999 → 100,000,000 (합계 2억 유지)", () => {
    const r = evaluateExemptions(
      [
        { ruleId: "inh_forest_burial", claimedAmount: 150_000_002, claimedAreaM2: 5000 },
        { ruleId: "inh_grave_land", claimedAmount: 149_999_999, claimedAreaM2: 1000 },
      ] as Parameters<typeof evaluateExemptions>[0],
      10_000_000_000,
      "inheritance",
    );
    const byRule = new Map(r.itemResults.map((it) => [it.ruleId, it.exemptAmount]));
    expect(byRule.get("inh_forest_burial")).toBe(100_000_000);
    expect(byRule.get("inh_grave_land")).toBe(100_000_000);
  });
});

describe("영농자산가액 자동값 — 자격자 분배 비율 담보채무 §16⑤1호", () => {
  it("담보채무 차감: 4,099,999 → 4,100,000 (자동값 405,900,000)", () => {
    const item: EstateItem = {
      id: "farm", category: "real_estate_land", name: "농지", farmingCategory: "farmland",
      marketValue: 1_000_000_000, mortgageAmount: 10_000_000,
      heirAllocations: [{ heirId: "h1", amount: 410_000_000 }, { heirId: "h2", amount: 590_000_000 }],
    };
    const r = suggestFarmingAssetValue(
      [item],
      {
        type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true,
        heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: ["h1"],
      },
      "2026-03-01",
    );
    expect(r.value).toBe(405_900_000);
  });
});
