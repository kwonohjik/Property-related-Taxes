/**
 * 주식 양도소득세 — 기한 후 신고의 법정신고기한과 감면 축 (국세기본법 §48②2호·3호라목)
 *
 * 감면율 결정은 세목 중립 leaf(`late-filing-reduction.ts`)가 한다. 이 파일은 그 leaf에 넣을 **날짜**를
 * 주식의 자산 분류에서 파생하고, 신고 1건에 여러 종목이 있을 때 어느 기한을 쓸지 정한다.
 * 화면·⑧·⑫·엔진이 같은 함수를 쓴다.
 *
 * | 구분 | 법정신고기한(역상) |
 * |---|---|
 * | 국외주식 | 다음 해 5.31. (§110① — §105① 본문 괄호가 다목을 제외해 예정신고가 없다) |
 * | 부담부증여 채무액 해당분 | 달의 말일 + 3개월 (§105①3호, 2017.1.1.부터) |
 * | §94①4호(§94② 주식·회원권 포함) | 달의 말일 + 2개월 (§105①1호) |
 * | §94①3호 가·나목 | 반기의 말일 + 2개월 (§105①2호. 2017.12.31. 이전 양도는 분기 — 법률 제14389호 부칙 §8) |
 *
 * 토·일·공휴일 연장(국세기본법 §5①)은 여기서 하지 않는다 — `resolveLateFilingReduction`·
 * `isLateFilingWithinDeadline`이 적용한다.
 */
import {
  isLateFilingWithinDeadline,
  resolveLateFilingReduction,
  type LateFilingReductionInput,
} from "../late-filing-reduction";
import { resolveSection94_4 } from "./block-shareholder-gate";
import type { StockTransferInput } from "./types/stock-transfer.types";

/**
 * 감면 표시용 echo — 감면율이 0이고 고지도 없으면 키를 싣지 않는다.
 * `type`이다(`interface`면 결과 타입과의 교차가 `Record<string, unknown>` 단언을 막는다).
 */
export type StockLateFilingEcho = {
  /** 감면 전 신고불성실가산세(10원 미만 절사) */
  grossFilingPenalty?: number;
  /** 0 · 0.2 · 0.3 · 0.5 · 0.75 */
  lateFilingReductionRate?: number;
  /** 감면 전 − 감면 후 */
  lateFilingReductionAmount?: number;
  lateFilingRuleRef?: string;
  lateFilingNotice?: string;
};

export type StockDeadlineClause = "110-1" | "105-1-3" | "105-1-1" | "105-1-2";

/** 법정신고기한을 가르는 사실 — 국내(`StockTransferInput`)·국외(`ForeignStockInput`)를 그대로 받는다 */
export type StockDeadlineFacts = Partial<
  Pick<
    StockTransferInput,
    | "burdenedGiftValuationAmount"
    | "isQualifyingBlockShareholder"
    | "blockShareholderRealEstateRatio"
    | "blockShareholderOwnershipRatio"
    | "cumulativeTransferRatio"
    | "aggregationFirstTransferDate"
    | "isHeavyRealEstateForRate"
  >
> & {
  marketType: string;
  transferDate: Date;
};

export function stockDeadlineClause(f: StockDeadlineFacts): StockDeadlineClause {
  if (f.marketType === "foreign_stock") return "110-1";
  // 3호는 「제1호 및 제2호에도 불구하고」라 먼저 본다
  if (f.burdenedGiftValuationAmount !== undefined && f.transferDate.getUTCFullYear() >= 2017) {
    return "105-1-3";
  }
  const { hasSection94_4 } = resolveSection94_4({
    transferDate: f.transferDate,
    isQualifyingBlockShareholder: f.isQualifyingBlockShareholder ?? false,
    blockShareholderRealEstateRatio: f.blockShareholderRealEstateRatio,
    blockShareholderOwnershipRatio: f.blockShareholderOwnershipRatio,
    cumulativeTransferRatio: f.cumulativeTransferRatio,
    aggregationFirstTransferDate: f.aggregationFirstTransferDate,
    isHeavyRealEstateForRate: f.isHeavyRealEstateForRate ?? false,
  });
  return f.marketType === "other_asset" || hasSection94_4 ? "105-1-1" : "105-1-2";
}

/** §105①2호 분기 예정신고의 마지막 양도연도 (2018.1.1.부터 반기 — 법률 제14389호 부칙 §1·§8) */
const QUARTERLY_PRELIMINARY_LAST_YEAR = 2017;

/** `month1`(1~12, 넘치면 다음 해) 달의 말일 */
function endOfMonth(year: number, month1: number): Date {
  return new Date(Date.UTC(year, month1, 0));
}

export function stockFinalReturnDeadline(transferDate: Date): Date {
  return endOfMonth(transferDate.getUTCFullYear() + 1, 5);
}

export function stockStatutoryDeadline(clause: StockDeadlineClause, transferDate: Date): Date {
  const y = transferDate.getUTCFullYear();
  const m = transferDate.getUTCMonth() + 1;
  if (clause === "110-1") return stockFinalReturnDeadline(transferDate);
  if (clause === "105-1-3") return endOfMonth(y, m + 3);
  if (clause === "105-1-1") return endOfMonth(y, m + 2);
  const base = y <= QUARTERLY_PRELIMINARY_LAST_YEAR ? Math.ceil(m / 3) * 3 : m <= 6 ? 6 : 12;
  return endOfMonth(y, base + 2);
}

/** 예정신고 기한의 기준 — 표시·안내·분할 게이트가 `stockStatutoryDeadline`과 같은 축을 쓴다. 국외·부담부증여는 없다 */
export function stockPreliminaryBasis(
  clause: StockDeadlineClause,
  transferDate: Date,
): "month" | "quarter" | "half" | undefined {
  if (clause === "105-1-1") return "month";
  if (clause !== "105-1-2") return undefined;
  return transferDate.getUTCFullYear() <= QUARTERLY_PRELIMINARY_LAST_YEAR ? "quarter" : "half";
}

/** 결과 echo — 기준이 없으면 키를 싣지 않는다(정상 경로와 비과세 조기 반환이 함께 쓴다) */
export function stockPreliminaryBasisEcho(f: StockDeadlineFacts): { preliminaryBasis?: "month" | "quarter" | "half" } {
  const basis = stockPreliminaryBasis(stockDeadlineClause(f), f.transferDate);
  return basis ? { preliminaryBasis: basis } : {};
}

/** 가산세 신고축 가운데 감면 판정에 쓰는 값 */
export interface StockLateFilingAxis {
  filingViolation?: "none" | "under_report" | "non_report";
  filingDate?: Date;
  lateFilingNotified?: boolean;
  unpaidTax?: number;
  paymentDeadline?: Date;
  actualPaymentDate?: Date;
}

const SPLIT_NOTICE =
  "합산하는 종목·매도 건의 법정신고기한이 서로 달라(또는 아직 지나지 않은 것이 있어) 기한이 지난 것의 감면율 중 가장 낮은 것을 신고 전체에 적용했습니다. 종목별로 감면을 나누어 적용하는지는 확인 필요. 직접 계산한 금액은 신고 단계의 「신고불성실가산세 직접 입력」에 적으면 그 금액을 씁니다.";

/** 세액이 있는 종목은 모두 기한 이내인데 기한이 지난 종목(차손·비과세·기본공제 이하)이 함께 있어 ⑧·⑫를 지난 신고 */
export const TAXABLE_WITHIN_DEADLINE_NOTICE =
  "세액이 있는 종목은 모두 법정신고기한 이내여서 무신고가산세를 계산하지 않았습니다. 기한이 지난 종목은 산출세액이 없습니다. 신고 유형을 확인하세요.";

/** 과세 종목이 하나 이상이고 그 기한이 모두 신고일 이후인가 (국세기본법 §47의2① — 기한까지 신고하지 않은 경우에만 가산세) */
export function isTaxableUnitWithinDeadline(
  axis: StockLateFilingAxis,
  unit: readonly StockDeadlineFacts[],
): boolean {
  const filingDate = axis.filingDate;
  return (
    axis.filingViolation === "non_report" &&
    !!filingDate &&
    unit.length > 0 &&
    unit.every((f) =>
      isLateFilingWithinDeadline(stockStatutoryDeadline(stockDeadlineClause(f), f.transferDate), filingDate),
    )
  );
}

/**
 * 신고 1건의 감면 입력 — **무신고**이고 신고일이 있을 때만.
 *
 * 🔑 **어느 기한을 쓰는지는 이 함수만 정한다**(Q-22 확정): 법정신고기한이 지난 종목 중 감면율이 가장 낮은 것.
 *    감면율이 갈리거나 기한이 남은 종목이 있으면 확인 필요 고지를 붙인다. 모든 종목이 기한 이내면 감면 축이 없다
 *    (⑧·⑫가 그 신고를 막는다. 세액 없는 종목만 기한이 지난 합산은 `isTaxableUnitWithinDeadline`이 먼저 거른다).
 *
 * @param unit 이 신고의 과세 종목
 */
export function pickStockLateFiling(
  axis: StockLateFilingAxis,
  unit: readonly StockDeadlineFacts[],
): { lateFiling?: LateFilingReductionInput; ruleRef?: string; notice?: string; rateSplit?: true } {
  const filingDate = axis.filingDate;
  if (axis.filingViolation !== "non_report" || !filingDate) return {};

  const unpaid =
    (axis.unpaidTax ?? 0) > 0 && axis.paymentDeadline
      ? { amount: axis.unpaidTax!, paidOn: axis.actualPaymentDate }
      : undefined;
  const past = unit.flatMap((facts) => {
    const clause = stockDeadlineClause(facts);
    const statutoryDeadline = stockStatutoryDeadline(clause, facts.transferDate);
    if (isLateFilingWithinDeadline(statutoryDeadline, filingDate)) return [];
    const lateFiling: LateFilingReductionInput = {
      statutoryDeadline,
      actualFilingDate: filingDate,
      // 국외주식은 예정신고 제도가 없어 3호라목이 성립하지 않는다 — 넘기지 않는다
      ...(clause === "110-1" ? {} : { finalReturnDeadline: stockFinalReturnDeadline(facts.transferDate) }),
      priorAssessmentNotified: axis.lateFilingNotified ?? false,
      ...(unpaid ? { unpaid } : {}),
    };
    return [{ lateFiling, reduction: resolveLateFilingReduction(lateFiling) }];
  });
  if (past.length === 0) return {};

  const lowest = past.reduce((a, b) => (b.reduction.rate < a.reduction.rate ? b : a));
  const split = past.length < unit.length || past.some((p) => p.reduction.rate !== lowest.reduction.rate);
  const notice = [lowest.reduction.notice, split ? SPLIT_NOTICE : undefined].filter(Boolean).join(" ");
  return {
    lateFiling: lowest.lateFiling,
    ruleRef: lowest.reduction.ruleRef,
    ...(notice ? { notice } : {}),
    ...(split ? { rateSplit: true as const } : {}),
  };
}
