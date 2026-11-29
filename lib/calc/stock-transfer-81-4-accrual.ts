/**
 * 소칙 §81④1호 월할 가산 토글 — «이 토글이 효력이 있는가» 단일 소스 (U-16·U-16b)
 *
 * 토글은 양도(또는 상장)·취득 당시 평가액이 «같을 때만» 화면에 나온다(영 §165⑨ · §165⑤ 후단 준용).
 * 값이 달라지거나 갈래가 바뀌어 토글 카드가 사라져도 켜 둔 값은 store에 남는다. 그 값은 지우지 않고
 * «읽는 쪽»이 이 술어로 무시한다 — ⑤ 노출 · ⑧ 전전사업연도 필수 · ④ 전송이 같은 함수를 부른다.
 * 평가액은 화면 미리보기·엔진과 같은 정본(`calcSupplementaryPerShare` · `calcPostListingSideValue`)으로 잰다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { parseAmount } from "@/lib/calc/number-parse";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { isReversalCorpForm } from "./stock-transfer-section94-4-form";
import { isSupplementarySameStdPrice } from "@/lib/tax-engine/stock-transfer/valuation-165-4-basis";
import { isSection165_4EraUnsupported } from "@/lib/tax-engine/stock-transfer/valuation-165-4-basis";
import { netIncomeSkipBySide } from "@/lib/tax-engine/stock-transfer/unlisted-flat-adapter";
import { adaptUnlistedFlatToApiBody } from "@/lib/tax-engine/stock-transfer/unlisted-flat-adapter";
import { calcPostListingSideValue } from "@/lib/tax-engine/stock-transfer/stock-valuation-post-listing";
import { isListedStockMarket } from "@/lib/tax-engine/stock-transfer/listed-stock-market";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";
import { isBeyondSameBizYear } from "@/lib/tax-engine/stock-transfer/apply-81-4-accrual";

const isBlank = (s: string | undefined) => !s || s.trim() === "";

/** §165④ 연혁 게이트 기준일 — 미입력·형식오류·2000.4.2. 이전 양도면 undefined(판정 불가) */
function evalDateOf(form: StockTransferFormData): Date | undefined {
  const td = toOptionalDate(effectiveTransferDate(form));
  return td && !isSection165_4EraUnsupported(td) ? td : undefined;
}

/**
 * 비상장 보충평가(영 §165④) 양도·취득 기준시가가 같은가 — `EstimatedUnlistedBlock`의 §165⑨ 토글 노출 조건.
 * 취득시 장부분실(§99①4호 후단 — 취득측 액면가)이면 엔진이 §165⑨를 보지 않는다. 한쪽 평가가 미입력이면 같지 않다.
 * 취득일→양도일 보유월수가 12개월을 넘으면(법인세법 §6① 단서 — 사업연도 1년 상한) 소칙 §81④1호 «동일한 사업연도 내
 * 취득·양도»일 수 없어 토글이 적용될 수 없다 — 평가액이 같아도 false(2호 · 엔진도 같은 술어로 보정하지 않는다).
 * @param mode 화면이 실제로 쓰는 입력 방식(간이 전용 화면은 "simple" 고정)
 */
export function isUnlistedSection165_9SameStdPrice(
  form: StockTransferFormData,
  mode: string = form.unlistedValuationMode || "simple",
): boolean {
  if (form.acqFaceValueOnly === true) return false;
  const td = evalDateOf(form);
  if (!td) return false;
  if (isBeyondSameBizYear(toOptionalDate(form.acquisitionDate), td)) return false;
  const niSkip = netIncomeSkipBySide(form);
  let values: { tNi: number; tNa: number; aNi: number; aNa: number };
  if (mode === "full") {
    const r = adaptUnlistedFlatToApiBody(form, niSkip);
    values = { tNi: r.transferNi, tNa: r.transferNa, aNi: r.acqNi, aNa: r.acqNa };
  } else {
    if (isBlank(form.transferYearNetIncomePerShare) && isBlank(form.transferYearNetAssetPerShare)) return false;
    if (isBlank(form.acquisitionYearNetIncomePerShare) && isBlank(form.acquisitionYearNetAssetPerShare)) return false;
    values = {
      tNi: parseAmount(form.transferYearNetIncomePerShare),
      tNa: parseAmount(form.transferYearNetAssetPerShare),
      aNi: parseAmount(form.acquisitionYearNetIncomePerShare),
      aNa: parseAmount(form.acquisitionYearNetAssetPerShare),
    };
  }
  return isSupplementarySameStdPrice(
    { netIncomeValue: values.tNi, netAssetValue: values.tNa, netAssetOnly: niSkip.transfer },
    { netIncomeValue: values.aNi, netAssetValue: values.aNa, netAssetOnly: niSkip.acquisition },
    isReversalCorpForm(form),
    td,
  );
}

/**
 * 비상장 §165⑨ 토글(`unlistedSameBizYearToggle`)이 켜져 있고 효력이 있는가 — ⑧ 전전연도 필수 · ④ 전송.
 * 갈래는 Step 2가 양측 보충평가 블록을 그리는 곳(환산 + 비상장·기타자산 또는 양도일 거래정지)이다.
 */
export function isUnlistedSameBizYearToggleEffective(form: StockTransferFormData): boolean {
  return (
    form.unlistedSameBizYearToggle === true &&
    form.acquisitionMode === "estimated" &&
    (!isListedStockMarket(form.marketType) || form.acquisitionStdMode === "halt_transfer") &&
    isUnlistedSection165_9SameStdPrice(form)
  );
}

/**
 * 취득 후 상장(영 §165⑤) §81④ 토글 노출 조건 — `PostListingValuationCard`.
 * 결산서 모드(full·listing_only)는 평가액을 합성하므로 늘 노출한다(엔진이 상이 시 C-7 경고).
 * 간이 모드는 4칸이 입력되고 상장연도·취득연도 평가액이 같을 때만. 양도일이 없어 연혁을 못 재면 노출한다.
 * 어느 모드든 취득일→상장일 보유월수가 12개월을 넘으면 숨긴다 — §165⑤ 후단이 §165⑨를 «준용»해 소칙 §81④1호의
 * 「양도」 자리에 상장이 들어가므로 «동일한 사업연도 내 취득·상장»일 수 없다(법인세법 §6① 단서 · 엔진 같은 술어).
 */
export function isPostListingAccrualToggleVisible(form: StockTransferFormData): boolean {
  if (isBeyondSameBizYear(toOptionalDate(form.acquisitionDate), toOptionalDate(form.listingDate))) return false;
  if ((form.unlistedDetailMode || "simple") !== "simple") return true;
  const td = evalDateOf(form);
  if (!td) return true;
  const listingReason = form.listingNetAssetOnlyReason || undefined;
  const acquisitionReason = form.acquisitionNetAssetOnlyReason || undefined;
  // 「값이 양수인가」가 아니라 「4칸이 입력되었는가」 — 결손·자본잠식으로 음수가 같은 경우도 노출(anchor AT-1·AT-2)
  const entered =
    (!!form.listingYearNetIncomePerShare || !!listingReason) &&
    !!form.listingYearNetAssetPerShare &&
    (!!form.acquisitionYearNetIncomePerShare || !!acquisitionReason) &&
    !!form.acquisitionYearNetAssetPerShare;
  if (!entered) return false;
  const heavyRE = isReversalCorpForm(form);
  const side = (ni: string, na: string, reason: typeof listingReason) =>
    calcPostListingSideValue(parseAmount(ni), parseAmount(na), reason, heavyRE, td).value;
  return (
    side(form.listingYearNetIncomePerShare, form.listingYearNetAssetPerShare, listingReason) ===
    side(form.acquisitionYearNetIncomePerShare, form.acquisitionYearNetAssetPerShare, acquisitionReason)
  );
}

/** 취득 후 상장 §81④ 토글(`monthlyAccrualToggle`)이 켜져 있고 효력이 있는가 — ⑧ 전전연도 필수 · ④ 전송 */
export function isPostListingAccrualToggleEffective(form: StockTransferFormData): boolean {
  return form.monthlyAccrualToggle === true && isPostListingAccrualToggleVisible(form);
}

/**
 * §81④1호 입력(전전사업연도 평가 · 직전사업연도 월수)을 엔진에 보낼 자리인가 — ④ 전송.
 * 두 토글 중 하나라도 효력이 있을 때만 싣는다. 숨은 섹션의 잔존 월수가 ⑫ 범위 검사(1~12)에 걸려
 * 「⑧ 통과 · 서버 400」이 되지 않게 한다(증여 부담부 ④ `buildBurdenedUnlistedValuationFields`와 같은 방식).
 * 취득 후 상장 갈래 조건은 ⑧(validate-step2 — 상장 3시장 · `acquisitionStdMode === "post_listing"` 블록)과 같다.
 */
export function isMonthlyAccrual81InputEffective(form: StockTransferFormData): boolean {
  return (
    isUnlistedSameBizYearToggleEffective(form) ||
    (isListedStockMarket(form.marketType) &&
      form.acquisitionStdMode === "post_listing" &&
      isPostListingAccrualToggleEffective(form))
  );
}

/** ⑫ `priorBizYearMonths: z.number().int().min(1).max(12)`와 같은 범위 — ④가 싣는 값(`parseIntOrUndef`)으로 잰다. 공란은 엔진 12 */
export function isPriorBizYearMonthsOutOfRange(form: StockTransferFormData): boolean {
  const m = parseIntOrUndef(form.priorBizYearMonths);
  return m !== undefined && (m < 1 || m > 12);
}

export const PRIOR_BIZ_YEAR_MONTHS_RANGE_MESSAGE =
  "직전사업연도 월수는 1~12 사이 정수로 입력하세요 (소칙 §81④ 1호 월할 가산)";
