/**
 * 비상장주식 V2 평가 입력 검증 — inheritance-validate.ts에서 분리 (800줄 정책).
 * Zod 스키마(unlistedStockValuationV2Schema)와 동일 규칙 유지.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isSimilarListedActive } from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import { similarListedInputError } from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { isSmeReasonWithLargeSize } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { SME_REASON_LARGE_SIZE_MESSAGE } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { premiumEraInputIssues } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { listedStockTradingRestrictionIssue } from "@/lib/tax-engine/property-valuation/listed-stock-trading-restriction";
import { migrateListedPremiumReason } from "@/lib/tax-engine/types/stock-premium-exclusion.types";
import { findLinkedInjectionConflicts } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { linkedInjectionConflictMessage } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { isOverTenPercentHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { holdingShareCountConflictMessage } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { resolveUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { resolveUnlistedMode } from "@/lib/calc/unlisted-valuation-mode";
import { unlistedV2EvaluationDateMismatch } from "@/lib/calc/unlisted-valuation-mode";
import { unlistedV2EvaluationDateMismatchMessage } from "@/lib/calc/unlisted-valuation-mode";
import { validatePayablePvRows } from "@/lib/calc/payable-pv-validate";
import { validateBookFloorRows } from "@/lib/calc/book-floor-validate";
import { validateAccountCalcRows } from "@/lib/calc/account-calc-validate";
import { validateCorpTaxReservedRows } from "@/lib/calc/corp-tax-reserved-validate";
import { validateNetAssetAdjustmentRows } from "@/lib/calc/net-asset-adjustment-validate";
import { validateNetAssetOnlyReasons } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { validateGoodwillInputs } from "@/lib/calc/goodwill-inputs-validate";
import { hasSection56PaidInRule } from "@/lib/tax-engine/property-valuation/section-56-paid-in-era";

/**
 * U-13 후속 ⑧ — 평가차액 자산 행이 «주입 대상»(상호출자·10% 초과) 보유주식에 연결되면 차단.
 * ⑫(unlisted-stock-valuation-v2.schema superRefine)와 같은 술어·문구. 첫 충돌만 돌려준다.
 * 상속 ⑧(validateUnlistedStockV2)·주식 평가 도구(buildStockValuationResult)가 부른다.
 * 활성 모드 자산(④ resolveActiveUnlistedValuation 뒤)만 본다 — 간편평가 모드에 숨은 V2는 엔진·⑫에 닿지 않아
 * 이중 가산이 없고, 화면에 그 행이 보이지 않아 «이 행을 지우세요»를 따를 수 없다.
 */
export function unlistedV2LinkedInjectionRowError(item: EstateItem): string | null {
  const active = resolveActiveUnlistedValuation(item);
  const v2 = active.category === "unlisted_stock" ? active.unlistedStockValuationV2 : undefined;
  if (!v2) return null;
  const [first] = findLinkedInjectionConflicts(v2.netAssetValueRaw?.evaluationDeltaRows, v2.otherUnlistedHoldings);
  return first ? `비상장주식 "${item.name}" — ${linkedInjectionConflictMessage(first)}` : null;
}

/**
 * U-10 ⑧ — 정식평가(V2) 사업개시일 필수. ⑫ `unlistedStockValuationV2Schema`의 z.coerce.date()와 정합.
 * 상속 ⑧(validateUnlistedStockV2)·증여 ⑧(gift-tax-form-validate)이 같은 문구로 쓴다.
 * 입력은 ④ 변환(resolveActiveUnlistedValuation) 뒤 자산 — 간편평가 모드의 숨은 V2는 이미 빠져 있다.
 */
export function unlistedV2BusinessStartDateError(item: EstateItem): string | null {
  if (item.category !== "unlisted_stock" || !item.unlistedStockValuationV2) return null;
  if (toOptionalDate(item.unlistedStockValuationV2.businessStartDate)) return null;
  return `비상장주식 "${item.name}" — 사업개시일을 입력해야 합니다.`;
}

/**
 * U-26 ⑧ — 간편평가(V1) §63③ 최대주주 할증 입력. V2 ⑧·⑫와 같은 차단 규칙(기업 규모 · §53⑧2호 매매계약일 ·
 * 「9호 + 일반기업」). ⑫ unlistedStockItemSchema superRefine과 같은 술어(기업 규모·9호)·모드 판정.
 * 활성 모드가 간편일 때만 본다 — 정식평가는 V2 안의 같은 키가 따로 검사된다.
 * 상속·증여 ⑧(validateUnlistedStockV2)·주식 평가 도구(buildStockValuationResult)가 부른다.
 * `evaluationDate`(상속개시일·증여일·평가기준일)를 넘기면 §63③ 평가기준일별 할증 연혁 입력도 본다(없으면 현행으로 보고 규모만 요구).
 */
export function unlistedSimplePremiumError(item: EstateItem, evaluationDate?: string): string | null {
  if (item.category !== "unlisted_stock" || resolveUnlistedMode(item) !== "simple") return null;
  if (!item.isMaxShareholder) return null;
  // 평가기준일별 연혁 입력(1997 전 차단 · 규모(2003.1.1.~ 필수) · 당시 없던 배제 사유 · 50% 초과) — ⑫ 루트 refine과 같은 술어
  const era = premiumEraInputIssues(item, evaluationDate, { requireSize: true })[0];
  if (era) return `비상장주식 "${item.name}" — ${era.message}`;
  if (
    migrateListedPremiumReason(item.premiumExclusionReason) === "all_sold_within_6m" &&
    !item.section53_8_2?.saleContractDate
  ) {
    return `비상장주식 "${item.name}" §53⑧2호 — 매매계약일을 입력해야 합니다.`;
  }
  if (isSmeReasonWithLargeSize(item)) {
    return `비상장주식 "${item.name}" — ${SME_REASON_LARGE_SIZE_MESSAGE}`;
  }
  return null;
}

/**
 * U-04 ⑧ — 「9호(중소·중견기업) + 일반기업」 차단. ⑫(estate-item-schema · unlisted-stock-valuation-v2.schema)와 같은 술어.
 * 상장은 자산 필드, 비상장은 V2 필드를 본다. 상속·증여 ⑧ 공용 문구.
 */
/**
 * 비상장 정식평가(V2) §63③ 평가기준일별 연혁 입력 ⑧ — 상속·증여 ⑧(validateUnlistedStockV2)·주식 평가 도구가 같이 부른다.
 * 평가기준일은 V2 evaluationDate 우선, 없으면 호출처가 준 날(상속개시일·증여일·도구 평가기준일).
 */
export function unlistedV2PremiumEraError(item: EstateItem, evaluationDate?: Date | string): string | null {
  const v2 = item.category === "unlisted_stock" ? item.unlistedStockValuationV2 : undefined;
  if (!v2?.isMaxShareholder) return null;
  const era = premiumEraInputIssues(v2, evaluationDate)[0];
  return era ? `비상장주식 "${item.name}" — ${era.message}` : null;
}

export function stockSmeReasonLargeSizeError(item: EstateItem): string | null {
  if (item.category === "listed_stock" && isSmeReasonWithLargeSize(item)) {
    return `자산 "${item.name}" — ${SME_REASON_LARGE_SIZE_MESSAGE}`;
  }
  const v2 = item.category === "unlisted_stock" ? item.unlistedStockValuationV2 : undefined;
  if (v2 && isSmeReasonWithLargeSize(v2)) {
    return `비상장주식 "${item.name}" — ${SME_REASON_LARGE_SIZE_MESSAGE}`;
  }
  return null;
}

/**
 * 상장주식 §63③ 최대주주 할증 입력 ⑧ — 평가기준일별 연혁(1997 전 차단 · 규모(2003.1.1.~ 필수) · 당시 없던 배제 사유 · 50% 초과)·
 * 「9호 + 일반기업」·§53⑧2호 매매계약일. ⑫ 루트 refine(`refineStockPremiumEra`)과 같은 술어다.
 * 상속·증여 ⑧(validateListedStockBesshi)·주식 평가 도구(buildStockValuationResult)가 부른다 —
 * 평가 도구는 이 검사가 없어 규모 미입력 최대주주가 조용히 0% 할증으로 평가됐다.
 */
export function listedStockPremiumError(item: EstateItem, evaluationDate?: string): string | null {
  if (item.category !== "listed_stock") return null;
  // 상증령 §52의2③ 매매거래정지·관리종목 선언 — ⑫ listedStockItemSchema와 같은 술어(최우선: 상장 평가 대상 여부가 먼저다)
  const restriction = listedStockTradingRestrictionIssue(item);
  if (restriction) return `자산 "${item.name}" — ${restriction.message}`;
  const era = premiumEraInputIssues(item, evaluationDate, { requireSize: true })[0];
  if (era) {
    return era.field === "companySize"
      ? `자산 "${item.name}" §63③ — 기업 규모 (중소·중견·대기업) 입력 필요`
      : `자산 "${item.name}" — ${era.message}`;
  }
  // U-04 — 「9호 + 대기업」 차단 (⑫ estate-item-schema와 같은 술어)
  const smeErr = stockSmeReasonLargeSizeError(item);
  if (smeErr) return smeErr;

  // §53⑧2호 전부매각 — 선택 시 매매계약일 필수 (게이트 missing_input 차단).
  // isMaxShareholder 가드: 엔진(resolveListedPremiumRate)이 최대주주 아니면 2호를 읽지 않음 — 정합.
  // allSharesSold·meetsArticle49_1_1 미체크는 차단 아님(요건 불충족=할증 적용).
  if (
    item.isMaxShareholder &&
    item.premiumExclusionReason === "all_sold_within_6m" &&
    !item.section53_8_2?.saleContractDate
  ) {
    return `자산 "${item.name}" §53⑧2호 — 매매계약일 입력 필요`;
  }
  return null;
}

/**
 * 비상장주식 V2 평가 입력 검증
 *
 * Zod 스키마(`unlistedStockValuationV2Schema`)와 동일 fallback·규칙 유지 (정합성 강제).
 * UI 통과 ↔ validate 차단 모순 금지.
 *
 * 검증 항목:
 *   1) V2·legacy 둘 중 하나 필수 (Zod superRefine와 동일)
 *   1-1) U-06 — ⑫ 필수값 짝: 간편 V1 주식수(자본환원율은 U-51로 검사 제거) / V2 법인명·평가기준일(fallback 뒤)·보유·발행주식수·액면가·
 *        사업연도 라벨·개시일 ≤ 종료일·기업공개 준비 공모가
 *   2) 사업연도 종료일 3개 각각 유효 Date 필수 (순서 비교 전 존재 확인)
 *   3) 사업연도 종료일 순서 (1년전 > 2년전 > 3년전)
 *   4) 소유주식수 ≤ 발행주식총수
 *   5) 사업개시일 필수 (Zod z.coerce.date()와 동일) — 평가기준일 < 사업개시일(사업개시 전의 법인)은
 *      상증령 §54④2호로 평가하므로 막지 않는다 (U-10)
 *   6) 자본금 변동: 변동일 유효 Date 필수 / 주식수 > 0 필수 / 변동일 ≤ 평가기준일
 *   7) 유상증자(paid_in) — 1주당 납입금액 > 0 필수 (§56⑤)
 *   8) 유상감자(capital_reduction) — 1주당 지급금액 > 0 필수 (§56⑤ 준용)
 *   9) 무상증자(free_issue)·무상감자(free_reduction) — 주식수·변동일 필수, pricePerShare 검증 제외
 *
 * @param ctx.evaluationDateFallback — 상속개시일/증여일 (YYYY-MM-DD).
 *   evaluationDate 미입력 시 이 값으로 대체해 비교.
 *   UI display fallback과 동일 fallback 인식 — CLAUDE.md ⑧ 정책.
 * @param ctx.requireEvaluationDateMatch — U-25: 상속·증여 마법사에서만 true. 입력된 평가기준일이
 *   evaluationDateFallback(상속개시일·증여일)과 다르면 막는다(상증법 §60①). 평가 도구(/tools/stock-valuation)는
 *   상속개시일·증여일이 없어 넘기지 않는다. ⑫는 이 검사를 하지 않는다(⑧이 더 엄격 — 막다른 길 없음).
 */
export function validateUnlistedStockV2(
  item: EstateItem,
  ctx?: { evaluationDateFallback?: string; requireEvaluationDateMatch?: boolean },
): string | null {
  if (item.category !== "unlisted_stock") return null;

  // V1·V2 둘 중 하나 필수
  if (!item.unlistedStockData && !item.unlistedStockValuationV2) {
    return `비상장주식 "${item.name}" — 종전 입력 또는 V2 입력 중 하나는 필수입니다.`;
  }

  // U-06 — 간편평가(V1) 주식수: ⑫ unlistedStockDataSchema int().positive()와 짝. 새 카드 기본값이 0주다.
  //   활성 모드가 간편일 때만 본다 — 정식평가 화면엔 V1 칸이 없고 ④가 formal 명시 항목의 V1을 뺀다(U-01).
  const v1 = item.unlistedStockData;
  if (v1 && resolveUnlistedMode(item) === "simple") {
    if (!(v1.totalShares > 0)) {
      return `비상장주식 "${item.name}" — 총 발행주식 수를 1주 이상 입력해야 합니다.`;
    }
    if (!(v1.ownedShares > 0)) {
      return `비상장주식 "${item.name}" — 피상속인·수증자 보유 주식 수를 1주 이상 입력해야 합니다.`;
    }
    // 자본환원율은 검사하지 않는다 — 상증칙 §17 법정 10% 고정이라 화면 칸이 없고 엔진도 저장값을 읽지 않는다(U-51).
  }
  // U-26 — 간편평가 §63③ 최대주주 할증 입력 (⑫ unlistedStockItemSchema와 같은 술어·모드 판정)
  const premiumErr = unlistedSimplePremiumError(item, ctx?.evaluationDateFallback);
  if (premiumErr) return premiumErr;

  // V2 입력이 없으면 추가 검증 없음
  const v2 = item.unlistedStockValuationV2;
  if (!v2) return null;

  // evaluationDate fallback — 미입력 시 ctx.evaluationDateFallback(상속개시일/증여일) 사용
  // U-06: 화면·④(injectUnlistedV2EvaluationDate)와 같은 단일 헬퍼 — ④가 이 날을 실어 ⑫ 필수값을 채운다.
  const effectiveEvaluationDate = resolveUnlistedV2EvaluationDate(
    v2.evaluationDate,
    ctx?.evaluationDateFallback,
  );

  // U-06 — ⑫ 필수값(min(1)·positive·z.coerce.date())과 짝. 화면은 이 칸들에 fallback을 보여 주지 않는다(자동 채움 없음).
  if (!v2.corpName) {
    return `비상장주식 "${item.name}" — 법인명을 입력해야 합니다.`;
  }
  if (!effectiveEvaluationDate) {
    return `비상장주식 "${item.name}" — 평가기준일을 입력해야 합니다.`;
  }
  // U-25 — 남은 평가기준일 ≠ 상속개시일·증여일 차단(화면 CorporateInfoSection 안내와 같은 술어·문구). 저장값은 지우지 않는다.
  if (ctx?.requireEvaluationDateMatch) {
    const mismatch = unlistedV2EvaluationDateMismatch(v2.evaluationDate, ctx.evaluationDateFallback);
    if (mismatch) return `비상장주식 "${item.name}" — ${unlistedV2EvaluationDateMismatchMessage(mismatch)}`;
  }
  if (!(v2.ownedShares > 0)) {
    return `비상장주식 "${item.name}" — 보유 주식수를 1주 이상 입력해야 합니다.`;
  }
  if (!(v2.faceValuePerShare > 0)) {
    return `비상장주식 "${item.name}" — 1주당 액면가액을 입력해야 합니다.`;
  }
  if (!(v2.totalShares > 0)) {
    return `비상장주식 "${item.name}" — 발행주식총수를 1주 이상 입력해야 합니다.`;
  }

  // ① 사업연도 종료일 3개 각각 유효 Date 필수 (순서 비교 전 존재 확인)
  // toOptionalDate: instanceof Date 대신 사용 — sessionStorage 복원 후 string ISO도 안전 처리 (H-5 2차 방어)
  const YEAR_LABEL = ["1년전", "2년전", "3년전"];
  const resolvedFiscalEndDates: Date[] = [];
  for (let i = 0; i < 3; i++) {
    // U-06 — 사업연도 라벨 칸(편집 가능)을 비우면 ⑫ fiscalYearLabel min(1)이 막는다
    if (!v2.fiscalYears[i]?.fiscalYearLabel) {
      return `비상장주식 "${item.name}" — ${YEAR_LABEL[i]} 사업연도 라벨을 입력해야 합니다.`;
    }
    const endDate = toOptionalDate(v2.fiscalYears[i]?.fiscalYearEndDate);
    if (!endDate) {
      return `비상장주식 "${item.name}" — ${YEAR_LABEL[i]} 사업연도 종료일을 입력해야 합니다. (§56⑤·환산주식수 계산에 필요)`;
    }
    // U-06 — ⑫ fiscalYearAdjustmentSchema superRefine(개시일 > 종료일)과 짝
    const startDate = toOptionalDate(v2.fiscalYears[i]?.fiscalYearStartDate);
    if (startDate && startDate > endDate) {
      return `비상장주식 "${item.name}" — ${YEAR_LABEL[i]} 사업연도 개시일은 종료일 이전이어야 합니다.`;
    }
    resolvedFiscalEndDates.push(endDate);
  }

  // ② 사업연도 종료일 순서 (resolvedFiscalEndDates 사용 — Date 객체 보장)
  if (resolvedFiscalEndDates[0] <= resolvedFiscalEndDates[1]) {
    return `비상장주식 "${item.name}" — 2년전 사업연도 종료일은 1년전보다 이전이어야 합니다.`;
  }
  if (resolvedFiscalEndDates[1] <= resolvedFiscalEndDates[2]) {
    return `비상장주식 "${item.name}" — 3년전 사업연도 종료일은 2년전보다 이전이어야 합니다.`;
  }

  // ③ 소유주식수 > 발행주식총수
  if (v2.ownedShares > v2.totalShares) {
    return `비상장주식 "${item.name}" — 보유주식수(${v2.ownedShares})는 발행주식총수(${v2.totalShares})를 초과할 수 없습니다.`;
  }

  // ③-1 자기주식 — 0 < shares < 발행주식총수 (Zod superRefine과 동일 규칙)
  if (v2.treasuryStock && (!v2.treasuryStock.shares || v2.treasuryStock.shares <= 0)) {
    return `비상장주식 "${item.name}" — 자기주식 보유 시 자기주식수를 1주 이상 입력해야 합니다.`;
  }
  if (v2.treasuryStock && v2.treasuryStock.shares >= v2.totalShares) {
    return `비상장주식 "${item.name}" — 자기주식수(${v2.treasuryStock.shares})는 발행주식총수(${v2.totalShares}) 미만이어야 합니다.`;
  }

  // ④ 사업개시일 필수 — §54④2호(사업개시 전·3년 미만) 자동 판정 입력. 화면 초기값은 비어 있다(U-10 Q-1).
  //   ⑫ z.coerce.date()도 미입력을 막는다(⑧↔⑫ 정합). 「평가기준일 < 사업개시일」은 2호(사업개시 전의 법인)라 막지 않는다.
  const startDateErr = unlistedV2BusinessStartDateError(item);
  if (startDateErr) return startDateErr;

  // ⑤ 자본금 변동 — 변동일·주식수·1주당 금액 검증
  //   1주당 납입·지급금액은 §56⑤ 가산에만 쓴다 — 2011.7.25. 전 평가는 필수 아님(부칙 <제23040호> 제5조, ⑫·화면과 짝)
  const paidPriceRequired = hasSection56PaidInRule(effectiveEvaluationDate);
  for (let i = 0; i < v2.capitalChanges.length; i++) {
    const c = v2.capitalChanges[i];
    const typeLabel =
      c.changeType === "paid_in" ? "유상증자" :
      c.changeType === "free_issue" ? "무상증자" :
      c.changeType === "free_reduction" ? "무상감자" : "유상감자";

    // 변동일 미입력/invalid 차단
    // toOptionalDate: string ISO → Date 정규화 (H-5 2차 방어 — instanceof Date 대체)
    const resolvedChangeDate = toOptionalDate(c.changeDate);
    if (!resolvedChangeDate) {
      return `비상장주식 "${item.name}" — ${typeLabel}(${i + 1}번째) 변동일을 입력해야 합니다.`;
    }

    // 주식수 필수 (무상증자 포함)
    if (!c.sharesIssued || c.sharesIssued <= 0) {
      return `비상장주식 "${item.name}" — ${typeLabel}(${i + 1}번째) 주식수를 1 이상 입력해야 합니다.`;
    }

    // 변동일 > 평가기준일 차단 (effectiveEvaluationDate 사용)
    if (effectiveEvaluationDate && resolvedChangeDate > effectiveEvaluationDate) {
      return `비상장주식 "${item.name}" — 자본금 변동일(${i + 1}번째)은 평가기준일 이전이어야 합니다.`;
    }

    // 유상증자 — 1주당 납입금액 필수 (§56⑤)
    if (paidPriceRequired && c.changeType === "paid_in" && (!c.pricePerShare || c.pricePerShare <= 0)) {
      return `비상장주식 "${item.name}" — 유상증자(${i + 1}번째)는 1주당 납입금액을 입력해야 합니다. (§56⑤)`;
    }
    // 유상감자 — 1주당 지급금액 필수 (§56⑤ 준용)
    if (paidPriceRequired && c.changeType === "capital_reduction" && (!c.pricePerShare || c.pricePerShare <= 0)) {
      return `비상장주식 "${item.name}" — 유상감자(${i + 1}번째)는 1주당 지급금액을 입력해야 합니다. (§56⑤)`;
    }
  }

  // §53⑧2호 전부매각 — 최대주주 + 2호 선택 시 매매계약일·평가기준일 필수 (게이트 missing_input 차단).
  // isMaxShareholder 가드: 엔진(calcMaxShareholderPremium)이 최대주주 아니면 2호 미독.
  // allSharesSold·meetsArticle49_1_1 미체크는 차단 아님(요건 불충족=할증 적용).
  if (v2.isMaxShareholder && v2.premiumExclusionReason === "all_sold_within_6m") {
    if (!v2.section53_8_2?.saleContractDate) {
      return `비상장주식 "${item.name}" §53⑧2호 — 매매계약일을 입력해야 합니다.`;
    }
    if (!effectiveEvaluationDate) {
      return `비상장주식 "${item.name}" §53⑧2호 — 평가기준일이 필요합니다(전부매각 기간 판정).`;
    }
  }

  // §63③ 평가기준일별 연혁 입력 — 1997 전 차단 · 당시 없던 배제 사유 · 50% 초과 (⑫ V2 스키마와 같은 술어)
  const eraErr = unlistedV2PremiumEraError(item, effectiveEvaluationDate);
  if (eraErr) return eraErr;

  // U-04 — 9호는 규모·날짜로만 판정(엔진) → 「9호 + 일반기업」은 ⑫와 같은 술어로 차단
  const smeErr = stockSmeReasonLargeSizeError(item);
  if (smeErr) return smeErr;

  // PR-E (UI 통합 v3): §22② 자동 모드 시 보유·발행 주식 수 필수 (사실상 기존 ownedShares/totalShares 검증)
  // 별도 추가 검증 없음 — ownedShares>0 / totalShares>0 보장은 Zod에서 처리.

  // 합병 후 3년 미경과 순손익 합산 (상증통 63-56…12 제2호): mergerContext 입력 시 필수 필드 검증
  // 자동 안분 fallback 금지 — 미입력은 명확한 오류로 차단 (CLAUDE.md 정책)
  const mc = v2.mergerContext;
  if (mc) {
    const mergerRegDate = toOptionalDate(mc.mergerRegistrationDate);
    if (!mergerRegDate) {
      return `비상장주식 "${item.name}" — 합병등기일을 입력해야 합니다. (상증통 63-56…12)`;
    }
    if (effectiveEvaluationDate && mergerRegDate >= effectiveEvaluationDate) {
      return `비상장주식 "${item.name}" — 합병등기일은 평가기준일 이전이어야 합니다. (상증통 63-56…12)`;
    }
    if (!mc.postMergerShares || mc.postMergerShares <= 0) {
      return `비상장주식 "${item.name}" — 합병후 발행주식총수를 1주 이상 입력해야 합니다. (상증통 63-56…12)`;
    }
    for (let i = 0; i < 3; i++) {
      const yr = mc.acquirer[i];
      const startDate = toOptionalDate(yr.startDate);
      const endDate = toOptionalDate(yr.endDate);
      const label = ["전1년", "전2년", "전3년"][i];
      if (!startDate) {
        return `비상장주식 "${item.name}" — 합병법인 ${label} 사업연도 개시일을 입력해야 합니다.`;
      }
      if (!endDate) {
        return `비상장주식 "${item.name}" — 합병법인 ${label} 사업연도 종료일을 입력해야 합니다.`;
      }
      if (startDate > endDate) {
        return `비상장주식 "${item.name}" — 합병법인 ${label} 사업연도 개시일은 종료일 이전이어야 합니다.`;
      }
      if (!yr.shares || yr.shares <= 0) {
        return `비상장주식 "${item.name}" — 합병법인 ${label} 발행주식수를 1주 이상 입력해야 합니다.`;
      }
    }
    for (let i = 0; i < mc.targetFiscalYears.length; i++) {
      const yr = mc.targetFiscalYears[i];
      const startDate = toOptionalDate(yr.startDate);
      const endDate = toOptionalDate(yr.endDate);
      if (!startDate) {
        return `비상장주식 "${item.name}" — 피합병법인 #${i + 1} 사업연도 개시일을 입력해야 합니다.`;
      }
      if (!endDate) {
        return `비상장주식 "${item.name}" — 피합병법인 #${i + 1} 사업연도 종료일을 입력해야 합니다.`;
      }
      if (startDate > endDate) {
        return `비상장주식 "${item.name}" — 피합병법인 #${i + 1} 사업연도 개시일은 종료일 이전이어야 합니다.`;
      }
    }
  }

  // PR-N (UI 통합 v3): 평가차액 행 단위 입력 시 각 행 accountName 필수 (silent omission 차단)
  const deltaRows = v2.netAssetValueRaw.evaluationDeltaRows;
  if (deltaRows && deltaRows.length > 0) {
    for (let i = 0; i < deltaRows.length; i++) {
      const row = deltaRows[i];
      if (!row.accountName || !row.accountName.trim()) {
        return `비상장주식 "${item.name}" — 평가차액 ${row.category === "asset" ? "자산" : "부채"} ${i + 1}번째 행의 계정과목이 비어 있습니다.`;
      }
    }
    // 행 수 max 제한 (Zod와 정합)
    const assetCount = deltaRows.filter((r) => r.category === "asset").length;
    const liabilityCount = deltaRows.filter((r) => r.category === "liability").length;
    if (assetCount > 50) {
      return `비상장주식 "${item.name}" — 자산 평가차액 행은 50개를 초과할 수 없습니다.`;
    }
    if (liabilityCount > 30) {
      return `비상장주식 "${item.name}" — 부채 평가차액 행은 30개를 초과할 수 없습니다.`;
    }
    // 계정과목별 평가액 계산 — ⑫ superRefine과 같은 leaf·문구
    const calcErr = validateAccountCalcRows(deltaRows, effectiveEvaluationDate?.toISOString().slice(0, 10), item.name);
    if (calcErr) return calcErr;
    // G-4 — 부채 행 현가할인(상증령 §58②, 2010.2.18.~) — ⑫ superRefine과 같은 leaf·문구. 평가기준일은 V2 입력 → 상속개시일·증여일
    const payableErr = validatePayablePvRows(
      deltaRows,
      effectiveEvaluationDate?.toISOString().slice(0, 10),
      item.name,
    );
    if (payableErr) return payableErr;
    // PR-0b — 자산 행 평가 방법(D-10)·§55① 후단 장부가액 하한(2004.1.1.~) — ⑫ superRefine과 같은 leaf·문구
    const bookFloorErr = validateBookFloorRows(
      deltaRows,
      effectiveEvaluationDate?.toISOString().slice(0, 10),
      item.name,
    );
    if (bookFloorErr) return bookFloorErr;
  }
  // PR-0c — ③ 유보금액 행(과목·정수·처리 ㉠/㉡/㉢/포함 미선택·행 수) — ⑫ superRefine과 같은 leaf·문구
  const reservedErr = validateCorpTaxReservedRows(v2.netAssetValueRaw.corpTaxReservedRows, item.name);
  if (reservedErr) return reservedErr;
  // ⑤~⑰ 칸별 행 — ⑫ superRefine·평가 도구와 같은 leaf·문구
  const adjustmentErr = validateNetAssetAdjustmentRows(v2.netAssetValueRaw.adjustmentRows, item.name);
  if (adjustmentErr) return adjustmentErr;
  // §54④ 사유 미선택 — ⑫ superRefine·평가 도구와 같은 leaf·문구
  const reasonsErr = validateNetAssetOnlyReasons(v2, effectiveEvaluationDate, item.name);
  if (reasonsErr) return reasonsErr;
  // PR-0d — 영업권 보완 입력(「아」·§55③2호 단서 2020.2.11. 전 차단·개인사업 기간 금액) — ⑫ superRefine과 같은 leaf·문구
  const goodwillErr = validateGoodwillInputs(v2, effectiveEvaluationDate, item.name);
  if (goodwillErr) return goodwillErr;

  /**
   * 🔴 IG-057: 평가심의위 신청(§54⑥) 토글은 ON 시 `taxpayerPerShareValuation: 0`을 주입하고
   * 화면은 필수 표시 없이 선택 입력처럼 보인다. 그런데 ⑫ Zod는 `z.number().positive()`로
   * 필수·양수를 강제한다 ⇒ UI·⑧은 통과시키고 **서버만 400**을 내어, 자산 1건의 참고용
   * 옵션을 켰다는 이유로 상속세 계산 전체가 실패했다(오류도 Zod path로만 나온다).
   * 같은 스키마의 `method === "other" → methodNotes 필수` superRefine도 ⑧에 짝이 없었다.
   */
  const ec = v2.evaluationCommittee;
  if (ec) {
    if (isSimilarListedActive(ec)) {
      // 유사상장법인 비교평가 계산기 ON — 신청 평가액은 계산 결과로 대체 (⑫와 같은 함수·문구)
      const err = similarListedInputError(ec.similarListed);
      if (err) return `비상장주식 "${item.name}" — ${err}`;
    } else if (!(ec.taxpayerPerShareValuation > 0)) {
      return `비상장주식 "${item.name}" — 평가심의위 신청 평가액(1주당)을 입력하세요. (상증령 §49의2⑤)`;
    }
    if (ec.method === "other" && (!ec.methodNotes || ec.methodNotes.trim() === "")) {
      return `비상장주식 "${item.name}" — 기타 평가법 선택 시 평가법 사유가 필수입니다. (상증령 §49의2⑤2호)`;
    }
  }

  // U-06 — 기업공개·상장신청 준비 중 평가 토글 ON 기본값 공모가 0 → ⑫ superRefine(공모가 > 0)과 짝 (IG-057과 같은 구조)
  if (v2.preIpoListing && !(v2.preIpoListing.publicOfferingPrice > 0)) {
    return `비상장주식 "${item.name}" — 기업공개·상장신청 준비 중 평가의 공모가격(1주당)을 입력해야 합니다.`;
  }

  // PR-Q: 다른 비상장법인 주식 보유 — 행별 필수 입력 (silent omission 차단)
  const holdings = v2.otherUnlistedHoldings;
  if (holdings && holdings.length > 0) {
    for (let i = 0; i < holdings.length; i++) {
      const h = holdings[i];
      if (!h.issuerCorpName || !h.issuerCorpName.trim()) {
        return `비상장주식 "${item.name}" — 보유 다른 비상장주식 ${i + 1}번째 발행법인명이 비어 있습니다.`;
      }
      if (!h.holdingShares || h.holdingShares <= 0 || !h.totalShares || h.totalShares <= 0) {
        return `비상장주식 "${item.name}" — 보유 다른 비상장주식 "${h.issuerCorpName}"의 보유 주식수·발행주식총수를 입력해야 합니다.`;
      }
      // 자기주식 ≥ 발행주식총수 · 보유 주식수 > 발행 − 자기 — ⑫와 같은 문구(보이는 세 칸을 가리킨다)
      const shareConflict = holdingShareCountConflictMessage(h);
      if (shareConflict) return `비상장주식 "${item.name}" — ${shareConflict}`;
      const over10 = isOverTenPercentHolding(h);
      // 10% 초과 + 상호출자: 상대 법인 재무 필수
      if (over10 && h.counterparty) {
        const cp = h.counterparty;
        if (cp.issuedShares <= 0) {
          return `비상장주식 "${item.name}" — 상호출자 상대법인 "${h.issuerCorpName}"의 발행주식총수(η)를 입력해야 합니다. (평가준칙 §60②)`;
        }
      }
      // 10% 초과 비상호: 장부가액 필수 (Max(장부,보충적) 기준선)
      if (over10 && !h.counterparty && (h.bookValue ?? 0) <= 0) {
        return `비상장주식 "${item.name}" — 10% 초과 보유 "${h.issuerCorpName}"는 장부가액을 입력해야 합니다.`;
      }
    }
  }

  // U-13 후속 — 주입 대상 보유주식에 연결된 평가차액 행(같은 주식 평가차액 이중 가산) — 발행법인명 검사 뒤
  return unlistedV2LinkedInjectionRowError(item);
}
