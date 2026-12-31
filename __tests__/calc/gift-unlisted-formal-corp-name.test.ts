/**
 * S5 — 정식평가(V2) 비상장주식은 법인명을 자산명으로 인정한다.
 *
 * 새 비상장주식을 추가해 바로 「정식평가」로 입력하면 화면에 자산명 칸이 없어, 법인명을 넣어도
 * 증여 1단계 ⑧이 「자산명을 입력하세요」로 막았다. ⑧·④·결과뷰·PDF가 같은 단일 헬퍼
 * (resolveActiveUnlistedValuation)로 이름을 채운다. store(폼 state)는 바꾸지 않는다.
 */
import { describe, it, expect } from "vitest";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-stock-transfer-api";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { readHistoryProperty } from "@/lib/calc/prior-gift-lookup-record";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const d = (s: string) => toDate(s, "anchor");
const BASE_DATE = "2025-06-30";

/** 새 카드 → 「정식평가」 전환 상태: 자산명 빈칸, 법인명은 정식평가 1번 섹션에서 입력 */
const formal = (corpName: string, name = ""): EstateItem =>
  ({
    id: "u",
    category: "unlisted_stock",
    name,
    unlistedValuationMode: "formal",
    unlistedStockData: { totalShares: 0, ownedShares: 0, weightedNetIncome: 0, netAssetValue: 0, capitalizationRate: 0.1 },
    unlistedStockValuationV2: {
      corpName,
      businessStartDate: d("2000-01-01"),
      evaluationDate: d(BASE_DATE),
      faceValuePerShare: 5_000,
      totalShares: 10_000,
      ownedShares: 5_000,
      isRealEstateHeavy: false,
      fiscalYears: [
        { fiscalYearLabel: "2024", fiscalYearEndDate: d("2024-12-31"), taxableIncome: 500_000_000 },
        { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 300_000_000 },
        { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 100_000_000 },
      ],
      capitalChanges: [],
      netAssetValueRaw: {
        bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
        corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
        prepaidExpenses: 0, preGiftRetainedEarnings: 0,
        bsTotalLiabilities: 0, corporateTaxPayable: 0,
        farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
        retirementProvision: 0, otherProvision: 0,
        reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
      },
      isContinuousLossLastThreeYears: false,
      capitalizationRate: 0.1,
      isMaxShareholder: false,
      companySize: "large",
    },
  }) as unknown as EstateItem;

const giftForm = (item: EstateItem): FormState => ({
  ...INITIAL_FORM, giftDate: BASE_DATE, donor: "father", stockItems: [item],
});

describe("S5 — 정식평가 비상장 자산명 = 법인명", () => {
  it("⑧ 자산명이 비어도 법인명이 있으면 1단계를 통과한다", () => {
    expect(validateStep(1, giftForm(formal("㈜비상장")))).toBeNull();
  });

  it("⑧ 법인명까지 비면 화면에 있는 칸(법인명)을 안내한다", () => {
    expect(validateStep(1, giftForm(formal("  ")))).toBe("비상장주식 정식평가의 법인명을 입력하세요.");
  });

  it("④ 자산명이 비면 법인명을 싣고, 폼 값은 그대로 둔다", () => {
    const item = formal(" ㈜비상장 ");
    expect(buildGiftTaxInput(giftForm(item)).giftItems[0].name).toBe("㈜비상장");
    expect(item.name).toBe("");
  });

  it("④ 입력해 둔 자산명이 있으면 법인명으로 덮지 않는다", () => {
    expect(buildGiftTaxInput(giftForm(formal("㈜비상장", "별칭"))).giftItems[0].name).toBe("별칭");
  });

  it("간편평가로 돌아간 항목은 숨은 정식평가의 법인명을 쓰지 않는다", () => {
    const item = {
      ...formal("㈜숨은법인"),
      unlistedValuationMode: "simple",
      unlistedStockData: { totalShares: 10_000, ownedShares: 5_000, weightedNetIncome: 0, netAssetValue: 1_000_000_000, capitalizationRate: 0.1 },
    } as EstateItem;
    expect(resolveActiveUnlistedValuation(item).name).toBe("");
    expect(validateStep(1, giftForm(item))).toBe("모든 증여재산에 자산명을 입력하세요.");
  });

  it("주식 부담부증여 양도세 요청의 종목명도 법인명이다", () => {
    const item = {
      ...formal("㈜비상장"),
      assumedDebtForGift: 10_000_000,
      burdenedGiftStockTransferTax: { marketType: "unlisted", acquisitionDate: "2020-01-02" },
    } as unknown as EstateItem;
    expect(buildGiftStockBurdenedTransferBody(item, giftForm(item)).stockName).toBe("㈜비상장");
  });

  it("이력에서 불러오는 앞 증여의 재산명도 법인명이다(부표 1)", () => {
    expect(readHistoryProperty({ stockItems: [formal("㈜비상장")] }, {})).toEqual({
      propertyCategory: "unlisted_stock",
      propertyName: "㈜비상장",
    });
  });

  it("상속세 ⑧은 자산명을 요구하지 않는다(같은 막힘 없음)", () => {
    const heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
    const input = {
      decedentType: "resident",
      deathDate: BASE_DATE,
      estateItems: [resolveActiveUnlistedValuation(formal("㈜비상장"))],
      funeralExpense: 0,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [heir],
      deductionInput: { heirs: [heir] },
      creditInput: { isFiledOnTime: true },
    } as unknown as InheritanceTaxInput;
    expect(validateInheritanceTaxInput(input)).toBeNull();
    expect(input.estateItems[0].name).toBe("㈜비상장");
  });
});
