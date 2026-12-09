/** (Phase 3) 재산사용 및 용역제공 등에 따른 이익의 증여 (§42 · 시행령 §32) */
import { GIFT } from "../legal-codes";
import { applyRateFraction, safeMultiplyThenDivide } from "../tax-utils";
import { resolveFreeLoanRate } from "../data/gift-deemed-rates";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, PropertyServiceUseInput } from "./types";
import { sameClauseAggregate } from "./same-clause-43-2";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { resolvePsuEraExclusion } from "./property-service-use-era";

const FREE_USE_THRESHOLD = 10_000_000; // §32②1호 무상사용·용역 = 1천만원

/**
 * 시행령 §32①: 무상(1호)=시가 상당액 / 저가사용·용역제공받음(2호)=시가−대가 / 고가사용하게함·용역제공(3호)=대가−시가.
 * 기준금액(§32②): 무상=1천만원 / 저가·고가=시가의 100분의 30. 미만이면 제외.
 */
export function calcPropertyServiceUseGift(input: PropertyServiceUseInput): DeemedGiftResult {
  const { subType, marketValue } = input;
  const consideration = input.consideration ?? 0;

  // 행위시법 — 상증령 §32(신) 시행(2016.2.5.) 전 증여는 요건이 달라 현행 산식으로 계산하지 않는다(⑧도 같은 술어).
  const eraExclusion = resolvePsuEraExclusion(input.giftDate?.toISOString().slice(0, 10));
  if (eraExclusion) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, eraExclusion);

  // §42③ — 특수관계인이 아닌 자 간의 거래는 «거래의 관행상 정당한 사유가 없는 경우에 한정»해 §42①을 적용한다.
  //   isRelatedParty 미전달은 특수관계인(종전 동작) — §35·§37·§41의4와 같은 술어.
  if (input.isRelatedParty === false && input.hasJustifiableReason) {
    return {
      type: "property_service_use",
      applied: false,
      deemedGiftValue: 0,
      breakdown: [{ label: "상증법 §42③ — 거래관행상 정당한 사유 (비특수관계인)", amount: 0 }],
      exclusionReason: "거래관행상 정당한 사유 (비특수관계인)",
      legalBasis: GIFT.PROPERTY_SERVICE_USE,
    };
  }

  let raw: number;
  let threshold: number;
  let note: string;
  let collateralSteps: CalculationStep[] = [];
  if (subType === "free_use" && input.collateralLoan) {
    // 영 §32①1호 가목 — 무상담보 금전 차입: 차입금 × 차입일 적정 이자율 − 실제 지급이자. 기준금액은 같은 호의 1천만원.
    //   차입일 = 증여일. 증여일이 없으면 율을 정할 수 없다 — 현행 율로 대신하지 않고 막는다(자동 fallback 금지).
    if (!input.giftDate) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, "무상담보 차입이익은 차입일(증여일)의 적정 이자율이 필요합니다 (상증령 §32①1호 가목)");
    const { loanAmount, actualInterest } = input.collateralLoan;
    const rate = resolveFreeLoanRate(input.giftDate.toISOString().slice(0, 10));
    const applied = applyRateFraction(loanAmount, rate.numer, rate.denom);
    raw = applied - actualInterest;
    threshold = FREE_USE_THRESHOLD;
    note = "§42①1호 무상담보 차입 (영 §32①1호 가목)";
    collateralSteps = [
      { label: "차입금", amount: loanAmount, lawRef: GIFT.PROPERTY_SERVICE_USE_COLLATERAL },
      {
        label: `적정이자율 ${(rate.numer * 100) / rate.denom}% 적용액`,
        amount: applied,
        note: "차입일(증여일)의 적정 이자율 (상증령 §32①1호 가목 → 상증령 §31의4① 본문)",
      },
      { label: "실제 지급하였거나 지급할 이자", amount: -actualInterest },
    ];
  } else if (subType === "free_use") {
    raw = marketValue; // 무상 = 시가 상당액
    threshold = FREE_USE_THRESHOLD;
    note = "§42①1호 무상사용·용역제공받음";
  } else if (subType === "low_price") {
    raw = marketValue - consideration; // 저가 = 시가 − 대가
    threshold = safeMultiplyThenDivide(marketValue, 30, 100);
    note = "§42①1·3호 저가사용·용역제공받음";
  } else {
    raw = consideration - marketValue; // 고가 = 대가 − 시가
    threshold = safeMultiplyThenDivide(marketValue, 30, 100);
    note = "§42①2·4호 고가사용하게함·용역제공";
  }
  // §43²·영 §32의4 10호 — 금액기준(무상 1천만원)에만 1년 이내 같은 호 선행 이익을 더한다(과세액은 당해 raw).
  //   저가·고가의 기준은 「시가의 100분의 30에 상당하는 가액」뿐이라 정책 (a)상 합산하지 않는다.
  const agg =
    subType === "free_use"
      ? sameClauseAggregate(input.giftDate, input.priorSameClauseGains, raw, { amount: "1천만원", unit: "같은 호" })
      : { total: raw, row: undefined };
  const applied = raw > 0 && agg.total >= threshold;
  const value = applied ? raw : 0;

  const breakdown: CalculationStep[] = [
    ...(collateralSteps.length
      ? collateralSteps
      : [{ label: subType === "free_use" ? "재산사용·용역 시가 상당액" : "시가", amount: marketValue, lawRef: GIFT.PROPERTY_SERVICE_USE }]),
    ...(subType === "free_use" ? [] : [{ label: "대가", amount: consideration }]),
    { label: "이익", amount: raw },
    { label: subType === "free_use" ? "기준금액 (1천만원)" : "기준금액 (시가 30%)", amount: threshold },
    { label: "증여재산가액", amount: value, lawRef: GIFT.PROPERTY_SERVICE_USE, note },
    ...(agg.row ? [agg.row] : []),
  ];
  return {
    type: "property_service_use",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason: applied ? undefined : subType === "free_use" ? "이익이 기준금액(1천만원) 미만" : "이익이 기준금액(시가 30%) 미만",
    legalBasis: GIFT.PROPERTY_SERVICE_USE,
    thresholdEcho: { gain: value, threshold },
  };
}
