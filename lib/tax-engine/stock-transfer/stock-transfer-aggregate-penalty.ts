/**
 * 다종목 합산 — **가산세 신고-단위 산정** 헬퍼
 *
 * 가산세는 「국세의 과세표준 **신고**」 단위로 걸린다(국세기본법 §47조의2·§47조의3·§47조의4).
 * 종목마다 매겨 합산하면 ① 국외 종목이 신고축 필드를 갖지 않아 **0으로 빠지고**
 * ② base 를 신고 단위 「과소신고납부세액등」으로 계산할 수 없다.
 *
 * 부동산 정본도 같은 구조다 — 자산별로 합산하는 것은 §114조의2 **환산가액적용가산세**
 * (자산 고유)뿐이고, 신고불성실·납부지연은 `transfer-tax-aggregate.ts` 의
 * `filingUnitPenaltyDetail` 이 **신고 단위 결정세액에 1회** 매긴다.
 */

import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";
import {
  isForeignStockItem,
  type AggregateStockItemInput,
} from "./foreign-stock-aggregate-adapter";
import type { FraudPortionSplit } from "../transfer-tax-penalty";
import { LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE } from "../late-payment-period";
import { floorTen } from "./stock-transfer-helpers";
import {
  FILING_PENALTY_BASE_ERA_NOTICE,
  stockFilingPenaltyEraNotice,
} from "../data/filing-penalty-base-era";
import { ELECTRONIC_FILING_CREDIT_NOT_APPLIED_NOTICE } from "../data/electronic-filing-credit-scope";
import { REVISED_FILING_NOT_COMPUTED_NOTICE } from "../data/revised-filing-notice";
import {
  computeStockFilingPenalty,
  computeStockLatePaymentPenalty,
  stockLatePaymentPeriodNotice,
  deadlineFactsBySale,
  type FilingAxisFields,
} from "./stock-transfer-finalize";
import {
  applyStockManualPenalty,
  mergeStockFilingAxis,
  routeStockPenaltyNotices,
  STOCK_MANUAL_PENALTY_EXEMPT_NOTICE,
  STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE,
  type StockAppliedPenalty,
  type StockAutoPenalty,
  type StockManualPenaltyEcho,
} from "./stock-filing-unit";
import { isTaxableUnitWithinDeadline, TAXABLE_WITHIN_DEADLINE_NOTICE } from "./stock-late-filing";
import type { StockDeadlineFacts, StockLateFilingEcho } from "./stock-late-filing";

/**
 * 신고 1건의 가산세 축 — 없으면 `undefined`.
 *
 * 가산세는 「국세의 과세표준 **신고**」 단위로 걸리므로(국세기본법 §47조의2·§47조의3·§47조의4)
 * 신고에 하나다. 국내·국외를 가르지 않는다 — 국외주식도 §94① 양도소득이라 **§110①
 * 확정신고가 직접** 걸려 **같은 신고**이기 때문이다(§118의8 준용이 아니다 — §118의2의
 * 「국외자산」에서 3호·4호가 삭제돼 국외주식은 그 조문의 적용대상이 아니다).
 *
 * 🔑 **「무엇을 선언했는가」로 고른다 — 「국내인가」가 아니다.** 신고불성실은 위반을 선언한 종목에서,
 *    납부지연(§47조의4①1호 — §47조의2·§47조의3이 요건이 아니다)은 그 입력을 든 종목에서 **따로** 고른다
 *    (`mergeStockFilingAxis` — ST-55: 한 종목에서만 고르면 다른 종목의 납부지연이 빠지고 순서에 의존했다).
 * 둘 다 없으면 정상신고 — 국내 종목을 대표로 돌려도 가산세는 0이다(축 필드 echo용).
 */
export function pickFilingAxisInput(
  inputs: AggregateStockItemInput[],
): FilingAxisFields | undefined {
  return (
    mergeStockFilingAxis(inputs) ??
    inputs.find((i): i is StockTransferInput => !isForeignStockItem(i))
  );
}

/**
 * 종목별 가산세를 **0으로 돌린다** — 신고 단위 1회 산정이라 종목에 귀속되지 않는다.
 *
 * 종전에는 종목마다 `finalizeStockTax` 가 매긴 값을 합산했는데, 그러면 ① 국외 종목은
 * 신고축 필드가 없어 **0으로 빠지고**(혼합 신고에서 국외 소득분 가산세 누락) ② base 가
 * 종목별 산출세액이라 「과소신고납부세액등」을 신고 단위로 계산할 수 없었다.
 * 부동산 정본도 신고불성실·납부지연은 **신고 단위 1회**로 낸다
 * (`transfer-tax-aggregate.ts` `filingUnitPenaltyDetail`).
 *
 * 전자신고 세액공제(조특법 §104의8①)도 신고 한 건에 한 번이라 종목에서는 0이다 — 합계에서만 뺀다.
 */
export function stripItemPenalties(items: StockTransferResult[]): StockTransferResult[] {
  return items.map((r) => {
    /**
     * 🔑 비과세 종목은 건드리지 않는다 — `applyExemptZeroing`이 `finalTax`를 0으로 **강제**해
     * 두었고 `calculatedTax`는 echo 로 남는다(§94①3 가목 2) 반대해석 등). 아래 식으로 다시 쓰면
     * 비과세 종목에 세액이 되살아난다(anchor AG-EX-4가 이 회귀를 잡는다).
     */
    if (r.isExempt) {
      // 직접 입력 가산세는 신고 단위에서 적용하므로 「비과세라 반영하지 않았다」는 종목 고지는 걷는다
      return {
        ...r,
        manualPenalty: undefined,
        warnings: (r.warnings ?? []).filter((w) => w !== STOCK_MANUAL_PENALTY_EXEMPT_NOTICE),
      };
    }
    // 가산세·전자신고 공제를 뺀 종목 결정세액 — 산출세액 − 외국납부세액공제
    const determinedTax = Math.max(0, floorTen(r.calculatedTax - (r.foreignDetail?.foreignTaxCreditApplied ?? 0)));
    return {
      ...r,
      underReportPenalty: 0,
      latePaymentPenalty: 0,
      electronicFilingCredit: 0,
      manualPenalty: undefined,
      // 감면 echo 도 신고 단위 값이다
      grossFilingPenalty: undefined,
      lateFilingReductionRate: undefined,
      lateFilingReductionAmount: undefined,
      lateFilingRuleRef: undefined,
      lateFilingNotice: undefined,
      determinedTax,
      finalTax: determinedTax,
      // 값과 함께 **신고 단위 고지도** 걷는다 — 안 그러면 「가산세 0인데 가산세 고지」가 남는다
      // (메모리 `feedback_engine_result_display_drift`).
      warnings: (r.warnings ?? []).filter(
        (w) =>
          w !== FILING_PENALTY_BASE_ERA_NOTICE &&
          w !== LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE &&
          w !== STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE &&
          w !== ELECTRONIC_FILING_CREDIT_NOT_APPLIED_NOTICE &&
          w !== REVISED_FILING_NOT_COMPUTED_NOTICE,
      ),
    };
  });
}

/**
 * 이 신고의 과세 종목 — 기한 후 신고 감면의 법정신고기한을 정하는 범위(`results[i]`는 `inputs[i]`의 결과).
 * 분할 매도는 매도 건마다 기한이 다를 수 있어 매도일별로 편다.
 */
export function taxableFilingUnit(
  inputs: AggregateStockItemInput[],
  results: StockTransferResult[],
): StockDeadlineFacts[] {
  return inputs.filter((_, i) => results[i].calculatedTax > 0 && !results[i].isExempt).flatMap(deadlineFactsBySale);
}

/**
 * 신고 단위 가산세 1회 산정 — 축을 든 종목이 하나도 없으면 0.
 *
 * 🔴 G-46: 금액뿐 아니라 **기준금액·적용 조문·가목나목 분해**도 돌려준다. 종전에는
 * `{filing, late}`만 돌려줘 다종목 신고에서는 「기준금액 × 세율」 산식과 적용 조문이 화면에서
 * 통째로 사라졌다 — 종목별 결과는 `stripItemPenalties`가 0으로 만들어 상세 카드가 조기반환하고,
 * 합산 카드에는 금액 2행뿐이었다. 사용자가 「산출세액 × 세율」로 오해하는 것을 막으려고
 * base 를 싣는다는 것이 상세 카드의 존재 이유인데, 그 이유가 다종목에서만 사라져 있었다.
 */
export function computeFilingUnitPenalty(
  determinedTotal: number,
  axis: FilingAxisFields | undefined,
  unit: readonly StockDeadlineFacts[],
): StockAppliedPenalty & {
  /** 납부지연가산세 끝일의 확인 필요 고지 */
  lateNotice?: string;
} {
  if (!axis) return { filing: 0, late: 0, penaltyBase: 0, ruleRef: "" };
  const lateNotice = stockLatePaymentPeriodNotice(axis);
  const late = computeStockLatePaymentPenalty(axis);
  let auto: StockAutoPenalty;
  if (isTaxableUnitWithinDeadline(axis, unit)) {
    auto = {
      filing: 0,
      late,
      penaltyBase: 0,
      ruleRef: "",
      lateFilingEcho: { lateFilingNotice: TAXABLE_WITHIN_DEADLINE_NOTICE },
    };
  } else {
    const filing = computeStockFilingPenalty(determinedTotal, axis, unit);
    auto = {
      filing: filing.penalty,
      late,
      penaltyBase: filing.penaltyBase,
      ruleRef: filing.ruleRef,
      ...(filing.fraudSplit ? { fraudSplit: filing.fraudSplit } : {}),
      ...(filing.lateFilingEcho ? { lateFilingEcho: filing.lateFilingEcho } : {}),
    };
  }
  // 직접 입력(Q-12)은 자동 계산을 끝까지 한 뒤 덮는다 — 기한 이내라 자동 0이어도 입력 금액이 우선이다
  return { ...applyStockManualPenalty(axis, auto), ...(lateNotice ? { lateNotice } : {}) };
}

/**
 * 🔴 G-46: 신고 단위 가산세의 **표시용 echo**만 뽑는다.
 *
 * 가산세가 0이면 왜 0인지의 고지 말고는 싣지 않는다 — 「가산세 0인데 기준금액·조문 배지」가 남으면
 * `stripItemPenalties`가 warnings에서 조문을 걷어내는 것과 반대 방향의 드리프트가 된다
 * (메모리 `feedback_engine_result_display_drift`).
 */
export function penaltyEcho(u: ReturnType<typeof computeFilingUnitPenalty>): StockLateFilingEcho & {
  penaltyBase?: number;
  penaltyRuleRef?: string;
  fraudSplit?: FraudPortionSplit;
} {
  if (u.filing <= 0) {
    const notice = u.lateFilingEcho?.lateFilingNotice;
    return notice ? { lateFilingNotice: notice } : {};
  }
  return {
    ...(u.penaltyBase !== undefined ? { penaltyBase: u.penaltyBase } : {}),
    ...(u.ruleRef ? { penaltyRuleRef: u.ruleRef } : {}),
    ...(u.fraudSplit ? { fraudSplit: u.fraudSplit } : {}),
    ...u.lateFilingEcho,
  };
}

/**
 * 납부지연 끝일의 확인 필요 고지(`latePaymentPeriodNotice`)도 신고 단위 1회라 여기서 함께 싣는다.
 *
 * 2015.7.1. 전 양도분 가산세 **시기 고지** echo (V-18, 계획서 `stock-penalty-base-guideline-v15.plan.md` Q-2 a) — 세액 불변.
 *
 * 가산세는 신고 단위 1회라 시기도 신고 단위로 한 번만 싣는다(종목 행에는 `stripItemPenalties`가 걷어낸다). 신고 안에 종전 양도일 종목이
 * 하나라도 있으면 «가장 이른 양도일»로 판정한다. 위반 선언은 가산세 축을 든 종목(`pickFilingAxisInput`)의 값이다.
 */
export function penaltyEraEcho(
  u: ReturnType<typeof computeFilingUnitPenalty>,
  inputs: AggregateStockItemInput[],
): StockManualPenaltyEcho & { penaltyEraNotice?: string; latePaymentPeriodNotice?: string } {
  const axis = pickFilingAxisInput(inputs);
  let earliest: Date | undefined;
  for (const i of inputs) {
    const d = i.transferDate;
    if (d instanceof Date && (!earliest || d.getTime() < earliest.getTime())) earliest = d;
  }
  // 직접 입력한 항목의 고지는 `manualPenalty` 안(자동 금액 쪽)에만 둔다 — 적용 금액이 0이어도 echo는 싣는다
  const notices = routeStockPenaltyNotices(u.manualPenalty, {
    eraNotice: stockFilingPenaltyEraNotice({
      filingViolation: axis?.filingViolation,
      transferDate: earliest,
      penalty: u.manualPenalty?.filing?.autoAmount ?? u.filing,
    }),
    periodNotice: u.lateNotice,
  });
  return {
    ...(notices.eraNotice ? { penaltyEraNotice: notices.eraNotice } : {}),
    ...(notices.periodNotice ? { latePaymentPeriodNotice: notices.periodNotice } : {}),
    ...(notices.manualPenalty ? { manualPenalty: notices.manualPenalty } : {}),
  };
}

/** 합산 계산 본체 — 이월과세 A/B가 **이미 확정된** 입력을 받는다. */
