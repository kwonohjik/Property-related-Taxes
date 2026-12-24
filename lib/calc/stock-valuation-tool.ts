/**
 * 주식 평가 독립 도구 — 결과(resultData) 빌더.
 *
 * 세금 계산 없이 주식 가치 평가만 수행하는 /tools/stock-valuation 전용.
 * 평가 산식은 엔진 단일 진실(computeStockValuation) 재사용 — 재구현 금지(dual-truth 회피).
 *
 * 이력 저장 resultData 4필드: 평가대상회사·평가기준일·주식수·평가액 (사용자 확정).
 * "평가대상회사"·"주식수"는 category별 추출 분기(상장/비상장 V2/비상장 V1)가 상이.
 *
 * Plan: docs/00-pm/stock-valuation-tool.plan.md
 */

import {
  computeStockValuationDetail,
  resolveUnlistedDisplayMode,
} from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { stockSmeReasonLargeSizeError } from "@/lib/calc/inheritance-validate-unlisted";
import { listedStockPremiumError } from "@/lib/calc/inheritance-validate-unlisted";
import { listedNewShareDividendError } from "@/lib/calc/inheritance-validate";
import { unlistedSimplePremiumError } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedV2LinkedInjectionRowError } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedV2PremiumEraError } from "@/lib/calc/inheritance-validate-unlisted";
import { resolveUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { validateBookFloorRows } from "@/lib/calc/book-floor-validate";
import { validateAccountCalcRows } from "@/lib/calc/account-calc-validate";
import { validateCorpTaxReservedRows } from "@/lib/calc/corp-tax-reserved-validate";
import { validateNetAssetAdjustmentRows } from "@/lib/calc/net-asset-adjustment-validate";
import { validateNetAssetOnlyReasons } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { validateGoodwillInputs } from "@/lib/calc/goodwill-inputs-validate";

export interface StockValuationToolItemResult {
  id: string;
  /** 평가대상회사 — 상장: companyName||name / 비상장 V2: corpName / 비상장 V1: name */
  companyName: string;
  /** 주식 수 — category별 보유주식 수 */
  shares: number;
  /** 평가액 (원, 정수) — computeStockValuation 단일 진실 */
  valuationAmount: number;
  category: "listed_stock" | "unlisted_stock";
}

export interface StockValuationToolResult {
  valuationDate: string;
  items: StockValuationToolItemResult[];
  totalValuationAmount: number;
  /**
   * 계산 전에 막은 종목 — 상속·증여 ⑧·⑫가 막는 입력 조합(U-04 「9호 + 일반기업」 · U-13 후속
   * 주입 대상 보유주식에 연결된 평가차액 행).
   * 이 종목은 items·합계에서 빠진다(조용히 다른 할증률로 평가하지 않는다).
   */
  errors: { id: string; message: string }[];
  /**
   * 평가한 종목의 엔진 고지(예: 1997~1999 상장주식 「평가기준일 전 3개월」 확인 필요).
   * 상속·증여는 결과 화면이 고지를 싣지만 이 도구는 평가액 숫자만 받아 고지가 사라졌다.
   */
  notices: { id: string; companyName: string; messages: string[] }[];
}

/** 평가대상회사명 추출 — category별 분기. */
export function extractCompanyName(item: EstateItem): string {
  if (item.category === "listed_stock") {
    return item.companyName?.trim() || item.name?.trim() || "상장법인";
  }
  // 비상장: 정식평가(V2) 우선 corpName, 그 외 name
  if (resolveUnlistedDisplayMode(item) === "formal" && item.unlistedStockValuationV2) {
    return item.unlistedStockValuationV2.corpName?.trim() || item.name?.trim() || "비상장법인";
  }
  return item.name?.trim() || "비상장법인";
}

/**
 * 오류 문구용 종목 — 평가 전용 도구는 재산명(name) 칸이 없어 ⑧ 문구가 `자산 ""`로 나왔다.
 * name이 비면 평가대상회사명으로 채운다(술어는 name을 읽지 않는다 — 문구에만 쓰인다).
 */
export function withStockLabel(item: EstateItem): EstateItem {
  return item.name?.trim() ? item : { ...item, name: extractCompanyName(item) };
}

/** 보유주식 수 추출 — category별 분기. */
export function extractShares(item: EstateItem): number {
  if (item.category === "listed_stock") {
    return item.listedStockShares ?? 0;
  }
  if (resolveUnlistedDisplayMode(item) === "formal" && item.unlistedStockValuationV2) {
    return item.unlistedStockValuationV2.ownedShares ?? 0;
  }
  return item.unlistedStockData?.ownedShares ?? 0;
}

/**
 * 평가 도구의 평가기준일은 첫 화면 한 칸뿐이다 — 정식평가(V2) 종목의 평가기준일을 그 날로 맞춘 사본.
 * 도구는 이 사본을 목록·편집 창·결과에 함께 쓴다(store write 없음 · 편집하면 맞춘 날이 그대로 저장된다).
 * 칸이 비었으면 손대지 않는다 — 그때 정식평가 종목은 `buildStockValuationResult`가 막는다.
 */
export function applyToolValuationDate(items: EstateItem[], valuationDate: string): EstateItem[] {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(valuationDate) ? toOptionalDate(valuationDate) : undefined;
  if (!date) return items;
  return items.map((it) =>
    it.category === "unlisted_stock" && it.unlistedStockValuationV2 && toOptionalDate(it.unlistedStockValuationV2.evaluationDate)?.getTime() !== date.getTime()
      ? { ...it, unlistedStockValuationV2: { ...it.unlistedStockValuationV2, evaluationDate: date } }
      : it,
  );
}

/**
 * 주식 목록 → 평가 결과 빌더.
 * 평가액 0(미입력·계산불가) 종목은 결과에서 제외(요약·합계 정합).
 */
export function buildStockValuationResult(
  stockItems: EstateItem[],
  valuationDate: string,
): StockValuationToolResult {
  const items: StockValuationToolItemResult[] = [];
  const errors: StockValuationToolResult["errors"] = [];
  const notices: StockValuationToolResult["notices"] = [];
  let total = 0;
  for (const rawItem of stockItems) {
    if (rawItem.category !== "listed_stock" && rawItem.category !== "unlisted_stock") continue;
    const item = withStockLabel(rawItem);
    // 비상장은 정식평가(V2)로 평가될 때만 V2 칸을 읽는다 — computeStockValuation과 같은 모드 판정
    // 간편평가는 item 수준 §63③ 할증 입력을 본다(U-26 — 상속·증여 ⑧과 같은 술어)
    const premiumDate = valuationDate || undefined;
    const blocked =
      // 정식평가는 첫 화면 평가기준일로 평가한다(종목마다 묻지 않는다 — applyToolValuationDate) · 칸이 비면 숨은 날짜로 계산하지 않는다
      item.category === "unlisted_stock" && resolveUnlistedDisplayMode(item) === "formal" && !/^\d{4}-\d{2}-\d{2}$/.test(valuationDate)
        ? `「${item.name}」: 평가기준일을 입력하세요.`
        : item.category === "listed_stock"
        ? // 신주(§63②3호)의 배당차액 입력이 모자라면 금액 0으로 조용히 빠지지 않고 오류로 보인다(⑧과 같은 술어)
          (listedStockPremiumError(item, premiumDate) ?? listedNewShareDividendError(item))
        : resolveUnlistedDisplayMode(item) === "formal"
          ? (unlistedV2PremiumEraError(
              item,
              resolveUnlistedV2EvaluationDate(item.unlistedStockValuationV2?.evaluationDate, premiumDate),
            ) ??
            stockSmeReasonLargeSizeError(item) ??
            unlistedV2LinkedInjectionRowError(item) ??
            // 계정과목별 평가액 계산 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateAccountCalcRows(
              item.unlistedStockValuationV2?.netAssetValueRaw?.evaluationDeltaRows,
              resolveUnlistedV2EvaluationDate(item.unlistedStockValuationV2?.evaluationDate, premiumDate)
                ?.toISOString()
                .slice(0, 10),
              item.name,
            ) ??
            // PR-0b — 평가 방법(D-10)·§55① 장부가액 하한 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateBookFloorRows(
              item.unlistedStockValuationV2?.netAssetValueRaw?.evaluationDeltaRows,
              resolveUnlistedV2EvaluationDate(item.unlistedStockValuationV2?.evaluationDate, premiumDate)
                ?.toISOString()
                .slice(0, 10),
              item.name,
            ) ??
            // PR-0c — ③ 유보금액 행 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateCorpTaxReservedRows(item.unlistedStockValuationV2?.netAssetValueRaw?.corpTaxReservedRows, item.name) ??
            // ⑤~⑰ 칸별 행 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateNetAssetAdjustmentRows(item.unlistedStockValuationV2?.netAssetValueRaw?.adjustmentRows, item.name) ??
            // §54④ 사유 미선택 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateNetAssetOnlyReasons(
              item.unlistedStockValuationV2,
              resolveUnlistedV2EvaluationDate(item.unlistedStockValuationV2?.evaluationDate, premiumDate),
              item.name,
            ) ??
            // PR-0d — 영업권 보완 입력 (⑧ validateUnlistedStockV2와 같은 술어·문구)
            validateGoodwillInputs(
              item.unlistedStockValuationV2,
              resolveUnlistedV2EvaluationDate(item.unlistedStockValuationV2?.evaluationDate, premiumDate),
              item.name,
            ))
          : unlistedSimplePremiumError(item, premiumDate);
    if (blocked) {
      errors.push({ id: item.id, message: blocked });
      continue;
    }
    const { amount: valuationAmount, notices: messages } = computeStockValuationDetail(
      rawItem,
      valuationDate || undefined,
    );
    if (valuationAmount <= 0) continue;
    const companyName = extractCompanyName(rawItem);
    if (messages.length > 0) notices.push({ id: item.id, companyName, messages });
    items.push({
      id: item.id,
      companyName,
      shares: extractShares(rawItem),
      valuationAmount,
      category: rawItem.category,
    });
    total += valuationAmount;
  }
  return { valuationDate, items, totalValuationAmount: total, errors, notices };
}
