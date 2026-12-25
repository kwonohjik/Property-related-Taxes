/**
 * 양도소득세 수정신고(경정) 순수 계산 엔진
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음, 순수 함수.
 *
 * 추가납부세액 = max(0, 수정 결정세액 − 당초 결정세액)
 * 신고불성실(§47의3) — §48②1호 경과기간별 자동감면 대상.
 * 납부지연(§47의4)   — §48② 감면 미적용.
 * 소득세법 §110① 확정신고기한 기준.
 *
 * NH-39 — 농어촌특별세(「농어촌특별세법」 §7①: 본세와 함께 신고·납부)는 **별도 줄**로 정정한다(Q-22 —
 * 세목 간 상계 안 함). 추가분에는 납부지연가산세만 붙고(§47의4① — 괄호가 빼는 국세는 인지세뿐)
 * 과소신고가산세는 붙지 않는다(§47의3① 괄호 「「농어촌특별세법」에 따른 신고는 제외」).
 */

import { isAfter } from "./utc-date";
import { nationalTaxDeadlineEnd } from "./civil-period";
import { periodEndFromMonths } from "./civil-period";
import { periodEndFrom } from "./civil-period";
import { reductionPeriodEnd } from "./civil-period";
import {
  AMENDMENT_REDUCTION_48_2,
  AMENDMENT_REDUCTION_48_2_2007,
  AMENDMENT_REDUCTION_48_2_2009,
  AMENDMENT_45,
  AMENDMENT_48_2,
  AMENDMENT_48_1_2,
  PENALTY,
  CORRECTION_CLAIM_45_2,
  CLAIM_PERIOD_ORDINARY_YEARS,
  CLAIM_PERIOD_POSTERIOR_MONTHS,
  RURAL_SURTAX_FILING_7_1,
  LOCAL_PENALTY,
  TRANSFER,
} from "./legal-codes";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import { applyRate, applyRateFraction } from "./tax-utils";
import {
  calculateFilingPenalty,
  calculateDelayedPaymentPenalty,
  formatDelayedPaymentFormula,
  formatDelayedPaymentLabel,
} from "./transfer-tax-penalty";
import { computeAmendmentLocalPenalty, localIncomePenaltySteps } from "./transfer-tax-local-income-penalty";
import type { CalculationStep } from "./types/transfer.types";
import type {
  AmendmentInput,
  AmendmentDetail,
  AmendmentRuralSurtaxDetail,
} from "./types/transfer-amendment.types";

/**
 * §48②1호 감면율 결정.
 * "법정신고기한이 지난 후 N개월 이내" = 신고일 ≤ 「기한이 지난 후 N개월」 만료일(민법 §157·§160 — 기한이
 * 말일이면 만료 월의 말일 · 그날이 토요일·공휴일이면 익일 — 민법 §161). 기한은 토·일·공휴일이면 다음 날로 연장한다(국세기본법 §5① — 입력은 역상 기한,
 * 이미 연장된 평일을 넣어도 그대로다). 오름차순 순차 매칭.
 * - notified=true → 0 (경정 예고 배제).
 * - deadline·filingDate 미제공 → 0 (validate에서 사전 차단; 방어적 0).
 * - 2년 초과 → 0.
 * - 감면표는 **수정신고일** 시기로 고른다(`amendmentReductionTable`) — 2020.1.1. 전 수정신고는 종전 표.
 */
export function resolveAmendmentReductionRate(
  deadline: Date | undefined,
  filingDate: Date | undefined,
  notified: boolean | undefined,
): number {
  if (notified) return 0;
  if (!deadline || !filingDate) return 0;
  const extendedDeadline = nationalTaxDeadlineEnd(deadline).end;
  for (const { maxMonths, rate } of amendmentReductionTable(filingDate)) {
    if (!isAfter(filingDate, reductionPeriodEnd(extendedDeadline, maxMonths))) return rate;
  }
  return 0; // 2년 초과
}

const AMENDMENT_TABLE_2020_FROM = Date.UTC(2020, 0, 1);
const AMENDMENT_TABLE_2009_FROM = Date.UTC(2009, 0, 1);
const AMENDMENT_TABLE_2007_FROM = Date.UTC(2007, 0, 1);

/**
 * §48②1호 감면표 — 수정신고일 시기별(각 시행본 본문 · 부칙은 `legal-codes/common.ts` 표 주석).
 * 2020.1.1. 이후 90~10% · 2009.1.1.~2019.12.31. 50/20/10 · 2007~2008 6개월 50% · 그 전 없음.
 * 기한이 2020 전이어도 2020.1.1. 이후 처음 수정신고하면 현행 표다(2019.12.31. 개정 부칙 §8).
 * ⚠️ 2020 전 수정신고한 분을 2020 이후 **다시** 수정신고하면 종전 규정(같은 부칙 §22 후단) — 이 계산기는 최초 수정신고만 받는다.
 */
export function amendmentReductionTable(
  filingDate: Date,
): readonly { readonly maxMonths: number; readonly rate: number }[] {
  const t = filingDate.getTime();
  if (t >= AMENDMENT_TABLE_2020_FROM) return AMENDMENT_REDUCTION_48_2;
  if (t >= AMENDMENT_TABLE_2009_FROM) return AMENDMENT_REDUCTION_48_2_2009;
  return t >= AMENDMENT_TABLE_2007_FROM ? AMENDMENT_REDUCTION_48_2_2007 : [];
}

/**
 * ISO "YYYY-MM-DD" — getUTC* 사용.
 * date-coerce가 `new Date("YYYY-MM-DD")`=UTC 자정으로 파싱하므로 로컬 getter·`format`·`toISOString`은
 * UTC-음수 오프셋 환경에서 −1일 드리프트. getUTC*가 tz-안전.
 */
function toISODateUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * 경정청구 청구기한 도출 (국세기본법 §45의2).
 * - ordinary(①): (§5① 연장된) 법정신고기한이 지난 후 5년 — 민법 기간 계산 후 §5① 연장.
 * - posterior(②): 후발적 사유를 안 날부터 3개월 — 민법 기간 계산 후 §5① 연장.
 * 날짜 연산은 `civil-period`(periodEndFrom·periodEndFromMonths) — addYears/addMonths·일수환산 금지(말일 경계 오판정).
 */
export function resolveClaimDeadline(
  reasonType: "ordinary" | "posterior" | undefined,
  statutoryFilingDeadline: Date | undefined,
  posteriorEventDate: Date | undefined,
): Date | undefined {
  // 민법 §157·§160(초일불산입·말일 응당일) + 국세기본법 §5①(청구에 관한 기한 — 토·일·공휴일이면 다음날).
  // 종전 addMonths·addYears는 말일 사건에서 짧았다(안 날 2.28 + 3개월 = 5.28 · 법정 5.31 → 연장 6.2 — IA-1·IA-2, 2026-12-07).
  if (reasonType === "posterior")
    return posteriorEventDate
      ? nationalTaxDeadlineEnd(periodEndFromMonths(posteriorEventDate, CLAIM_PERIOD_POSTERIOR_MONTHS)).end
      : undefined;
  if (!statutoryFilingDeadline) return undefined;
  // 「법정신고기한이 지난 후 5년」 — 법정신고기한도 §5①로 연장된 날을 기한으로 본다(사용자 결정 2026-12-07 · 806f641d7 §48②와 같은 원칙).
  const extendedFilingDeadline = nationalTaxDeadlineEnd(statutoryFilingDeadline).end;
  return nationalTaxDeadlineEnd(periodEndFrom(extendedFilingDeadline, CLAIM_PERIOD_ORDINARY_YEARS)).end;
}

/**
 * NH-39 — 농어촌특별세 정정 줄. 당초·정정 후가 모두 0이면 없음(종전 결과 객체 불변).
 *
 * 납부지연가산세는 수정신고(amend)에서 「납부지연가산세 적용」을 켰을 때만 — 소득세분과 같은 기산·종기.
 * 경정청구는 가산세 입력이 없다(④가 플래그를 false로 강제) — 농특세 추가분이 생겨도 금액만 낸다.
 */
function computeRuralSurtaxCorrection(
  a: AmendmentInput,
  ruralSurtax: number,
  isRefundClaim: boolean,
): { detail: AmendmentRuralSurtaxDetail; steps: CalculationStep[]; latePaymentNotice?: string } | undefined {
  const original = a.originalRuralSurtax ?? 0;
  if (original <= 0 && ruralSurtax <= 0) return undefined;
  const additional = Math.max(0, ruralSurtax - original);
  const refund = Math.max(0, original - ruralSurtax);
  const amendedLabel = isRefundClaim ? "경정" : "수정";
  const steps: CalculationStep[] = [
    {
      label: "당초 농어촌특별세",
      formula: "당초 신고·납부한 농어촌특별세",
      amount: original,
      legalBasis: RURAL_SURTAX_FILING_7_1,
    },
    {
      label: `${amendedLabel} 농어촌특별세`,
      formula: "정정 후 재계산한 농어촌특별세",
      amount: ruralSurtax,
      legalBasis: RURAL_SURTAX_FILING_7_1,
    },
  ];
  let latePaymentPenalty = 0;
  let latePaymentNotice: string | undefined;
  if (additional > 0) {
    steps.push({
      label: "농어촌특별세 추가 납부",
      formula: `${amendedLabel} 농어촌특별세 ${ruralSurtax.toLocaleString("ko-KR")} − 당초 농어촌특별세 ${original.toLocaleString("ko-KR")}`,
      amount: additional,
      legalBasis: RURAL_SURTAX_FILING_7_1,
    });
    if (!isRefundClaim && a.applyUnderReportingPenalty) {
      steps.push({
        label: "농어촌특별세 과소신고가산세 — 적용 제외",
        formula: "「농어촌특별세법」에 따른 신고는 과소신고가산세 대상에서 제외",
        amount: 0,
        legalBasis: PENALTY.UNDER_FILING_RURAL_SURTAX_EXCLUDED,
        sub: true,
      });
    }
    if (!isRefundClaim && a.applyLatePaymentPenalty && a.statutoryFilingDeadline) {
      const dp = calculateDelayedPaymentPenalty({
        unpaidTax: additional,
        paymentDeadline: a.statutoryFilingDeadline,
        actualPaymentDate: a.amendedPaymentDate,
      });
      latePaymentPenalty = dp.delayedPaymentPenalty;
      latePaymentNotice = dp.notice;
      if (latePaymentPenalty > 0) {
        steps.push({
          label: `농어촌특별세 ${formatDelayedPaymentLabel(dp)}`,
          formula: formatDelayedPaymentFormula(dp, "농어촌특별세 추가 납부"),
          amount: latePaymentPenalty,
          legalBasis: PENALTY.DELAYED_PAYMENT_RURAL_SURTAX,
          sub: true,
        });
      }
    }
  }
  if (refund > 0) {
    steps.push({
      label: "농어촌특별세 환급",
      formula: `당초 농어촌특별세 ${original.toLocaleString("ko-KR")} − ${amendedLabel} 농어촌특별세 ${ruralSurtax.toLocaleString("ko-KR")} (양도소득세와 별도 계산)`,
      amount: refund,
      legalBasis: RURAL_SURTAX_FILING_7_1,
    });
  }
  const totalPayable = additional + latePaymentPenalty;
  if (totalPayable > 0) {
    steps.push({
      label: "농어촌특별세 납부세액",
      formula: `추가 납부 ${additional.toLocaleString("ko-KR")}${latePaymentPenalty > 0 ? ` + 납부지연가산세 ${latePaymentPenalty.toLocaleString("ko-KR")}` : ""} (양도소득세와 별도 계산)`,
      amount: totalPayable,
      legalBasis: RURAL_SURTAX_FILING_7_1,
    });
  }
  return {
    detail: {
      originalRuralSurtax: original,
      amendedRuralSurtax: ruralSurtax,
      additionalRuralSurtax: additional,
      latePaymentPenalty,
      refundRuralSurtax: refund,
      totalPayable,
    },
    steps,
    latePaymentNotice,
  };
}

/** 소득세 정정 결과에 농특세 줄을 붙인다 — 소득세 필드(`totalPayable`·`refundTax`)는 건드리지 않는다. */
function withRuralSurtax(
  base: AmendmentDetail,
  a: AmendmentInput,
  ruralSurtax: number,
  isRefundClaim: boolean,
): AmendmentDetail {
  const rural = computeRuralSurtaxCorrection(a, ruralSurtax, isRefundClaim);
  if (!rural) return base;
  const latePaymentNotice = base.latePaymentNotice ?? rural.latePaymentNotice;
  return {
    ...base,
    ruralSurtax: rural.detail,
    ...(latePaymentNotice ? { latePaymentNotice } : {}),
    steps: [...base.steps, ...rural.steps],
  };
}

/**
 * 경정청구 환급세액 계산 (correctionKind="refund_claim").
 * 환급세액 = max(0, 당초 결정세액 − 경정 결정세액). 국세환급가산금은 세무서 산정(지급결정일 미정) — UI 안내만.
 */
function computeRefundClaim(a: AmendmentInput, determinedTax: number, localBasisDelta: number, reliefPossible: boolean): AmendmentDetail {
  const refundTax = Math.max(0, a.originalDeterminedTax - determinedTax);
  // 참고 근사(지자체 별도 경정청구) — 세율이 갈리고 당초 지방소득세를 알면 지방세액끼리 뺀다.
  const local = resolveLocalCorrection(a, determinedTax, localBasisDelta, reliefPossible);
  const refundLocalIncomeTax = local.kind === "direct" ? Math.max(0, local.original - local.amended) : applyRate(refundTax, 0.1);
  // 국세는 환급인데 지방소득세는 늘 수 있다 — 완화 가산율은 소득세에만 있다.
  const additionalLocalIncomeTax = local.kind === "direct" ? Math.max(0, local.amended - local.original) : 0;
  const localIncomeTaxNote = additionalLocalIncomeTax > 0 ? localIncreaseNote(determinedTax - a.originalDeterminedTax) : unknownLocalNote(local);
  const claimDeadline = resolveClaimDeadline(
    a.claimReasonType,
    a.statutoryFilingDeadline,
    a.posteriorEventDate,
  );
  const isDeadlineExceeded = !!(
    claimDeadline && a.amendedFilingDate && isAfter(a.amendedFilingDate, claimDeadline)
  );

  const steps: CalculationStep[] = [
    {
      label: "당초 결정세액",
      formula: "당초 신고·납부한 양도소득세 본세",
      amount: a.originalDeterminedTax,
      legalBasis: CORRECTION_CLAIM_45_2,
    },
    {
      label: "경정 결정세액",
      formula: "정정 후 재계산한 결정세액",
      amount: determinedTax,
      legalBasis: CORRECTION_CLAIM_45_2,
    },
    {
      label: "환급세액",
      formula: `당초 결정세액 ${a.originalDeterminedTax.toLocaleString("ko-KR")} − 경정 결정세액 ${determinedTax.toLocaleString("ko-KR")}`,
      amount: refundTax,
      legalBasis: CORRECTION_CLAIM_45_2,
    },
    local.kind === "direct" && additionalLocalIncomeTax > 0
      ? {
          label: ADDITIONAL_LOCAL_TAX_LABEL,
          formula: `경정 지방소득세 ${local.amended.toLocaleString("ko-KR")} − 당초 지방소득세 ${local.original.toLocaleString("ko-KR")} (지방세법 세율 직접 적용)`,
          amount: additionalLocalIncomeTax,
          legalBasis: TRANSFER.LOCAL_INCOME_TAX,
          sub: true,
        }
      : {
          label: REFUND_LOCAL_TAX_LABEL,
          formula:
            local.kind === "direct"
              ? `당초 지방소득세 ${local.original.toLocaleString("ko-KR")} − 경정 지방소득세 ${local.amended.toLocaleString("ko-KR")} (지방세법 세율 직접 적용)`
              : `환급세액 ${refundTax.toLocaleString("ko-KR")} × 10%${unknownLocalFormulaNote(local)}`,
          amount: refundLocalIncomeTax,
          legalBasis: TRANSFER.LOCAL_INCOME_TAX_CLAIM,
          sub: true,
        },
  ];

  return {
    correctionKind: "refund_claim",
    originalDeterminedTax: a.originalDeterminedTax,
    amendedDeterminedTax: determinedTax,
    // amend 필드 0 (거울상 — refund는 추가납부·가산세 없음). 지방소득세만 방향이 갈릴 수 있다.
    additionalTax: 0,
    underReportingReductionRate: 0,
    underReportingPenalty: 0,
    latePaymentPenalty: 0,
    additionalLocalIncomeTax,
    totalPayable: 0,
    // refund 전용
    refundTax,
    refundLocalIncomeTax,
    ...(localIncomeTaxNote ? { localIncomeTaxNote } : {}),
    claimReasonType: a.claimReasonType,
    claimDeadline: claimDeadline ? toISODateUTC(claimDeadline) : undefined,
    isDeadlineExceeded,
    steps,
  };
}

/**
 * 수정신고 추가납부세액 + 선택적 가산세 계산.
 *
 * @param amendment    수정신고 입력
 * @param determinedTax 이번 계산(수정)의 결정세액
 * @param ruralSurtax   이번 계산(수정)의 농어촌특별세 총액 — NH-39 별도 줄
 */
export function computeAmendment(
  amendment: AmendmentInput,
  determinedTax: number,
  ruralSurtax = 0,
  /** 지방 기준 결정세액(국세 눈금) − 국세 결정세액. 0이면 지방소득세는 국세의 10%다 */
  localBasisDelta = 0,
  /** 당초 신고가 중과 가산율 완화였을 수 있는 양도인가(`mayHaveFiledWithRelief`) — 정정으로 중과가 풀리면 `localBasisDelta`로는 알 수 없다 */
  reliefPossible = false,
): AmendmentDetail {
  // 경정청구(세액 감소·환급) — 방향 분기 (미지정=amend → 기존 경로 바이트 불변)
  if ((amendment.correctionKind ?? "amend") === "refund_claim")
    return withRuralSurtax(computeRefundClaim(amendment, determinedTax, localBasisDelta, reliefPossible), amendment, ruralSurtax, true);
  return withRuralSurtax(computeIncomeTaxAmendment(amendment, determinedTax, localBasisDelta, reliefPossible), amendment, ruralSurtax, false);
}

type LocalCorrection = { kind: "ten_percent" } | { kind: "unknown"; cause: string } | { kind: "direct"; original: number; amended: number };

/**
 * 정정분 지방소득세 — 국세 차액의 10%와 갈리는가.
 *
 * 당초 또는 정정 후의 지방소득세가 소득세의 10%와 다르면 차액의 10%로는 맞지 않는다. 당초 지방 결정세액을 알면 지방세액끼리 뺀다.
 * 모르면 국세 차액의 10%를 참고값으로 두고 확정할 수 없다고 밝힌다(`unknown`) — 정정 뒤에 갈리는 양도와, 당초 신고가 완화였을 수 있는 양도다.
 */
function resolveLocalCorrection(
  a: AmendmentInput,
  determinedTax: number,
  localBasisDelta: number,
  reliefPossible: boolean,
): LocalCorrection {
  const original = a.originalLocalDeterminedTax;
  if (original === undefined) {
    if (localBasisDelta !== 0) return { kind: "unknown", cause: "이 양도는 지방소득세가 소득세의 10%와 다른데" };
    return reliefPossible ? { kind: "unknown", cause: RELIEF_FILED_CAUSE } : { kind: "ten_percent" };
  }
  if (localBasisDelta === 0 && original === applyRate(a.originalDeterminedTax, 0.1)) return { kind: "ten_percent" };
  return { kind: "direct", original, amended: applyRate(determinedTax + localBasisDelta, 0.1) };
}

const RELIEF_FILED_CAUSE = `당초 신고에서 다주택 중과 가산율 완화(${TRANSFER_AMENDMENT_2027.SURCHARGE_RELIEF})를 적용했다면 지방소득세가 소득세의 10%와 다른데`;
const unknownLocalFormulaNote = (local: LocalCorrection): string =>
  local.kind === "unknown" ? ` (참고값 — ${local.cause} 당초 지방소득세를 입력하지 않아 확정할 수 없다. 확인 필요)` : "";
const unknownLocalNote = (local: LocalCorrection): string | undefined =>
  local.kind === "unknown"
    ? `지방소득세 금액은 국세 차액의 10%로 본 참고값입니다. ${local.cause} 당초 지방소득세를 입력하지 않아 확정할 수 없습니다 — 확인 필요.`
    : undefined;

/** 지방소득세 줄의 라벨 — 산출근거 · 결과 카드 · PDF가 함께 쓴다 */
export const ADDITIONAL_LOCAL_TAX_LABEL = "참고 · 추가 지방소득세 (지자체 별도 신고)";
export const REFUND_LOCAL_TAX_LABEL = "참고 · 지방소득세 환급 (지자체 별도 경정청구)";
/**
 * 지방소득세가 고른 정정 종류와 반대로 움직일 때의 안내. 국세 방향은 종류가 아니라 세액 차이(`nationalDiff` = 정정 − 당초)로 본다 —
 * 종류를 반대로 골랐으면 국세도 그 종류의 대상이 아니므로 «국세와 별도로»라고 적으면 안 된다.
 */
const localIncreaseNote = (nationalDiff: number): string =>
  nationalDiff > 0
    ? `정정한 지방소득세가 당초보다 많습니다. 국세도 당초보다 많아 경정청구가 아니라 수정신고 대상입니다(${AMENDMENT_45}). 이력에서 「수정신고」로 다시 작성하세요.`
    : "정정한 지방소득세가 당초보다 많습니다. " +
      (nationalDiff < 0 ? "국세 경정청구와 별도로 지방자치단체에 신고·납부합니다. " : "국세는 당초와 같아 지방소득세만 지방자치단체에 신고·납부합니다. ") +
      `지방소득세 가산세(${LOCAL_PENALTY.UNDER_FILING}·§55)는 계산하지 않았습니다 — 확인 필요.`;
const localDecreaseNote = (nationalDiff: number): string =>
  nationalDiff < 0
    ? `정정한 지방소득세가 당초보다 적습니다. 국세도 당초보다 적어 수정신고가 아니라 경정청구 대상입니다(${CORRECTION_CLAIM_45_2}). 이력에서 「경정청구」로 다시 작성하세요.`
    : "정정한 지방소득세가 당초보다 적습니다. " +
      `${nationalDiff > 0 ? "국세 수정신고와 별도로" : "국세는 당초와 같아 지방소득세만"} 지방자치단체에 경정청구합니다(${TRANSFER.LOCAL_INCOME_TAX_CLAIM}).`;

function computeIncomeTaxAmendment(
  amendment: AmendmentInput,
  determinedTax: number,
  localBasisDelta: number,
  reliefPossible: boolean,
): AmendmentDetail {

  const steps: CalculationStep[] = [];

  const additionalTax = Math.max(0, determinedTax - amendment.originalDeterminedTax);
  steps.push({
    label: "추가 납부 본세",
    formula: `수정 결정세액 ${determinedTax.toLocaleString("ko-KR")} − 당초 결정세액 ${amendment.originalDeterminedTax.toLocaleString("ko-KR")}`,
    amount: additionalTax,
    legalBasis: AMENDMENT_45,
  });

  // ── 신고불성실가산세 (§47의3, §48② 감면 대상) ──
  let underReportingReductionRate = 0;
  let underReportingPenalty = 0;
  // 🔴 `exempt`(정당한 사유 면제 — 국세기본법 §48①2호)를 **여기서 걸러야** 한다.
  //    종전에는 이 조건이 모드를 보지 않아 면제를 골라도 감면율 0으로 **전액** 부과됐고,
  //    아래 면제 분기는 `additionalTax <= 0`일 때만 도달해 의미 있는 경우에 한 번도 실행되지
  //    않았다. §48①은 「부과하지 아니한다」로 §48②의 감면율(10~90%)과 층이 다르다(R23).
  const underReportingExempt = amendment.underReductionMode === "exempt";
  if (amendment.applyUnderReportingPenalty && additionalTax > 0 && !underReportingExempt) {
    const grossUnder = calculateFilingPenalty({
      determinedTax: additionalTax,
      reductionAmount: 0,
      priorPaidTax: 0,
      originalFiledTax: 0,
      excessRefundAmount: 0,
      interestSurcharge: 0,
      filingType: "under",
      penaltyReason: amendment.underReportingReason,
    }).filingPenalty;

    underReportingReductionRate =
      amendment.underReductionMode === "auto_48_2"
        ? resolveAmendmentReductionRate(
            amendment.statutoryFilingDeadline,
            amendment.amendedFilingDate,
            amendment.priorAssessmentNotified,
          )
        : 0;

    // §48② 「해당 가산세액에서 … 금액을 **감면**한다」 — 감면액을 먼저 절사하고 본액에서 뺀다.
    // ⚠️ `grossUnder * (1 - rate)` 금지: `1 - 0.9 = 0.09999999999999998`이라 90% 구간에서
    //    10의 배수인 모든 가산세액이 1원씩 적게 나온다(저장소 규약 `tax-utils.ts:185-195`).
    const underReportingReductionAmount = applyRateFraction(
      grossUnder,
      Math.round(underReportingReductionRate * 100),
      100,
    );
    underReportingPenalty = grossUnder - underReportingReductionAmount;

    const reductionLabel =
      amendment.underReductionMode === "auto_48_2"
        ? ` × (1 − 감면 ${(underReportingReductionRate * 100).toFixed(0)}%)`
        : "";
    steps.push({
      label: "신고불성실가산세",
      formula: `추가납부세액 ${additionalTax.toLocaleString("ko-KR")} × ${(
        (grossUnder / additionalTax) * 100
      ).toFixed(0)}%${reductionLabel}`,
      amount: underReportingPenalty,
      legalBasis:
        amendment.underReductionMode === "auto_48_2" ? AMENDMENT_48_2 : PENALTY.UNDER_FILING,
      sub: true,
    });
  } else if (amendment.applyUnderReportingPenalty && underReportingExempt && additionalTax > 0) {
    // 면제(§48①2호) 명시 — 금액 0이지만 근거 표기
    steps.push({
      label: "신고불성실가산세 (정당한 사유 면제)",
      formula: "국세기본법 §48①2호 — 면제",
      amount: 0,
      legalBasis: AMENDMENT_48_1_2,
      sub: true,
    });
  }

  // ── 납부지연가산세 (§47의4, §48② 감면 미적용) ──
  let latePaymentPenalty = 0;
  let latePaymentNotice: string | undefined;
  if (amendment.applyLatePaymentPenalty && additionalTax > 0 && amendment.statutoryFilingDeadline) {
    const dp = calculateDelayedPaymentPenalty({
      unpaidTax: additionalTax,
      paymentDeadline: amendment.statutoryFilingDeadline,
      actualPaymentDate: amendment.amendedPaymentDate,
    });
    latePaymentPenalty = dp.delayedPaymentPenalty;
    latePaymentNotice = dp.notice;
    if (latePaymentPenalty > 0) {
      steps.push({
        // 이자율 구간이 둘 이상이면 대표 이자율 단일 표기가 금액을 재현하지 못한다 — 포맷터 공유.
        label: formatDelayedPaymentLabel(dp),
        formula: formatDelayedPaymentFormula(dp, "추가납부세액"),
        amount: latePaymentPenalty,
        legalBasis: PENALTY.DELAYED_PAYMENT,
        sub: true,
      });
    }
  }

  const local = resolveLocalCorrection(amendment, determinedTax, localBasisDelta, reliefPossible);
  const additionalLocalIncomeTax = local.kind === "direct" ? Math.max(0, local.amended - local.original) : applyRate(additionalTax, 0.1);
  const refundLocalIncomeTax = local.kind === "direct" ? Math.max(0, local.original - local.amended) : 0;
  const localIncomeTaxNote = refundLocalIncomeTax > 0 ? localDecreaseNote(determinedTax - amendment.originalDeterminedTax) : unknownLocalNote(local);
  if (local.kind === "direct" && refundLocalIncomeTax > 0) {
    steps.push({
      label: REFUND_LOCAL_TAX_LABEL,
      formula: `당초 지방소득세 ${local.original.toLocaleString("ko-KR")} − 수정 지방소득세 ${local.amended.toLocaleString("ko-KR")} (지방세법 세율 직접 적용)`,
      amount: refundLocalIncomeTax,
      legalBasis: TRANSFER.LOCAL_INCOME_TAX_CLAIM,
      sub: true,
    });
  } else if (local.kind !== "ten_percent") {
    steps.push({
      label: ADDITIONAL_LOCAL_TAX_LABEL,
      formula:
        local.kind === "direct"
          ? `수정 지방소득세 ${local.amended.toLocaleString("ko-KR")} − 당초 지방소득세 ${local.original.toLocaleString("ko-KR")} (지방세법 세율 직접 적용)`
          : `추가 납부 본세 ${additionalTax.toLocaleString("ko-KR")} × 10%${unknownLocalFormulaNote(local)}`,
      amount: additionalLocalIncomeTax,
      legalBasis: TRANSFER.LOCAL_INCOME_TAX,
      sub: true,
    });
  }
  const totalPayable = additionalTax + underReportingPenalty + latePaymentPenalty;

  // ── 지방소득세 추가 가산세 (US-29) — 지방세기본법 §54 과소신고(+§57②1호 감면) · §55 납부지연 ──
  // 국세 `totalPayable`에는 넣지 않는다(국세 납부액). 지방소득세는 지방자치단체에 따로 신고·납부하므로 별도 줄이다.
  const localIncomePenalty = computeAmendmentLocalPenalty({
    additionalTax,
    ...(local.kind === "direct" ? { localAdditionalTax: additionalLocalIncomeTax } : {}),
    ...(local.kind === "unknown" ? { unknownOriginalCause: local.cause } : {}),
    applyUnderReportingPenalty: amendment.applyUnderReportingPenalty,
    underReportingReason: amendment.underReportingReason,
    underExempt: underReportingExempt,
    autoReduction: amendment.underReductionMode === "auto_48_2",
    nationalDeadline: amendment.statutoryFilingDeadline,
    amendedFilingDate: amendment.amendedFilingDate,
    notified: amendment.priorAssessmentNotified,
    applyLatePaymentPenalty: amendment.applyLatePaymentPenalty,
    paymentDate: amendment.amendedPaymentDate,
  });

  steps.push({
    label: "수정신고 총 납부세액",
    formula: `추가본세 ${additionalTax.toLocaleString("ko-KR")}${
      underReportingPenalty > 0 ? ` + 신고불성실 ${underReportingPenalty.toLocaleString("ko-KR")}` : ""
    }${latePaymentPenalty > 0 ? ` + 납부지연 ${latePaymentPenalty.toLocaleString("ko-KR")}` : ""}`,
    amount: totalPayable,
    legalBasis: AMENDMENT_45,
  });
  if (localIncomePenalty) steps.push(...localIncomePenaltySteps(localIncomePenalty));

  return {
    originalDeterminedTax: amendment.originalDeterminedTax,
    amendedDeterminedTax: determinedTax,
    additionalTax,
    underReportingReductionRate,
    underReportingPenalty,
    latePaymentPenalty,
    additionalLocalIncomeTax,
    ...(refundLocalIncomeTax > 0 ? { refundLocalIncomeTax } : {}),
    ...(localIncomeTaxNote ? { localIncomeTaxNote } : {}),
    ...(localIncomePenalty ? { localIncomePenalty } : {}),
    totalPayable,
    ...(latePaymentNotice ? { latePaymentNotice } : {}),
    steps,
  };
}
