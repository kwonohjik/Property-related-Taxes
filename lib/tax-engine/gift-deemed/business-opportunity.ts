/**
 * (Phase 3) 특수관계법인으로부터 제공받은 사업기회로 발생한 이익의 증여 의제 — 상증법 §45의4 · 상증령 §34의4 · 상증칙 §10의9.
 *
 * 당초 증여의제이익(법 §45의4①)과 배당소득 공제(영 §34의4⑤)를 계산한다. 정산 입력이 있으면 정산(법 ③·영 ⑥)은
 * `business-opportunity-settlement.ts`가 계산하고 증여재산가액은 정산증여의제이익이 된다.
 * 설계·근거: `docs/02-design/features/gift-45-4-business-opportunity.design.md`.
 *
 * 법 §45의4① 계산식(verbatim):
 *   [{(제공받은 사업기회로 인하여 발생한 개시사업연도의 수혜법인의 이익 × 지배주주등의 주식보유비율)
 *     − 개시사업연도분의 법인세 납부세액 중 상당액} ÷ 개시사업연도의 월 수 × 12] × 3
 * 법인세 상당액에는 주식보유비율을 곱하지 않는다 — 법 계산식 문언과 별지 제10호의4서식 부표3 ㉑
 * 「(⑪ 또는 ⑮ × 수증자 지분율) − ⑳」가 같다. 지배주주등이 여럿일 때 수증자마다 전액을 빼는지는
 * 해석례를 확인하지 못했다 — 결과에 «확인 필요»를 고지한다(`multipleMembers`).
 */
import { addDays, addMonths, parseISO, format } from "../utc-date";
import { GIFT } from "../legal-codes";
import { safeMultiplyThenDivide } from "../tax-utils";
import { resolveBoCorpTaxEquivalent, resolveBoDividendDeduction, resolveBoProfit, resolveBoYear } from "./business-opportunity-calc";
import { boZeroInitialNotice, businessOpportunitySettlementBlock, calcBusinessOpportunitySettlement } from "./business-opportunity-settlement";
import { applyBoRoster } from "./business-opportunity-roster";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { BusinessOpportunityInput, DeemedGiftResult } from "./types";

/**
 * 시기 구간 — 2016 시행본(영 §34의3·상증칙 §10의8)과 현행을 대조한 결과(2026-12-10).
 * 계산식(법 ①)·법인세 상당액(영 ④)·배당소득 공제(영 ⑤)·부문 영업이익(영 ③ 본문)은 2016.2.5.부터 문언이 같다.
 */
/** 법률 제13557호 부칙 §4 — 2016.1.1. 이후 개시하는 사업연도에 제공받은 사업기회부터 */
export const BO_FISCAL_START_FROM = "2016-01-01";
/** 상증칙 §10의8(사업기회 제공방법, 2016.3.21. 신설 · 부칙 §2 시행 이후 증여받는 경우부터) — 위임 방법이 생긴 날 */
export const BO_FISCAL_END_FROM = "2016-03-21";
/** 상증칙 §10의9②(매출액 비율 안분, 2017.3.10. 신설 · 부칙 §2 시행 이후 증여받는 분부터) */
export const BO_SALES_RATIO_END_FROM = "2017-03-10";
/** 영 §34의3⑦(현행 §34의4⑧ — 수혜법인 50% 이상 보유 법인 제외, 2017.2.7. 신설) */
export const BO_OWNED50_END_FROM = "2017-02-07";

export interface BusinessOpportunityEraArgs {
  fiscalYearEndDate: string | undefined;
  months: number;
  profitMode: "division" | "sales_ratio";
  providerOwnedByBeneficiary50: boolean;
}

/**
 * 시기 차단 — ⑧(`gift-deemed-validate-phase3.ts`)·⑫(`gift-deemed-input-required-refines.ts`)와 엔진이 같은 술어를 쓴다.
 * 개시사업연도 시작일은 종료일과 월 수로 구한다(종료일 다음 날에서 월 수만큼 거슬러 올라간 날).
 * 날짜를 넣지 않으면 판정하지 않는다(⑧이 날짜를 강제한다).
 */
export function businessOpportunityEraBlock(args: BusinessOpportunityEraArgs): string | undefined {
  const { fiscalYearEndDate, months } = args;
  if (!fiscalYearEndDate || !/^\d{4}-\d{2}-\d{2}/.test(fiscalYearEndDate)) return undefined;
  const end = fiscalYearEndDate.slice(0, 10);
  const m = Number.isInteger(months) && months >= 1 && months <= 12 ? months : 12;
  const start = format(addMonths(addDays(parseISO(end), 1), -m), "yyyy-MM-dd");
  if (start < BO_FISCAL_START_FROM)
    return `개시사업연도(${start}~${end})가 2016.1.1. 전에 시작해 계산하지 않습니다 — 법 §45의4는 2016.1.1. 이후 개시하는 사업연도에 제공받은 사업기회부터 적용합니다(법률 제13557호 부칙 §4)`;
  if (end < BO_FISCAL_END_FROM)
    return `개시사업연도 종료일(${end})이 2016.3.21. 전이라 계산하지 않습니다 — 사업기회 제공방법을 정한 상증칙 §10의8이 2016.3.21. 이후 증여분부터 적용되어 그 전 종료분은 위임 규정이 없습니다(확인 필요)`;
  if (args.profitMode === "sales_ratio" && end < BO_SALES_RATIO_END_FROM)
    return `매출액 비율 안분(상증칙 §10의9②)은 2017.3.10. 이후 증여분부터 적용되어 종료일 ${end}에는 쓸 수 없습니다 — 사업부문 영업이익을 직접 입력하세요(영 §34의4③ 본문)`;
  if (args.providerOwnedByBeneficiary50 && end < BO_OWNED50_END_FROM)
    return `종료일(${end})이 2017.2.7. 전이라 「수혜법인이 50% 이상 보유한 법인」 제외를 판정하지 않습니다 — 이 제외는 법 §45의4① 2016.12.20. 개정(신고기한이 2017.1.1. 이후 오는 분부터)과 영 §34의3⑦ 2017.2.7. 신설로 생겼고, 그 전 증여일에 적용되는지는 확인이 필요합니다`;
  return undefined;
}

/** 증여일이 영 §34의3⑥(2017.2.7. 신설) 전이면 중소기업 제외 근거는 법 §45의4① 괄호(조특법 §5①)다 */
function smeExclusionCite(end: string | undefined): string {
  return end && end.slice(0, 10) < BO_OWNED50_END_FROM ? "법 §45의4① 괄호 — 조특법 §5①" : "영 §34의4⑦";
}

function ratioAtLeast30(r: { numer: number; denom: number }): boolean {
  return r.denom > 0 && r.numer * 100 >= r.denom * 30;
}

export function calcBusinessOpportunityGift(rawInput: BusinessOpportunityInput): DeemedGiftResult {
  const { input, echo: rosterEcho } = applyBoRoster(rawInput);
  const months = input.fiscalYearMonths;
  const profit = resolveBoProfit(input.profitMode, input);
  const shareProfit = profit > 0 ? safeMultiplyThenDivide(profit, input.doneeRatio.numer, input.doneeRatio.denom) : 0;
  const corpTaxNet = Math.max(0, input.corpTaxComputed - input.corpTaxCredits);
  const tax = resolveBoCorpTaxEquivalent(profit, corpTaxNet, input.corpIncome);
  const base = shareProfit - tax.amount;
  const validMonths = Number.isInteger(months) && months >= 1 && months <= 12;
  const preDividendValue = base > 0 && validMonths ? safeMultiplyThenDivide(base, 36, months) : 0;
  const dividend = resolveBoDividendDeduction(
    input.dividendIncome ?? 0,
    preDividendValue,
    input.distributableProfit ?? 0,
    input.doneeRatio,
  );
  const dividendDeduction = dividend.amount;
  const computed = preDividendValue - dividendDeduction;

  const exclusion =
    businessOpportunityEraBlock({
      fiscalYearEndDate: input.fiscalYearEndDate,
      months,
      profitMode: input.profitMode,
      providerOwnedByBeneficiary50: input.providerOwnedByBeneficiary50,
    }) ??
    (!ratioAtLeast30(input.groupRatio)
      ? "지배주주등의 주식보유비율이 30% 미만 — 수혜법인이 아닙니다 (법 §45의4①)"
      : !input.providerRelated
        ? "사업기회를 제공한 법인이 지배주주와 영 §2의2①3호~8호 관계에 있는 법인이 아닙니다 (영 §34의4①)"
        : input.providerIsSme
          ? `사업기회를 제공한 법인이 조특법상 중소기업 — 과세 제외 (${smeExclusionCite(input.fiscalYearEndDate)})`
          : input.providerOwnedByBeneficiary50
            ? "수혜법인이 사업기회를 제공한 법인의 주식을 50% 이상 보유 — 과세 제외 (영 §34의4⑧)"
            : !input.provisionMethodMet
              ? "임대차·입점·대리점·프랜차이즈계약 등의 약정으로 제공받은 사업기회가 아닙니다 (영 §34의4② · 상증칙 §10의9①)"
              : input.settlement
                ? businessOpportunitySettlementBlock({
                    fiscalYearEndDate: input.fiscalYearEndDate,
                    fiscalYearMonths: months,
                    settlement: input.settlement,
                  })
                : computed <= 0
                  ? `증여의제이익이 없습니다 — 이익 × 주식보유비율이 법인세 상당액 이하이거나 배당소득 공제 후 0원. ${boZeroInitialNotice(profit)}`
                  : undefined);
  const applied = !exclusion;
  // 정산(법 ③)은 정산증여의제이익이 0원이어도 환급 판정이 있어 계산한다
  const settlement = applied && input.settlement ? calcBusinessOpportunitySettlement(input, input.settlement) : undefined;
  const value = applied ? (settlement ? settlement.settlementValue : computed) : 0;
  // 별지 제10호의4서식 표시용 echo — 정산이면 정산 연차 행·영 ⑥ 배당 합계·배당가능이익 합계
  const form = input.fiscalYearEndDate
    ? {
        fiscalYearEndDate: input.fiscalYearEndDate.slice(0, 10),
        ...(rosterEcho ? { roster: rosterEcho } : {}),
        doneeRatio: input.doneeRatio,
        ...(input.doneeIndirectRatio ? { doneeIndirectRatio: input.doneeIndirectRatio } : {}),
        dividendIncome: (settlement ? input.settlement?.dividendIncome : input.dividendIncome) ?? 0,
        distributableProfit:
          (input.distributableProfit ?? 0) +
          (settlement ? (input.settlement?.years ?? []).reduce((a, y) => a + (y.distributableProfit ?? 0), 0) : 0),
        years: settlement ? settlement.years : [resolveBoYear(input.profitMode, { ...input, fiscalYearEndDate: input.fiscalYearEndDate })],
      }
    : undefined;
  const multipleMembers =
    input.doneeRatio.numer * input.groupRatio.denom < input.groupRatio.numer * input.doneeRatio.denom;

  const breakdown: CalculationStep[] = [
    {
      label: input.profitMode === "division" ? "수혜법인 이익 (세무조정 후 사업부문 영업이익)" : "수혜법인 이익 (세무조정 후 영업이익 × 부문 매출액 비율)",
      amount: profit,
      lawRef: input.profitMode === "division" ? GIFT.BUSINESS_OPPORTUNITY_DECREE : GIFT.BUSINESS_OPPORTUNITY_RULE,
    },
    { label: "이익 × 수증자 주식보유비율", amount: shareProfit, lawRef: GIFT.BUSINESS_OPPORTUNITY },
    { label: "법인세 납부세액 중 상당액", amount: tax.amount, lawRef: GIFT.BUSINESS_OPPORTUNITY_DECREE },
    { label: "증여의제이익 (개시사업연도 월 수로 나누어 12를 곱하고 3배)", amount: preDividendValue, lawRef: GIFT.BUSINESS_OPPORTUNITY },
    { label: "배당소득 공제", amount: dividendDeduction, lawRef: GIFT.BUSINESS_OPPORTUNITY_DECREE },
    ...(settlement
      ? [
          { label: "정산 — 개시사업연도부터 정산사업연도까지 이익 합계 × 수증자 주식보유비율", amount: settlement.shareProfitTotal, lawRef: GIFT.BUSINESS_OPPORTUNITY },
          { label: "정산 — 같은 기간 법인세 납부세액 중 상당액 합계", amount: settlement.corpTaxEquivalentTotal, lawRef: GIFT.BUSINESS_OPPORTUNITY_DECREE },
          { label: "정산 — 배당소득 공제", amount: settlement.dividendDeduction, lawRef: GIFT.BUSINESS_OPPORTUNITY_DECREE },
          { label: "정산증여의제이익", amount: settlement.settlementValue, lawRef: GIFT.BUSINESS_OPPORTUNITY, note: "§45의4③ 정산 — 증여세 차액은 결과 카드" },
          ...(settlement.concurrent45_3Profit !== undefined
            ? [{ label: "정산 — 세액 계산 기준 금액(정산증여의제이익과 동시적용연도 §45의3 이익 중 큰 금액)", amount: settlement.appliedValue, lawRef: GIFT.BUSINESS_OPPORTUNITY, note: "기획재정부 재산세제과-882 (2019.12.27.)" }]
            : []),
        ]
      : [{ label: "증여재산가액", amount: value, lawRef: GIFT.BUSINESS_OPPORTUNITY, note: "§45의4 사업기회 제공 — 개시사업연도 종료일 증여" }]),
  ];

  return {
    type: "business_opportunity",
    applied,
    deemedGiftValue: value,
    breakdown,
    // §47① 합산배제증여재산(§45의4) · §55①2호 — 증여의제이익 자체가 과세표준(3천만원 공제 없음)
    aggregationExcluded: true,
    aggExclClass: "deemed_profit",
    exclusionReason: exclusion,
    legalBasis: GIFT.BUSINESS_OPPORTUNITY,
    ...(input.fiscalYearEndDate ? { appliedLawDate: input.fiscalYearEndDate.slice(0, 10) } : {}),
    businessOpportunityDetail: {
      profitMode: input.profitMode,
      profit,
      shareProfit,
      corpTaxNet,
      corpTaxEquivalent: tax.amount,
      corpTaxRatioCapped: tax.capped,
      fiscalYearMonths: months,
      preDividendValue,
      dividendDeduction,
      dividendRatioCapped: dividend.capped,
      multipleMembers,
      ...(settlement ? { settlement } : {}),
      ...(form ? { form } : {}),
    },
  };
}
