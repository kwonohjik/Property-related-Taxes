/**
 * ⑭ 매수자 부담 양도소득세 합산 — route의 양도가액 치환 (계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.3)
 *
 * 부담세액을 구해 합산 양도가액으로 엔진 입력을 **다시 만든다**(`buildTransferEngineInput`이 양도가액을 다른 입력에도 옮긴다).
 * 이후 단계(12억 판정·환산 분자·이월과세 비교)는 합산 뒤 금액만 읽는다.
 *
 * 비교 계산(완화 대상 가정 · 같은 날 권리 보유 가정)은 조건이 달라 부담세액도 다르다 — `vary`를 넘겨 처음부터 다시 푼다.
 */
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import {
  BUYER_PAID_TAX_MESSAGES,
  buyerPaidTaxIssue,
  buyerPaidTaxScopeOf,
  isBuyerPaidTaxRequested,
} from "@/lib/calc/buyer-paid-tax-scope";
import { ROW_COUNT_EXCLUSION_TYPES } from "@/lib/calc/house-count-exclusion-rows";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import { LONG_RESIDENCE_MAX_PRICE } from "@/lib/tax-engine/long-residence-basic-deduction";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { resolveBuyerPaidTax, type BuyerPaidTaxAddition } from "@/lib/tax-engine/transfer-buyer-paid-tax";

export interface BuyerPaidTaxSolution {
  /** 합산 양도가액으로 만든 엔진 입력 */
  input: TransferTaxInput;
  echo: BuyerPaidTaxAddition;
}

export type BuyerPaidTaxSolver = (vary?: (i: TransferTaxInput) => TransferTaxInput) => BuyerPaidTaxSolution;

/** 토글이 꺼져 있으면 undefined. 범위 밖은 ⑫가 막지만 여기서도 같은 술어로 던진다. */
export function createBuyerPaidTaxSolver(
  body: Record<string, unknown>,
  args: {
    contractPrice: number;
    transferDate: Date;
    rates: TaxRatesMap;
    buildInput: (transferPrice: number) => TransferTaxInput;
  },
): BuyerPaidTaxSolver | undefined {
  if (!isBuyerPaidTaxRequested(body)) return undefined;
  const found = buyerPaidTaxIssue(body);
  if (found) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, found.message, { path: found.path });
  const scope = buyerPaidTaxScopeOf(body)!;
  // 명부 행의 §99의4·§98의9 선언은 주택 수 제외라 「고른 감면」으로 세지 않는다
  const reductions = (body.reductions as { type: string }[] | undefined) ?? [];
  const severalReductions = reductions.filter((r) => !ROW_COUNT_EXCLUSION_TYPES.has(r.type)).length >= 2;

  return (vary = (i) => i) => {
    // 신고불성실·납부지연 가산세는 합산 대상이 아니다 — 합산이 끝난 양도가액으로 호출부가 한 번 계산한다
    const calcAt = (price: number) => {
      const r = calculateTransferTax(
        { ...vary(args.buildInput(price)), filingPenaltyDetails: undefined, delayedPaymentDetails: undefined },
        args.rates,
      );
      if (r.penaltyTax > 0)
        throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, BUYER_PAID_TAX_MESSAGES.building_penalty, { path: "buyerPaysTransferTax" });
      return r;
    };
    const taxAt = (price: number) => {
      const r = calcAt(price);
      return scope === "income_only" ? r.determinedTax : r.determinedTax + r.localIncomeTax + (r.ruralSurtax ?? 0);
    };
    const echo = resolveBuyerPaidTax({ transferDate: args.transferDate, contractPrice: args.contractPrice, scope, taxAt, severalReductions });
    if (scope === "with_surtaxes") {
      // 전부 합산은 합산 뒤 세액이, 1회 합산은 합산 전 세액이 부담세액이다
      const rural = calcAt(echo.mode === "full" ? echo.adjustedTransferPrice : echo.contractPrice).ruralSurtax ?? 0;
      if (rural > 0) echo.ruralSurtaxIncluded = rural;
    }
    if (echo.contractPrice <= LONG_RESIDENCE_MAX_PRICE && echo.adjustedTransferPrice > LONG_RESIDENCE_MAX_PRICE && calcAt(echo.contractPrice).longResidenceDeduction)
      echo.longResidencePriceExceeded = true;
    return { input: vary(args.buildInput(echo.adjustedTransferPrice)), echo };
  };
}
