/**
 * 주식 양도소득세 ④ — 대주주 판정 몫의 요청 본문
 *
 * 대주주 구역이 화면에 없는 시장(기타자산)이면 남은 값 대신 중립값을 보낸다. `priorYearEndDate`는 스키마가
 * 요구하지만 기타자산 계산에 쓰이지 않으므로 양도일을 싣는다(회원권 `-api-facility.ts`와 같은 방식).
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { usesCombinedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { isMajorShareholderMarket } from "@/lib/tax-engine/stock-transfer/listed-stock-market";
import { parseFloatOrUndef, parseIntOrUndef, parseIntOrZero } from "./stock-transfer-tax-api-parse";

export function buildMajorShareholderBody(form: StockTransferFormData): Record<string, unknown> {
  // 시장 미선택은 본문의 `marketType` 기본값과 같이 비상장으로 본다
  if (!isMajorShareholderMarket(form.marketType || "unlisted")) {
    return {
      isMajorShareholder: false,
      selfShareRatio: 0,
      selfMarketCap: 0,
      isLargestShareholderGroup: false,
      combinedShareRatio: 0,
      combinedMarketCap: 0,
      priorYearEndDate: effectiveTransferDate(form),
      lentSharesCount: 0,
      pefIndirectSharesCount: 0,
    };
  }

  // 합산 칸이 숨은 상태면 남은 값을 보내지 않는다(⑤ 표시 조건과 같은 술어)
  const combinedUsed = usesCombinedHolding(
    form.isLargestShareholderGroup,
    form.marketType,
    toOptionalDate(effectiveTransferDate(form)),
  );
  return {
    // 폼은 % 단위 (예: "3" = 3%), 엔진은 decimal (0.03). 0.01을 곱해 정규화.
    isMajorShareholder: form.isMajorShareholder,
    selfShareRatio: (parseFloatOrUndef(form.selfShareRatio) ?? 0) * 0.01,
    selfMarketCap: parseIntOrZero(form.selfMarketCap),
    isLargestShareholderGroup: form.isLargestShareholderGroup, // 3중 패턴
    combinedShareRatio: combinedUsed ? (parseFloatOrUndef(form.combinedShareRatio) ?? 0) * 0.01 : 0,
    combinedMarketCap: combinedUsed ? parseIntOrZero(form.combinedMarketCap) : 0,
    // 미입력 시 오늘 날짜로 채우지 않는다 — 대주주 임계는 시기별로 달라(코스피 시총
    // 2020-04~ 10억 / 2024-01~ 50억) 사건과 무관한 오늘을 쓰면 판정이 조용히 뒤집힌다.
    // 미입력은 validate가 차단하고, 양도일에서 도출한 제안값이 폼에 미리 채워진다.
    priorYearEndDate: form.priorYearEndDate,
    // F-15·F-16 (2026-05-19) — 대차주식·사모펀드 간접소유 자동 가산 (시행령 §157 2013.2.15.~)
    lentSharesCount: parseIntOrUndef(form.lentSharesCount) ?? 0,
    pefIndirectSharesCount: parseIntOrUndef(form.pefIndirectSharesCount) ?? 0,
    // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override
    judgmentDateOverride: form.judgmentDateOverride || undefined,
    judgmentBasis: form.judgmentBasis === "default" ? undefined : form.judgmentBasis,
  };
}
