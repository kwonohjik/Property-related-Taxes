/**
 * §45의3 일감몰아주기 — 외국법인·외국인투자기업 수혜법인 제외(상증령 §34의3① 본문의 지배주주 정의 괄호).
 *
 * 「지배주주란 「법인세법」 제2조제1호에 따른 내국법인[「외국인투자 촉진법」 제2조제1항제6호에 따른 외국인투자기업으로서 …
 *  외국인이 … 의결권 있는 발행주식총수 또는 출자총액의 100분의 50 이상을 소유하는 법인은 제외한다 …]의 주식등을 … 보유하고 있는 자」
 * — 조문에 「수혜법인에서 제외」라는 표현은 없고, 국세청 신고안내 「수혜법인에서 제외되는 법인」이 이를 그렇게 풀이한다(계획서 V-8).
 *
 * 사용자 **사실 선언**(`beneficiaryForeignExcluded`)만 본다 — 50%·30% 비율을 엔진이 계산하지 않고 자동 안분·fallback도 없다.
 * ON이면 계산하지 않고 «수혜법인 제외» 결과를 돌려준다(차단 아님). OFF·미전달이면 undefined → 현행 계산.
 */
import { GIFT } from "../legal-codes/inheritance-gift";
import type { DeemedGiftResult, RelatedCorpInput } from "./types";
import { rcForeignTestBandText, resolveRcForeignTestBand } from "./related-corp-era";

export function resolveRcForeignExclusion(input: RelatedCorpInput): DeemedGiftResult | undefined {
  if (!input.beneficiaryForeignExcluded) return undefined;
  const bandText = rcForeignTestBandText(resolveRcForeignTestBand(input.fiscalYearEndDate));
  return {
    type: "related_corp",
    applied: false,
    deemedGiftValue: 0,
    breakdown: [],
    exclusionReason:
      "수혜법인이 내국법인이 아니거나, 외국인이 의결권 있는 발행주식총수 또는 출자총액의 100분의 50 이상을 소유한 외국인투자기업이라고 선언했습니다 — " +
      `${GIFT.RELATED_CORP_SEC1} 본문의 지배주주 정의(내국법인…)에서 제외되어 ${GIFT.RELATED_CORP} 증여의제이익이 없습니다 ` +
      "(선언 기준 — 해당 여부는 직접 판단하세요)." +
      (bandText ? ` ${bandText}` : ""),
    legalBasis: GIFT.RELATED_CORP,
    aggregationExcluded: true,
    aggExclClass: "deemed_profit",
    recipientBreakdown: [],
    baseAfterTaxProfit: 0,
    beneficiaryExcluded: true,
    ...(input.fiscalYearEndDate ? { appliedLawDate: input.fiscalYearEndDate } : {}),
  };
}
