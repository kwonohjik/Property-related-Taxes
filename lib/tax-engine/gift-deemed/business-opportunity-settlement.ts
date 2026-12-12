/**
 * §45의4③ 정산 — 정산증여의제이익(영 §34의4⑥ 배당소득 공제 포함)과 당초 납부세액과의 세액 차액.
 *
 * 법 ③ 계산식(verbatim):
 *   [(제공받은 사업기회로 인하여 개시사업연도부터 정산사업연도까지 발생한 수혜법인의 이익 합계액) × 지배주주등의 주식보유비율]
 *   − 개시사업연도분부터 정산사업연도분까지의 법인세 납부세액 중 상당액
 * 정산사업연도 = 사업기회제공일 이후 2년이 지난 날이 속하는 사업연도. 「2년이 지난 날」은 민법 §157 초일 불산입으로
 * 센 2년의 만료일 다음 날이다(`firstDayAfterPeriod`). 주식보유비율은 개시사업연도 종료일 기준(법 ④).
 *
 * 세액(사용자 결정 2026-12-10 「세액 차액까지」):
 *   정산 증여세액 = §55①2호 과세표준(정산증여의제이익) × §56 세율 − §69② 신고세액공제
 *   추가 납부 = 정산 증여세액 − 당초 납부세액(양수일 때, 법 ③ 본문)
 *   환급 = 정산증여의제이익 < 당초 증여의제이익일 때만, (당초 납부세액 − 정산 증여세액), 당초 납부세액 한도(법 ③ 단서)
 * 동시적용연도(§45의3도 충족)가 있으면 법 ③ 계산식 금액(영 ⑥ 공제 후)과 그 사업연도 §45의3 이익(사업기회 매출분) 중 큰 금액에
 * 대한 증여세액과, §43에 따라 당초 낸 증여세액(§45의3로 낸 것 포함)과의 차액을 정산한다(기획재정부 재산세제과-882, 2019.12.27.).
 * 환급 요건(법 ③ 단서)의 비교도 그 큰 금액으로 한다.
 * 신고세액공제율은 증여시기(개시사업연도 종료일)의 율로 계산하고, 정산 신고기한(법 ⑤)의 율과 다르면 «확인 필요»를 고지한다.
 * 영 ⑥(2018.2.13. 신설)은 그 뒤 정산 신고분부터다(부칙 제28638호 §5) — 2016.1.1. 이후 개시분의 정산사업연도는 2018.1.1. 이후에
 * 끝나 정산 신고기한이 그 뒤이므로 따로 차단하지 않는다.
 */
import { addDays, parseISO, format } from "../utc-date";
import { firstDayAfterPeriod, monthEndPeriodEnd } from "../civil-period";
import { safeMultiplyThenDivide } from "../tax-utils";
import { calcInheritanceGiftTax } from "../inheritance-gift-common";
import { calcFilingCredit, resolveFilingCreditRate } from "../credits/filing-credit";
import { giftTaxBaseMinimum } from "../gift-tax-helpers";
import { boFiscalYearStart, resolveBoDividendDeduction, resolveBoYear } from "./business-opportunity-calc";
import type { BusinessOpportunityInput, BusinessOpportunitySettlementInput } from "./gift-deemed-input-phase3";
import type { BusinessOpportunitySettlementDetail } from "./types";

export const BO_SETTLEMENT_MAX_YEARS = 4;

export interface BoSettlementBlockArgs {
  fiscalYearEndDate: string | undefined;
  fiscalYearMonths: number;
  settlement: Pick<BusinessOpportunitySettlementInput, "provisionDate"> & {
    years: { fiscalYearEndDate: string; months: number }[];
  };
}

/**
 * 정산 기간 판정 — ⑧(`gift-deemed-validate-phase3.ts`)·⑫(`gift-deemed-input-required-refines.ts`)와 엔진이 같은 술어를 쓴다.
 * 날짜 형식이 갖춰지지 않으면 각 층의 필수 검사가 먼저 막는다(여기서는 그 메시지를 돌려준다).
 */
export function businessOpportunitySettlementBlock(args: BoSettlementBlockArgs): string | undefined {
  const end0 = args.fiscalYearEndDate?.slice(0, 10);
  const d = args.settlement.provisionDate?.slice(0, 10);
  const ys = args.settlement.years;
  const isDate = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!isDate(end0)) return "개시사업연도 종료일을 입력하세요";
  if (!isDate(d)) return "사업기회제공일을 입력하세요 (법 §45의4③ 정산사업연도 판정)";
  if (ys.length < 1) return "개시사업연도 다음 사업연도부터 정산사업연도까지 사업연도를 1행 이상 넣으세요";
  if (ys.length > BO_SETTLEMENT_MAX_YEARS) return `정산 사업연도는 ${BO_SETTLEMENT_MAX_YEARS}행까지 넣을 수 있습니다`;
  const start0 = boFiscalYearStart(end0!, args.fiscalYearMonths);
  if (d! < start0 || d! > end0!) return `사업기회제공일(${d})이 개시사업연도(${start0}~${end0}) 안에 있어야 합니다 — 법 §45의4① 「사업기회제공일이 속하는 사업연도」`;
  let prevEnd = end0!;
  for (let i = 0; i < ys.length; i++) {
    const e = ys[i].fiscalYearEndDate?.slice(0, 10);
    if (!isDate(e)) return `정산 사업연도 ${i + 1}행의 종료일을 입력하세요`;
    const m = ys[i].months;
    if (!Number.isInteger(m) || m < 1 || m > 12) return `정산 사업연도 ${i + 1}행의 월 수는 1~12로 입력하세요`;
    const s = boFiscalYearStart(e!, m);
    const expected = format(addDays(parseISO(prevEnd), 1), "yyyy-MM-dd");
    if (s !== expected) return `정산 사업연도 ${i + 1}행(${s}~${e})이 앞 사업연도 다음 날(${expected})부터 시작하지 않습니다 — 종료일과 월 수를 확인하세요`;
    prevEnd = e!;
  }
  const t = format(firstDayAfterPeriod(parseISO(d!), 2), "yyyy-MM-dd");
  const last = ys[ys.length - 1];
  const lastStart = boFiscalYearStart(last.fiscalYearEndDate, last.months);
  if (t < lastStart || t > last.fiscalYearEndDate.slice(0, 10))
    return `정산사업연도는 사업기회제공일 이후 2년이 지난 날(${t})이 속하는 사업연도입니다 — 마지막 행(${lastStart}~${last.fiscalYearEndDate.slice(0, 10)})이 그 사업연도가 되도록 행을 맞추세요 (법 §45의4③)`;
  return undefined;
}

/** 정산 계산 — 기간 판정을 통과한 입력만 부른다(`calcBusinessOpportunityGift`가 먼저 막는다) */
export function calcBusinessOpportunitySettlement(input: BusinessOpportunityInput, s: BusinessOpportunitySettlementInput): BusinessOpportunitySettlementDetail {
  const giftDate = input.fiscalYearEndDate!.slice(0, 10);
  const rows = [
    { ...input, fiscalYearEndDate: giftDate },
    ...s.years.map((y) => ({ ...y, fiscalYearEndDate: y.fiscalYearEndDate.slice(0, 10) })),
  ];
  const years = rows.map((r) => resolveBoYear(input.profitMode, r));
  const profitTotal = years.reduce((a, y) => a + y.profit, 0);
  const corpTaxEquivalentTotal = years.reduce((a, y) => a + y.corpTaxEquivalent, 0);
  const shareProfitTotal = profitTotal > 0 ? safeMultiplyThenDivide(profitTotal, input.doneeRatio.numer, input.doneeRatio.denom) : 0;
  const preDividendValue = Math.max(0, shareProfitTotal - corpTaxEquivalentTotal);
  const distributableTotal = rows.reduce((a, r) => a + (r.distributableProfit ?? 0), 0);
  const dividend = resolveBoDividendDeduction(s.dividendIncome ?? 0, preDividendValue, distributableTotal, input.doneeRatio);
  const dividendDeduction = dividend.amount;
  const settlementValue = preDividendValue - dividendDeduction;
  // 동시적용연도 — 법 ③ 계산식 금액(영 ⑥ 공제 후)과 §45의3 이익 중 큰 금액 기준(재산세제과-882)
  const concurrent = s.concurrent45_3Profit && s.concurrent45_3Profit > 0 ? s.concurrent45_3Profit : undefined;
  const appliedValue = Math.max(settlementValue, concurrent ?? 0);

  // 정산 증여세 — §55①2호 과세표준(공제 없음) · §55② 과세최저한 · §56 세율 · §69② 신고세액공제
  const taxOf = (v: number) => (v >= giftTaxBaseMinimum(giftDate) ? calcInheritanceGiftTax(v) : 0);
  const computedTax = taxOf(appliedValue);
  const filing = calcFilingCredit({ isFiledOnTime: s.filedOnTime, taxBeforeFilingCredit: computedTax, referenceDate: giftDate });
  const settlementTax = computedTax - filing.creditAmount;

  const settleEnd = s.years[s.years.length - 1].fiscalYearEndDate.slice(0, 10);
  const corpFilingDue = monthEndPeriodEnd(parseISO(settleEnd), s.honestFilingConfirm ? 4 : 3);
  const settlementDeadline = format(monthEndPeriodEnd(corpFilingDue, 3), "yyyy-MM-dd");
  const rateAtDeadline = resolveFilingCreditRate(settlementDeadline);

  const paid = Math.max(0, s.initialTaxPaid);
  const additionalTax = Math.max(0, settlementTax - paid);
  const refundTax = appliedValue < s.initialDeemedValue ? Math.min(paid, Math.max(0, paid - settlementTax)) : 0;

  return {
    twoYearsPassedDate: format(firstDayAfterPeriod(parseISO(s.provisionDate.slice(0, 10)), 2), "yyyy-MM-dd"),
    settlementYearEnd: settleEnd,
    years,
    profitTotal,
    shareProfitTotal,
    corpTaxEquivalentTotal,
    preDividendValue,
    dividendDeduction,
    dividendRatioCapped: dividend.capped,
    settlementValue,
    ...(concurrent !== undefined ? { concurrent45_3Profit: concurrent } : {}),
    appliedValue,
    initialDeemedValue: s.initialDeemedValue,
    initialComputedTax: taxOf(Math.max(0, s.initialDeemedValue)),
    computedTax,
    filingCredit: filing.creditAmount,
    filingCreditRate: filing.appliedRate,
    ...(s.filedOnTime && rateAtDeadline !== filing.appliedRate ? { filingCreditRateAtDeadline: rateAtDeadline } : {}),
    settlementDeadline,
    settlementTax,
    initialTaxPaid: paid,
    additionalTax,
    refundTax,
  };
}

/**
 * 당초(개시사업연도) 증여의제이익이 0원일 때 붙이는 정산 안내 — 기획재정부 재산세제과-354(2025.4.16.) 회신:
 * 「개시사업연도의 이익이 0보다 크지 않더라도 개시사업연도부터 정산사업연도까지 발생한 실제 이익(정산증여의제이익)이 0보다 큰 경우에는
 * 같은 법 같은 조 제1항 및 제3항에 따라 정산증여의제이익에 대하여 증여세를 과세하는 것」(KoreanLaw MCP 2026-12-12 원문 확인).
 * 회신은 개시사업연도 **이익**이 0 이하인 경우를 다룬다. 이익은 있으나 법인세 상당액·배당소득 공제로 당초 증여의제이익이 0원인 경우에
 * 그대로 적용되는지는 회신 문언에 없어 «확인 필요»로 구분한다(근거 없는 단정 금지).
 */
export function boZeroInitialNotice(profit: number): string {
  return profit <= 0
    ? "다만 개시사업연도 이익이 0보다 크지 않더라도 개시사업연도부터 정산사업연도까지 발생한 실제 이익으로 계산한 정산증여의제이익이 0보다 크면 정산 때 증여세가 과세됩니다(법 §45의4①③ · 기획재정부 재산세제과-354, 2025.4.16.) — 입력의 「정산 신고」로 계산하세요"
    : "다만 정산사업연도까지 실제 이익으로 계산한 정산증여의제이익이 0보다 크면 정산 때 과세될 수 있습니다(법 §45의4③). 기획재정부 재산세제과-354(2025.4.16.)는 개시사업연도 이익이 0보다 크지 않은 경우의 회신이라 이 경우에 그대로 적용되는지는 확인이 필요합니다 — 입력의 「정산 신고」로 계산해 보세요";
}
