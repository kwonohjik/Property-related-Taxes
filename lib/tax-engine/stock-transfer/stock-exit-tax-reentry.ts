/**
 * 소득세법 §118의17⑤ — 국외전출세를 납부한 뒤 재입국한 거주자가 그 주식을 실제로 양도할 때의 취득가액
 *
 * ⑤ 「제118조의15에 따라 양도소득세를 납부한 국외전출자로서 **출국일부터 5년 후에 국내에 다시 입국한 거주자**가 해당 국외전출자
 * 주식등을 실제로 양도하는 경우로서 **실제 양도가액이 제118조의10제1항에 따른 … 양도가액과 같거나 높은 경우**에는 제97조제1항에도
 * 불구하고 제118조의10제1항에 따른 … 양도가액을 취득가액으로 한다.」 〈신설 2026.12.22〉
 * 부칙(법률 제22151호) §15 — 「이 법 시행 이후 국외전출자가 국내에 다시 입국한 경우부터」 = 2027.1.1. 이후 **입국**(양도일이 아니다).
 * — KoreanLaw MCP 실독 2027-01-01(MST 292829).
 * 「5년」은 국외유학이면 10년이다 — 같은 절의 §118의16② 「… 10년으로 한다. 이하 이 절에서 같다」. 5년 초과 10년 이내 재입국에서만 갈리므로 그때만 묻는다.
 *
 * 요건을 채우면 입력을 «실지거래가액 = 출국 당시 양도가액»으로 바꿔 같은 파이프라인에 태운다 — 단건·다종목이 같은 진입부를 쓴다.
 * 바뀌는 것은 취득가액(§97①1호)뿐이라 필요경비(양도비 등)는 입력한 실비를 그대로 뺀다. 요건 미충족이면 입력대로 계산하고 사유를 남긴다.
 *
 * 범위 — 국내 주식·기타자산 주식(회원권 제외)의 단건 취득 입력. 그 밖은 막는다(조용히 무시하지 않는다).
 */
import { addYears } from "../utc-date";
import { STOCK_EXIT_TAX } from "../legal-codes/stock";
import { STOCK_EXIT_TAX_CONSTS } from "../legal-codes/stock";
import { STOCK_EXIT_TAX_2027 } from "../legal-codes/stock-exit-tax-2027";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { isFacilityRight } from "./stock-facility-right";
import { calcTransferPriceSimple } from "./stock-transfer-exempt-result";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

/** 부칙 §15 — 이 날 이후 재입국분부터. 양도는 재입국 뒤이므로 카드도 이 날 이후 양도에서만 띄운다 */
export const EXIT_TAX_REENTRY_START = Date.UTC(2027, 0, 1);
/** 국외전출세 시행 — 2018.1.1. 이후 출국분(법률 제14389호 부칙 §9) */
const EXIT_TAX_START = Date.UTC(2018, 0, 1);

export type ExitTaxReentryFacts = NonNullable<StockTransferInput["exitTaxReentry"]>;
export type ExitTaxReentryDetail = NonNullable<StockTransferResult["exitTaxReentryDetail"]>;

/** 입력 구조가 범위 밖인 사유 — 카드 비활성 사유(⑤)와 엔진 차단이 함께 쓴다 */
export function exitTaxReentryScopeMessage(f: {
  acquisitionCause: string;
  hasLots: boolean;
  hasFamilyBusiness: boolean;
  isFacilityRight: boolean;
}): string | null {
  if (f.isFacilityRight) return "시설물 이용권(회원권)은 국외전출세 대상 주식이 아닙니다";
  if (f.hasLots) return "일자별 다건·분할 양도 입력에서는 지원하지 않습니다 — 국외전출세를 납부한 주식만 따로 단건으로 입력하세요";
  if (f.acquisitionCause === "carryover_gift")
    return "배우자·직계존비속 증여 이월과세(소득세법 §97의2①)와 함께 적용하는 방법은 확인 필요라 지원하지 않습니다";
  if (f.hasFamilyBusiness) return "가업상속공제 주식(소득세법 §97의2④)과 함께 적용하는 방법은 확인 필요라 지원하지 않습니다";
  return null;
}

const isWithinYears = (departureDate: Date, reentryDate: Date, years: number): boolean =>
  reentryDate.getTime() <= addYears(departureDate, years).getTime();

/** 유학 여부가 ⑤의 적용을 가르는 구간인가 — 2027.1.1. 이후 재입국 ∧ 출국일부터 5년 초과 10년 이내. 카드·④·⑧·엔진이 함께 쓴다 */
export function isExitTaxReentryStudyAsked(f: { departureDate?: Date; reentryDate?: Date }): boolean {
  const { departureDate, reentryDate } = f;
  if (!departureDate || !reentryDate || reentryDate.getTime() < EXIT_TAX_REENTRY_START) return false;
  return (
    !isWithinYears(departureDate, reentryDate, STOCK_EXIT_TAX_CONSTS.DEFERRAL_YEARS_DEFAULT) &&
    isWithinYears(departureDate, reentryDate, STOCK_EXIT_TAX_CONSTS.DEFERRAL_YEARS_EXTENDED)
  );
}

/** 값 판정 — ⑧ validate와 엔진이 함께 쓴다. 문제 없으면 null */
export function exitTaxReentryIssue(
  f: { departureDate?: Date; reentryDate?: Date; departurePricePerShare?: number; studyAbroad?: boolean },
  sale: { acquisitionDate?: Date; transferDate?: Date },
): { path: keyof ExitTaxReentryFacts; message: string } | null {
  const { departureDate, reentryDate } = f;
  if (!departureDate) return { path: "departureDate", message: "국외전출세를 납부한 출국일을 입력하세요" };
  if (departureDate.getTime() < EXIT_TAX_START)
    return { path: "departureDate", message: "국외전출세는 2018.1.1. 이후 출국분부터 적용됩니다 — 출국일을 확인하세요" };
  if (sale.acquisitionDate && sale.acquisitionDate.getTime() > departureDate.getTime())
    return { path: "departureDate", message: "출국일 뒤에 취득한 주식은 국외전출세를 납부한 주식이 아닙니다 — 취득일과 출국일을 확인하세요" };
  if (!reentryDate) return { path: "reentryDate", message: "다시 입국한 날을 입력하세요" };
  if (reentryDate.getTime() <= departureDate.getTime())
    return { path: "reentryDate", message: "재입국일은 출국일보다 뒤여야 합니다" };
  if (sale.transferDate && reentryDate.getTime() > sale.transferDate.getTime())
    return { path: "reentryDate", message: "재입국일이 양도일보다 뒤입니다 — 재입국해 거주자가 된 뒤 양도한 경우에만 해당합니다" };
  if (f.studyAbroad === undefined && isExitTaxReentryStudyAsked(f))
    return { path: "studyAbroad", message: "유학으로 출국했는지 선택하세요 — 유학이면 기간이 5년이 아니라 10년입니다" };
  if (!f.departurePricePerShare || f.departurePricePerShare <= 0)
    return { path: "departurePricePerShare", message: "출국 당시 1주당 양도가액(국외전출세 신고 금액)을 입력하세요" };
  return null;
}

/** ⑤ 요건 판정 — 엔진과 화면 미리보기가 함께 쓴다 */
export function judgeExitTaxReentry(
  facts: ExitTaxReentryFacts,
  shareCount: number,
  actualTransferPrice: number,
): ExitTaxReentryDetail {
  const departureTransferPrice = facts.departurePricePerShare * shareCount;
  const reason: ExitTaxReentryDetail["reason"] =
    isWithinYears(facts.departureDate, facts.reentryDate, STOCK_EXIT_TAX_CONSTS.DEFERRAL_YEARS_DEFAULT)
      ? "within_5_years"
      : facts.reentryDate.getTime() < EXIT_TAX_REENTRY_START
        ? "before_2027"
        : facts.studyAbroad === true && isExitTaxReentryStudyAsked(facts)
          ? "within_10_years_study"
          : actualTransferPrice < departureTransferPrice
            ? "price_lower"
            : undefined;
  return {
    applied: reason === undefined,
    ...(reason ? { reason } : {}),
    departurePricePerShare: facts.departurePricePerShare,
    shareCount,
    departureTransferPrice,
    actualTransferPrice,
  };
}

const LAW = STOCK_EXIT_TAX.SECTION_118_17_5_REENTRY_ACQ_PRICE;
const won = (n: number): string => `${n.toLocaleString("ko-KR")}원`;

export function exitTaxReentryMessage(d: ExitTaxReentryDetail): string {
  switch (d.reason) {
    case undefined:
      return `국외전출세를 납부한 주식이라 취득가액을 출국 당시 양도가액 ${won(d.departureTransferPrice)}으로 계산했습니다 (${LAW}).`;
    case "within_5_years":
      return `출국일부터 5년 이내에 다시 입국해 출국 당시 양도가액을 취득가액으로 하지 않았습니다 (${LAW}). 5년 이내 재입국은 납부한 국외전출세의 환급 신청 대상입니다(${STOCK_EXIT_TAX.SECTION_118_17_REENTRY} ①1호).`;
    case "within_10_years_study":
      return `유학으로 출국해 10년 이내에 다시 입국했으므로 출국 당시 양도가액을 취득가액으로 하지 않았습니다 (${LAW} · ${STOCK_EXIT_TAX_2027.DEFERRAL_TERM_118_16_2} · ${STOCK_EXIT_TAX_2027.DEFERRAL_STUDY_ABROAD_178_12_2}). 납부한 국외전출세의 환급 신청 대상입니다(${STOCK_EXIT_TAX.SECTION_118_17_REENTRY} ①1호).`;
    case "before_2027":
      return `2027.1.1. 전에 다시 입국해 출국 당시 양도가액을 취득가액으로 하지 않았습니다 (${LAW} · 법률 제22151호 부칙 제15조).`;
    case "price_lower":
      return `실제 양도가액 ${won(d.actualTransferPrice)}이 출국 당시 양도가액 ${won(d.departureTransferPrice)}보다 낮아 입력한 취득가액으로 계산했습니다 (${LAW}).`;
  }
}

/** 엔진 진입부 — 요건을 채우면 취득측을 출국 당시 양도가액으로 바꾼 입력을, 아니면 입력 그대로를 돌려준다 */
export function resolveExitTaxReentry(input: StockTransferInput): { input: StockTransferInput; detail?: ExitTaxReentryDetail } {
  const facts = input.exitTaxReentry;
  if (!facts) return { input };
  const scope = exitTaxReentryScopeMessage({
    // 이월과세 미적용안은 원인이 매매로 바뀌어 들어온다 — 해소 결과(`carryoverOutcome`)로도 본다
    acquisitionCause: input.carryoverOutcome ? "carryover_gift" : input.acquisitionCause,
    hasLots: (input.acquisitionLots?.length ?? 0) > 0 || (input.transferLots?.length ?? 0) > 0,
    hasFamilyBusiness: input.familyBusinessInheritance !== undefined,
    isFacilityRight: isFacilityRight(input),
  });
  const message = scope ?? exitTaxReentryIssue(facts, input)?.message;
  if (message) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, message, { path: "exitTaxReentry" });

  // 「실제 양도가액」 — 특수관계인 가격 조정(§96③) 전 거래대가
  const detail = judgeExitTaxReentry(facts, input.shareCount, calcTransferPriceSimple(input));
  if (!detail.applied) return { input, detail };
  return {
    detail,
    input: {
      ...input,
      acquisitionMode: "actual",
      acquisitionActualInputMode: "total",
      acquisitionTotalPrice: detail.departureTransferPrice,
      expenseMode: "actual",
      acquiredBeforeListing: false,
      // §97①1호 취득가액에 더하거나 빼던 입력 — 취득가액 자체가 바뀌므로 읽지 않는다
      splitAcquisition: undefined,
      deemedProfit453: undefined,
      deemedProfit453HeldShares: undefined,
      taxedGiftAdjustment: undefined,
      rpAcqCounterparty: undefined,
      capitalAdjustments: undefined,
    },
  };
}
