/**
 * 다필지 필지별 장기보유특별공제 — 표1 + 비사업용 토지 연혁.
 *
 * 비사업용 토지 규칙은 일반(비다필지) 경로와 같다(`transfer-tax-lthd.ts` L-0b · `transfer-tax-lthd-start.ts` · `transfer-tax-lthd-nbl-part.ts`):
 *   · 2016.1.1. 전 양도 — 구 「소득세법」 §95② 괄호로 배제
 *   · 2016년 양도 ∧ 2016.1.1. 이전 취득 — 구 §95④ 단서로 2016.1.1. 기산
 *   · 한 필지 중 일부만 비사업용 — 양도차익을 두 파트로 나눠 비사업용 파트에만 위 규칙을 건다(§104⑤ 후단 「각각을 별개의 자산」)
 * 종전에는 다필지에 이 축이 없어 2016년 이전 양도 비사업용 토지에도 취득일 기산 공제가 붙었다
 * (5억/1억 · 2003 취득 · 2015-06-01 양도: 113,800,000 — 비다필지 171,400,000).
 */
import { applyRate, calculateHoldingPeriod } from "./tax-utils";
import { calcLongTermRate } from "./transfer-tax-mixed-use-inheritance";
import type { LthdAssetClass } from "./lthd-asset-class";
import { NBL_LTHD_EXCLUSION_LIFTED, isNblLthdExclusionEra, usesNbl2016LthdAnchor, nblLthdExclusionReasonOf } from "./data/lthd-non-business-land-era";
import { LTHD_EXCLUSION_LABEL } from "./legal-codes/transfer-house";
import { partialNblIncome } from "./transfer-tax-split-part-seeds";
import type { NblPartLthdDetail } from "./types/transfer-result.types";

/** 부분 비사업용 필지의 파트별 값 — 차손 필지는 양도차익이 음수이고 공제가 없다. */
interface ParcelNblParts {
  nonBusinessGain: number;
  businessGain: number;
  nonBusinessDeduction: number;
  businessDeduction: number;
  /** 두 파트의 공제 규칙이 갈리는 필지인가 */
  rulesDiffer: boolean;
  anchoredTo2016: boolean;
}

export interface ParcelLthd {
  holdingYears: number;
  /** 공제율 — 파트별로 갈리면 «그 밖의 파트»의 율(일반 경로와 같은 규약) */
  rate: number;
  deduction: number;
  /** 비사업용 토지 연혁이 걸린 필지의 공제 근거 문구 */
  basis?: string;
  nblParts?: ParcelNblParts;
}

const won = (v: number) => v.toLocaleString("ko-KR");
const pct = (rate: number) => `${Math.round(rate * 100)}%`;

export function resolveParcelLthd(a: {
  /** 필지 양도차익 — 차손이면 음수(공제 없음) */
  gain: number;
  acquisitionDate: Date;
  transferDate: Date;
  isUnregistered: boolean;
  /** 비사업용 면적비율 — 1이면 전량, 없으면 비사업용이 아니다 */
  nonBusinessLandRatio?: number;
  /** 2028.1.1. 이후 표 선택 — 주택(§95②)이면 거주 연수도 본다 */
  assetClass: LthdAssetClass;
  residenceYears: number;
}): ParcelLthd {
  const { gain, acquisitionDate, transferDate, isUnregistered, nonBusinessLandRatio: ratio } = a;
  const yearsFrom = (from: Date) => calculateHoldingPeriod(from, transferDate).years;
  const rateFor = (years: number) => calcLongTermRate(years, a.residenceYears, false, isUnregistered, transferDate, a.assetClass);
  const deductionOf = (g: number, rate: number) => (g > 0 ? applyRate(g, rate) : 0);

  const holdingYears = yearsFrom(acquisitionDate);
  const rate = rateFor(holdingYears);
  if (ratio === undefined) return { holdingYears, rate, deduction: deductionOf(gain, rate) };

  const excluded = isNblLthdExclusionEra(transferDate);
  const anchoredTo2016 = usesNbl2016LthdAnchor(transferDate, acquisitionDate);
  // 미등기는 자산 전체가 배제라 비사업용 연혁을 따질 것이 없다.
  const rulesDiffer = !isUnregistered && (excluded || anchoredTo2016);
  const nblYears = anchoredTo2016 ? yearsFrom(new Date(NBL_LTHD_EXCLUSION_LIFTED)) : holdingYears;
  const nblRate = excluded ? 0 : rateFor(nblYears);
  const nblReason = excluded
    ? LTHD_EXCLUSION_LABEL[nblLthdExclusionReasonOf(transferDate)]
    : `비사업용 토지 — 보유기간 ${NBL_LTHD_EXCLUSION_LIFTED} 기산 (구 「소득세법」 §95④ 단서)`;

  if (ratio >= 1) {
    if (!rulesDiffer) return { holdingYears, rate, deduction: deductionOf(gain, rate) };
    return { holdingYears: nblYears, rate: nblRate, deduction: deductionOf(gain, nblRate), basis: `${pct(nblRate)} (${nblReason})` };
  }

  const nonBusinessGain = partialNblIncome(gain, ratio);
  const businessGain = gain - nonBusinessGain;
  if (!rulesDiffer) {
    // 규칙이 같으면 필지 단위 공제를 그대로 둔다(절사 회귀 0). 파트 값은 다른 필지와 합산할 몫으로만 쓴다.
    const deduction = deductionOf(gain, rate);
    const nonBusinessDeduction = partialNblIncome(deduction, ratio);
    return {
      holdingYears, rate, deduction,
      nblParts: { nonBusinessGain, businessGain, nonBusinessDeduction, businessDeduction: deduction - nonBusinessDeduction, rulesDiffer, anchoredTo2016 },
    };
  }
  const nonBusinessDeduction = deductionOf(nonBusinessGain, nblRate);
  const businessDeduction = deductionOf(businessGain, rate);
  const deduction = nonBusinessDeduction + businessDeduction;
  return {
    holdingYears, rate, deduction,
    ...(gain > 0
      ? {
          basis:
            `비사업용 파트 양도차익 ${won(nonBusinessGain)} × ${pct(nblRate)} (${nblReason})` +
            ` + 그 밖의 파트 양도차익 ${won(businessGain)} × ${pct(rate)} (보유 ${holdingYears}년, 취득일 기산) = ${won(deduction)}`,
        }
      : {}),
    nblParts: { nonBusinessGain, businessGain, nonBusinessDeduction, businessDeduction, rulesDiffer, anchoredTo2016 },
  };
}

/**
 * 필지별 파트를 자산 한 건의 `nblPartLthd`로 합친다 — 세율 파트 분리와 다건 집계가 `netShare`로 소득을 나눈다.
 * 규칙이 갈린 필지가 하나도 없으면 `undefined`(면적비율로 나눈 값과 같다).
 */
export function sumParcelNblParts(parcels: readonly ParcelLthd[], transferDate: Date): NblPartLthdDetail | undefined {
  const parts = parcels.flatMap((p) => (p.nblParts ? [p.nblParts] : []));
  if (!parts.some((p) => p.rulesDiffer)) return undefined;
  const sum = (pick: (p: ParcelNblParts) => number) => parts.reduce((s, p) => s + pick(p), 0);
  const nonBusinessGain = sum((p) => p.nonBusinessGain);
  const businessGain = sum((p) => p.businessGain);
  const nonBusinessDeduction = sum((p) => p.nonBusinessDeduction);
  const businessDeduction = sum((p) => p.businessDeduction);
  const nbNet = nonBusinessGain - nonBusinessDeduction;
  const totalNet = nbNet + businessGain - businessDeduction;
  return {
    nonBusinessGain, businessGain, nonBusinessDeduction, businessDeduction,
    ...(isNblLthdExclusionEra(transferDate) ? { nonBusinessExclusionReason: nblLthdExclusionReasonOf(transferDate) } : {}),
    nonBusinessAnchoredTo2016: parts.some((p) => p.anchoredTo2016),
    // 차손 필지 때문에 «그 밖의 파트»가 차손이면 비사업용 파트에서 공제된다(「소득세법」 §102②) — 남은 소득은 전부 비사업용 파트다.
    ...(totalNet > 0 && nbNet >= 0 ? { netShare: { numerator: Math.min(nbNet, totalNet), denominator: totalNet } } : {}),
    formula: `필지별 합산 — 비사업용 파트 ${won(nonBusinessDeduction)} + 그 밖의 파트 ${won(businessDeduction)} = ${won(nonBusinessDeduction + businessDeduction)}`,
  };
}
