/**
 * STEP 4 장기보유특별공제 — **표시 계층**(CalculationStep 생성)
 *
 * transfer-tax.ts 800줄 정책에 따라 분리(2026-08-04, Phase A-0).
 * 공제 **금액·율은 이미 확정된 상태**로 들어온다(`calcLongTermHoldingDeduction` ·
 * §98의2 특칙 재할당 완료). 이 모듈은 그 결과를 산식 문자열과 sub-step 금액으로
 * 풀어쓸 뿐이며 세액에는 영향을 주지 않는다.
 *
 * 「소득세법」 §95⑤(비주택→주택 용도변경)은 **별도 분기**를 탄다 — 그 경우 공제율이
 * 총 보유기간에 표2를 적용한 값이 아니라 「비주택 기간 표1 + 주택 기간 표2」이기 때문이다.
 * 분기 없이 `isOneHouseSpecial` 경로를 태우면 문구가 자기모순(28%+12%≠32%)이 되고
 * sub-step **금액까지** 어긋난다(2026-08-05 Phase G에서 정정).
 * 설계: docs/02-design/features/non-housing-to-housing-conversion.engine.design.md
 */
import type { CalculationStep } from "./types/transfer.types";
import type { NblPartLthdDetail, UsageConversionDetail } from "./types/transfer-result.types";
import type { FbLthdSliceDetail } from "./types/fb-lthd.types";
import { TRANSFER, lthdExclusionLabel } from "./legal-codes/transfer";
import { lthdExclusionBasis } from "./legal-codes/transfer-lthd-exclusion";
import { TRANSFER_REDUCTION_ARTICLE } from "./legal-codes/transfer-house";
import { applyRate, applyRateFraction } from "./tax-utils";
import type { Rental97Result } from "./transfer-reductions/types";
import type { LthdExclusionReason } from "./legal-codes/transfer";
import {
  isLthdTable2HoldingOnlyEra,
  LTHD_TABLE2_RESIDENCE_MIN_YEARS,
  resolveLthdTable2Era,
  table2ResidencePct,
} from "./data/lthd-table2-era";
import { isLthdExclusionClause4Era, lthdDeductionNameOf } from "./legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import { lthd2028Rate } from "./transfer-tax-mixed-use-inheritance";
import { lthdColumnDesc, lthdHoldingTerm, lthdRateFormula, lthdResidenceTerm } from "./lthd-rate";
import type { LthdTableId } from "./data/lthd-2028-era";
import type { LthdAssetClass } from "./lthd-asset-class";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import { lthdRemainderText } from "./lthd-same-piece";
import { buildSplitLthdFormula, buildSplitLthdSubFormulas } from "./transfer-tax-split-display";

/**
 * 장특공제 보유·거주 분리 sub-step 라벨(화면 표시용). 표시 계층은 라벨이 아니라 `stepKey`
 * (`lthd_holding`·`lthd_residence`)로 찾는다(`transfer-step-key.ts`).
 */
export const LTHD_HOLDING_STEP_LABEL = "보유 기간분 장특";
export const LTHD_RESIDENCE_STEP_LABEL = "거주 기간분 장특";
/** 2028.1.1. 이후 양도 — 「장특」은 옛 이름의 줄임말이다. */
export const LTHD_HOLDING_STEP_LABEL_2028 = "보유 기간분 공제";
export const LTHD_RESIDENCE_STEP_LABEL_2028 = "거주 기간분 공제";

export interface LthdStepArgs {
  steps: CalculationStep[];
  taxableGain: number;
  holdingPeriod: { years: number; months: number };
  longTermHoldingRate: number;
  longTermHoldingDeduction: number;
  /** 실거주 연수 — 공제율 표시용(대상 판정용 통산 연수와 분리) */
  residenceYearsForStep: number;
  /** §154⑧3호 통산 거주연수 — 표2 **대상 판정**용 */
  table2ResidenceYearsForStep: number;
  /**
   * §159의4 표2의 **거주 2년 요건** 충족 여부 — 계산 축(`transfer-tax.ts`)이 쓴 것과 **같은 술어**의
   * 결과를 그대로 받는다. 여기서 `table2ResidenceYearsForStep >= 2`로 다시 판정하면 §155의3
   * 상생임대주택 면제가 표시 축에만 빠져 「공제율은 표2인데 문구는 표1」이 된다.
   */
  meetsTable2Residence: boolean;
  isOneHousehold: boolean;
  householdHousingCount: number;
  lthd982Applied: boolean;
  lthdExclusionReason: LthdExclusionReason | undefined;
  /** §95⑤·⑥ 용도변경 적용 내역 — 있으면 보유분을 표1+표2로 나눠 표시한다. */
  usageConversionDetail?: UsageConversionDetail;
  /**
   * §95④ 후단(가업상속공제 적용 비율분 피상속인 기산) 공제율 분해 문구.
   * 있으면 표1/표2 문구 대신 이것을 쓴다 — 두 기산일이 섞여 있어 단일 "보유 N년×2%" 표기가 성립하지 않는다.
   */
  fbLthdFormula?: string;
  /** §95④ 후단 부분별 장특 echo(슬라이스 분기) — 있으면 장특 step 산식은 부분별 공제 문구 그대로, 보유분/거주분 sub-step은 부분별 공제액 합·거주분 공제액이다. */
  fbLthdDetail?: FbLthdSliceDetail;
  /**
   * 부수토지 L-1b에서 표1 축이 이긴 경우(기본통칙 95-0…1 max) — 표2 형식 산식을 쓰면
   * 분해가 실제 공제율과 어긋나 자기모순이 된다. 켜지면 표1 형식으로 내려간다.
   */
  appurtenantTable1Applied?: boolean;
  /**
   * 양도일 — 표2 연혁(OH-31). 2009~2020 양도분 표2는 보유 연 8%(80% 한도) **단일축**이라 산식 문구를
   * 「보유 N년×8%」로 쓰고 거주분 sub-step을 내지 않는다(거주분 공제율 개념이 없다).
   */
  transferDate: Date;
  /** 주택 ↔ 주택이 아닌 토지·건물(2028.1.1. 이후 공제율 표) — 계산 축과 같은 `resolveLthdAssetClass` 값 */
  assetClass: LthdAssetClass;
  /**
   * 토지·건물 분리(split) 결과 — 있으면 문구를 **파트별**로 풀어 쓴다(Phase C, 표시 전용).
   * 공제 금액·율은 이미 파트별로 확정돼 있어 단일 공제율·건물 보유연수 하나로는 설명되지 않는다.
   * 파트 echo가 없거나 합이 총액과 어긋나면(§98의2 특칙 재할당 등) 종전 문구로 후퇴한다.
   */
  splitDetail?: SplitGainResult;
  /**
   * 조특법 §97의3(특례 공제율 대체)·§97의4(추가공제율 가산) echo(`transfer-tax-lthd-rental97.ts`).
   * 있으면 `longTermHoldingRate`는 §95② 표의 율이 아니라 **혼합율(§97의3)·가산율(§97의4)**이다 —
   * 표1·표2 분해 문구를 그 율 옆에 붙이면 「보유 20년×2% = 64%」처럼 자기모순이 된다.
   * 표 분해는 echo의 일반 공제율(`baseLthdRate`)로 쓴다. 표시 전용 — 공제액·세액과 무관하다.
   */
  rental97LthdDetail?: Rental97Result;
  /** 부분 비사업용 자산의 파트별 장특 echo(NBL2611-V5-G1) — 있으면 장특 step 산식을 파트로 푼다(공제액은 두 파트 합). */
  nblPartLthd?: NblPartLthdDetail;
}

/** 공제율(소수) → % 표시값(표시 전용 — 세액 계산에 쓰지 않는다) */
const pctOf = (rate: number) => Math.round(rate * 100);

type RentalLthdView =
  | { kind: "special"; overrideRate: number; baseRate: number; rentalGain: number; nonRentalGain: number }
  | { kind: "additional"; additionalRate: number; baseRate: number };

/** §97의3 특례가 **적용된** 경우·§97의4 가산이 **적용된** 경우만 — 미적용·배제는 일반 문구 그대로다. */
function resolveRentalLthdView(d: Rental97Result | undefined): RentalLthdView | undefined {
  if (!d || !d.isEligible) return undefined;
  if (d.effectCategory === "long_term_holding_special") {
    // specialApplied === false: 일반 공제액이 커서 특례를 적용하지 않았다(§97의3③) — 율이 이미 일반 공제율이다.
    if (d.specialApplied === false || d.overrideRate === undefined || d.baseLthdRate === undefined) return undefined;
    if (d.rentalGainApplied === undefined || d.nonRentalGainApplied === undefined) return undefined;
    return {
      kind: "special",
      overrideRate: d.overrideRate,
      baseRate: d.baseLthdRate,
      rentalGain: d.rentalGainApplied,
      nonRentalGain: d.nonRentalGainApplied,
    };
  }
  if (d.effectCategory === "long_term_holding_additional") {
    if (d.additionalRate === undefined || d.baseLthdRate === undefined) return undefined;
    return { kind: "additional", additionalRate: d.additionalRate, baseRate: d.baseLthdRate };
  }
  return undefined;
}

/**
 * STEP 4 + 4.1 + 4.2 — 장특공제 본 step과 보유분/거주분 sub-step을 push한다.
 * 반환 = 실제 적용한 공제표(`TransferTaxResult.lthdAppliedTable`) — 거주 기간분을 냈으면 표2, 공제가 있는데 내지 않았으면 표1
 * (§98의2 특칙으로 거주분 없이 공제했으면 undefined). 2028.1.1. 이후 양도는 거주 기간분 유무가 표를 말해 주지 않으므로
 * 적용한 표(`tableId` — t1·t2·t3)로 정한다.
 */
export function pushLongTermHoldingSteps(args: LthdStepArgs): { table?: "table1" | "table2"; tableId?: LthdTableId } {
  const {
    steps,
    taxableGain,
    holdingPeriod,
    longTermHoldingRate,
    longTermHoldingDeduction,
    residenceYearsForStep,
    isOneHousehold,
    householdHousingCount,
    lthd982Applied,
    lthdExclusionReason,
    usageConversionDetail: conv,
    fbLthdFormula,
    fbLthdDetail,
    appurtenantTable1Applied,
    meetsTable2Residence,
    transferDate,
    splitDetail,
    rental97LthdDetail,
    nblPartLthd,
    assetClass,
  } = args;
  // §98의2 특칙은 공제액을 덮어쓰고, §95⑤·§95④ 후단은 자기 분해 문구가 있다 — 그 경우 임대 특례 문구를 쓰지 않는다.
  const rentalView = lthd982Applied || conv || fbLthdFormula ? undefined : resolveRentalLthdView(rental97LthdDetail);
  // 표1·표2 분해 문구에 쓰는 율 — 임대 특례가 적용됐으면 혼합·가산 전의 일반 공제율이다.
  const tableRatePct = pctOf(rentalView ? rentalView.baseRate : longTermHoldingRate);
  const holdingPeriodStr = holdingPeriod.years > 0 || holdingPeriod.months > 0
    ? `보유기간 ${holdingPeriod.years}년 ${holdingPeriod.months}개월`
    : "";
  // 1세대1주택 특례 여부에 따라 계산식 분리 표시 (LTHD 계산 입력과 동일 기준 — §99의4 반영)
  const isOneHouseSpecial =
    isOneHousehold &&
    householdHousingCount === 1 &&
    meetsTable2Residence &&
    longTermHoldingDeduction > 0 &&
    // 부수토지에서 표1이 이겼으면 공제율의 출처가 표2가 아니다 — 표2 형식으로 쓰면
    // 「보유 20년×4%=40% + 거주 3년×4%=12% = 30%」처럼 분해가 합과 어긋난다.
    !appurtenantTable1Applied &&
    // 분리취득이 아닌데 §98의2 공제율로 바꿨으면 거주분이 없다(겸용 파트 카드의 주택 부수토지). 분리취득은 파트 echo가 가른다.
    !(lthd982Applied && !splitDetail);
  // 2009~2020 양도분 표2 — 보유 연 8% 단일축(OH-31). 계산 축(`calcLongTermRate`)과 같은 leaf로 가른다.
  const era = resolveLthdTable2Era(transferDate);
  const table2Era982 = era;
  const singleAxisTable2 = isOneHouseSpecial && !conv && isLthdTable2HoldingOnlyEra(transferDate);
  // 보유분 공제율 — §95⑤이면 표1(비주택 기간) + 표2(주택 기간)의 합(40% 한도)이고,
  // 그 외 표2 경로는 총 보유기간 × 4%(단일축 시기는 × 8%, 80% 한도)다. sub-step 안분도 이 값을 기준으로 한다.
  // 2028.1.1. 이후 표(§95②·③). §95⑤ 혼합·§98의2 특칙·배제 경로는 종전 식의 문구를 쓴다.
  const x =
    !conv && !lthd982Applied && lthdExclusionReason === undefined
      ? lthd2028Rate(holdingPeriod.years, residenceYearsForStep, isOneHouseSpecial, transferDate, assetClass)
      : undefined;
  const name = lthdDeductionNameOf(transferDate);
  const holdingPct = x
    ? x.holdingPct
    : conv
    ? conv.table1Pct + conv.table2HoldingPct > 40
      ? 40
      : conv.table1Pct + conv.table2HoldingPct
    : singleAxisTable2
      ? Math.min(holdingPeriod.years * 8, 80)
      : Math.min(holdingPeriod.years * 4, 40);
  const residencePct = x
    ? x.residencePct
    : conv
    ? conv.residencePct
    : singleAxisTable2
      ? 0
      : table2ResidencePct(residenceYearsForStep, transferDate);

  // 표2 거주기간 열은 2년 이상부터다 — 2년 미만이면 「N년×4%」로 쓰지 않는다(합과 어긋난다).
  const residenceTerm = x
    ? lthdResidenceTerm(x, holdingPeriod.years, residenceYearsForStep)
    : residenceYearsForStep >= LTHD_TABLE2_RESIDENCE_MIN_YEARS
      ? `거주 ${residenceYearsForStep}년×4%=${residencePct}%`
      : `거주 ${residenceYearsForStep}년(2년 미만 — 거주기간 공제 없음)=0%`;

  const lthdFormulaRate = fbLthdFormula
    ? `${fbLthdFormula} (소득세법 §95④ 후단)`
    : lthd982Applied
    ? table2Era982 === "holding_8pct" || table2Era982 === "holding_8pct_residence_2y"
      ? `§98의2 특칙 — 표2 보유 ${holdingPeriod.years}년×8% = ${pctOf(longTermHoldingRate)}% (80% 한도 — 2020.12.31. 이전 양도분, 법 §98의2①1호)`
      : `§98의2 특칙 — 표2 보유 ${holdingPeriod.years}년×4% = ${pctOf(longTermHoldingRate)}% (40% 한도, 법 §98의2①1호)`
    : x
    ? lthdRateFormula(x, holdingPeriod.years, residenceYearsForStep)
    : conv
    ? `비주택 보유 ${conv.nonHousingYears}년 표1 ${conv.table1Pct}% + 주택 보유 ${conv.housingYears}년 표2 ${conv.table2HoldingPct}%`
      + ` = 보유분 ${holdingPct}%${conv.holdingRateCapped ? " (40% 한도 적용)" : ""}`
      + ` + ${residenceTerm} = ${holdingPct + residencePct}%`
    : singleAxisTable2
    ? `표2 보유 ${holdingPeriod.years}년×8% = ${tableRatePct}% (80% 한도 — 2020.12.31. 이전 양도분)`
    : isOneHouseSpecial
    ? `보유 ${holdingPeriod.years}년×4%=${holdingPct}% + ${residenceTerm} = ${tableRatePct}%`
    : `보유 ${holdingPeriod.years}년×2% = ${tableRatePct}% (30% 한도)`;
  // §97의3 — 「임대기간 분 × 특례율 + 그 밖의 분 × 일반 공제율」(혼합율 하나로 쓰면 분해와 맞지 않는다).
  // §97의4 — 「일반 공제율 + 추가공제율 = 적용 공제율」.
  const rentalHead =
    rentalView?.kind === "special"
      ? [
          `임대기간 분 양도차익 ${rentalView.rentalGain.toLocaleString("ko-KR")} × ${pctOf(rentalView.overrideRate)}%`,
          ...(rentalView.nonRentalGain > 0
            ? [`그 밖의 양도차익 ${rentalView.nonRentalGain.toLocaleString("ko-KR")} × ${tableRatePct}%`]
            : []),
        ].join(" + ") + ` = ${longTermHoldingDeduction.toLocaleString("ko-KR")}`
      : undefined;
  const formulaRateText =
    rentalView?.kind === "special"
      ? `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 장기보유특별공제 특례` +
        (rentalView.nonRentalGain > 0 ? ` — 그 밖의 양도차익의 일반 공제율: ${lthdFormulaRate}` : "")
      : rentalView?.kind === "additional"
        ? `${lthdFormulaRate} + ${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4} 추가공제율 ${pctOf(rentalView.additionalRate)}%` +
          ` = ${pctOf(longTermHoldingRate)}%`
        : lthdFormulaRate;
  const lthdExcluded = lthdExclusionReason !== undefined && !lthd982Applied;
  // split: 파트별 풀어 쓰기. 용도변경(§95⑤)·가업상속 후단과는 병용되지 않지만(엔진 분기가 split을 먼저
  // 반환) 표시 계층도 같은 조건을 가드로 둔다 — 하나라도 걸리면 종전 문구다. §98의2 특칙은 파트 echo(`unsold982Lthd`)를 읽는다.
  const splitArgs =
    splitDetail && !lthdExcluded && !conv && !fbLthdFormula
      ? {
          sd: splitDetail,
          longTermHoldingDeduction,
          isTable2: isOneHouseSpecial,
          singleAxis: singleAxisTable2,
          residenceYears: residenceYearsForStep,
          transferDate,
        }
      : undefined;
  const splitFormula = splitArgs ? buildSplitLthdFormula(splitArgs) : null;
  const firstOwnStep = steps.length;
  steps.push({
    label: name,
    stepKey: "lthd",
    formula: lthdExcluded
      ? `0 — ${lthdExclusionLabel(lthdExclusionReason!, transferDate)}` + excessLandUnderExclusionText(splitDetail)
      : nblPartLthd
      ? nblPartLthd.formula
      : splitFormula
      ? splitFormula
      : fbLthdDetail
      ? lthdFormulaRate // 부분별 공제 문구가 head(`양도차익 × N%`)를 대신한다 — 실효 공제율로 쓰면 부분별 합과 어긋난다
      : [
          rentalHead ?? `${taxableGain.toLocaleString("ko-KR")} × ${pctOf(longTermHoldingRate)}%${lthdRemainderText(taxableGain, pctOf(longTermHoldingRate), longTermHoldingDeduction)}`,
          formulaRateText,
          holdingPeriodStr,
        ].filter(Boolean).join(" | "),
    amount: longTermHoldingDeduction,
    // 2028.1.1. 이후 배제의 근거는 산식 문구와 같이 §95④ 각 호다(배율 초과 토지 공제가 남으면 종전 근거)
    legalBasis:
      (lthdExcluded && longTermHoldingDeduction === 0 && lthdExclusionBasis(lthdExclusionReason!, transferDate)) ||
      (x?.table === "t3" ? TRANSFER_AMENDMENT_2027.LONG_HOLDING_DEDUCTION : undefined) ||
      (conv ? TRANSFER.LONG_TERM_DEDUCTION_CONVERSION : TRANSFER.LONG_TERM_DEDUCTION),
  });

  // STEP 4.1·4.2: 1세대1주택 특례(표2) 적용 시 보유분/거주분 sub-step 정식 emit.
  // 명세서 카드의 "보유 기간분 장특"·"거주 기간분 장특" 행에 step.formula 자동 매핑 (정확한 안분율 노출).
  // 비특례 케이스는 sub-step 미발생 (보유분 일률 표1 적용 — UI는 표1 안내 노출).
  //   예외: §155⑳ 시나리오 B 조기반환 경로(`transfer-tax-rental-housing-step.ts`)는 표1이어도 보유 sub-step 하나를 낸다 — 표지 없는
  //   결과를 화면이 옛 결과로 보고 「거주 ≥ 24개월 = 표2」로 추정하는 것을 막는다(거주 sub-step은 내지 않는다 — 존재 자체가 표2 신호).
  // 단일축 시기(2009~2020 양도분 표2)는 거주분이 없어 나눌 것이 없다 — sub-step을 내지 않는다.
  const splitSub = splitFormula ? buildSplitLthdSubFormulas(splitArgs!) : null;
  // 보유분·거주분 두 줄을 내는가 — 종전은 표2만, 2028.1.1. 이후 주택은 표1도(거주율이 이길 수 있다).
  const emitsColumns = isOneHouseSpecial || (x !== undefined && assetClass === "house");
  const holdingLabel = isLthdExclusionClause4Era(transferDate) ? LTHD_HOLDING_STEP_LABEL_2028 : LTHD_HOLDING_STEP_LABEL;
  const residenceLabel = isLthdExclusionClause4Era(transferDate) ? LTHD_RESIDENCE_STEP_LABEL_2028 : LTHD_RESIDENCE_STEP_LABEL;
  if (singleAxisTable2 && !lthd982Applied && longTermHoldingDeduction > 0) {
    // 2009.1.1.~2020.12.31. 양도분 표2 — 보유기간별 공제율(연 8%, 80% 한도) 한 열뿐이라 공제 전액이 보유 기간분이고
    // 거주 기간분은 0이다(거주기간별 공제율 자체가 없다 — 2021.1.1. 이후에야 보유 4% + 거주 4%로 나뉜다). 신고서·명세서가
    // 2021 이후 방식(보유 4%/년 + 거주 4%/년)으로 총액을 다시 쪼개 보유분·거주분을 반반으로 적던 자리다. §98의2 특칙은 자기 경로.
    steps.push({
      label: holdingLabel,
      stepKey: "lthd_holding",
      formula: `총 장기보유특별공제 ${longTermHoldingDeduction.toLocaleString("ko-KR")} 전액 (표2 보유 ${holdingPeriod.years}년×8% = ${tableRatePct}%, 80% 한도 — 2020.12.31. 이전 양도분은 보유기간별 공제율 한 열뿐)`,
      amount: longTermHoldingDeduction,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
      lthdTable2HoldingOnly: true,
    });
    steps.push({
      label: residenceLabel,
      stepKey: "lthd_residence",
      formula: "0 (2020.12.31. 이전 양도분 표2는 거주기간별 공제율이 없음 — 거주 기간분 공제 대상 아님)",
      amount: 0,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
    });
  } else if (splitSub && emitsColumns && (!singleAxisTable2 || lthd982Applied) && longTermHoldingDeduction > 0) {
    // split — 파트별 분해의 합(거주분 = floor(공제액 × 거주% ÷ 총%), 보유분 = 잔액 흡수). 건물 보유연수 하나로 총액을
    // 안분하던 종전 금액은 신고서(split-2col)가 보이는 파트 합과 달랐다 — 합은 같고 배분만 틀렸다.
    steps.push({
      label: holdingLabel,
      stepKey: "lthd_holding",
      formula: splitSub.holding.formula,
      amount: splitSub.holding.amount,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
      ...(singleAxisTable2 ? { lthdTable2HoldingOnly: true } : {}),
    });
    steps.push({
      label: residenceLabel,
      stepKey: "lthd_residence",
      formula: splitSub.residence.formula,
      amount: splitSub.residence.amount,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
    });
  } else if (fbLthdDetail && isOneHouseSpecial && !lthd982Applied && longTermHoldingDeduction > 0) {
    // §95④ 후단 슬라이스 — 보유분 = 부분별 보유분 공제액 합, 거주분 = 전체 과세 양도차익 × 표2 거주기간 공제율(엔진이 낸 값 그대로).
    //   총 공제액에 표2 비율(보유 ÷ 합)을 다시 곱하면 부분별 공제율을 무시한 금액이 나온다(종전 sub-step의 어긋남).
    const { decedentSlice: ds, heirSlice: hs } = fbLthdDetail;
    const residenceAmt = fbLthdDetail.residenceDeduction;
    // 양도차익 범위로 제한했으면(`cappedToGain`) 보유분 = 총 공제 − 거주분 — 합이 총 공제액과 같아야 한다.
    const holdingAmt = fbLthdDetail.cappedToGain ? longTermHoldingDeduction - residenceAmt : ds.deduction + hs.deduction;
    steps.push({
      label: holdingLabel,
      stepKey: "lthd_holding",
      formula:
        `적용분 ${ds.taxableGain.toLocaleString("ko-KR")} × ${pctOf(ds.holdingRate)}% (피상속인 취득일부터 ${ds.holdingYears}년)` +
        ` + 비적용분 ${hs.taxableGain.toLocaleString("ko-KR")} × ${pctOf(hs.holdingRate)}% (상속개시일부터 ${hs.holdingYears}년) = ${(ds.deduction + hs.deduction).toLocaleString("ko-KR")}` +
        (fbLthdDetail.cappedToGain ? ` → 양도차익 범위로 제한 = ${holdingAmt.toLocaleString("ko-KR")}` : ""),
      amount: holdingAmt,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
    });
    steps.push({
      label: residenceLabel,
      stepKey: "lthd_residence",
      formula: `${taxableGain.toLocaleString("ko-KR")} × ${residencePct}% = ${residenceAmt.toLocaleString("ko-KR")} (${x ? lthdResidenceTerm(x, holdingPeriod.years, residenceYearsForStep) : `거주 ${residenceYearsForStep}년 × 4%, 40% 한도`} — 상속개시일 이후 실거주 기준)`,
      amount: residenceAmt,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
    });
  } else if ((emitsColumns || conv) && !singleAxisTable2 && longTermHoldingDeduction > 0) {
    const totalRate = holdingPct + residencePct;
    if (totalRate > 0 && rentalView?.kind === "special") {
      // §97의3 특례(§95② 표2 대상 1세대1주택) — 특례 공제율은 「§95②에도 불구하고」 적용하는 단일 율이라
      // 거주기간별 공제율이 아니다 ⇒ 임대기간 분 공제는 보유 기간분에 넣고, 거주 기간분은 그 밖의 양도차익 × 표2
      // 거주기간별 공제율만이다(가정 — 법문은 보유·거주를 나누지 않는다). 총액을 표2 비율(40%/48%)로 나누던 종전
      // 금액은 특례 공제를 거주분에도 배분했다. 합 = 총 장특공제 불변(잔액은 보유분에 흡수).
      const residenceAmt = applyRate(rentalView.nonRentalGain, residencePct / 100);
      const holdingAmt = longTermHoldingDeduction - residenceAmt;
      steps.push({
        label: holdingLabel,
        stepKey: "lthd_holding",
        formula:
          `임대기간 분 양도차익 ${rentalView.rentalGain.toLocaleString("ko-KR")} × ${pctOf(rentalView.overrideRate)}%` +
          ` (${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3})` +
          (rentalView.nonRentalGain > 0
            ? ` + 그 밖의 양도차익 ${rentalView.nonRentalGain.toLocaleString("ko-KR")} × ${holdingPct}% (${x ? lthdHoldingTerm(x, holdingPeriod.years) : `보유 ${holdingPeriod.years}년 × 4%, 40% 한도`})`
            : "") +
          ` = ${holdingAmt.toLocaleString("ko-KR")}`,
        amount: holdingAmt,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
        sub: true,
      });
      steps.push({
        label: residenceLabel,
        stepKey: "lthd_residence",
        formula:
          `그 밖의 양도차익 ${rentalView.nonRentalGain.toLocaleString("ko-KR")} × ${residencePct}% = ${residenceAmt.toLocaleString("ko-KR")}` +
          ` (${x ? lthdResidenceTerm(x, holdingPeriod.years, residenceYearsForStep) : `거주 ${residenceYearsForStep}년 × 4%, 40% 한도`} — 임대기간 분 양도차익은 ${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례 공제율만 적용)`,
        amount: residenceAmt,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
        sub: true,
      });
    } else if (totalRate > 0) {
      // 보유·거주 기간분 각각 자기 공제율로 직접 산정(§95② 표2 / §95⑤) — 과세대상 양도차익 × 공제율.
      // 거주분 = floor(양도차익 × 거주율), 보유분 = 총 장특공제 − 거주분(합 = 총 장특공제 불변식). 세액은 총액만 사용(무관).
      // 총액 = floor(양도차익 × (보유율 + 거주율))이라 보유분은 floor(양도차익 × 보유율)과 같거나 1원 크다(절사 잔액 흡수).
      //   종전 「총 공제액 × 보유율 / 총율」 표기는 거주분 0%일 때 32% / 32%처럼 분수로 보여 읽기 어려웠다(2026-12-22 사용자 지적).
      const directHolding = applyRateFraction(taxableGain, holdingPct, 100);
      const directResidence = applyRateFraction(taxableGain, residencePct, 100);
      const remainder = longTermHoldingDeduction - directHolding - directResidence;
      // 총액이 「양도차익 × 총 공제율」 그 자체일 때만 직접 산식으로 쓴다(그러면 잔액은 0~1원) — 파트별 공제율 합·특칙 재할당 등
      //   다른 경로로 정해진 총액이면 잔액이 우연히 1원이어도 양도차익 × 보유율로 설명되지 않는다 → 종전 안분 표기.
      const direct =
        longTermHoldingDeduction === applyRateFraction(taxableGain, totalRate, 100) && (remainder === 0 || remainder === 1);
      const residenceAmt = direct ? directResidence : Math.floor((longTermHoldingDeduction * residencePct) / totalRate);
      const holdingAmt = longTermHoldingDeduction - residenceAmt;
      const basis = conv ? TRANSFER.LONG_TERM_DEDUCTION_CONVERSION : TRANSFER.LONG_TERM_DEDUCTION;
      const holdingDesc = conv
        ? `비주택 ${conv.nonHousingYears}년 표1 ${conv.table1Pct}% + 주택 ${conv.housingYears}년 표2 ${conv.table2HoldingPct}%, 40% 한도`
        : x
        ? lthdColumnDesc(x, "holding", lthdHoldingTerm(x, holdingPeriod.years))
        : `보유 ${holdingPeriod.years}년 × 4%, 40% 한도`;
      const residenceDesc = conv
        ? `주택으로 보유한 기간 중 거주 ${residenceYearsForStep}년 × 4%, 40% 한도`
        : x
        ? lthdColumnDesc(x, "residence", lthdResidenceTerm(x, holdingPeriod.years, residenceYearsForStep))
        : `거주 ${residenceYearsForStep}년 × 4%, 40% 한도`;
      const won = (n: number) => n.toLocaleString("ko-KR");
      steps.push({
        label: holdingLabel,
        stepKey: "lthd_holding",
        formula: direct
          ? `${won(taxableGain)} × ${holdingPct}% = ${won(directHolding)}` +
            (remainder === 1 ? ` + 절사 잔액 1 = ${won(holdingAmt)}` : "") +
            ` (${holdingDesc})`
          : `${won(longTermHoldingDeduction)} × ${holdingPct}% / ${totalRate}% = ${won(holdingAmt)} (${holdingDesc})`,
        amount: holdingAmt,
        legalBasis: basis,
        sub: true,
      });
      steps.push({
        label: residenceLabel,
        stepKey: "lthd_residence",
        formula: direct
          ? `${won(taxableGain)} × ${residencePct}% = ${won(residenceAmt)} (${residenceDesc})`
          : `${won(longTermHoldingDeduction)} × ${residencePct}% / ${totalRate}% = ${won(residenceAmt)} (${residenceDesc})`,
        amount: residenceAmt,
        legalBasis: basis,
        sub: true,
      });
    }
  }
  if (longTermHoldingDeduction <= 0) return {};
  if (x) return { table: x.table === "t2" ? "table2" : "table1", tableId: x.table };
  if (steps.slice(firstOwnStep).some((s) => s.stepKey === "lthd_residence")) return { table: "table2" };
  // §98의2 특칙은 표2 **보유기간별** 공제율이다(거주분 없음) — 「표1」로 단정하지 않고 비워 둔다(`lthd982Echo`가 정본).
  return lthd982Applied ? {} : { table: "table1" };
}

/** SR1225-27 — 중과 배제 아래에서도 배율 초과 토지분(비사업용 토지)에 적용한 표1 공제를 산식에 함께 적는다(합계 공제액과 문구가 맞게). */
function excessLandUnderExclusionText(splitDetail: SplitGainResult | undefined): string {
  const nb = splitDetail?.nonBusinessLandPart;
  if (!nb || !(nb.longTermDeduction && nb.longTermDeduction > 0)) return "";
  const gain = nb.taxableGainAfterProration ?? nb.gain;
  return ` (주택분) + 배율 초과 토지분 ${gain.toLocaleString("ko-KR")} × ${pctOf(nb.longTermRate ?? 0)}% = ${nb.longTermDeduction.toLocaleString("ko-KR")} (표1 — 비사업용 토지)`;
}
