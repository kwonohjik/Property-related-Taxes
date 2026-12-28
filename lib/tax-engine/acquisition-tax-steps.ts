/**
 * 취득세 결과 조립 — 계산 과정(steps)·P2 상세·세율 유형·주택 수 상세
 *
 * `acquisition-tax.ts`(772줄 → 분리 트리거 800 근접)에서 결과 조립 블록을 옮겼다. 계산은 하지 않고
 * 이미 계산된 값을 화면용 구조로 모은다 — 본문은 원래 블록 그대로(무동작 분리).
 */

import { ACQUISITION } from "./legal-codes";
import { ACQUISITION_REPLACEMENT } from "./legal-codes";
import { ACQUISITION_FAMILY_SALE } from "./legal-codes";
import { ACQUISITION_REDUCTION_NAMES } from "./acquisition-reduction-names";
import type { ReductionSurtaxResult } from "./acquisition-reduction-surtax";
import type { StackedSelection } from "./acquisition-reduction-select";
import { buildLocalEducationTaxFormula } from "./acquisition-tax-rate";
import { ACQUISITION_MERGER } from "./legal-codes/acquisition-merger";
import { isRealtyProperty, ratePercentText } from "./acquisition-non-realty-rate";
import type { AdditionalTaxInput, AdditionalTaxResult } from "./acquisition-tax-rate";
import type { determineTaxBase } from "./acquisition-tax-base";
import type { CorpSurchargeResult } from "./acquisition-corp-surcharge";
import { CORP_SURCHARGE_TYPE_LABELS } from "./acquisition-corp-surcharge";
import type { assessSurcharge } from "./acquisition-tax-surcharge";
import { isCorporateHouseAcquirer } from "./acquisition-tax-surcharge";
import type { applySpecialRate } from "./acquisition-tax-rate-special";
import type { assessSelfCultivationReduction } from "./acquisition-self-cultivation-reduction";
import { selfCultivationShareText } from "./acquisition-self-cultivation-reduction";
import type { AcquisitionReductionType, AcquisitionTaxInput, AcquisitionTaxResult, AcquisitionCalculationStep, TaxRateDecision } from "./types/acquisition.types";
import type { BurdenedGiftBreakdown } from "./types/acquisition.types";
import type { BurdenedPartAdditional } from "./acquisition-tax-burdened";
import type { HouseCountResult } from "./house-count/types";

type SurchargeDecisionResult = ReturnType<typeof assessSurcharge>;
type SpecialRateResult = ReturnType<typeof applySpecialRate>;

/**
 * 감면율 표시용 백분율 — 소수 넷째 자리에서 맞춰 부동소수 오차를 없앤다(0.29 × 100 = 28.999… → 「29%」 · 0.425 → 「42.5%」).
 * `Math.floor(rate * 100)`은 1%p 낮게 나왔다(후속 리뷰 AF-21). 표시 전용 — 금액은 `applyRate`로 따로 계산한다.
 */
export function reductionRatePercentText(rate: number): string {
  return `${(rate * 100).toFixed(4).replace(/\.?0+$/, "")}%`;
}

/** 취득세 본세·부가세·감면 계산 과정 단계 */
export function buildMainTaxSteps(ctx: {
  input: AcquisitionTaxInput;
  effectiveInput: AcquisitionTaxInput;
  taxBaseResult: ReturnType<typeof determineTaxBase>;
  taxBase: number;
  basicRateDecision: TaxRateDecision;
  corpSurchargeResult: CorpSurchargeResult;
  surchargeDecision: SurchargeDecisionResult;
  specialRateResult: SpecialRateResult;
  shareRateBasis: number | undefined;
  /** 주택의 부속토지만 취득 — 환산 문구와 건물 소유자 예외(§11④)의 지방교육세 산식 */
  houseLand?: { rateBasis?: number; buildingOwner: boolean };
  finalRate: number;
  acquisitionTax: number;
  ruralSpecialTax: number;
  additional: AdditionalTaxResult;
  totalTax: number;
  surchargeTypeForEdu: AdditionalTaxInput["surchargeType"];
  reductionAmount: number;
  reductionType: AcquisitionReductionType | undefined;
  bestReduction: { label: string; legalBasis: string; formula?: string };
  reductionSurtax: ReductionSurtaxResult;
  totalTaxAfterReduction: number;
  /** 자경농지 면적 한도 초과 — 경감대상 비율(계산 과정 문구용) */
  selfCultivationShare?: { eligibleArea: number; totalArea: number };
  /** §73 면제와 함께 적용된 다른 감면(지특법 §180 단서) — 있으면 `reductionAmount`·`reductionSurtax`는 합계 */
  stacked?: StackedSelection;
  /** 부담부증여 분리 계산 — 본세·부가세 산식을 유상분·무상분으로 나눠 적는다(최상위 세율은 분리 전 단일 판정) */
  burdened?: { breakdown: BurdenedGiftBreakdown; parts: { onerous: BurdenedPartAdditional; gratuitous: BurdenedPartAdditional } };
  /** 농특세 서민주택 판정 echo — partial(일부만 서민주택)이면 6호·감면분 산식을 서민주택이 아닌 부분 과세표준으로 풀어 쓴다(반증 R-3) */
  natHousing?: AcquisitionTaxResult["natHousingScope"];
}): AcquisitionCalculationStep[] {
  const {
    input, effectiveInput, taxBaseResult, taxBase, basicRateDecision, corpSurchargeResult, surchargeDecision,
    specialRateResult, shareRateBasis, houseLand, finalRate, acquisitionTax, ruralSpecialTax, additional, totalTax,
    surchargeTypeForEdu, reductionAmount, reductionType, bestReduction, totalTaxAfterReduction,
    reductionSurtax, selfCultivationShare, burdened, stacked, natHousing,
  } = ctx;
  const won = (n: number) => n.toLocaleString("ko-KR");
  const nh = natHousing?.mode === "partial" && natHousing.nonScaleTaxBase !== undefined && natHousing.taxBase !== undefined ? natHousing : undefined;
  const nhRatio = nh ? `(서민주택이 아닌 부분 과세표준 ${won(nh.nonScaleTaxBase!)}원 ÷ 전체 과세표준 ${won(nh.taxBase!)}원)` : "";
  /** 부담부증여 partial — 부분별 서민주택이 아닌 부분 과세표준(유상분은 입력 몫, 무상분은 나머지) */
  const nhPartBase = (label: string) => (label === "유상분" ? nh?.onerousNonScaleTaxBase ?? 0 : (nh?.nonScaleTaxBase ?? 0) - (nh?.onerousNonScaleTaxBase ?? 0));
  const ratePct = (r: number | undefined) => `${((r ?? 0) * 100).toFixed(4).replace(/\.?0+$/, "")}%`;
  // 부담부증여: 유상분(§10의3 — 매매로 보는 부분)·무상분(§10의2 — 증여로 보는 부분)을 각각 산출해 합한다
  const bgParts = burdened
    ? ([
        ["유상분", burdened.breakdown.onerousTaxBase, burdened.breakdown.onerousRate, burdened.breakdown.onerousTax, burdened.parts.onerous, "purchase"],
        ["무상분", burdened.breakdown.gratuitousTaxBase, burdened.breakdown.gratuitousRate, burdened.breakdown.gratuitousTax, burdened.parts.gratuitous, "gift"],
      ] as const)
    : undefined;
  const bgSum = (line: (p: NonNullable<typeof bgParts>[number]) => string, total: number) =>
    `${bgParts!.map(line).join(" + ")} = ${won(total)}`;
  const steps: AcquisitionCalculationStep[] = [];
  // 취득세 본세 세율 표현부(선두 "과세표준 × " 제외) — 과세표준값·결과값 인라인 조립용.
  const bonseRateExpr = corpSurchargeResult.isSurcharged && corpSurchargeResult.isSection15Proviso
    ? `§15① 단서 세율 ${(finalRate * 100).toFixed(4).replace(/\.?0+$/, "")}% (세율특례 + 대도시 법인 중과 — 본문 계산 세율의 300%)`
    : corpSurchargeResult.isSurcharged
    ? `중과세율 ${ratePercentText(finalRate)} (${CORP_SURCHARGE_TYPE_LABELS[corpSurchargeResult.surchargeType]})`
    : surchargeDecision.isSurcharged
      ? `중과세율 ${ratePercentText(finalRate)}`
      : specialRateResult.isApplied
        ? `§15 세율특례 ${(finalRate * 100).toFixed(4).replace(/\.?0+$/, "")}%`
        : basicRateDecision.rateType === "linear_interpolation"
          ? `선형보간세율 ${(basicRateDecision.appliedRate * 100).toFixed(4).replace(/\.?0+$/, "")}% (6~9억 구간${shareRateBasis !== undefined ? ` — ${houseLand ? "부속토지만 취득" : "지분 취득"}: 전체 주택 ${shareRateBasis.toLocaleString("ko-KR")}원 기준` : ""}, ${ACQUISITION.LINEAR_RATE})`
          : ratePercentText(finalRate);
  steps.push(
    {
      label: "과세표준",
      formula: taxBaseResult.formulaNote ? taxBaseResult.formulaNote : taxBaseResult.method === "recognized_market"
        ? "시가인정액 (원 단위 — 취득세 과세표준 절사 규정 없음)"
        : taxBaseResult.method === "actual_price"
        ? "신고가액 (원 단위 — 취득세 과세표준 절사 규정 없음)"
        : "시가표준액 (원 단위 — 취득세 과세표준 절사 규정 없음)",
      amount: taxBase,
      legalBasis: ACQUISITION.TAX_BASE,
    },
    {
      label: "취득세 본세",
      formula: bgParts
        ? bgSum(([label, base, rate, tax]) => `${label} 과세표준 ${won(base)} × ${ratePct(rate)} = ${won(tax)}`, acquisitionTax)
        : `과세표준 ${taxBase.toLocaleString("ko-KR")} × ${bonseRateExpr} = ${acquisitionTax.toLocaleString("ko-KR")}`,
      amount: acquisitionTax,
      legalBasis: bgParts
        ? input.acquisitionCause === "burdened_gift" ? ACQUISITION.BURDENED_GIFT : ACQUISITION_FAMILY_SALE.DEEMED_GIFT
        : corpSurchargeResult.isSurcharged
        ? corpSurchargeResult.legalBasis[0]
        : surchargeDecision.isSurcharged
          ? ACQUISITION.SURCHARGE
          : specialRateResult.isApplied
            ? specialRateResult.legalBasis
            : basicRateDecision.rateType === "linear_interpolation"
              ? ACQUISITION.LINEAR_RATE
              : isRealtyProperty(effectiveInput.propertyType) || effectiveInput.acquisitionCause.startsWith("deemed_")
                ? ACQUISITION.BASIC_RATE
                : basicRateDecision.legalBasis,
    },
  );
  if (ruralSpecialTax > 0) {
    steps.push({
      label: "농어촌특별세",
      // 부분별 합이 최상위 값과 같을 때만 나눠 적는다(자경농지 비과세 등으로 0이 되면 이 단계 자체가 없다)
      formula: bgParts && bgParts[0][4].ruralSpecialTax + bgParts[1][4].ruralSpecialTax === ruralSpecialTax
        ? `${bgSum(([label, base, , , part]) => nh
          ? nhPartBase(label) > 0
            ? `${label} (표준세율 2% + 중과분) × 서민주택이 아닌 부분 과세표준 ${won(nhPartBase(label))} × 10% = ${won(part.ruralSpecialTax)}`
            : `${label} 전부 서민주택 = 0`
          : `${label} (표준세율 2% + 중과분) × 과세표준 ${won(base)} × 10% = ${won(part.ruralSpecialTax)}`, ruralSpecialTax)} (${ACQUISITION.RURAL_SPECIAL_TAX})`
        : nh
          ? `(표준세율 2% + 중과분) × 서민주택이 아닌 부분 과세표준 ${won(nh.nonScaleTaxBase!)} × 10% = ${won(ruralSpecialTax)} (전체 과세표준 ${won(nh.taxBase!)} 중 · ${ACQUISITION.RURAL_SPECIAL_TAX})`
          : `(표준세율 2% + 중과분) × 과세표준 ${taxBase.toLocaleString("ko-KR")} × 10% = ${ruralSpecialTax.toLocaleString("ko-KR")} (${ACQUISITION.RURAL_SPECIAL_TAX})`,
      amount: ruralSpecialTax,
      legalBasis: ACQUISITION.RURAL_SPECIAL_TAX_RATE_BASIS,
    });
  }
  if (additional.localEducationTax > 0) {
    // [C-3] 지방교육세 표시 산식을 실제 분기(§151①1)에 맞춰 동적 생성 (하드코딩 0.4% 제거).
    steps.push({
      label: "지방교육세",
      formula: bgParts
        ? bgSum(
            ([label, base, , , part, cause]) =>
              `${label}(과세표준 ${won(base)}): ${buildLocalEducationTaxFormula(part.eduSurchargeType, input.propertyType, cause, cause === "purchase" && houseLand?.buildingOwner === true)} = ${won(part.localEducationTax)}`,
            additional.localEducationTax
          )
        : `${buildLocalEducationTaxFormula(surchargeTypeForEdu, input.propertyType, effectiveInput.acquisitionCause, input.specialRateType === "co_ownership_split" || basicRateDecision.legalBasis === ACQUISITION_MERGER.STANDARD_RATE || houseLand?.buildingOwner === true)} = ${additional.localEducationTax.toLocaleString("ko-KR")}`,
      amount: additional.localEducationTax,
      legalBasis: ACQUISITION.LOCAL_EDUCATION_TAX,
    });
  }
  steps.push({
    label: "합계 납부세액 (감면 전)",
    formula: `취득세 ${acquisitionTax.toLocaleString("ko-KR")} + 농특세 ${ruralSpecialTax.toLocaleString("ko-KR")} + 지방교육세 ${additional.localEducationTax.toLocaleString("ko-KR")} = ${totalTax.toLocaleString("ko-KR")}`,
    amount: totalTax,
  });
  if (reductionAmount > 0 && stacked) {
    // 지방세특례제한법 §180 단서 — §73 면제를 먼저 적용하고 남은 초과액 세액에 다른 감면 1건(순서·계산 방식 확인 필요)
    const st = stacked.reduction;
    const repAmount = reductionAmount - st.amount;
    const { localEducationTaxReduction: eduCut, ruralSpecialTaxReduction: ruralCut } = reductionSurtax;
    steps.push({
      label: bestReduction.label,
      formula: bestReduction.formula ?? `취득세 본세 감면 = ${won(repAmount)}`,
      amount: -repAmount,
      legalBasis: bestReduction.legalBasis,
    });
    steps.push({
      label: `${st.label} (${stacked.primaryNote})`,
      formula: st.formula ?? `남은 초과액 세액 ${won(st.remainingTax)} 감면 = ${won(st.amount)}`,
      amount: -st.amount,
      legalBasis: `${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} · ${st.legalBasis}`,
    });
    if (eduCut > 0) {
      steps.push({
        label: "지방교육세 감면",
        formula: `${stacked.primaryPartLabel} ${won(stacked.replacementEdu)} + ${st.label}분 ${won(st.localEducationTaxReduction)} = ${won(eduCut)}`,
        amount: -eduCut,
        legalBasis: ACQUISITION.LOCAL_EDU_REDUCTION_LINK,
      });
    }
    if (ruralCut > 0) {
      steps.push({
        label: "농어촌특별세 부과분 감면",
        formula: `${stacked.primaryPartLabel} ${won(stacked.replacementRural6)} + ${st.label}분 ${won(st.ruralSpecialTaxReduction)} = ${won(ruralCut)}`,
        amount: -ruralCut,
        legalBasis: ACQUISITION.RURAL_BASE_AFTER_REDUCTION,
      });
    }
    if (st.ruralSpecialTaxOnReduction > 0) {
      steps.push({
        label: "감면분 농어촌특별세",
        formula: `${st.label} 감면세액 ${won(st.amount)} × ${nh ? `${nhRatio} × ` : ""}20% = ${won(st.ruralSpecialTaxOnReduction)} (${stacked.primaryPartLabel}은 비과세)`,
        amount: st.ruralSpecialTaxOnReduction,
        legalBasis: ACQUISITION.RURAL_ON_REDUCTION,
      });
    }
    steps.push({
      label: "감면 후 최종 납부세액",
      formula: `합계 ${won(totalTax)} − ${bestReduction.label} ${won(repAmount)} − ${st.label} ${won(st.amount)}${
        eduCut > 0 ? ` − 지방교육세 감면 ${won(eduCut)}` : ""
      }${ruralCut > 0 ? ` − 농어촌특별세 부과분 감면 ${won(ruralCut)}` : ""}${
        st.ruralSpecialTaxOnReduction > 0 ? ` + 감면분 농어촌특별세 ${won(st.ruralSpecialTaxOnReduction)}` : ""
      } = ${won(totalTaxAfterReduction)}`,
      amount: totalTaxAfterReduction,
    });
    return steps;
  }
  if (reductionAmount > 0) {
    steps.push({
      label: bestReduction.label,
      formula: reductionType === "self_cultivation"
        ? (selfCultivationShare
          ? `취득세 본세 ${acquisitionTax.toLocaleString("ko-KR")} 중 경감대상(${selfCultivationShareText(selfCultivationShare)}) × 50% = ${reductionAmount.toLocaleString("ko-KR")} (${ACQUISITION.SELF_CULTIVATION_REDUCTION}①)`
          : `취득세 본세 ${acquisitionTax.toLocaleString("ko-KR")} × 50% = ${reductionAmount.toLocaleString("ko-KR")} (${ACQUISITION.SELF_CULTIVATION_REDUCTION}①)`)
        : bestReduction.formula ?? `취득세 본세 감면 = ${reductionAmount.toLocaleString("ko-KR")}`,
      amount: -reductionAmount,
      legalBasis: bestReduction.legalBasis,
    });
    const {
      localEducationTaxReduction: eduCut,
      ruralSpecialTaxOnReduction: ruralAdd,
      ruralSpecialTaxReduction: ruralCut,
    } = reductionSurtax;
    if (eduCut > 0) {
      steps.push({
        label: "지방교육세 감면",
        formula: reductionSurtax.eligibleEducationTax !== undefined && selfCultivationShare
          ? `지방교육세 ${additional.localEducationTax.toLocaleString("ko-KR")} 중 경감대상(${selfCultivationShareText(selfCultivationShare)}) ${reductionSurtax.eligibleEducationTax.toLocaleString("ko-KR")} × 취득세 감면율 ${reductionRatePercentText(reductionSurtax.reductionRate ?? 0)} = ${eduCut.toLocaleString("ko-KR")}`
          : reductionSurtax.reductionRate === undefined
            // 감면율이 하나로 정해지지 않는 감면(§73 초과액 재계산·§74 면제분/과세분) — 감면 전·후 지방교육세 차이로 보인다
            ? `감면 전 지방교육세 ${additional.localEducationTax.toLocaleString("ko-KR")} − ${reductionType ? ACQUISITION_REDUCTION_NAMES[reductionType] : "감면"} 감면 뒤 남은 지방교육세 ${(additional.localEducationTax - eduCut).toLocaleString("ko-KR")} = ${eduCut.toLocaleString("ko-KR")}`
            : `지방교육세 ${additional.localEducationTax.toLocaleString("ko-KR")} × 취득세 감면율 ${reductionRatePercentText(reductionSurtax.reductionRate)} = ${eduCut.toLocaleString("ko-KR")}`,
        amount: -eduCut,
        legalBasis: ACQUISITION.LOCAL_EDU_REDUCTION_LINK,
      });
    }
    if (ruralCut > 0) {
      steps.push({
        label: "농어촌특별세 부과분 감면",
        formula: nh && reductionSurtax.natHousingShareApplied
          ? `2%로 계산한 전체 과세표준 기준 취득세에 ${reductionType ? ACQUISITION_REDUCTION_NAMES[reductionType] : "생애최초"} 감면을 다시 적용해 줄어드는 농어촌특별세 × ${nhRatio} = ${ruralCut.toLocaleString("ko-KR")} (감면 전 농어촌특별세 ${ruralSpecialTax.toLocaleString("ko-KR")} → ${(ruralSpecialTax - ruralCut).toLocaleString("ko-KR")})`
          : `감면 전 농어촌특별세 ${ruralSpecialTax.toLocaleString("ko-KR")} − 2%로 계산한 취득세에 ${reductionType ? ACQUISITION_REDUCTION_NAMES[reductionType] : "생애최초"} 감면을 다시 적용한 농어촌특별세 ${(ruralSpecialTax - ruralCut).toLocaleString("ko-KR")} = ${ruralCut.toLocaleString("ko-KR")}`,
        amount: -ruralCut,
        legalBasis: ACQUISITION.RURAL_BASE_AFTER_REDUCTION,
      });
    }
    if (ruralAdd > 0) {
      steps.push({
        label: "감면분 농어촌특별세",
        formula: nh
          ? `취득세 감면세액 ${reductionAmount.toLocaleString("ko-KR")} × ${nhRatio} × 20% = ${ruralAdd.toLocaleString("ko-KR")}`
          : `취득세 감면세액 ${reductionAmount.toLocaleString("ko-KR")} × 20% = ${ruralAdd.toLocaleString("ko-KR")}`,
        amount: ruralAdd,
        legalBasis: ACQUISITION.RURAL_ON_REDUCTION,
      });
    }
    steps.push({
      label: "감면 후 최종 납부세액",
      formula: `합계 ${totalTax.toLocaleString("ko-KR")} − ${bestReduction.label} ${reductionAmount.toLocaleString("ko-KR")}${
        eduCut > 0 ? ` − 지방교육세 감면 ${eduCut.toLocaleString("ko-KR")}` : ""
      }${ruralCut > 0 ? ` − 농어촌특별세 부과분 감면 ${ruralCut.toLocaleString("ko-KR")}` : ""}${ruralAdd > 0 ? ` + 감면분 농어촌특별세 ${ruralAdd.toLocaleString("ko-KR")}` : ""} = ${totalTaxAfterReduction.toLocaleString("ko-KR")}`,
      amount: totalTaxAfterReduction,
    });
  }
  return steps;
}

/** P2 상세 결과 — 세율특례·법인 중과·자경농지 감면 */
export function buildDetailResults(ctx: {
  input: AcquisitionTaxInput;
  specialRateType: string | undefined;
  specialRateResult: SpecialRateResult;
  basicRateDecision: TaxRateDecision;
  corpSurchargeResult: CorpSurchargeResult;
  selfCultivResult: ReturnType<typeof assessSelfCultivationReduction>;
}) {
  const { input, specialRateType, specialRateResult, basicRateDecision, corpSurchargeResult, selfCultivResult } = ctx;
  const specialRateDetail = specialRateResult.isApplied
    ? {
        type: specialRateType ?? "",
        basicRate: specialRateResult.basicRate,
        appliedRate: specialRateResult.appliedRate,
        legalBasis: specialRateResult.legalBasis,
        message: specialRateResult.message,
      }
    : undefined;

  const corpSurchargeDetail = corpSurchargeResult.isSurcharged && corpSurchargeResult.surchargeRate !== undefined
    ? {
        surchargeType: corpSurchargeResult.surchargeType,
        basicRate: basicRateDecision.appliedRate,
        surchargeRate: corpSurchargeResult.surchargeRate,
        reason: corpSurchargeResult.reason,
        legalBasis: corpSurchargeResult.legalBasis,
      }
    : undefined;

  const selfCultivationReductionDetail = (input.isSelfCultivatedFarmer)
    ? {
        isEligible: selfCultivResult.isEligible,
        reductionAmount: selfCultivResult.reductionAmount,
        ineligibleReasons: selfCultivResult.ineligibleReasons,
        warnings: selfCultivResult.warnings,
        legalBasis: [`${ACQUISITION.SELF_CULTIVATION_REDUCTION}①`, `${ACQUISITION.SELF_CULTIVATION_CRITERIA}①②`],
      }
    : undefined;

  return { specialRateDetail, corpSurchargeDetail, selfCultivationReductionDetail };
}

/** 결과 세율 유형 */
export function resolveResultRateType(ctx: {
  input: AcquisitionTaxInput;
  basicRateDecision: TaxRateDecision;
  corpSurchargeResult: CorpSurchargeResult;
  surchargeDecision: SurchargeDecisionResult;
}): AcquisitionTaxResult["rateType"] {
  const { input, basicRateDecision, corpSurchargeResult, surchargeDecision } = ctx;
  if (corpSurchargeResult.isSurcharged) return "surcharge_corporate";
  if (surchargeDecision.isSurcharged) {
    if (input.isLuxuryProperty) return "surcharge_luxury";
    if (isCorporateHouseAcquirer(input.acquiredBy)) return "surcharge_corporate";
    return "surcharge_regulated";
  }
  return basicRateDecision.rateType;
}

/** P3 주택 수 자동 산정 결과 → 결과 상세 */
export function toHouseCountDetailResult(
  houseCountDetail: HouseCountResult | undefined
): AcquisitionTaxResult["houseCountDetail"] {
  return houseCountDetail ? {
    totalCount: houseCountDetail.totalCount,
    effectiveCount: houseCountDetail.effectiveCount,
    pendingAcquisitionIncluded: houseCountDetail.pendingAcquisitionIncluded,
    excludedDetails: houseCountDetail.excludedDetails,
    referenceDate: houseCountDetail.referenceDate,
    separateHousehold: houseCountDetail.separateHousehold,
    temporaryTwoHouseWarning: houseCountDetail.temporaryTwoHouseWarning,
    trustedHouseCount: houseCountDetail.trustedHouseCount,
    warnings: houseCountDetail.warnings,
    legalBasis: houseCountDetail.legalBasis,
  } : undefined;
}
