/**
 * 주식 양도소득세 — Step 1 대주주 구역 검증
 *
 * 대주주 구역은 코스피·코스닥·코넥스·비상장에서만 화면에 나온다. 다른 시장으로 바꿔도 적은 값은 남으므로
 * (되돌리면 다시 쓴다) 두 함수 모두 Step1과 같은 술어로 그 시장을 건너뛴다 — 숨은 칸이 진행을 막지 않게.
 * 배너는 첫 오류만 보이므로 `validateStep1Domestic`이 두 자리에서 따로 부른다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { isMajorShareholderMarket } from "@/lib/tax-engine/stock-transfer/listed-stock-market";
import { requiresAggregatedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { usesCombinedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { isKotcExclusionForm } from "./stock-kotc-exclusion-form";
import { isSection94_4Form } from "./stock-transfer-section94-4-form";

function parseF(s: string): number {
  const n = parseFloat(s.replace(/,/g, ""));
  return isNaN(n) ? 0 : n;
}

function parseI(s: string): number {
  const n = parseInt(s.replace(/,/g, ""), 10);
  return isNaN(n) ? 0 : n;
}

function isEmpty(s: string | undefined): boolean {
  return !s || s.trim() === "";
}

const KOTC_COMBINED_RATIO_REQUIRED_MESSAGE =
  "K-OTC 과세 제외 판정에 합산 지분율이 필요합니다 (영 §157③). 합산할 사람이 없으면 본인 값을 입력하세요";
const KOTC_COMBINED_CAP_REQUIRED_MESSAGE =
  "K-OTC 과세 제외 판정에 합산 시가총액이 필요합니다 (영 §157③). 합산할 사람이 없으면 본인 값을 입력하세요";
const AGGREGATED_RATIO_REQUIRED_MESSAGE =
  "비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 지분율(본인 포함)을 입력하세요.";
const AGGREGATED_CAP_REQUIRED_MESSAGE =
  "비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 시가총액(본인 포함)을 입력하세요.";

/** 판정 기준일 · 대주주 여부 · 대차·사모펀드 주식 · 특수 판정 사유 */
export function majorShareholderErrors(form: StockTransferFormData): StockValidationError[] {
  if (!isMajorShareholderMarket(form.marketType)) return [];
  const errors: StockValidationError[] = [];

  // 대주주 판정 기준일 — 필수 (시행령 §157①·§167의8①2호 "직전 사업연도 종료일 현재")
  // FieldCard는 이미 required로 표시하고 있었으나 검증이 없어 표시/검증이 어긋나 있었다.
  // 미입력을 통과시키면 API가 오늘 날짜로 채워 과거 양도 건에 현재 임계를 적용한다.
  if (isEmpty(form.priorYearEndDate)) {
    errors.push({
      field: "priorYearEndDate",
      message: "대주주 판정 기준일(직전 사업연도 종료일)을 입력하세요 (시행령 §157①·§167의8①2호)",
      severity: "error",
    });
  }

  // 대주주 판정 — 지분·시총 최소 1개 입력 필요
  if (form.isMajorShareholder) {
    const hasAny =
      parseF(form.selfShareRatio) > 0 ||
      parseI(form.selfMarketCap) > 0 ||
      parseF(form.combinedShareRatio) > 0 ||
      parseI(form.combinedMarketCap) > 0;
    if (!hasAny) {
      errors.push({
        field: "majorShareholder",
        message: "대주주인 경우 지분율 또는 시가총액을 1개 이상 입력하세요 (시행령 §157)",
        severity: "error",
      });
    }
  }

  // F-15·F-16 (2026-05-19) — 대차/사모펀드 자동 가산 입력 검증 (비음수 정수)
  const lentRaw = form.lentSharesCount?.trim();
  if (lentRaw && lentRaw !== "" && lentRaw !== "0") {
    const lent = parseI(form.lentSharesCount);
    if (!Number.isFinite(lent) || lent < 0) {
      errors.push({
        field: "lentSharesCount",
        message: "대차주식 수는 0 이상 정수여야 합니다 (시행령 §157 2013.2.15.~)",
        severity: "error",
      });
    }
  }
  const pefRaw = form.pefIndirectSharesCount?.trim();
  if (pefRaw && pefRaw !== "" && pefRaw !== "0") {
    const pef = parseI(form.pefIndirectSharesCount);
    if (!Number.isFinite(pef) || pef < 0) {
      errors.push({
        field: "pefIndirectSharesCount",
        message: "사모펀드 간접소유 주식 수는 0 이상 정수여야 합니다 (시행령 §157 2013.2.15.~)",
        severity: "error",
      });
    }
  }

  // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 검증
  // basis 가 default 가 아니면 override 일자 필수
  if (form.judgmentBasis && form.judgmentBasis !== "default") {
    if (!form.judgmentDateOverride || !/^\d{4}-\d{2}-\d{2}$/.test(form.judgmentDateOverride)) {
      errors.push({
        field: "judgmentDateOverride",
        message:
          "특수 판정 사유(합병/분할/신설법인)를 선택한 경우 기준일자가 필요합니다 " +
          "(합병등기일·분할등기일·설립등기일 등)",
        severity: "error",
      });
    }
  }
  // override 일자만 입력하고 basis 가 default 이면 효과 없음 — 경고
  if (form.judgmentDateOverride && (!form.judgmentBasis || form.judgmentBasis === "default")) {
    errors.push({
      field: "judgmentBasis",
      message: "판정 기준일을 직접 지정하려면 사유(합병/분할/신설법인)를 선택하세요",
      severity: "warning",
    });
  }

  return errors;
}

/** 본인·합산 지분율과 시가총액 */
export function holdingRatioErrors(form: StockTransferFormData): StockValidationError[] {
  if (!isMajorShareholderMarket(form.marketType)) return [];
  const errors: StockValidationError[] = [];

  // 지분율 입력 모드 — shares 모드 시 분자 필수 + 분자 ≤ 분모 (3중 패턴: mode || "direct")
  const selfMode = form.selfShareRatioMode || "direct";
  if (selfMode === "shares") {
    if (isEmpty(form.selfOwnedShares) || parseI(form.selfOwnedShares) < 0) {
      errors.push({
        field: "selfOwnedShares",
        message: "본인 보유 주식수를 입력하세요",
        severity: "error",
      });
    } else if (
      !isEmpty(form.totalIssuedShares) &&
      parseI(form.selfOwnedShares) > parseI(form.totalIssuedShares)
    ) {
      errors.push({
        field: "selfOwnedShares",
        message: "본인 보유 주식수가 총 발행주식수를 초과합니다",
        severity: "error",
      });
    }
  }
  if (selfMode === "direct" && parseF(form.selfShareRatio) > 100) {
    errors.push({ field: "selfShareRatio", message: "본인 지분율은 100%를 초과할 수 없습니다", severity: "error" });
  }
  const combinedMode = form.combinedShareRatioMode || "direct";
  // 합산 칸이 숨은 상태에 남은 값은 보지 않는다(④와 같은 술어)
  const transferDate = toOptionalDate(effectiveTransferDate(form));
  if (
    combinedMode === "direct" &&
    usesCombinedHolding(form.isLargestShareholderGroup, form.marketType, transferDate) &&
    parseF(form.combinedShareRatio) > 100
  ) {
    errors.push({ field: "combinedShareRatio", message: "합산 지분율은 100%를 초과할 수 없습니다", severity: "error" });
  }
  /*
    K-OTC 중소·중견 과세 제외(§94①3 나목 단서)는 영 §157③ — 최대주주가 아니어도 합산 지분율·시가총액으로 본다.
    0은 입력값이고 빈칸만 막는다(빈칸은 ④가 0으로 보내 «대주주 아님»으로 조용히 통과한다 — ST-01).
  */
  /*
    ST-03 — 비상장·2022.12.31. 이전 상장은 최대주주가 아니어도 합산해 대주주를 판정하므로 토글 없이 묻는다(0 허용).
    제4호(기타자산) 주식은 대주주 판정을 쓰지 않아 묻지 않는다.
  */
  const kotcContext = isKotcExclusionForm(form);
  const aggregationRequired =
    requiresAggregatedHolding(form.marketType, transferDate) && !isSection94_4Form(form);
  const combinedRequired = kotcContext || aggregationRequired;
  if (combinedRequired) {
    if (combinedMode === "direct" && isEmpty(form.combinedShareRatio)) {
      errors.push({
        field: "combinedShareRatio",
        message: kotcContext ? KOTC_COMBINED_RATIO_REQUIRED_MESSAGE : AGGREGATED_RATIO_REQUIRED_MESSAGE,
        severity: "error",
      });
    }
    if (isEmpty(form.combinedMarketCap)) {
      errors.push({
        field: "combinedMarketCap",
        message: kotcContext ? KOTC_COMBINED_CAP_REQUIRED_MESSAGE : AGGREGATED_CAP_REQUIRED_MESSAGE,
        severity: "error",
      });
    }
  }
  if ((form.isLargestShareholderGroup || combinedRequired) && combinedMode === "shares") {
    if (isEmpty(form.combinedOwnedShares) || parseI(form.combinedOwnedShares) < 0) {
      errors.push({
        field: "combinedOwnedShares",
        message: "본인+특수관계인 합산 보유 주식수를 입력하세요",
        severity: "error",
      });
    } else if (
      !isEmpty(form.totalIssuedShares) &&
      parseI(form.combinedOwnedShares) > parseI(form.totalIssuedShares)
    ) {
      errors.push({
        field: "combinedOwnedShares",
        message: "합산 보유 주식수가 총 발행주식수를 초과합니다",
        severity: "error",
      });
    }
  }

  return errors;
}
