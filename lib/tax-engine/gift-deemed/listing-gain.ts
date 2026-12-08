/** (Phase 3) 주식 상장이익(§41의3) / 합병상장이익(§41의5) — 시행령 §31의3·§31의5 */
import { GIFT, VALUATION } from "../legal-codes";
import { safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, ListingGainInput } from "./types";
import { judgeListingGainRequirements } from "./listing-gain-judge";
import { resolveListingGainPremium } from "./listing-gain-premium";
import { isListingGainMidSizedBeforeExclusion } from "./listing-gain-premium";
import type { ListingGainPremium } from "./listing-gain-premium";
import { over50BaseLabel } from "../property-valuation/max-shareholder-premium-era";

const ABSOLUTE_THRESHOLD = 300_000_000;

/**
 * 령§31의3⑤ 1주당 기업가치 실질증가이익 = (사업연도별 1주당 순손익 합계 ÷ 분모월수) × 곱수월수 (1월미만=1월).
 * 월평균을 먼저 절사하라는 규정이 없어 곱한 뒤 원 미만을 한 번만 절사한다. 화면 미리보기도 이 함수를 쓴다.
 */
export function calcPerShareCorpGrowth(
  a: NonNullable<ListingGainInput["corpGrowthAuto"]>,
): number {
  const denomMonths = Math.max(1, a.monthsBusinessStartToListingPrevDay);
  return safeMultiplyThenDivide(a.totalNetIncomePerShare, Math.max(1, a.monthsAcqToSettlement), denomMonths);
}

/**
 * 시행령 §31의3①: 이익 = (정산기준일 1주당 평가가액 − 1주당 증여세과세가액/취득가액
 *  − 1주당 기업가치 실질증가이익) × 주식수.
 * 기준금액(§31의3③) = MIN((2호+3호 합계 × 주식수) × 30%, 3억).
 * 정산(§41의3④): 본문은 당초 과세가액에 가산하여 정산(과세), 단서·령§31의3⑥은 평가손실 환급.
 *  - direction="taxation": 이익 ≥ 기준 → 증여재산가액
 *  - direction="refund":   손실 ≥ 기준 → refundBase(=(B+C)−A), 당초 납부세액 환급
 *  - direction="none":     이익·손실이 기준 미만
 */
export function calcListingGainGift(input: ListingGainInput): DeemedGiftResult {
  const eventType = input.eventType ?? "listing";
  // 요건 판정(S1) — 판정 날짜가 없으면 undefined(종전대로 계산). 불성립이면 과세·환급 모두 막는다(D-1).
  const judgment = judgeListingGainRequirements(input);
  if (judgment?.eraBlocked) {
    return {
      type: "listing_gain",
      applied: false,
      deemedGiftValue: 0,
      breakdown: [],
      exclusionReason:
        "2016.2.5. 전에 증여받거나 취득한 주식 — 구 상증령 §31의6(기준금액 30% 또는 3억원 이상) 구간이라 계산하지 않음, 직접 검토 필요",
      legalBasis: eventType === "merger" ? GIFT.MERGER_LISTING_GAIN : GIFT.LISTING_GAIN,
      // 과세요건 판정이 아니라 적용 법령의 문제임을 명시한다(D-7)
      eraBlocked: true,
      aggregationExcluded: true,
      direction: "none",
      refundBase: 0,
      listingGainJudgment: judgment,
    };
  }
  const notEstablished = judgment?.verdict === "not_established";
  const { settlementPerSharePrice, perShareAcqValue, shares } = input;
  // 령§31의3⑤ 자동계산(corpGrowthAuto) 우선, 없으면 직접입력 perShareCorpGrowth
  const perShareCorpGrowth = input.corpGrowthAuto
    ? calcPerShareCorpGrowth(input.corpGrowthAuto)
    : input.perShareCorpGrowth;
  // §63③ 최대주주 할증 — 정산기준일 평가가액에만 적용 (중소·중견·결손법인 배제 제외). 가산율은 정산기준일별(령 §31의3① 1호) —
  // 2020.1.1. 이후 100분의 20, 2019.12.31. 이전은 50% 초과 시 100분의 30
  const premium = resolveListingGainPremium(input);
  const settlementSurcharge = premium.percent > 0;
  const effectiveSettlement = premium.apply(settlementPerSharePrice);
  const perShareGain = effectiveSettlement - perShareAcqValue - perShareCorpGrowth;
  // 부호 유지 — 음수(손실)는 환급 판정용. safeMultiply는 비음수 입력 전제 → 절댓값 후 부호 복원.
  const absTotal = safeMultiply(Math.abs(perShareGain), shares);
  const totalGain = perShareGain >= 0 ? absTotal : -absTotal;

  // 차감가액합(B+C)×주식수 — absTotal과 동일 자릿수이므로 overflow 가드(safeMultiply) 일관 적용. 음수는 0 클램프.
  const deductBase = safeMultiply(Math.max(0, perShareAcqValue + perShareCorpGrowth), shares);
  const threshold = Math.min(safeMultiplyThenDivide(deductBase, 30, 100), ABSOLUTE_THRESHOLD);

  // 법 §41의3④ 단서 선행요건 — 정산기준일 가액(A, 할증 반영)이 당초 증여세 과세가액(B)보다 **적을** 것.
  // 판정 측정값(령§31의3⑥ — 기업가치 C 포함)과 별개의 요건이라 C>0이면 측정값이 음수여도 A≥B일 수 있다.
  const belowAcqValue = effectiveSettlement < perShareAcqValue;
  let direction: "taxation" | "refund" | "none";
  let value: number;
  let refundBase: number;
  let refundTaxEstimate: number | undefined;
  if (notEstablished) {
    // 요건 불충족 — §41의3①의 이익이 없고 ④ 정산·환급도 「제1항에 따른 이익을 얻은 자」가 대상이다
    direction = "none";
    value = 0;
    refundBase = 0;
  } else if (totalGain > 0 && totalGain >= threshold) {
    direction = "taxation";
    value = totalGain;
    refundBase = 0;
  } else if (totalGain < 0 && -totalGain >= threshold && belowAcqValue) {
    direction = "refund";
    value = 0;
    // 환급 대상 차액 = 법문 「차액」(B−A)×주식수 — C 불포함. (판정 측정값 −totalGain=(B+C−A)×주식수와 C>0에서 다르다)
    refundBase = safeMultiply(perShareAcqValue - effectiveSettlement, shares);
    // 환급세액 추정(교재 비례식) — 당초 증여세가 양수로 입력된 때만. 1주당 값 비율이라 주식수는 약분된다.
    if (input.originalGiftTaxPaid !== undefined && input.originalGiftTaxPaid > 0) {
      refundTaxEstimate = safeMultiplyThenDivide(
        input.originalGiftTaxPaid,
        perShareAcqValue - effectiveSettlement,
        perShareAcqValue,
      );
    }
  } else {
    direction = "none";
    value = 0;
    refundBase = 0;
  }

  const legalBasis = eventType === "merger" ? GIFT.MERGER_LISTING_GAIN : GIFT.LISTING_GAIN;
  const label = eventType === "merger" ? "§41의5 합병상장이익" : "§41의3 상장이익";
  // 합병상장은 §41의5②가 §41의3③~⑨를 준용하므로 정산·환급 근거에 준용 조문을 함께 적는다
  const settleRef = eventType === "merger" ? `${GIFT.MERGER_LISTING_GAIN_SETTLEMENT} 준용 §41의3④` : "§41의3④";

  // S2 — 경로별 환급 규칙·「모름」 고지(D-2: 결론을 바꿀 수 있을 때만)
  let routeReason: string | undefined;
  let confirmation: "taxation_kept" | "refund_held" | undefined;
  if (direction === "refund" && judgment?.refundRule && judgment.refundRule !== "allowed") {
    routeReason =
      judgment.refundRule === "no_original_tax"
        ? `유상으로 취득한 주식 — 환급 대상 아님: ${GIFT.LISTING_GAIN_SETTLEMENT} 단서는 「증여받은 때에 납부한 당초의 증여세액」을 돌려주는데 유상취득분은 당초 증여세가 없음(서울고법 2015누60848)`
        : `환급 보류 — 확인 필요: 증여받은 재산으로 취득한 주식은 비교 기준이 「그 증여받은 재산에 대한 증여세 과세가액」(${GIFT.LISTING_GAIN_SETTLEMENT} 괄호)이라 입력한 1주당 취득가액으로 차액을 계산할 수 없음`;
  } else if (direction === "refund" && judgment?.verdict === "undetermined") {
    confirmation = "refund_held";
    routeReason = `환급 보류 — 확인 필요: ${judgment.unknown.join(", ")} (모두 충족이면 ${settleRef} 단서 환급 대상)`;
  } else if (direction === "taxation" && judgment?.verdict === "undetermined") {
    confirmation = "taxation_kept";
  }
  if (routeReason) {
    direction = "none";
    refundBase = 0;
    refundTaxEstimate = undefined;
  }
  const applied = direction === "taxation";

  const breakdown: CalculationStep[] = [
    { label: "정산기준일 1주당 평가가액", amount: settlementPerSharePrice, lawRef: legalBasis },
    ...(settlementSurcharge
      ? [
          {
            label: `최대주주 할증 (${premium.percent}% 가산)`,
            amount: effectiveSettlement - settlementPerSharePrice,
            lawRef: VALUATION.LISTED_STOCK_PREMIUM,
            ...premiumStepNote(premium, isListingGainMidSizedBeforeExclusion(input)),
          },
        ]
      : []),
    { label: "1주당 증여세 과세가액(취득가액)", amount: perShareAcqValue },
    { label: "1주당 기업가치 실질증가이익", amount: perShareCorpGrowth },
    { label: "1주당 이익", amount: perShareGain },
    { label: "증여·유상취득 주식수", amount: shares },
    { label: "기준금액 (차감가액합 × 주식수 × 30%·3억 중 적은 금액)", amount: threshold },
    direction === "refund"
      ? {
          label: "평가손실 환급 대상액",
          amount: refundBase,
          lawRef: legalBasis,
          note:
            `${label} (${settleRef} 단서 — 당초 납부세액 환급, 차액=(당초 과세가액−정산기준일 가액)×주식수)` +
            (perShareCorpGrowth > 0
              ? ` · 기업가치 실질증가(C)가 있어 판정 측정값 ${-totalGain.toLocaleString("ko-KR")}원과 차액이 다름 — 확인 필요`
              : ""),
        }
      : {
          label: "증여재산가액",
          amount: value,
          lawRef: legalBasis,
          note: `${label} (정산 ${settleRef} 가산)`,
        },
    // 환급세액 추정 — 법령에 계산식이 없어 lawRef를 붙이지 않는다(교재 비례식·「추정」 표기)
    ...(refundTaxEstimate !== undefined
      ? [
          {
            label: "환급세액 추정 (당초 납부 증여세 × 하락률)",
            amount: refundTaxEstimate,
            note: "추정 — 하락률은 (당초 과세가액 − 정산기준일 가액)을 당초 과세가액으로 나눈 값. 법령에 환급액 계산식이 없어 국세청 2016 주식변동실무해설 p.85 비례식을 적용. 집행기준 원문 확인 필요",
          },
        ]
      : []),
  ];
  return {
    type: "listing_gain",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason:
      direction !== "none"
        ? undefined
        : notEstablished
          ? `요건 불충족 — ${(judgment?.unmet ?? []).join(" / ")}`
          : routeReason
          ? routeReason
          : totalGain < 0 && -totalGain >= threshold && !belowAcqValue
          ? `정산기준일 가액이 당초 증여세 과세가액 이상이어서 환급 요건 불충족 (${settleRef} 단서: 가액이 당초 과세가액보다 적은 경우)`
          : "이익·손실이 기준금액(차감가액합 30%·3억 중 적은 금액) 미만",
    legalBasis,
    thresholdEcho: { gain: totalGain, threshold },
    aggregationExcluded: true, // §47① 합산배제증여재산 — 본세 §55①3호 스트림 연계
    direction,
    refundBase,
    ...(refundTaxEstimate !== undefined ? { refundTaxEstimate } : {}),
    ...(judgment ? { listingGainJudgment: confirmation ? { ...judgment, confirmation } : judgment } : {}),
  };
}

/** 할증 단계 note — 50% 초과 미입력 · 100분의 30 · 50% 이하(입력) · 2023.1.1. 전 중견기업(배제 못 받음) */
function premiumStepNote(premium: ListingGainPremium, midSizedBeforeExclusion: boolean): { note?: string } {
  const notes: string[] = [];
  // 50% 판정 분모 — 정산기준일 2017.1.1.부터 「의결권 있는 발행주식총수 또는 출자총액」(공용 고지와 같은 문구, SV-C1)
  const base = over50BaseLabel(premium.settlementDate);
  if (midSizedBeforeExclusion) {
    notes.push(
      `중견기업 할증 제외는 정산기준일 2023.1.1. 이후분부터 적용(${VALUATION.MID_SIZED_PREMIUM_EXCLUSION_ADDENDA}) — 정산기준일(${premium.settlementDate})이 그 전이라 일반기업과 같이 가산했습니다.`,
    );
  }
  if (premium.over50Missing) {
    notes.push(
      `확인 필요: 정산기준일(${premium.settlementDate})이 2019.12.31. 이전이면 최대주주등이 ${base}의 100분의 50을 초과 보유할 때 100분의 30 — 50% 초과 보유 여부 입력이 없어 100분의 20으로 계산했습니다.`,
    );
  } else if (premium.percent === 30) {
    notes.push(
      `정산기준일(${premium.settlementDate})이 2019.12.31. 이전이고 최대주주등이 ${base}의 100분의 50을 초과 보유(입력) — 100분의 30 가산 (법률 제16846호 부칙 §2로 2020.1.1. 폐지)`,
    );
  } else if (premium.over50Within) {
    notes.push(
      `정산기준일(${premium.settlementDate})이 2019.12.31. 이전이고 최대주주등이 ${base}의 100분의 50 이하를 보유(입력) — 100분의 20 가산 (100분의 50 초과면 100분의 30 — 종전 ${VALUATION.MAX_SHAREHOLDER_PREMIUM} 단서, ${VALUATION.PREMIUM_30_TIER_ADDENDA}로 2020.1.1. 폐지)`,
    );
  }
  return notes.length ? { note: notes.join(" ") } : {};
}
