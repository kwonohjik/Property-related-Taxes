/**
 * 주식 양도세 대주주 자동 동기화 유틸 — F-9 (2026-05-17)
 *
 * 입력 patch 적용 후 자동 산출된 isMajorShareholder를 함께 갱신하는 wrapper 패턴.
 * F-8(MajorShareholderBlock 내부) + F-9(부모 컴포넌트 marketType 변경 시) 공용.
 *
 * 정책:
 * - 임계표 행 선택 인자는 **양도일**이다 (시행령 §157 부칙 — 「양도하는 분부터」).
 *   지분율·시총 **측정값**은 직전 사업연도 종료일 기준이고 사용자 입력이라 여기선 그대로 쓴다.
 * - useEffect → store 미러링 금지 (feedback_useeffect_store_mirror_forbidden)
 * - onChange 시점에만 동기화 발생 (렌더 사이클 무관)
 * - 자동 판정 미지원(other_asset 또는 양도일·판정기준일 미입력) 시 patch만 전달
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { getMajorShareholderThreshold } from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import { meetsMajorThreshold } from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import { usesCombinedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { computeShareRatioAugmentation } from "@/lib/tax-engine/stock-transfer/stock-classification";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { effectiveTransferDate, type EffectiveTransferDateFields } from "@/lib/calc/stock-effective-transfer-date";

/** 자동 산출 — 입력 patch가 적용된 가상 form으로 대주주 여부 재계산 */
export function computeAutoIsMajor(
  form: Pick<
    StockTransferFormData,
    | "marketType"
    | "transferDate"
    | "priorYearEndDate"
    | "selfShareRatio"
    | "selfMarketCap"
    | "isLargestShareholderGroup"
    | "combinedShareRatio"
    | "combinedMarketCap"
    // 🔴 2026-08-28(리뷰 #14 부수) — 비상장 벤처 40억 임계 축이 빠져 있어 엔진·UI 배지와
    //   **다른 인자 집합**으로 같은 술어를 불렀다([[feedback_shared_predicate_argument_parity]]).
    //   그 결과 비상장 벤처 + 시총 10억~40억 대역에서 저장값(대주주)과 화면·엔진(비대주주)이
    //   갈려, 사용자가 없앨 수 없는 상시 오탐 경고가 떴다(세액은 엔진 자동 산출이 우선이라 무영향).
    | "isVentureCompany"
    | "isKOTCTrading"
    // 🔴 2026-09-08 — 대차·사모펀드 가산 축이 빠져 있었다. 엔진은 합산 여부와 무관하게
    //   본인 지분율에 가산하는데(`stock-classification.ts` effectiveShareRatio) 화면은
    //   가산하지 않아, 입력 경로를 여는 순간 판정이 갈리고 지울 수 없는 mismatchWarning이
    //   뜬다([[feedback_shared_predicate_argument_parity]] — 벤처 40억 축과 같은 구조).
    | "lentSharesCount"
    | "pefIndirectSharesCount"
    | "totalIssuedShares"
  > &
    EffectiveTransferDateFields,
  patch: Partial<StockTransferFormData>,
): boolean | undefined {
  const merged = { ...form, ...patch };

  if (
    merged.marketType !== "kospi" &&
    merged.marketType !== "kosdaq" &&
    merged.marketType !== "konex" &&
    merged.marketType !== "unlisted"
  ) {
    return undefined;
  }

  // 임계표 **행 선택은 양도일**(부칙 축), 측정값은 직전 사업연도 종료일 기준 입력값이다.
  // 둘 다 있어야 판정이 성립한다 — 자동 fallback 금지(미입력이면 미리보기를 띄우지 않는다).
  // 분할 모드는 가장 이른 매도 lot 일자(④가 엔진에 싣는 양도일)
  const transferDate = effectiveTransferDate(merged);
  if (!merged.priorYearEndDate || !transferDate) return undefined;

  const t = getMajorShareholderThreshold(
    merged.marketType,
    new Date(transferDate),
    // 엔진(`stock-classification.ts`)·UI 배지(`MajorShareholderBlock.tsx`)와 동일 인자.
    { isVentureCompany: merged.isVentureCompany, isKOTCTrading: merged.isKOTCTrading },
  );

  // 대차·사모펀드 가산 — 엔진과 **같은 함수**를 부른다(산식 복제 금지).
  // 본인·합산 양쪽에 더해진다는 점도 엔진과 같다.
  const { ratioAugment } = computeShareRatioAugmentation({
    transferDate: new Date(transferDate),
    lentSharesCount: parseDecimal(merged.lentSharesCount),
    pefIndirectSharesCount: parseDecimal(merged.pefIndirectSharesCount),
    totalIssuedShares: parseDecimal(merged.totalIssuedShares),
  });

  const selfRatio = parseDecimal(merged.selfShareRatio) * 0.01 + ratioAugment;
  const selfCap = parseAmount(merged.selfMarketCap);
  // ST-03 — 비상장·2022.12.31. 이전 상장은 토글 없이 합산한다(엔진과 같은 술어)
  const includeCombined = usesCombinedHolding(
    merged.isLargestShareholderGroup,
    merged.marketType,
    new Date(transferDate),
  );
  const combRatio = includeCombined ? parseDecimal(merged.combinedShareRatio) * 0.01 + ratioAugment : 0;
  const combCap = includeCombined ? parseAmount(merged.combinedMarketCap) : 0;

  // 지분율·시총은 본인과 합산 중 큰 값 — 엔진과 같은 함수가 본다
  return meetsMajorThreshold(t, Math.max(selfRatio, combRatio), Math.max(selfCap, combCap));
}

/**
 * onChange wrapper — patch에 자동 산출 isMajorShareholder를 합쳐 호출.
 *
 * 사용 예:
 *   const syncedChange = withAutoSyncMajor(form, onChange);
 *   syncedChange({ marketType: "unlisted" });  // marketType + isMajorShareholder 동시 갱신
 */
export function withAutoSyncMajor(
  form: Parameters<typeof computeAutoIsMajor>[0],
  onChange: (patch: Partial<StockTransferFormData>) => void,
): (patch: Partial<StockTransferFormData>) => void {
  return (patch: Partial<StockTransferFormData>) => {
    const autoIsMajor = computeAutoIsMajor(form, patch);
    if (autoIsMajor === undefined) {
      onChange(patch);
    } else {
      onChange({ ...patch, isMajorShareholder: autoIsMajor });
    }
  };
}
