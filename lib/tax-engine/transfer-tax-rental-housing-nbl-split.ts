/**
 * STEP 2.5 헬퍼 — §155⑳ 거주주택 특례의 **주택 부수토지 배율 초과분 분리**와 §104⑤ 비교과세.
 *
 * `transfer-tax-rental-housing-step.ts` 800줄 정책 분리 — 로직은 그대로 옮겼다. 순수 함수(DB 호출 없음).
 */
import { excludesExcessLandLthd } from "./data/nbl-surcharge-rate-history";
import { LTHD_EXCLUSION_LABEL } from "./legal-codes/transfer-lthd-exclusion";
import { applyRate, calculateHoldingPeriod, calculateProgressiveTax } from "./tax-utils";
import { houseJudgmentView } from "./house-judgment-view";
import { applyFairMarketRatio } from "./tax-utils";
import { NBL, TRANSFER } from "./legal-codes/transfer";
import { calcTable1Rate } from "./transfer-tax/rental-housing-exception/ltc-table-split";
import { calcLongTermRate } from "./transfer-tax-mixed-use-inheritance";
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption-residence-waivers";
import { resolveTable2SubjectBaseResidenceMonths } from "./one-house/residence-months";
import { resolveRateResidenceMonths } from "./one-house/spouse-carryover-residence";
import { rentalLandHoldingResidence } from "./transfer-tax-rental-housing-lthd-parts";
import type { TransferTaxInput, CalculationStep } from "./types/transfer.types";
import type { DeemedBusinessExcess, SplitGainResult, SplitNonBusinessLandPart } from "./types/transfer-split-gain.types";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import { calcTax, computeBracketBreakdown, toLocalRates, type WithLocalTax } from "./transfer-tax-rate-calc";
import {
  resolveAppurtenantLandExcess,
  resolveLandStatutoryAcquisitionDate,
  laterLandExclusionCause,
  laterLandExclusionReason,
  buildNblPartRateInput,
} from "./transfer-tax-appurtenant-land";
import { allocateBasicDeductionAcrossParts } from "./transfer-tax-aggregate-helpers";
import { calcOneHouseProration, type ParsedRates } from "./transfer-tax-helpers";
import { highValueExcessLandTaxableGain } from "./high-value-excess-land";
import type { HighValueExcessRulingTrace, RentalHousingExceptionResult } from "./transfer-tax/rental-housing-exception/types";

/**
 * 주택 부수토지 **배율 초과분**(「소득세법」 제104조의3 제1항 제5호 비사업용 토지) 분리 결과.
 *
 * §155⑳은 거주주택을 "국내에 1개의 주택을 소유하고 있는 것으로 보아 **제154조제1항을
 * 적용**"할 뿐이다 — 비과세 범위는 §154①과 그 위임인 §154⑦(정착면적 × 지역별 배율)이 정하므로,
 * **배율 초과분은 특례의 의제 대상 밖**이다(§155①·§155②와 같은 문형이며 일반 경로
 * `applyHousingLandExclusions`가 이미 그렇게 구현돼 있다).
 */
export interface AppurtenantExcessSplit {
  /** 배율 초과분 양도차익 — 12억 안분 대상이 아니라 전액 과세 */
  gain: number;
  /** 표1 장기보유특별공제액(「소득세법」 §95② 표1 — 보유연수 × 2%, 최대 30%) */
  longTermDeduction: number;
  longTermRate: number;
  /** 2028.1.1. 이후 §95④3호 배제 */
  lthdExcluded2028?: true;
  /** 배율 초과분 양도소득금액 = gain − longTermDeduction */
  income: number;
  holdingYears: number;
  /** 한도 면적(정착면적 × 배율)·초과 면적·적용 배율 — 결과 카드 표시용 */
  limitArea: number;
  excessArea: number;
  multiplier: number;
  /** §104①8호(누진 + 10%p)를 적용할 세율 판정 입력 — 수용 의제·유예로 비사업용이 아닌 초과분(`deemedBusiness`)은 +10%p 없는 일반 토지 입력 */
  rateInput: TransferTaxInput;
  /** NBL2611-C4 — 비사업용 토지로 보지 않는 사유(`resolveAppurtenantLandExcess`) */
  deemedBusiness?: DeemedBusinessExcess;
  step: CalculationStep;
}

/**
 * 배율 초과분을 분리한다. 대상이 아니거나 불변식이 깨지면 `null`(종전 경로 유지 — 안전측).
 *
 * 파트 세율 입력은 split 정본(`computeSplitPartTax`의 `non_business_land` seed)과 **같은 형태**다:
 * `propertyType`을 토지로 두어 `calcTax`의 주택 단기세율(70%/60%) 분기에 걸리지 않게 하고,
 * §104② 기산일은 주택 부수토지의 `max` 규칙이 아니라 **토지 본래 취득일**을 쓴다.
 */
export function splitAppurtenantExcess(
  input: TransferTaxInput,
  splitDetail: SplitGainResult | undefined,
): AppurtenantExcessSplit | null {
  if (!splitDetail) return null;
  const excess = resolveAppurtenantLandExcess(input);
  if (!excess) return null;
  const basisDate = resolveLandStatutoryAcquisitionDate(input);
  if (!basisDate) return null;

  // 토지 차손이면 초과분도 같은 비율의 차손이다 — 비사업용 토지라 비과세 대상이 아니므로 그대로 과세분 차손으로 둔다(일반 경로 `applyHousingLandExclusions`와 같다 ·
  // 사용자 결정 2026-10-20 A안). 초과분이 자산 양도차익 이상이어도(건물 차손으로 주택분이 음수) 분리한다 — 종전에는 분리를 포기해 비사업용 초과분 양도차익까지
  // 특례로 비과세했다(1세대1주택 10억 · 토지 이익 + 건물 차손 · 배율 초과: on 0 / off 6,946,500). 주택분 음수는 하류 파트 세율 판정이 §167의2①로 공제한다.
  const gain = Math.floor(splitDetail.land.gain * excess.nonBizRatio);
  if (gain === 0) return null;

  const holdingYears = splitDetail.land.holdingYears;
  const lthdExcluded = excludesExcessLandLthd(input.transferDate, excess.deemedBusiness); // 2028.1.1. 이후 §95④3호
  const longTermRate = lthdExcluded ? 0 : calcLongTermRate(holdingYears, 0, false, false, input.transferDate, "non_house");
  const longTermDeduction = applyRate(Math.max(0, gain), longTermRate);

  return {
    gain,
    longTermRate,
    longTermDeduction,
    ...(lthdExcluded ? { lthdExcluded2028: true as const } : {}),
    income: gain - longTermDeduction,
    holdingYears,
    limitArea: excess.limitArea,
    excessArea: excess.excessArea,
    multiplier: excess.multiplier,
    rateInput: buildNblPartRateInput(input, basisDate, excess.deemedBusiness !== undefined),
    ...(excess.deemedBusiness ? { deemedBusiness: excess.deemedBusiness } : {}),
    step: {
      label: excess.deemedBusiness ? "부수토지 배율 초과분 분리 (비사업용 토지로 보지 않음)" : "부수토지 배율 초과분 분리 (비사업용 토지)",
      formula:
        `배율 초과분 ${excess.excessArea.toFixed(2)}㎡(한도 정착면적 × ${excess.multiplier}배 = ` +
        `${excess.limitArea.toFixed(2)}㎡)는 ` +
        (excess.deemedBusiness ? `비사업용 토지로 보지 않는 토지(${excess.deemedBusiness.legalBasis}) — ` : "「소득세법」 제104조의3 제1항 제5호의 비사업용 토지 — ") +
        `§155⑳ 특례(§154① 적용 의제)의 대상이 아니므로 양도차익 ${gain.toLocaleString("ko-KR")}을 ` +
        `분리해 전액 과세 (` +
        (lthdExcluded
          ? `${LTHD_EXCLUSION_LABEL.non_business_land_2028})`
          : `장기보유특별공제는 §95② 표1 ${Math.round(longTermRate * 100)}% ${longTermDeduction.toLocaleString("ko-KR")})`),
      amount: gain - longTermDeduction,
      legalBasis: NBL.MAIN,
    },
  };
}

/**
 * G-3 — 주택보다 **나중에 취득**해 영 §154① 보유요건에 못 미치는 부수토지분(배율 초과분 제외)을 특례 경로에서도 비과세 범위에서 뗀 결과.
 *
 * §155⑳은 거주주택을 「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」할 뿐이라 비과세 범위는 §154①이 정한다 — 일반 경로는 같은 술어
 * (`isLaterAcquiredLandExemptExcluded`)로 이 토지분을 12억 안분 없이 전액 과세한다(`applyHousingLandExclusions`). 특례가 주택 수 의제만 하고 이 범위를
 * 바꾸지 않으므로 특례 on/off가 같은 사실에서 같은 세액이 되려면 이 경로도 같은 술어로 토지분을 떼어야 한다.
 * 토지분이 빠진 뒤 특례(A1·A2)가 적용되는 주택분은 **건물분**뿐이다. 건물 차손은 일반 경로와 같이 그대로 넘긴다 — A1은 전액 비과세라 0, A2는 12억 초과 비율로
 * 안분한 과세분만 남아 하류 파트 세율 판정이 이 토지분에서 공제한다(계획서 `transfer-split-part-loss-offset-p2.plan.md` Q-1 「과세분만 통산」).
 * B(§161 기준시가 안분)는 차손과 §161 안분의 결합 근거를 확인하지 못해 종전대로 0으로 본다(호출부가 확인 필요를 고지한다).
 *
 * 장기보유특별공제는 토지 본래 보유연수다 — 보유요건 미달(3년 미만)이면 0이고, 거주요건 미달(3년 이상일 수 있다)이면 일반 경로(`calcLongTermHoldingDeduction` split 분기)와
 * 같이 A × 표2 대상(거주 2년)은 표2(거주분 = 토지 보유기간 중 거주), 그 밖은 표1이다.
 * 대상이 아니면 `null`(종전 경로 유지).
 */
export interface LaterLandExcludedSplit {
  /** 비과세에서 빠져 전액 과세되는 토지분 양도차익(배율 초과분 제외) */
  gain: number;
  longTermRate: number;
  longTermDeduction: number;
  /** 토지분 양도소득금액 = gain − longTermDeduction */
  income: number;
  holdingYears: number;
  /** 특례(A1·A2)가 적용되는 주택분 양도차익 = 건물분(B만 음수 0) */
  housingGain: number;
  step: CalculationStep | null;
}

export function splitLaterAcquiredLand(
  input: TransferTaxInput,
  splitDetail: SplitGainResult | undefined,
  /** 이미 떼어낸 배율 초과분 양도차익(없으면 0) */
  nonBusinessGain: number,
): LaterLandExcludedSplit | null {
  if (!splitDetail) return null;
  const cause = laterLandExclusionCause(input);
  if (!cause) return null;
  const gain = Math.max(0, splitDetail.land.gain) - nonBusinessGain;
  const holdingYears = splitDetail.land.holdingYears;
  const useTable2 =
    cause === "residence" && input.rentalHousingException?.scenario === "A" &&
    meetsTable2ResidenceRequirement(input, Math.floor(resolveTable2SubjectBaseResidenceMonths(input) / 12));
  const landLiveYears = rentalLandHoldingResidence(input, splitDetail).landLiveYears ?? Math.floor(resolveRateResidenceMonths(input) / 12);
  const longTermRate = useTable2
    ? calcLongTermRate(holdingYears, landLiveYears, true, false, input.transferDate, "house")
    : calcTable1Rate(holdingYears, input.transferDate, landLiveYears);
  // 표2 비율은 보유분+거주분 double 합이라 applyRate(floor)면 1원 과소가 난다(일반 경로와 같은 함수).
  const longTermDeduction = useTable2 ? applyFairMarketRatio(Math.max(gain, 0), longTermRate) : applyRate(gain, longTermRate);
  // 토지만 본인은 건물분이 본인 자산이 아니다 — 특례 대상 주택분이 남지 않는다(일반 경로 `applyHousingLandExclusions`와 같다).
  const housingGain =
    input.selfOwns === "land_only" ? 0
    : input.rentalHousingException?.scenario === "B" ? Math.max(0, splitDetail.building.gain) : splitDetail.building.gain;
  return {
    gain,
    longTermRate,
    longTermDeduction,
    income: gain - longTermDeduction,
    holdingYears,
    housingGain,
    step:
      gain > 0
        ? {
            label: "부수토지 비과세 제외 (§155⑳ 특례 경로)",
            formula:
              `${laterLandExclusionReason(input, gain)} — §155⑳은 거주주택을 1주택으로 보아 제154조제1항을 적용할 뿐이라 이 토지분은 특례 대상 주택분에 넣지 않았습니다 · ` +
              `특례 대상 주택분(건물) 양도차익 ${housingGain.toLocaleString("ko-KR")}`,
            amount: gain - longTermDeduction,
            legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
          }
        : null,
  };
}

/**
 * 겸용 「함께 양도」의 토지 파트 카드 — 분리 계산(`splitDetail`)이 없고 **카드 전체**가 비과세에서 빠진 토지분이다(`unitLandExemptExcluded`).
 * §155⑳의 주택 수 의제(표2·중과 배제)는 다른 카드와 같이 받고, 비과세·12억 안분만 받지 않는다 — 위 `splitLaterAcquiredLand`(단건)와 같은 산식이다.
 * 거주요건 미달이면 토지 보유 중 거주가 2년 미만이라 표2 거주분은 0이고, 보유요건 미달이면 3년 미만이라 0이다.
 */
export function splitLaterAcquiredLandCard(input: TransferTaxInput, transferGain: number): LaterLandExcludedSplit | null {
  if (!input.unitLandExemptExcluded) return null;
  const gain = Math.max(0, transferGain);
  const holding = calculateHoldingPeriod(input.acquisitionDate, input.transferDate);
  const house = houseJudgmentView(input);
  const useTable2 =
    input.rentalHousingException?.scenario === "A" &&
    meetsTable2ResidenceRequirement(house, Math.floor(resolveTable2SubjectBaseResidenceMonths(house) / 12));
  const landMonths =
    input.landHoldingResidenceMonths ?? Math.min(resolveRateResidenceMonths(input), holding.years * 12 + holding.months);
  const longTermRate = useTable2
    ? calcLongTermRate(holding.years, Math.floor(landMonths / 12), true, false, input.transferDate, "house")
    : calcTable1Rate(holding.years, input.transferDate, Math.floor(landMonths / 12));
  const longTermDeduction = useTable2 ? applyFairMarketRatio(gain, longTermRate) : applyRate(gain, longTermRate);
  return {
    gain,
    longTermRate,
    longTermDeduction,
    income: gain - longTermDeduction,
    holdingYears: holding.years,
    housingGain: 0,
    step: {
      label: "부수토지 비과세 제외 (§155⑳ 특례 경로)",
      formula: `주택보다 나중에 취득해 보유·거주요건에 못 미치는 부수토지분 — 양도차익 ${gain.toLocaleString("ko-KR")}은 비과세 대상이 아닙니다`,
      amount: gain - longTermDeduction,
      legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
    },
  };
}

/**
 * G-3 토지분이 빠진 특례 결과의 **파트별 세율 판정 입력**(`resolveSplitAwareTax`가 읽는 `splitDetail` 사본).
 *
 * 일반 경로는 나중 취득 토지분(보유 2년 미만 — 단기세율)과 건물분(오래 보유 — 누진세율)을 파트별 §104② 기산일로 나눠 §104⑤ 비교과세를 한다.
 * 특례 경로도 같은 사실에서 같은 세율을 적용해야 하므로 같은 함수에 파트 소득금액을 넘긴다 — 건물 파트 = 특례 적용 후 과세대상 양도소득금액
 * (`housingIncome` — 장기보유특별공제·12억 안분이 끝난 값이라 공제 0으로 싣는다), 토지 파트 = G-3 토지분, 배율 초과분은 별도 파트.
 * 원본 `splitDetail`(결과 카드·신고서가 읽는 파트 echo)은 건드리지 않는다.
 */
export function buildRentalPartRateDetail(
  splitDetail: SplitGainResult,
  args: {
    housingIncome: number;
    laterLand: Pick<LaterLandExcludedSplit, "gain" | "longTermDeduction">;
    /** 배율 초과 파트 — 단건은 방금 분리한 `toNonBusinessLandPart(nbl)`, 다건은 결과 echo(`splitDetail.nonBusinessLandPart`) */
    nonBusinessLandPart: SplitNonBusinessLandPart | undefined;
  },
): SplitGainResult {
  const { housingIncome, laterLand, nonBusinessLandPart } = args;
  return {
    ...splitDetail,
    land: { ...splitDetail.land, taxableGainAfterProration: laterLand.gain, longTermDeduction: laterLand.longTermDeduction },
    building: { ...splitDetail.building, taxableGainAfterProration: housingIncome, longTermDeduction: 0 },
    nonBusinessLandPart,
  };
}

/**
 * 다건 — §155⑳ 특례 G-3 자산의 슬롯(엔진이 싣는 과세대상 양도소득금액)을 파트로 되돌린 세율 판정 입력. G-3가 아니면 `undefined`.
 * 건물분 = 슬롯 − 토지분 − 배율 초과분이고 음수일 수 있다(A2 건물 차손의 12억 초과 과세분 — 계획서 `transfer-split-part-loss-offset-p2.plan.md` Q-1).
 * 다건 세율 판정(`resolveRentalHousingSplitTax`)과 차손 통산 파트 행(`transfer-tax-aggregate-asset-records.ts` `lossPartsOf`)이 같은 값을 쓴다.
 */
export function rentalLaterLandPartDetail(splitDetail: SplitGainResult | undefined, slot: number): SplitGainResult | undefined {
  const later = splitDetail?.laterLandPart;
  if (!splitDetail || !later) return undefined;
  const nb = splitDetail.nonBusinessLandPart;
  const housingIncome = slot - (later.gain - later.longTermDeduction) - (nb ? nb.gain - nb.longTermDeduction : 0);
  return buildRentalPartRateDetail(splitDetail, { housingIncome, laterLand: later, nonBusinessLandPart: nb });
}

/**
 * 다건 — §155⑳ 특례 A 자산에서 배율 초과분만 뗀 경우(G-3 아님)의 차손 통산 파트(기준면적 이내 토지분 · 건물분 · 배율 초과분). 만들 수 없으면 `undefined`(자산 한 행).
 * A1은 주택분 전액 비과세라 토지·건물 0, A2는 재산세제과-915 회신 trace의 파트별 과세 양도차익 − 파트별 표2 공제액이다. 파트 합이 슬롯과 어긋나면 만들지 않는다.
 * 세액은 2파트 모델(`resolveClause5Tax` — 주택분 = 토지 + 건물)이 통산 후 파트 소득으로 계산한다. G-3가 아니면 토지분의 §104② 기산일(max(토지, 주택))이
 * 건물분과 같은 주택 취득일이라 두 파트를 합쳐도 세율이 같다. 일반 경로(off)는 같은 세 파트를 행으로 내므로 다건 통산이 on/off 같은 입력을 받는다.
 */
export function rentalExcessPartDetail(
  splitDetail: SplitGainResult | undefined,
  rhe: RentalHousingExceptionResult | undefined,
  slot: number,
): SplitGainResult | undefined {
  const nb = splitDetail?.nonBusinessLandPart;
  if (!splitDetail || !nb || splitDetail.laterLandPart || rhe?.applied !== true) return undefined;
  const ruling = rhe.formulaTrace.highValueExcessRuling;
  const housing =
    rhe.scenarioId === "RH-A1"
      ? { land: 0, landLthd: 0, building: 0, buildingLthd: 0 }
      : rhe.scenarioId === "RH-A2" && ruling && ruling.landLthd !== undefined && ruling.buildingLthd !== undefined
        ? { land: ruling.landTaxableGain, landLthd: ruling.landLthd, building: ruling.buildingTaxableGain, buildingLthd: ruling.buildingLthd }
        : undefined;
  if (!housing) return undefined;
  const nbIncome = (nb.taxableGainAfterProration ?? nb.gain) - nb.longTermDeduction;
  if (housing.land - housing.landLthd + housing.building - housing.buildingLthd + nbIncome !== slot) return undefined;
  return {
    ...splitDetail,
    land: { ...splitDetail.land, taxableGainAfterProration: housing.land, longTermDeduction: housing.landLthd },
    building: { ...splitDetail.building, taxableGainAfterProration: housing.building, longTermDeduction: housing.buildingLthd },
  };
}

/** 배율 초과분 분리 결과 → 결과 echo(`splitDetail.nonBusinessLandPart`) 형태 */
export function toNonBusinessLandPart(nbl: AppurtenantExcessSplit): SplitNonBusinessLandPart {
  return {
    limitArea: nbl.limitArea,
    excessArea: nbl.excessArea,
    appliedMultiplier: nbl.multiplier,
    gain: nbl.gain,
    taxableGainAfterProration: nbl.gain,
    holdingYears: nbl.holdingYears,
    longTermRate: nbl.longTermRate,
    longTermDeduction: nbl.longTermDeduction,
    ...(nbl.lthdExcluded2028 ? { lthdExcluded2028: true as const } : {}),
    ...(nbl.deemedBusiness ? { deemedBusiness: nbl.deemedBusiness } : {}),
  };
}

/**
 * §104⑤ 비교과세 — 「주택분」과 「배율 초과 비사업용 토지분」 2파트.
 *
 * [법령] 「소득세법」 제104조 제5항 — MAX(**1호** 과세표준 합계액에 §55① 세율을 적용한 산출세액,
 *   **2호** 자산별 산출세액 합계). 본문 **후단**이 "한 필지의 토지가 제104조의3에 따른 비사업용
 *   토지와 그 외의 토지로 구분되는 경우에는 **각각을 별개의 자산으로 보아**" 계산하도록 정한다.
 *
 * **신규 세율 로직이 0이다** — 각 파트를 `calcTax`에 그대로 위임하므로 §104①8호(+10%p)·
 * §104① 후단·§104⑦은 정본이 수행한다. `computePartialNblTax`(한 필지 중 일부만 비사업용)와
 * 같은 구조다.
 */
export function resolveClause5Tax(args: Clause5Args): WithLocalTax<ReturnType<typeof calcTax>> {
  const national = resolveClause5TaxDetailed(args);
  const local = resolveClause5TaxDetailed({
    ...args,
    parsedRates: toLocalRates(args.parsedRates),
    // 과세표준은 소득세와 같은 금액이다(지방세법 §103②) — 기본공제를 파트에 나눈 결과도 국세 것을 쓴다.
    allocatedBasicDeduction: [national.housing.allocatedBasicDeduction, national.nbl.allocatedBasicDeduction],
  });
  return { ...national.result, local: local.result };
}

export interface Clause5Args {
  housingIncome: number;
  /** 배율 초과분 — 이 함수가 읽는 것은 소득금액과 세율 판정 입력뿐이다(다건이 echo로 재구성할 수 있게 좁혔다) */
  nbl: Pick<AppurtenantExcessSplit, "income" | "rateInput">;
  basicDeduction: number;
  /** 자산 단위 과세표준 = (주택분 + 비사토분) − 기본공제 */
  taxBase: number;
  input: TransferTaxInput;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  /** 이미 정한 기본공제 배분 [주택분, 배율 초과분] — 지방소득세 계산이 국세의 배분을 그대로 쓸 때 준다 */
  allocatedBasicDeduction?: readonly number[];
}

/** `resolveClause5Tax`가 낸 파트 1건의 내역 — 다건 §104⑤ 호별 합산이 파트 단위로 읽는다. */
export interface Clause5PartDetail {
  income: number;
  allocatedBasicDeduction: number;
  taxBase: number;
  /** 파트 `calcTax` 결과 그대로 */
  tax: ReturnType<typeof calcTax>;
  /** 파트 세율 판정에 쓴 입력 — 재구성하지 않고 그대로 싣는다(dual-truth 방지) */
  rateInput: TransferTaxInput;
}

export interface Clause5Detail {
  result: ReturnType<typeof calcTax>;
  housing: Clause5PartDetail;
  nbl: Clause5PartDetail;
  /** §104⑤1호 — 과세표준 합계액에 §55① 세율 */
  clause1: number;
  /** §104⑤2호 — 파트별 산출세액의 합 */
  clause2: number;
}

/** `resolveClause5Tax`와 같은 계산 — 세액 외에 파트 내역을 함께 돌려준다(단건은 `result`만 쓴다). */
export function resolveClause5TaxDetailed(args: Clause5Args): Clause5Detail {
  const { basicDeduction, taxBase, input, parsedRates, multiHouseSurchargeResult } = args;
  // 한 파트가 차손이면(토지 차손 → 배율 초과분 차손 · 건물 차손 → 주택분 음수) 먼저 다른 파트에서 공제한다 — 두 파트는 세율이 달라
  // 「소득세법 시행령」 §167의2①2호로 남은 한 파트가 전부 받는다. 종전에는 차손 파트를 0으로 보고 이익 파트에 기본공제만 빼 과세표준이 자산보다 컸다.
  const housingIncome = args.housingIncome < 0 ? 0 : args.housingIncome + Math.min(0, args.nbl.income);
  const nbl = { ...args.nbl, income: args.nbl.income < 0 ? 0 : args.nbl.income + Math.min(0, args.housingIncome) };
  // 배율 초과분을 이미 떼어냈으므로 남은 주택분은 §104의3①5호가 규정한 부분이 아니다 → 중과 제외
  // (split 정본 `computeSplitPartTax`의 `land` seed와 같은 처리).
  const housingRateInput: TransferTaxInput = {
    ...input,
    isNonBusinessLand: false,
    nonBusinessLandAreaRatio: undefined,
  };

  // 기본공제는 세액이 가장 크게 줄어드는 파트에 귀속(§103② · "MAX_BENEFIT") — split 정본과 동일.
  // 배분 이득은 한계세율이 결정하고 그 값은 `calcTax`의 `appliedRate`가 담고 있다.
  const preHousing = calcTax(housingIncome, parsedRates, housingRateInput, multiHouseSurchargeResult);
  const preNbl = calcTax(nbl.income, parsedRates, nbl.rateInput, multiHouseSurchargeResult);
  const allocation = allocateBasicDeductionAcrossParts(
    [
      { idx: 0, income: housingIncome, rate: preHousing.appliedRate },
      { idx: 1, income: nbl.income, rate: preNbl.appliedRate },
    ],
    basicDeduction,
  );
  const allocated = (idx: number) => args.allocatedBasicDeduction?.[idx] ?? allocation.find((a) => a.idx === idx)?.amount ?? 0;
  const housingBase = Math.max(0, housingIncome - allocated(0));
  // 마지막 파트가 잔액을 흡수해 `Σ 파트 과세표준 = 자산 과세표준` 불변식을 지킨다
  // (memory `feedback_floor_residual_absorption`).
  const nblBase = Math.max(0, taxBase - housingBase);

  const housingPart = calcTax(housingBase, parsedRates, housingRateInput, multiHouseSurchargeResult);
  const nblPart = calcTax(nblBase, parsedRates, nbl.rateInput, multiHouseSurchargeResult);
  const clause2 = housingPart.calculatedTax + nblPart.calculatedTax;
  // 1호 — 과세표준 **합계액**에 §55① 세율만. 가산 항이 없다.
  const clause1 = calculateProgressiveTax(taxBase, parsedRates.brackets);

  const detail = {
    housing: {
      income: housingIncome,
      allocatedBasicDeduction: allocated(0),
      taxBase: housingBase,
      tax: housingPart,
      rateInput: housingRateInput,
    },
    nbl: {
      income: nbl.income,
      allocatedBasicDeduction: allocated(1),
      taxBase: nblBase,
      tax: nblPart,
      rateInput: nbl.rateInput,
    },
    clause1,
    clause2,
  };
  if (clause1 >= clause2) {
    const { baseRate, deduction } = computeBracketBreakdown(taxBase, parsedRates.brackets);
    return {
      ...detail,
      result: {
        calculatedTax: clause1,
        appliedRate: baseRate,
        progressiveDeduction: deduction,
        surchargeSuspended: false,
        // 1호가 이겨도 배율 초과 파트의 8호 중과 배제 사유는 echo한다 — 일반 split(`transfer-tax-split-rate.ts` 1호 분기)과 같은 규약(F-2).
        ...(nblPart.nblSurchargeExcluded
          ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblPart.nblSurchargeExcludedBy }
          : {}),
        shortTermNote:
          `배율 초과 부수토지 분리(소득세법 §104⑤ 본문 후단): 합산 누진세액 ` +
          `${clause1.toLocaleString("ko-KR")}이 별개 자산별 합계 ${clause2.toLocaleString("ko-KR")}보다 크다`,
      },
    };
  }
  return {
    ...detail,
    result: {
      calculatedTax: clause2,
      // 표시용 적용세율은 파트 최고세율 (누진공제는 파트별로 달라 합산 표시 불가)
      appliedRate: Math.max(housingPart.appliedRate, nblPart.appliedRate),
      progressiveDeduction: 0,
      surchargeSuspended: false,
      // 비사업용 토지 중과 사실을 자산 단위로 끌어올린다 — 결과 카드의 배지·법령근거가 사라지지 않도록.
      surchargeType: nblPart.surchargeType,
      surchargeRate: nblPart.surchargeRate,
      ...(nblPart.nblSurchargeExcluded
        ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblPart.nblSurchargeExcludedBy }
        : {}),
      shortTermNote:
        `파트별 세율(소득세법 §104⑤2호·본문 후단): 주택분 ` +
        `${Math.round(housingPart.appliedRate * 100)}% ${housingPart.calculatedTax.toLocaleString("ko-KR")} + ` +
        `배율 초과 토지(비사업용) ${Math.round(nblPart.appliedRate * 100)}% ` +
        `${nblPart.calculatedTax.toLocaleString("ko-KR")} (합산 누진세액 ${clause1.toLocaleString("ko-KR")}과 비교한 큰 세액)`,
    },
  };
}


/**
 * A2(거주주택 고가주택 양도) + 배율 초과 부수토지 — 기획재정부 재산세제과-915(2011.10.27.) 회신 방식의 과세 양도차익(표2 장기보유특별공제 적용 전).
 *
 * §155⑳은 거주주택을 「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」할 뿐이라 고가주택 안분(영 §160①)은 일반 1세대1주택과 같은 산식이다 —
 * 단일 주택 경로(`applyHousingLandExclusions`)와 **같은 leaf**(`highValueExcessLandTaxableGain`)·같은 안분 함수(`calcOneHouseProration`)를 쓴다.
 * 기준면적 이내 토지분 = max(0, 전체 부수토지 양도차익의 안분값 − 초과분 양도차익), 건물분 = 안분값. 초과분(`nbl.gain`)은 이 특례 밖(비사업용 토지 — 별도 파트)이다.
 * 토지·건물 양도차익은 분리 계산 결과(`splitDetail`)가 정한다 — 단일 경로와 같이 토지 차손은 회신 산식을 부호 대칭으로 쓰고(`highValueExcessLandTaxableGain`), 건물 차손은 같은 비율로 안분해
 * 과세분만 남긴다(12억 초과분 차손만 12억 초과분 양도차익과 통산 — 계획서 `transfer-split-part-loss-offset-p2.plan.md` Q-1).
 *
 * ⚠️ A 시나리오 전용이다. B 시나리오(§161 안분)와의 결합 순서는 법령·해석례에 근거가 없어 적용하지 않는다(호출부가 고지).
 */
export function buildRentalHighValueExcessRuling(
  input: Pick<TransferTaxInput, "transferDate" | "transferPrice" | "totalPropertyTransferPrice" | "burdenedGiftDenominator">,
  splitDetail: SplitGainResult,
  /** 이 카드 자기 배율 초과분 양도차익(없으면 0) */
  ownExcessGain: number,
  /**
   * 함께 양도 1세대1주택 단위의 몫(`highValueExcessShare` — `resolveUnitExcessShares`). 있으면 한도 내 토지분(자기 토지 − 자기 초과분)에 이 몫을 더해
   * «전체 부수토지»를 이루고 이 몫을 초과분으로 뺀다 — 일반 경로(`applyHousingLandExclusions` `unitShare`)와 같다. 없으면 몫 = 자기 초과분(종전).
   */
  unitShare?: number,
): HighValueExcessRulingTrace {
  const prorate = (gain: number) =>
    calcOneHouseProration(input.transferDate, gain, input.transferPrice, input.totalPropertyTransferPrice, input.burdenedGiftDenominator);
  const excessGain = unitShare ?? ownExcessGain;
  const wholeLandGain = splitDetail.land.gain - ownExcessGain + excessGain;
  // 토지만 본인은 건물을 갖지 않는다 — 일반 경로(`applyHousingLandExclusions`)와 같이 건물분은 본인 신고분이 아니다.
  const buildingGain = splitDetail.selfOwns === "land_only" ? 0 : splitDetail.building.gain;
  const landTaxableGain = highValueExcessLandTaxableGain({ landGain: wholeLandGain, excessGain, prorate });
  const buildingTaxableGain = prorate(buildingGain);
  return {
    wholeLandGain,
    wholeLandProrated: prorate(wholeLandGain),
    excessGain,
    landTaxableGain,
    buildingTaxableGain,
    taxableBeforeLthd: landTaxableGain + buildingTaxableGain,
  };
}
