/**
 * 상장주식 매매거래정지·관리종목 선언 술어 (상증령 §52의2③ · 상증규 §16의3②).
 *
 * 상증령 §52의2③: 평가기준일 전후 2개월 이내에 거래소가 정하는 기준에 따라 매매거래가 정지되거나
 * 관리종목으로 지정된 기간의 일부 또는 전부가 포함되는 주식등은 §63①1호가목 상장주식 평가 대상에서 제외한다.
 * 상증규 §16의3②: 공시의무 위반 및 사업보고서제출의무 위반 등으로 관리종목으로 지정ㆍ고시되거나 등록신청서
 * 허위기재 등으로 일정 기간 매매거래가 정지된 경우로서 적정하게 시가를 반영하여 정상적으로 매매거래가
 * 이루어지는 경우는 제외 대상에서 뺀다(상장주식 평가 유지).
 *
 * 키움 자동조회는 「현재 상태」 플래그만 알아 과거 평가기준일의 정지·지정을 판정하지 못하므로(lib/kiwoom/market-calendar.ts)
 * 사실관계는 사용자 선언으로 받는다. ⑧(listedStockPremiumError)·⑫(listedStockItemSchema.superRefine)·주식 평가 도구가
 * 이 술어 하나를 공유한다(dual-truth 금지). 토글 OFF면 kind는 무시한다.
 *
 * 범위: 상속·증여 EstateItem 상장주식. 증여의제 상장이익(§41의3)·양도세 주식은 대상 아님.
 */

import { VALUATION } from "../legal-codes";
import type { EstateItem } from "../types/inheritance-gift.types";

type TradingRestrictionFields = Pick<
  EstateItem,
  "category" | "listedStockTradingRestriction" | "listedStockTradingRestrictionKind"
>;

export const TRADING_RESTRICTION_KIND_MISSING_MESSAGE =
  "평가기준일 전후 2개월 이내 매매거래정지·관리종목 지정 기간이 있다고 선택한 경우 해당 구분을 골라야 합니다.";

export const TRADING_RESTRICTION_BLOCK_MESSAGE =
  `${VALUATION.LISTED_STOCK_TRADING_RESTRICTION}에 따라 평가기준일 전후 2개월 이내에 거래소가 정하는 기준에 따라 매매거래가 정지되거나 ` +
  `관리종목으로 지정된 기간의 일부 또는 전부가 포함되는 주식은 ${VALUATION.LISTED_STOCK} 상장주식 평가 대상이 아닙니다 — ` +
  "이 종목은 상장주식 카드를 지우고 비상장주식으로 추가해 평가하세요.";

export const TRADING_RESTRICTION_EXCEPTION_NOTICE =
  `${VALUATION.LISTED_STOCK_TRADING_RESTRICTION_EXCEPTION} — 공시의무 위반 및 사업보고서제출의무 위반 등으로 인한 관리종목 지정 또는 ` +
  "등록신청서 허위기재 등으로 인한 매매거래정지로서 적정하게 시가를 반영하여 정상적으로 매매거래가 이루어지는 경우로 선언되어 " +
  "상장주식 평가를 적용했습니다. 정상 거래 여부는 입력값이며 별도로 확인하지 않았습니다(확인 필요).";

/** 차단·미선택 사유 — 통과면 null. field는 ⑫ issue path용 */
export function listedStockTradingRestrictionIssue(
  item: TradingRestrictionFields,
): { field: "listedStockTradingRestrictionKind"; message: string } | null {
  if (item.category !== "listed_stock" || !item.listedStockTradingRestriction) return null;
  const kind = item.listedStockTradingRestrictionKind;
  if (kind === undefined) {
    return { field: "listedStockTradingRestrictionKind", message: TRADING_RESTRICTION_KIND_MISSING_MESSAGE };
  }
  if (kind === "exchange_standard") {
    return { field: "listedStockTradingRestrictionKind", message: TRADING_RESTRICTION_BLOCK_MESSAGE };
  }
  return null;
}

/** 예외(normal_trading_exception) 적용 고지 — 해당 없으면 null */
export function listedStockTradingRestrictionNotice(item: TradingRestrictionFields): string | null {
  if (item.category !== "listed_stock" || !item.listedStockTradingRestriction) return null;
  return item.listedStockTradingRestrictionKind === "normal_trading_exception"
    ? TRADING_RESTRICTION_EXCEPTION_NOTICE
    : null;
}
