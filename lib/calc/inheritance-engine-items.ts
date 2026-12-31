/**
 * 상속세 폼의 재산 카드(부동산·금융 + 주식) → 엔진에 보내는 재산 목록 — 단일 소스.
 *
 * 폼 ④ 변환(`InheritanceTaxForm.buildInput`)과 4단계 배우자 실제 상속액 제안(`suggestSpouseActualAmount`)이 같은
 * 목록을 쓴다. 미수이자·지상권 잔존연수처럼 여기서만 채우는 값이 있어, 카드 원본으로 평가하면 제안 금액이 결과와 달라진다.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { injectSuperficiesRemainingYears, injectIntangibleRemainingYears, injectSavingsAccrualIfAuto, injectReceivableValuationDate, injectCbValuationDate, injectTrustBenefitRemainingYears, injectPeriodicRemainingYears, injectCryptoUnitPriceIfTimeseries } from "@/lib/calc/estate-item-valuation";

export function buildInheritanceEngineItems(
  items: EstateItem[],
  deathDate: string | undefined,
): EstateItem[] {
  // 비상장주식 모드 strip — simple 모드인데 V2가 잔존하는 경우 엔진 전달 전 제거 (PR-3)
  // 지상권 잔존연수 합성 — 평가기준일(상속개시일) 기준 (§61③, override 우선)
  // §63④ 예금 자동 계산 주입 — auto 모드 시 미수이자·원천징수세액 pre-inject
  const deathDateObj = deathDate ? new Date(deathDate) : undefined;
  return items
    .map(resolveActiveUnlistedValuation)
    // U-06 — V2 평가기준일 칸을 비우면 화면·⑧과 같은 fallback(단일 헬퍼)으로 채운다 — ⑫ 필수값
    .map((i) => injectUnlistedV2EvaluationDate(i, deathDate))
    .map((i) => injectSuperficiesRemainingYears(i, deathDate))
    .map((i) => injectIntangibleRemainingYears(i, deathDate))
    .map((i) => (deathDateObj ? injectSavingsAccrualIfAuto(i, deathDateObj) : i))
    .map((i) => injectReceivableValuationDate(i, deathDate))
    .map((i) => injectCbValuationDate(i, deathDate))
    .map((i) => injectTrustBenefitRemainingYears(i, deathDate))
    .map((i) => injectPeriodicRemainingYears(i, deathDate))
    .map(injectCryptoUnitPriceIfTimeseries);
}
