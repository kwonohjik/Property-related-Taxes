/**
 * (Phase 3) 특수관계법인으로부터 제공받은 사업기회로 발생한 이익의 증여 의제 — 상증법 §45의4 · 상증령 §34의4 · 상증칙 §10의9.
 *
 * 당초 증여의제이익(법 §45의4①)과 배당소득 공제(영 §34의4⑤)만 계산한다. 정산(법 ③·영 ⑥)은 범위 밖이다.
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
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { BusinessOpportunityInput, DeemedGiftResult } from "./types";

/** 영 §34의4③④(2017.2.7. 개정)·상증칙 §10의9②(2017.3.10. 신설)가 모두 시행 중인 종료일부터 계산한다 */
export const BO_FISCAL_END_FROM = "2017-03-10";
/** 법 §45의4① 제외 법인(수혜법인 50% 이상 보유 법인·대통령령 중소기업)은 2016.12.20. 개정 문언이다 */
export const BO_FISCAL_START_FROM = "2017-01-01";

/**
 * 시기 차단 — ⑧(`gift-deemed-validate-phase3.ts`)과 엔진이 같은 술어를 쓴다.
 * 개시사업연도 시작일은 종료일과 월 수로 구한다(종료일 다음 날에서 월 수만큼 거슬러 올라간 날).
 * 날짜를 넣지 않으면 판정하지 않는다(⑧이 날짜를 강제한다).
 */
export function businessOpportunityEraBlock(fiscalYearEndDate: string | undefined, months: number): string | undefined {
  if (!fiscalYearEndDate || !/^\d{4}-\d{2}-\d{2}/.test(fiscalYearEndDate)) return undefined;
  const end = fiscalYearEndDate.slice(0, 10);
  const m = Number.isInteger(months) && months >= 1 && months <= 12 ? months : 12;
  const start = format(addMonths(addDays(parseISO(end), 1), -m), "yyyy-MM-dd");
  if (end >= BO_FISCAL_END_FROM && start >= BO_FISCAL_START_FROM) return undefined;
  return `개시사업연도(${start}~${end})가 2017.1.1. 전에 시작했거나 2017.3.10. 전에 끝나 계산하지 않습니다 — 이 화면은 현행 문언(법 §45의4①의 제외 법인, 영 §34의4③④ 2017.2.7. 개정, 상증칙 §10의9② 2017.3.10. 신설)만 구현합니다. 그 전 사업연도는 당시 문언으로 계산해야 하며 적용 시기는 확인이 필요합니다`;
}

function ratioAtLeast30(r: { numer: number; denom: number }): boolean {
  return r.denom > 0 && r.numer * 100 >= r.denom * 30;
}

/** 수혜법인의 이익 — 영 §34의4③ 본문(부문 영업이익) 또는 단서(상증칙 §10의9② 매출액 비율 안분) */
function resolveProfit(input: BusinessOpportunityInput): number {
  if (input.profitMode === "division") return input.divisionProfit ?? 0;
  const total = input.totalOperatingProfit ?? 0;
  const div = input.divisionSales ?? 0;
  const all = input.totalSales ?? 0;
  if (all <= 0) return 0;
  return safeMultiplyThenDivide(total, div, all);
}

/** 영 §34의4④ — (산출세액 − 공제·감면) × min(1, 이익 ÷ 각 사업연도 소득금액) */
function resolveCorpTaxEquivalent(profit: number, net: number, income: number): { amount: number; capped: boolean } {
  if (net <= 0 || profit <= 0) return { amount: 0, capped: false };
  if (income <= 0 || profit >= income) return { amount: net, capped: true };
  return { amount: safeMultiplyThenDivide(net, profit, income), capped: false };
}

/** 영 §34의4⑤ — 배당소득 × 증여의제이익 ÷ (배당가능이익 × 주식보유비율). BigInt로 한 번에 나눈다 */
function resolveDividendDeduction(
  dividend: number,
  value: number,
  distributable: number,
  ratio: { numer: number; denom: number },
): number {
  if (dividend <= 0 || value <= 0 || distributable <= 0 || ratio.numer <= 0 || ratio.denom <= 0) return 0;
  const num = BigInt(dividend) * BigInt(value) * BigInt(ratio.denom);
  const den = BigInt(distributable) * BigInt(ratio.numer);
  const d = Number(num / den);
  return d > value ? value : d;
}

export function calcBusinessOpportunityGift(input: BusinessOpportunityInput): DeemedGiftResult {
  const months = input.fiscalYearMonths;
  const profit = resolveProfit(input);
  const shareProfit = profit > 0 ? safeMultiplyThenDivide(profit, input.doneeRatio.numer, input.doneeRatio.denom) : 0;
  const corpTaxNet = Math.max(0, input.corpTaxComputed - input.corpTaxCredits);
  const tax = resolveCorpTaxEquivalent(profit, corpTaxNet, input.corpIncome);
  const base = shareProfit - tax.amount;
  const validMonths = Number.isInteger(months) && months >= 1 && months <= 12;
  const preDividendValue = base > 0 && validMonths ? safeMultiplyThenDivide(base, 36, months) : 0;
  const dividendDeduction = resolveDividendDeduction(
    input.dividendIncome ?? 0,
    preDividendValue,
    input.distributableProfit ?? 0,
    input.doneeRatio,
  );
  const computed = preDividendValue - dividendDeduction;

  const exclusion =
    businessOpportunityEraBlock(input.fiscalYearEndDate, months) ??
    (!ratioAtLeast30(input.groupRatio)
      ? "지배주주등의 주식보유비율이 30% 미만 — 수혜법인이 아닙니다 (법 §45의4①)"
      : !input.providerRelated
        ? "사업기회를 제공한 법인이 지배주주와 영 §2의2①3호~8호 관계에 있는 법인이 아닙니다 (영 §34의4①)"
        : input.providerIsSme
          ? "사업기회를 제공한 법인이 조특법상 중소기업 — 과세 제외 (영 §34의4⑦)"
          : input.providerOwnedByBeneficiary50
            ? "수혜법인이 사업기회를 제공한 법인의 주식을 50% 이상 보유 — 과세 제외 (영 §34의4⑧)"
            : !input.provisionMethodMet
              ? "임대차·입점·대리점·프랜차이즈계약 등의 약정으로 제공받은 사업기회가 아닙니다 (영 §34의4② · 상증칙 §10의9①)"
              : computed <= 0
                ? "증여의제이익이 없습니다 — 이익 × 주식보유비율이 법인세 상당액 이하이거나 배당소득 공제 후 0원"
                : undefined);
  const applied = !exclusion;
  const value = applied ? computed : 0;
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
    { label: "증여재산가액", amount: value, lawRef: GIFT.BUSINESS_OPPORTUNITY, note: "§45의4 사업기회 제공 — 개시사업연도 종료일 증여" },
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
      multipleMembers,
    },
  };
}
