/**
 * 주식 양도소득세 — 해외주식(PR-4A) 전용 Validation (14지점 ⑧)
 *
 * 분리 근거: stock-transfer-tax-validate.ts 791줄 → 800줄 정책 준수를 위해 분리
 *
 * 3중 패턴 강제 (feedback_validation_sync_8th_point):
 *   API 변환(buildForeignStockApiBody)·UI fallback과 동일 default를 여기서도 적용.
 *   - fgTransferPriceMode || "per_share"
 *   - acquisitionModeFS || "actual"
 *   - foreignTaxMethod || "credit"
 *   - hasForeignTax ?? false
 *   - transferCurrencyCode || "USD"
 *   - acquisitionCurrencyCode || "USD"
 *   - foreignTaxCurrencyCode || "USD"
 *
 * 자동 안분 fallback 금지 (feedback_no_silent_apportion_fallback):
 *   환율·외화 단가 빈값은 미입력 오류로 차단. 자동 채우기 금지.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { foreignCarryoverStepErrors } from "./stock-transfer-tax-validate-foreign-carryover";
import {
  FOREIGN_STOCK_TRACK_START,
  isBeforeForeignStockTrack,
} from "@/lib/tax-engine/data/foreign-stock-track-era";
import { foreignStockFxIssues, type ForeignStockFxFacts } from "./foreign-stock-fx-limits";
import { foreignStockExpenseRateIssues } from "./foreign-stock-fx-limits";
import { FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED } from "./foreign-stock-fx-limits";
import { foreignInstallmentJudgment } from "./foreign-stock-installment-facts";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";
import { FOREIGN_STOCK_FTC_RATE_REQUIRED } from "./foreign-stock-fx-limits";
import { appendForeignCarryoverBody } from "./stock-transfer-tax-api-carryover";
import { isForeignCarryoverForm } from "./stock-foreign-carryover";
import { parseFloatOrUndef, parseIntOrUndef } from "./stock-transfer-tax-api-parse";
import { stockManualPenaltyErrors } from "./stock-manual-penalty-validate";

function isEmpty(s: string | undefined): boolean {
  return !s || s.trim() === "";
}

function parseF(s: string): number {
  const n = parseFloat(s.replace(/,/g, ""));
  return isNaN(n) ? 0 : n;
}

/** 입력 한도 이슈의 단계 배정 — 입력 위치 = 검증 위치 */
const FX_LIMIT_STEP: Record<string, 1 | 2 | 3> = {
  shareCount: 1,
  transferInstallmentReceipts: 2,
  perShareTransferPriceForeign: 2,
  totalTransferPriceForeign: 2,
  transferExchangeRate: 2,
  perShareAcquisitionPriceForeign: 2,
  acquisitionExchangeRate: 2,
  donorPerShareAcquisitionPriceForeign: 2,
  donorAcquisitionExchangeRate: 2,
  capitalExpenditureForeign: 3,
  capitalExpenditureExchangeRate: 3,
  transferCostForeign: 3,
  transferCostExchangeRate: 3,
  foreignTaxPaidForeign: 3,
  foreignTaxExchangeRate: 3,
  donorCapitalExpenditureForeign: 3,
  donorCapitalExpenditureExchangeRate: 3,
};

/**
 * 외화 환산 판정(입력 한도 `foreignStockFxIssues` · 지출일 환율 미입력 `foreignStockExpenseRateIssues`)에 넘길 사실 — 서버 ⑫와 같은 leaf.
 * 사실은 ④와 **같은 파싱·같은 3중 패턴 default**로 만든다(`parseFloatOrUndef` · `|| "per_share"` · `|| "single"`).
 * 이월과세 증여자 값은 ④의 `appendForeignCarryoverBody` 결과를 그대로 읽는다(선언한 종목만).
 * 분할 수령 행은 불완전 행을 걸러 인덱스가 밀리지 않도록 폼 행에서 **행 번호를 보존**해 읽는다.
 */
function foreignFxFacts(form: StockTransferFormData): ForeignStockFxFacts {
  const num = (s: string | undefined) => parseFloatOrUndef(s ?? "");
  const donor: Record<string, unknown> = {};
  if (isForeignCarryoverForm(form)) appendForeignCarryoverBody(donor, form);
  const donorNum = (k: string) => (typeof donor[k] === "number" ? (donor[k] as number) : undefined);
  return {
    shareCount: parseIntOrUndef(form.shareCount ?? "") ?? 1,
    transferReceiptMode: form.fsTransferReceiptMode || "single",
    transferPriceMode: form.fgTransferPriceMode || "per_share",
    perShareTransferPriceForeign: num(form.perShareTransferPriceForeign),
    totalTransferPriceForeign: num(form.totalTransferPriceForeign),
    transferExchangeRate: num(form.transferExchangeRate),
    transferInstallmentReceipts: (form.fsTransferInstallmentReceipts || []).map((r) => ({
      amountForeign: num(r.amountForeign),
      exchangeRate: num(r.exchangeRate),
    })),
    longTermInstallment:
      foreignInstallmentJudgment(form.transferDate, form.fsTransferInstallmentReceipts)?.isLongTerm === true,
    perShareAcquisitionPriceForeign: num(form.perShareAcquisitionPriceForeign),
    acquisitionExchangeRate: num(form.acquisitionExchangeRate),
    capitalExpenditureForeign: num(form.capitalExpenditureForeign) ?? 0,
    capitalExpenditureExchangeRate: num(form.capitalExpenditureExchangeRate),
    transferCostForeign: num(form.transferCostForeign) ?? 0,
    transferCostExchangeRate: num(form.transferCostExchangeRate),
    hasForeignTax: form.hasForeignTax,
    foreignTaxPaidForeign: num(form.foreignTaxPaidForeign),
    foreignTaxExchangeRate: num(form.foreignTaxExchangeRate),
    acquisitionCause: donor.acquisitionCause as string | undefined,
    donorPerShareAcquisitionPriceForeign: donorNum("donorPerShareAcquisitionPriceForeign"),
    donorAcquisitionExchangeRate: donorNum("donorAcquisitionExchangeRate"),
    donorCapitalExpenditureForeign: donorNum("donorCapitalExpenditureForeign"),
    donorCapitalExpenditureExchangeRate: donorNum("donorCapitalExpenditureExchangeRate"),
  };
}

function foreignFxLimitErrors(form: StockTransferFormData, step: 1 | 2 | 3): StockValidationError[] {
  return foreignStockFxIssues(foreignFxFacts(form))
    .filter((i) => FX_LIMIT_STEP[String(i.path[0])] === step)
    .map((i) => ({
      field:
        i.path[0] === "transferInstallmentReceipts"
          ? i.path.length === 1
            ? "fsTransferInstallmentReceipts" // 장기할부 수령액 합계
            : `fsTransferInstallmentReceipts[${i.path[1]}].${i.path[2]}`
          : String(i.path[0]),
      message: i.message,
      severity: "error" as const,
    }));
}

// ============================================================
// Step 1 — 해외주식 시장 선택 시 추가 검증
// ============================================================

/**
 * Step 1 해외주식 추가 검증 (종목명·시장 이미 공통에서 검증됨)
 * — 거주기간 필수
 */
export function validateStep1Foreign(form: StockTransferFormData): StockValidationError[] {
  if (form.marketType !== "foreign_stock") return [];
  const errors: StockValidationError[] = [];

  // 거주기간 필수 (§118의2 납세의무 요건)
  if (isEmpty(form.yearsResidentInKorea)) {
    errors.push({
      field: "yearsResidentInKorea",
      message: "국내 거주 연수를 입력하세요 (§118의2 납세의무 요건 — 만 년 단위)",
      severity: "error",
    });
  } else {
    const years = parseF(form.yearsResidentInKorea);
    if (years < 0) {
      errors.push({
        field: "yearsResidentInKorea",
        message: "거주 연수는 0 이상이어야 합니다",
        severity: "error",
      });
    }
    // 5년 미만 경고 (§118의2) — 에러는 아님, 엔진이 not_liable 처리
    if (years >= 0 && years < 5) {
      errors.push({
        field: "yearsResidentInKorea",
        message: "국내 거주 기간이 5년 미만입니다. §118의2에 따라 납세의무가 없어 세액은 0으로 산출됩니다.",
        severity: "warning",
      });
    }
  }

  // 취득일·양도일 (해외주식도 필수)
  if (isEmpty(form.acquisitionDate)) {
    errors.push({ field: "acquisitionDate", message: "취득일을 입력하세요", severity: "error" });
  }
  if (isEmpty(form.transferDate)) {
    errors.push({ field: "transferDate", message: "양도일을 입력하세요", severity: "error" });
  } else if (isBeforeForeignStockTrack(form.transferDate)) {
    // 🔑 §94①3호다목 트랙 개시일(양도일 2020-01-01) 이전은 **지원하지 않는다**.
    //    구 §118의2 3호 트랙(구 §118의5 2호 세율·구 §118의7 2호 별도 기본공제)이라
    //    현행 20% 단일세율로 계산하면 조용히 틀린다.
    //    ⚠️ 서버(⑫ foreignStockInputSchema)에도 **같은 상수로** 동일 규칙이 걸려 있다 —
    //       여기만 막으면 API 직접 호출로 뚫린다.
    errors.push({
      field: "transferDate",
      message:
        `${FOREIGN_STOCK_TRACK_START} 이전 양도는 지원하지 않습니다. ` +
        "국외주식이 §94①3호다목으로 옮겨진 것은 법률 제16834호(2019.12.31.) 부칙에 따라 " +
        "2020년 1월 1일 이후 양도분부터이며, 그 이전은 구 §118의2 트랙이라 계산 방식이 다릅니다.",
      severity: "error",
    });
  }

  // 주식 수 필수
  if (isEmpty(form.shareCount)) {
    errors.push({ field: "shareCount", message: "양도 주식 수를 입력하세요", severity: "error" });
  } else {
    const cnt = parseInt(form.shareCount.replace(/,/g, ""), 10);
    if (isNaN(cnt) || cnt <= 0) {
      errors.push({ field: "shareCount", message: "양도 주식 수는 1 이상 정수여야 합니다", severity: "error" });
    }
  }

  // §97의2① 이월과세 — 관계 · 증여자 취득일 · 수증일 순서 (서버 ⑫와 같은 leaf)
  errors.push(...foreignCarryoverStepErrors(form, 1));
  errors.push(...foreignFxLimitErrors(form, 1));

  return errors;
}

// ============================================================
// Step 2 — 해외주식 양도·취득가액·환율 검증
// ============================================================

/**
 * Step 2 해외주식 검증
 * - 통화 코드 필수 (3자 ISO)
 * - 환율 2종 필수 (>0)
 * - 양도가액 필수 (single 모드)
 * - FS-09: installments 모드 시 배열 ≥2건 + 각 행 3필드 필수
 * - 취득가액 필수 (actual 모드)
 *
 * 3중 패턴 (feedback_validation_sync_8th_point):
 *   fsTransferReceiptMode || "single" — API/validate/UI 동일
 * 자동 안분 fallback 금지 (feedback_no_silent_apportion_fallback):
 *   분할 수령 배열 빈 행 → 오류 차단
 */
export function validateStep2Foreign(form: StockTransferFormData): StockValidationError[] {
  if (form.marketType !== "foreign_stock") return [];
  const errors: StockValidationError[] = [];

  // 3중 패턴 default (API/validate/UI 동일)
  const fgTransferPriceMode = form.fgTransferPriceMode || "per_share";
  const fsTransferReceiptMode = form.fsTransferReceiptMode || "single";  // FS-09 3중 패턴 default

  // ── 양도 통화 ──
  if (isEmpty(form.transferCurrencyCode)) {
    errors.push({ field: "transferCurrencyCode", message: "양도 통화를 선택하세요", severity: "error" });
  }

  if (fsTransferReceiptMode === "installments") {
    // ── FS-09 분할 수령 모드 검증 ──
    // 자동 안분 fallback 금지: 배열 비거나 행 미입력 → 오류 차단
    const receipts = form.fsTransferInstallmentReceipts || [];
    // 장기할부조건(소칙 §78③) 판정 — ⑫ Zod·화면과 같은 함수. 판정 불가(날짜 미입력)는 «아님»과 같게 행별 환율을 요구한다.
    const longTerm = foreignInstallmentJudgment(form.transferDate, receipts)?.isLongTerm === true;

    if (receipts.length < 2) {
      errors.push({
        field: "fsTransferInstallmentReceipts",
        message: `분할 수령: 수령 건수(${receipts.length}건)가 2건 미만입니다. 2건 이상 입력하세요.`,
        severity: "error",
      });
    }

    receipts.forEach((r, i) => {
      if (isEmpty(r.receiptDate)) {
        errors.push({
          field: `fsTransferInstallmentReceipts[${i}].receiptDate`,
          message: `${i + 1}번째 수령: 수령일을 입력하세요`,
          severity: "error",
        });
      }
      if (isEmpty(r.amountForeign)) {
        errors.push({
          field: `fsTransferInstallmentReceipts[${i}].amountForeign`,
          message: `${i + 1}번째 수령: 수령액 (외화)을 입력하세요`,
          severity: "error",
        });
      } else {
        const v = parseF(r.amountForeign);
        if (v <= 0) {
          errors.push({
            field: `fsTransferInstallmentReceipts[${i}].amountForeign`,
            message: `${i + 1}번째 수령: 수령액은 0보다 커야 합니다`,
            severity: "error",
          });
        }
      }
      // 장기할부조건이면 행별 환율을 쓰지 않는다(영 §178의5② 양도일 환율 1회) — 화면도 그 열을 숨긴다
      if (longTerm) return;
      if (isEmpty(r.exchangeRate)) {
        errors.push({
          field: `fsTransferInstallmentReceipts[${i}].exchangeRate`,
          message: `${i + 1}번째 수령: 수령일 기준환율을 입력하세요 — 장기할부조건이 아니라 수령일별로 환산합니다 (${TRANSFER_FOREIGN_RE.DECREE_178_5_FX_BASE_RATE})`,
          severity: "error",
        });
      } else {
        const rate = parseF(r.exchangeRate);
        if (rate <= 0) {
          errors.push({
            field: `fsTransferInstallmentReceipts[${i}].exchangeRate`,
            message: `${i + 1}번째 수령: 기준환율은 0보다 커야 합니다`,
            severity: "error",
          });
        }
      }
    });
    // 장기할부조건이면 양도일 기준환율 1회(영 §178의5②) — 필수. 아니면 양도일 환율을 쓰지 않으므로 묻지 않는다.
    if (longTerm) {
      if (isEmpty(form.transferExchangeRate)) {
        errors.push({
          field: "transferExchangeRate",
          message: FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED,
          severity: "error",
        });
      } else if (parseF(form.transferExchangeRate) <= 0) {
        errors.push({ field: "transferExchangeRate", message: "양도일 기준환율은 0보다 커야 합니다", severity: "error" });
      }
    }
  } else {
    // ── single 모드: 기존 양도일 기준환율 + 양도가액 검증 ──
    if (isEmpty(form.transferExchangeRate)) {
      errors.push({
        field: "transferExchangeRate",
        message: "양도일 기준환율을 입력하세요 (§178의5) — 자동 안분 불가, 직접 입력 필수",
        severity: "error",
      });
    } else {
      const rate = parseF(form.transferExchangeRate);
      if (rate <= 0) {
        errors.push({ field: "transferExchangeRate", message: "양도일 기준환율은 0보다 커야 합니다", severity: "error" });
      }
    }

    if (fgTransferPriceMode === "per_share") {
      if (isEmpty(form.perShareTransferPriceForeign)) {
        errors.push({
          field: "perShareTransferPriceForeign",
          message: "1주당 양도가액 (외화)을 입력하세요",
          severity: "error",
        });
      } else {
        const v = parseF(form.perShareTransferPriceForeign);
        if (v < 0) {
          errors.push({ field: "perShareTransferPriceForeign", message: "1주당 양도가액은 0 이상이어야 합니다", severity: "error" });
        }
      }
    } else {
      // total 모드
      if (isEmpty(form.totalTransferPriceForeign)) {
        errors.push({
          field: "totalTransferPriceForeign",
          message: "총 양도가액 (외화)을 입력하세요",
          severity: "error",
        });
      } else {
        const v = parseF(form.totalTransferPriceForeign);
        if (v <= 0) {
          errors.push({ field: "totalTransferPriceForeign", message: "총 양도가액은 0보다 커야 합니다", severity: "error" });
        }
      }
    }
  }

  // ── 취득 통화·환율 ──
  if (isEmpty(form.acquisitionCurrencyCode)) {
    errors.push({ field: "acquisitionCurrencyCode", message: "취득 통화를 선택하세요", severity: "error" });
  }

  if (isEmpty(form.acquisitionExchangeRate)) {
    errors.push({
      field: "acquisitionExchangeRate",
      message: "취득일 기준환율을 입력하세요 (§178의5) — 자동 안분 불가, 직접 입력 필수",
      severity: "error",
    });
  } else {
    const rate = parseF(form.acquisitionExchangeRate);
    if (rate <= 0) {
      errors.push({ field: "acquisitionExchangeRate", message: "취득일 기준환율은 0보다 커야 합니다", severity: "error" });
    }
  }

  // ── 취득가액 (실가·시가 두 모드 모두) ──
  // 🔴 2026-09-30(B21) 종전엔 실가 모드만 봤다. 엔진은 시가 모드도 같은 칸을 1주당 시가로 읽는데
  //    ⑤가 그 칸을 시가 모드에서 렌더하지 않고 ④도 싣지 않아 취득가액이 0이었다(2,700,000 → 5,100,000).
  //    ⑫(`stock-transfer-foreign-schema.ts`)와 같은 조건 — 모드 무관.
  {
    if (isEmpty(form.perShareAcquisitionPriceForeign)) {
      errors.push({
        field: "perShareAcquisitionPriceForeign",
        message: "1주당 취득가액 (외화)을 입력하세요",
        severity: "error",
      });
    } else {
      const v = parseF(form.perShareAcquisitionPriceForeign);
      if (v < 0) {
        errors.push({ field: "perShareAcquisitionPriceForeign", message: "1주당 취득가액은 0 이상이어야 합니다", severity: "error" });
      }
    }
  }

  // §97의2① 이월과세 — 증여자 취득가액·환율 (서버 ⑫와 같은 leaf)
  errors.push(...foreignCarryoverStepErrors(form, 2));

  // 외화액·환율 입력 한도 (서버 ⑫와 같은 leaf)
  errors.push(...foreignFxLimitErrors(form, 2));

  return errors;
}

// ============================================================
// Step 3 — 해외주식 외국납부세액 검증
// ============================================================

/**
 * Step 3 해외주식 검증
 * - hasForeignTax=true 시 납부세액·통화·환율 필수
 */
export function validateStep3Foreign(form: StockTransferFormData): StockValidationError[] {
  if (form.marketType !== "foreign_stock") return [];
  const errors: StockValidationError[] = [];

  errors.push(...stockManualPenaltyErrors(form));

  // 기한 후 신고 감면(§48②2호)은 신고일로 정해진다 — 국내 단계는 신고일이 늘 필수다
  if (form.filingViolation === "non_report" && isEmpty(form.filingDate)) {
    errors.push({ field: "filingDate", message: "신고일을 입력하세요", severity: "error" });
  }

  /**
   * 납부지연가산세(국세기본법 §47의4①1호) — 국내 단계(`stock-transfer-tax-validate.ts` validateStep3)와 같은 규칙.
   * 국외주식은 그 함수에 닿기 전에 이 함수로 돌아가서(:122) 이 검증이 빠져 있었다 — 기한 없이 미납세액만
   * 넣으면 가산세가 조용히 0이었다(2026-09-30).
   */
  if (!form.latePaymentPenaltyManual && parseF(form.unpaidTax ?? "") > 0 && isEmpty(form.paymentDeadline)) {
    errors.push({
      field: "paymentDeadline",
      message: "납부지연가산세를 계산하려면 법정납부기한을 입력하세요 (경과일수 기산점입니다).",
      severity: "error",
    });
  }

  /**
   * ⑧ 필요경비 **지출일 기준환율** (영 §178의5①) — 금액 > 0이면 **필수**(아래 `foreignStockExpenseRateIssues`, 사용자 결정 Q-2).
   *
   * 종전에는 비우면 엔진이 양도일 환율로 대신해 허용했다 — 그 대체는 폐지됐다. 여기 `checkExpenseRate`는
   * **넣었는데 0 이하**만 막는다 — 0 은 Zod(`positive()`)에서도 걸리지만, 여기서 막지 않으면 사용자가
   * 「다음」을 통과한 뒤 API 단계에서야 튕긴다(UI 통과 ↔ 검증 차단 모순).
   *
   * ⚠️ 금액이 0인데 환율만 넣은 경우는 오류가 아니다 — 곱해도 0이고, UI 는 금액이 있을 때만
   *   칸을 보여주므로 입력 경로 자체가 없다(값이 남아 있을 뿐이다).
   */
  const checkExpenseRate = (field: "capitalExpenditureExchangeRate" | "transferCostExchangeRate", label: string) => {
    if (isEmpty(form[field])) return;
    if (parseF(form[field]) <= 0) {
      errors.push({ field, message: `${label}은 0보다 커야 합니다`, severity: "error" });
    }
  };
  checkExpenseRate("capitalExpenditureExchangeRate", "자본적지출 지출일 기준환율");
  checkExpenseRate("transferCostExchangeRate", "양도비 지출일 기준환율");
  // 금액 > 0이면 지출일 환율 필수 — 서버 ⑫와 같은 leaf (Q-2 · 화면이 칸을 보이는 조건 = 금액 > 0과 같다)
  for (const i of foreignStockExpenseRateIssues(foreignFxFacts(form))) {
    errors.push({ field: String(i.path[0]), message: i.message, severity: "error" });
  }

  if (form.hasForeignTax) {
    // 납부세액 필수
    if (isEmpty(form.foreignTaxPaidForeign)) {
      errors.push({
        field: "foreignTaxPaidForeign",
        message: "외국에서 납부한 세액 (외화)을 입력하세요 (§118의6)",
        severity: "error",
      });
    } else {
      const v = parseF(form.foreignTaxPaidForeign);
      if (v <= 0) {
        errors.push({ field: "foreignTaxPaidForeign", message: "외국납부세액은 0보다 커야 합니다", severity: "error" });
      }
    }

    // 통화코드 필수
    if (isEmpty(form.foreignTaxCurrencyCode)) {
      errors.push({ field: "foreignTaxCurrencyCode", message: "외국납부세액 통화를 선택하세요", severity: "error" });
    }

    // 환율 필수
    if (isEmpty(form.foreignTaxExchangeRate)) {
      errors.push({
        field: "foreignTaxExchangeRate",
        message: FOREIGN_STOCK_FTC_RATE_REQUIRED,
        severity: "error",
      });
    } else {
      const rate = parseF(form.foreignTaxExchangeRate);
      if (rate <= 0) {
        errors.push({ field: "foreignTaxExchangeRate", message: "납세일 기준환율은 0보다 커야 합니다", severity: "error" });
      }
    }
  }

  // §97의2① 이월과세 — 자본적지출 지출일 환율 · 증여세 안분 (서버 ⑫와 같은 leaf)
  errors.push(...foreignCarryoverStepErrors(form, 3));

  // 외화액·환율 입력 한도 (서버 ⑫와 같은 leaf)
  errors.push(...foreignFxLimitErrors(form, 3));

  return errors;
}
