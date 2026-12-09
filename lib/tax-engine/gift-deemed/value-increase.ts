/** (Phase 3) 재산 취득 후 재산가치 증가에 따른 이익의 증여 (§42의3 · 시행령 §32의3) */
import { differenceInYears, parseISO, addYears, isAfter } from "../utc-date";
import { GIFT } from "../legal-codes";
import { safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type {
  DeemedGiftResult,
  ValueIncreaseAcquisitionCause,
  ValueIncreaseInput,
  ValueIncreaseReason,
} from "./types";

const ABSOLUTE_THRESHOLD = 300_000_000;

/**
 * 사유발생일 2016.1.1. 전 차단 — ⑧(`gift-deemed-validate-phase3.ts`)·⑫(`gift-deemed-input-required-refines.ts`)
 * 공용 leaf(사용자 결정 2026-12-09). §42의3은 법률 제13557호(2016.1.1. 시행) 신설이고 부칙 제2조는
 * 「시행 이후 … 증여받는 경우부터」 적용한다. 그 전에는 구 §42④였고, 구 §42④는 수증자(미성년자 등)·
 * 취득사유(타인으로부터 증여)·증가사유(상장·합병 포함)가 달라 현행 산식으로 계산할 수 없다.
 * 판정일은 사유발생일 — 이익은 사유발생일 현재로 계산하고(§42의3②), 구 §42④도
 * 「재산가치증가사유가 발생하는 분부터」 적용했다(법률 제7010호 부칙 제8조③).
 */
export const VI_PRE2016_BLOCK_MESSAGE =
  "재산가치증가사유 발생일이 2016.1.1. 전이면 계산하지 않습니다 — 그 전에는 구 상증법 §42④가 적용되어 수증자·취득사유·증가사유가 현행 §42의3과 다릅니다";
export function valueIncreasePre2016Blocked(eventDate: string | undefined): boolean {
  return !!eventDate && /^\d{4}-\d{2}-\d{2}/.test(eventDate) && eventDate.slice(0, 10) < "2016-01-01";
}

/** §42의3①1·2·3호 취득사유 라벨 */
const CAUSE_LABEL: Record<ValueIncreaseAcquisitionCause, string> = {
  gift: "특수관계인 증여 (§42의3①1호)",
  inside_info: "내부정보 유상취득 (§42의3①2호)",
  borrowed_funds: "차입·담보차입 자금 취득 (§42의3①3호)",
  non_related: "특수관계인이 아닌 자로부터 취득 (§42의3③)",
};

/** 시행령 §32의3① 재산가치증가사유 라벨 (1호는 4개 세분 — 법령상 동일 1호) */
const REASON_LABEL: Record<ValueIncreaseReason, string> = {
  development: "개발사업 시행 (영§32의3①1호)",
  form_change: "형질변경 (영§32의3①1호)",
  partition: "공유물 분할 (영§32의3①1호)",
  license: "사업 인가·허가 (영§32의3①1호)",
  kotc_registration: "한국금융투자협회 등록 (영§32의3①2호)",
  konex_listing: "코넥스시장 상장 (영§32의3①3호)",
  similar: "그 밖의 유사 사유 (영§32의3①4호)",
};

/**
 * 시행령 §32의3③: 이익 = 해당 재산가액 − 취득가액 − 통상적 가치상승분 − 가치상승기여분.
 * 기준금액(§32의3②) = MIN((취득가액+통상상승분+기여분) × 30%, 3억). 미만이면 제외.
 * 과세요건(집행기준 42의3-32의3-2·-4): 취득일부터 5년 이내 사유 발생(§42의3①)·특수관계인으로부터
 * 취득(①각 호) — §42의3③(거짓이나 그 밖의 부정한 방법)이면 기간 제한이 없고 비특수관계인에도 적용.
 * 날짜를 넣지 않으면 기간은 판정하지 않는다(종전 동작). 가치증가사유 라벨은 echo 전용.
 */
export function calcValueIncreaseGift(input: ValueIncreaseInput): DeemedGiftResult {
  const { currentValue, acquisitionCost, normalIncrease, contribution } = input;
  const { acquisitionCause, valueIncreaseReason, acquisitionDate, eventDate, isFraudulent } = input;
  const raw = currentValue - acquisitionCost - normalIncrease - contribution;
  const value0 = raw > 0 ? raw : 0;

  const hasDates = !!acquisitionDate && !!eventDate;
  const holdingYears = hasDates ? differenceInYears(parseISO(eventDate!), parseISO(acquisitionDate!)) : undefined;
  // "5년 이내"는 일수 기준 판정 — differenceInYears(절사)로 5년10개월을 '이내'로 오판하지 않도록.
  const withinFiveYears = hasDates
    ? !isAfter(parseISO(eventDate!), addYears(parseISO(acquisitionDate!), 5))
    : undefined;

  // §42의3③이 아니면 ① 요건(5년·특수관계인)이 과세요건이다.
  const requirementExclusion = isFraudulent
    ? undefined
    : withinFiveYears === false
      ? "취득일부터 5년이 지나 재산가치증가사유 발생 (§42의3①) — 거짓·부정한 방법(§42의3③)이 아니면 과세 제외"
      : acquisitionCause === "non_related"
        ? "특수관계인이 아닌 자로부터 취득 — 거짓·부정한 방법(§42의3③)인 경우에만 과세"
        : undefined;

  const deductSum = acquisitionCost + normalIncrease + contribution;
  const threshold = Math.min(safeMultiplyThenDivide(deductSum > 0 ? deductSum : 0, 30, 100), ABSOLUTE_THRESHOLD);
  const applied = !requirementExclusion && value0 > 0 && value0 >= threshold;
  const value = applied ? value0 : 0;

  const breakdown: CalculationStep[] = [
    { label: "사유발생일 현재 재산가액", amount: currentValue, lawRef: GIFT.VALUE_INCREASE },
    { label: "취득가액", amount: acquisitionCost },
    { label: "통상적인 가치상승분", amount: normalIncrease },
    { label: "가치상승기여분", amount: contribution },
    { label: "이익 (재산가액 − 취득가 − 통상상승 − 기여분)", amount: value0 },
    { label: "기준금액 (차감합계 30%·3억 중 적은 금액)", amount: threshold },
    { label: "증여재산가액", amount: value, lawRef: GIFT.VALUE_INCREASE, note: "§42의3 재산취득 후 가치증가" },
  ];

  const hasDetail = !!valueIncreaseReason || !!acquisitionCause || hasDates || !!isFraudulent;
  const valueIncreaseDetail = hasDetail
    ? {
        acquisitionCauseLabel: acquisitionCause ? CAUSE_LABEL[acquisitionCause] : undefined,
        reasonLabel: valueIncreaseReason ? REASON_LABEL[valueIncreaseReason] : undefined,
        withinFiveYears,
        holdingYears,
        isFraudulent: isFraudulent ? true : undefined,
        isExchangeListingNotice: valueIncreaseReason === "similar" ? true : undefined,
      }
    : undefined;

  return {
    type: "value_increase",
    applied,
    deemedGiftValue: value,
    breakdown,
    // §47① 합산배제증여재산(§42의3). §55①3호 — 증여재산가액 − 3천만. (H-40·G-4)
    aggregationExcluded: true,
    exclusionReason: applied
      ? undefined
      : requirementExclusion ?? "이익이 기준금액(차감합계 30%·3억 중 적은 금액) 미만",
    legalBasis: GIFT.VALUE_INCREASE,
    thresholdEcho: { gain: value0, threshold },
    valueIncreaseDetail,
  };
}
