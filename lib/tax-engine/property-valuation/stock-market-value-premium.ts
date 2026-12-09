/**
 * 주식 §60② 시가(시가·감정가액·매매사례가액)에 붙는 §63③ 최대주주 할증 — 상장·간편(V1) 비상장 공용.
 *
 * 상증법 §63③은 「제1항제1호, 제2항 및 제60조제2항을 적용할 때 … 평가한 가액 또는 제60조제2항에 따라 인정되는 가액에」
 * 가산한다. 「제60조제2항」은 법률 제9269호(2009.1.1. 시행)로 들어왔고, 부칙 §3은 시행 후 최초로 상속이 개시되거나 증여받는
 * 유가증권 등을 평가하는 분부터 적용한다 — 평가기준일 2008.12.31. 이전 시가에는 가산하지 않는다(MST 84177·90469 실독 2026-12-06).
 *
 * 할증률·배제 사유·연혁은 상장주식 판정(`resolveListedPremiumRate` — item 수준 키)을 그대로 쓴다. 날짜를 모르면 현행으로 본다(U-03 선례).
 * 엔진(`resolveEstateItemValue`)·화면 합계(`computeEffectiveValuation`)·결과 고지(`evaluateStockAsPropertyResult`)가 이 함수 하나를 부른다.
 * V2 정식평가 주식은 시가 칸을 쓰지 않는다(`evaluateAllEstateItems` V2 라우팅) — 대상 밖.
 */
import { isBefore, parseISO } from "../utc-date";
import { VALUATION } from "../legal-codes";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "../types/inheritance-gift.types";
import { SECTION_53_8_2_FAIL_LABELS } from "../data/stock-premium-exclusion-labels";
import { resolveListedPremiumRate } from "./listed-stock";
import { applyPremiumPercent, maxShareholderPremiumEraNotices } from "./max-shareholder-premium-era";
import { isFormalUnlistedV2 } from "../valuation/unlisted-display-mode";
import type { PremiumPercent } from "./max-shareholder-premium-era";

/** 시가 할증 시작 평가기준일 (법률 제9269호 부칙 §3) */
export const MARKET_VALUE_PREMIUM_FROM = parseISO("2009-01-01");

export type StockMarketValueSource = "market_value" | "appraisal" | "similar_sales";

const SOURCE_LABEL: Record<StockMarketValueSource, string> = {
  market_value: "시가",
  appraisal: "감정가액",
  similar_sales: "매매사례가액",
};

export interface StockMarketValuePremium {
  /** 시가 입력값 */
  base: number;
  source: StockMarketValueSource;
  percent: PremiumPercent;
  /** 할증 후 평가액 */
  amount: number;
  notices: string[];
}

/** 주식 감정가액을 시가로 보지 않는 평가기준일 시작 (상증령 §49①2호 괄호 · 대통령령 제15971호 부칙 §2) */
export const STOCK_APPRAISAL_EXCLUDED_FROM = parseISO("1999-01-01");

export const STOCK_APPRAISAL_NOT_MARKET_MESSAGE = `주식(상장·비상장)의 감정가액은 시가로 보지 않습니다(${VALUATION.STOCK_APPRAISAL_NOT_MARKET} — 1999.1.1. 이후 상속개시·증여분, ${VALUATION.STOCK_APPRAISAL_EXCLUSION_ADDENDA}). 감정가액을 빼고 시가·매매사례가액 또는 보충적 평가로 입력하세요.`;

/**
 * ⑫ 차단 술어(SV-A5) — 아래 `stockMarketValueBase`가 시가로 집어 드는 주식 감정가액이 평가기준일에 시가로 인정되지 않는가.
 * 정식평가(V2)는 `formalV2MarketFieldConflict`가 이미 막는다(같은 칸 이중 오류 방지). 화면에는 주식 감정가액 칸이 없다 — API 전용.
 */
export function stockAppraisalNotMarketValue(item: EstateItem, valuationDate?: Date | string): boolean {
  if (item.category !== "listed_stock" && item.category !== "unlisted_stock") return false;
  if (isFormalUnlistedV2(item)) return false;
  if (!(typeof item.appraisedValue === "number" && item.appraisedValue > 0)) return false;
  const D = toOptionalDate(valuationDate);
  return !(D && isBefore(D, STOCK_APPRAISAL_EXCLUDED_FROM));
}

/** 주식 §60② 시가 — 시가 → 감정가액 → 매매사례가액 순(resolveEstateItemValue와 같은 순서). 없으면 undefined */
function stockMarketValueBase(item: EstateItem): { base: number; source: StockMarketValueSource } | undefined {
  if (typeof item.marketValue === "number" && item.marketValue > 0) return { base: item.marketValue, source: "market_value" };
  if (typeof item.appraisedValue === "number" && item.appraisedValue > 0) return { base: item.appraisedValue, source: "appraisal" };
  if (typeof item.similarSalesValue === "number" && item.similarSalesValue > 0) {
    return { base: item.similarSalesValue, source: "similar_sales" };
  }
  return undefined;
}

/** 상장·비상장 주식에 §60② 시가가 입력됐으면 할증까지 반영한 평가액. 주식이 아니거나 시가가 없으면 undefined */
export function resolveStockMarketValuePremium(
  item: EstateItem,
  valuationDate?: Date | string,
): StockMarketValuePremium | undefined {
  if (item.category !== "listed_stock" && item.category !== "unlisted_stock") return undefined;
  // 정식평가(V2)는 시가류 칸을 보지 않는다 — 엔진 V2 라우팅과 같은 값(⑫ `formalV2MarketFieldConflict`가 함께 오면 막는다)
  if (isFormalUnlistedV2(item)) return undefined;
  const mv = stockMarketValueBase(item);
  if (!mv) return undefined;
  const label = SOURCE_LABEL[mv.source];
  if (!item.isMaxShareholder) return { ...mv, percent: 0, amount: mv.base, notices: [] };

  const D = toOptionalDate(valuationDate);
  if (D && isBefore(D, MARKET_VALUE_PREMIUM_FROM)) {
    return {
      ...mv,
      percent: 0,
      amount: mv.base,
      notices: [
        `평가기준일 2008.12.31. 이전 — ${label}에는 최대주주 할증을 가산하지 않았습니다(${VALUATION.MAX_SHAREHOLDER_PREMIUM}에 「제60조제2항에 따라 인정되는 가액」이 들어온 것은 ${VALUATION.PREMIUM_MARKET_VALUE_ADDENDA} — 2009.1.1. 이후 상속개시·증여분부터).`,
      ],
    };
  }

  const r = resolveListedPremiumRate(item, D);
  const notices: string[] = [];
  if (r.section53_8_2FailReason) notices.push(SECTION_53_8_2_FAIL_LABELS[r.section53_8_2FailReason]);
  if (r.premiumPercent > 0) {
    notices.push(
      `${VALUATION.MAX_SHAREHOLDER_PREMIUM} 최대주주 등 할증 ${r.premiumPercent}% — ${label}(제60조제2항에 따라 인정되는 가액)에도 가산했습니다(${VALUATION.PREMIUM_MARKET_VALUE_ADDENDA}).`,
    );
  }
  notices.push(
    ...maxShareholderPremiumEraNotices({
      companySize: item.companySize,
      premiumRate: r.premiumRate,
      exclusionReason: r.exclusionReason,
      valuationDate: D,
      isOver50: item.isMaxShareholderOver50,
      isListed: item.category === "listed_stock",
      reasonIgnored: r.reasonIgnored,
      smeExcludedBy: r.smeExcludedBy,
    }),
  );
  return { ...mv, percent: r.premiumPercent, amount: applyPremiumPercent(mv.base, r.premiumPercent), notices };
}
