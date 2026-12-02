/** (9) 감자에 따른 이익의 증여 (§39의2) — 저가소각(①1호) / 고가소각(①2호) */
import { GIFT, STOCK } from "../legal-codes";
import { applyRate, safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, CapitalDecreaseInput } from "./types";
import { sameClauseAggregate } from "./same-clause-43-2";
import { calcCapitalDecreaseMulti } from "./capital-decrease-multi";
import { highDecreaseNetPerShare } from "./capital-helpers";

const ABSOLUTE_THRESHOLD = 300_000_000;

/** §29의2② 기준금액 3억(차액 30%↑면 0) — 3억 쪽에만 §43² 1년 이내 같은 호 선행 이익을 더한다 */
function meetsDecreaseThreshold(input: CapitalDecreaseInput, gain: number, ratioMet: boolean) {
  const agg = sameClauseAggregate(input.giftDate, input.priorSameClauseGains, gain);
  return { met: gain > 0 && (ratioMet || agg.total >= ABSOLUTE_THRESHOLD), row: agg.row };
}

export function calcCapitalDecreaseGift(input: CapitalDecreaseInput): DeemedGiftResult {
  // 멀티(불균등 감자 N:N) 모드 dispatch — shareholders 존재 시
  if (input.shareholders && input.shareholders.length > 0) return calcCapitalDecreaseMulti(input);
  return (input.caseType ?? "low") === "high" ? decreaseHigh(input) : decreaseLow(input);
}

/** ①1호 저가소각 (시행령 §29의2①1) */
function decreaseLow(input: CapitalDecreaseInput): DeemedGiftResult {
  const { sharePrice } = input;
  const redemptionPrice = input.redemptionPrice ?? 0;
  const totalRedeemedShares = input.totalRedeemedShares ?? 0;
  const majorPostRatio = input.majorPostRatio ?? { numer: 0, denom: 1 };
  const relatedRedeemedShares = input.relatedRedeemedShares ?? 0;

  const diff = sharePrice - redemptionPrice;
  // 이익 = 차액 × 관련감자수 × 감자후지분비율 (총감자 × related/총감자 = related)
  const base = diff > 0 ? safeMultiply(diff, relatedRedeemedShares) : 0;
  const gain = safeMultiplyThenDivide(base, majorPostRatio.numer, majorPostRatio.denom);
  const ratioMet = diff >= applyRate(sharePrice, 0.3);
  const threshold = ratioMet ? 0 : ABSOLUTE_THRESHOLD;
  const gate = meetsDecreaseThreshold(input, gain, ratioMet);
  const applied = gate.met;
  const value = applied ? gain : 0;

  const breakdown: CalculationStep[] = [
    { label: "감자주식 1주당 평가액", amount: sharePrice, lawRef: GIFT.CAPITAL_DECREASE },
    { label: "소각 시 지급한 1주당 금액", amount: redemptionPrice },
    { label: "1주당 차액", amount: diff },
    { label: "총감자 주식수", amount: totalRedeemedShares },
    { label: "대주주등 특수관계인 감자 주식수", amount: relatedRedeemedShares },
    { label: "증여재산가액 (차액 × 관련 감자주식수 × 감자후 지분비율)", amount: value, lawRef: GIFT.CAPITAL_DECREASE, note: `§39의2①1호 저가소각 · 계산방법 ${GIFT.CAPITAL_DECREASE_CALC}1호 · 기준금액 ${GIFT.CAPITAL_DECREASE_THRESHOLD}` },
    ...(gate.row ? [gate.row] : []),
  ];
  return {
    type: "capital_decrease",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason: applied ? undefined : `이익이 기준금액(3억, 차액 30%↑ 시 0) 미만 — ${GIFT.CAPITAL_DECREASE_THRESHOLD}`,
    legalBasis: GIFT.CAPITAL_DECREASE,
    thresholdEcho: { gain, threshold },
  };
}

/** ①2호 고가소각 (시행령 §29의2①2 — 평가액이 액면가 미달 한정) */
function decreaseHigh(input: CapitalDecreaseInput): DeemedGiftResult {
  const { sharePrice } = input;
  const redemptionPrice = input.redemptionPrice ?? 0;
  const ownRedeemedShares = input.ownRedeemedShares ?? 0;
  const faceValue = input.faceValue;
  const acquisitionPrice = input.acquisitionPricePerShare;

  const diff = redemptionPrice - sharePrice; // 고가: 소각가 > 평가
  const gain = diff > 0 ? safeMultiply(diff, ownRedeemedShares) : 0;
  const ratioMet = diff >= applyRate(sharePrice, 0.3);
  const threshold = ratioMet ? 0 : ABSOLUTE_THRESHOLD;
  const gate = meetsDecreaseThreshold(input, gain, ratioMet); // 30%·3억은 차감 전 이익으로 판정
  // §29의2①2호 한정: 1주당 평가액이 액면가액에 미달하는 경우만 과세.
  // (고가소각=대가>평가이므로 "대가<액면 시 대가 기준" 단서는 이 구간에서 무영향 — 멀티 경로와 동일 게이트.)
  const faceGateFail = faceValue == null || sharePrice >= faceValue;
  // §4의2③ — 의제배당(소득세법 §17②1호)으로 과세되는 몫은 증여재산가액에서 뺀다
  const netPerShare = highDecreaseNetPerShare(redemptionPrice, sharePrice, acquisitionPrice);
  const dividendPerShare = diff > 0 ? diff - netPerShare : 0;
  const netGain = safeMultiply(netPerShare, ownRedeemedShares);
  const dividendAllTaxed = !faceGateFail && gate.met && netGain === 0;
  const applied = !faceGateFail && gate.met && netGain > 0;
  const value = applied ? netGain : 0;

  const breakdown: CalculationStep[] = [
    { label: "소각 시 지급한 1주당 금액", amount: redemptionPrice, lawRef: GIFT.CAPITAL_DECREASE },
    { label: "감자주식 1주당 평가액", amount: sharePrice },
    { label: "1주당 액면가액", amount: faceValue ?? 0, note: `${GIFT.CAPITAL_DECREASE_CALC}2호 — 평가액 < 액면가액 한정` },
    { label: "1주당 차액", amount: diff },
    acquisitionPrice == null
      ? { label: "1주당 취득가액", amount: 0, note: `미입력 — 의제배당(${STOCK.SECTION_17_2_1_DEEMED_DIVIDEND_REDUCTION}) 차감 없이 계산(확인 필요)` }
      : { label: "1주당 취득가액", amount: acquisitionPrice },
    ...(dividendPerShare > 0
      ? [{ label: "1주당 의제배당 과세분 (차감)", amount: dividendPerShare,
          note: `소각 대가 − 취득가액 — ${STOCK.SECTION_17_2_1_DEEMED_DIVIDEND_REDUCTION}로 과세되는 몫은 증여재산에서 제외(${GIFT.DONEE_INCOME_OR_CORP_TAXED})` }]
      : []),
    { label: "해당 주주등 감자 주식수", amount: ownRedeemedShares },
    { label: dividendPerShare > 0 ? "증여재산가액 (의제배당 차감 후 차액 × 해당 감자주식수)" : "증여재산가액 (차액 × 해당 감자주식수)", amount: value, lawRef: GIFT.CAPITAL_DECREASE, note: `§39의2①2호 고가소각 · 계산방법 ${GIFT.CAPITAL_DECREASE_CALC}2호 · 기준금액 ${GIFT.CAPITAL_DECREASE_THRESHOLD}` },
    ...(gate.row ? [gate.row] : []),
  ];
  return {
    type: "capital_decrease",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason: applied
      ? undefined
      : faceGateFail
        ? `고가소각: 평가액이 액면가 이상(${GIFT.CAPITAL_DECREASE_CALC}2호 미충족)`
        : dividendAllTaxed
          ? `차액 전부가 의제배당(${STOCK.SECTION_17_2_1_DEEMED_DIVIDEND_REDUCTION})으로 과세 — ${GIFT.DONEE_INCOME_OR_CORP_TAXED}`
          : `이익이 기준금액(3억, 차액 30%↑ 시 0) 미만 — ${GIFT.CAPITAL_DECREASE_THRESHOLD}`,
    legalBasis: GIFT.CAPITAL_DECREASE,
    thresholdEcho: { gain, threshold },
  };
}
