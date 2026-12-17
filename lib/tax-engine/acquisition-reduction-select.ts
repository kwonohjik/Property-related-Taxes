/**
 * 취득세 감면 후보 수집·선택 — 지방세특례제한법 §180 중복배제(감면세액 큰 1건)
 * (`acquisition-tax.ts`가 800줄 상한을 넘어 분리 — 동작은 그대로)
 *
 * 후보: 생애최초(§36의3) · 자경농지(§6) · 출산·양육(§36의5) · 전세사기피해자(§36의4) · 민간임대사업자(§31·§31의3).
 * 선택 뒤 감면받은 취득세의 부가세(지방교육세 감면·감면분 농특세·6호 농특세 재산정)까지 계산한다.
 */
import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_RENTAL, ACQUISITION_REPLACEMENT } from "./legal-codes";
import { calcFirstHomeReductionAmount } from "./acquisition-first-home-era";
import { collectFixedDeductionCandidates } from "./acquisition-fixed-deduction-reductions";
import { computeReductionSurtax } from "./acquisition-reduction-surtax";
import type { ReductionSurtaxResult } from "./acquisition-reduction-surtax";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import type { assessSelfCultivationReduction } from "./acquisition-self-cultivation-reduction";
import type { ExtendedSurchargeDecision } from "./acquisition-surcharge";
import { assessPrivateRentalReduction } from "./acquisition-private-rental-reduction";
import { assessReplacementReduction } from "./acquisition-replacement-reduction";
import type { ReplacementRecalc } from "./acquisition-replacement-reduction";
import type { PrivateRentalDetail } from "./types/acquisition-rental.types";
import type { ReplacementDetail } from "./types/acquisition-replacement.types";
import type { AcquisitionReductionType, AcquisitionTaxInput } from "./types/acquisition.types";

export interface ReductionCandidate {
  amount: number;
  type: AcquisitionReductionType;
  legalBasis: string;
  label: string;
  /** 결과 화면 산식 (생애최초 — 구간별 면제·50%·한도) */
  formula?: string;
  /** 감면법령이 정한 취득세 감면율 — 지방교육세 연동(§151①1호 다목1)) · 정액 공제면 undefined */
  reductionRate?: number;
  /** 자경농지 면적 한도 초과 — 경감대상 비율(지특령 §3②3호) */
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
  /** 출산·양육·전세사기 정액 한도 — 6호 농특세 재산정 */
  fixedDeductionCap?: number;
  /** 토지수용 대체취득 — 초과액으로 다시 계산한 지방교육세·6호 감면(감면율 없음) */
  replacementSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number; isRepurchase: boolean };
}

export interface ReductionSelection {
  reductionAmount: number;
  reductionType: AcquisitionReductionType | undefined;
  bestReduction: ReductionCandidate;
  reductionSurtax: ReductionSurtaxResult;
  totalTaxAfterReduction: number;
  warnings: string[];
  legalBasis: string[];
  /** 민간임대사업자 판정 — 토글을 켠 경우만 */
  privateRentalDetail?: PrivateRentalDetail;
  /** 토지수용 대체취득 판정 — 토글을 켠 경우만 */
  replacementDetail?: ReplacementDetail;
}

export function selectAcquisitionReduction(args: {
  input: AcquisitionTaxInput;
  /** 부담부증여 재정의 뒤 물건·원인 */
  effectiveInput: Pick<AcquisitionTaxInput, "propertyType" | "acquisitionCause">;
  /** §20 취득일 */
  acquisitionDate: string;
  taxBase: number;
  acquisitionTax: number;
  /** 출산·양육 산출세액 — §11① 세율 적용액(중과 배제) · 민간임대 §177의2 85% 대상(§13①~④ 중과분 제외) */
  baseRateTax: number;
  /** 민간임대 §177의2 — §13①~④ 법인·공장 중과 해당 · §13의2·사치성 등 그 밖의 중과 해당 */
  isCorpSurcharged13: boolean;
  isOtherSurcharged: boolean;
  firstHomeInfo: ExtendedSurchargeDecision["firstHomeReduction"];
  selfCultivResult: ReturnType<typeof assessSelfCultivationReduction>;
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  totalTax: number;
  /** 토지수용 대체취득 — 초과액 세액·부가세 재계산(중과·세율 맥락은 호출부가 닫는다) · 적용 세율 · §13의2 등 중과 여부 */
  replacementRecalc: ReplacementRecalc;
  appliedRate: number;
  isAnySurcharged: boolean;
}): ReductionSelection {
  const { input, effectiveInput, taxBase, acquisitionTax, firstHomeInfo, selfCultivResult, additional, ruralSpecialTax } = args;
  const warnings: string[] = [];
  const legalBasis: string[] = [];

  const reductionCandidates: ReductionCandidate[] = [];

  // 후보 1: 생애최초 감면 (§36의3) — 구간·한도·금액은 `acquisition-first-home-era.ts` 단일 소스
  //   (2022.6.20. 이전 취득은 종전 ① 면제·50% · 300만원 한도는 2025.1.1. 이후 소형주택만)
  // 판정 고지(구간 미적용·종전 소득 요건·300만원 구간 전·추징 사유)는 종전에 결과에 실리지 않았다
  if (firstHomeInfo) warnings.push(...firstHomeInfo.warnings);
  if (firstHomeInfo?.isEligible && firstHomeInfo.regime) {
    const { amount, formula, reductionRate } = calcFirstHomeReductionAmount({
      regime: firstHomeInfo.regime,
      acquisitionTax,
      acquisitionValue: taxBase,
      maxReductionAmount: firstHomeInfo.maxReductionAmount,
    });
    reductionCandidates.push({
      amount,
      type: "first_home",
      legalBasis: ACQUISITION.FIRST_HOME_REDUCTION,
      label: firstHomeInfo.smallTierBasis === "small_house"
        ? "생애최초 감면 (소형주택 300만 한도)"
        : firstHomeInfo.smallTierBasis === "depopulation_area"
          ? "생애최초 감면 (인구감소지역 300만 한도)"
          : "생애최초 감면",
      formula,
      reductionRate,
    });
  }

  // 후보 2: [P2-5] 자경농지 50% 감면 (지특법 §6) — selfCultivResult는 위에서 선-계산됨.
  if (selfCultivResult.isEligible) {
    reductionCandidates.push({
      amount: selfCultivResult.reductionAmount,
      type: "self_cultivation",
      legalBasis: ACQUISITION.SELF_CULTIVATION_REDUCTION,
      label: "자경농지 감면 (50%)",
      reductionRate: ACQUISITION_CONST.SELF_CULTIVATION_REDUCTION_RATE,
      eligibleAreaShare: selfCultivResult.eligibleAreaShare,
    });
  }

  // 후보 3·4: 출산·양육(§36의5) · 전세사기피해자(§36의4) 정액 공제 — `acquisition-fixed-deduction-reductions.ts` 단일 소스
  const fixedDeduction = collectFixedDeductionCandidates({
    isBirthChildcare: input.isBirthChildcare,
    childBirthDate: input.childBirthDate,
    birthOneHomeHousehold: input.birthOneHomeHousehold,
    isJeonseFraudVictim: input.isJeonseFraudVictim,
    propertyType: effectiveInput.propertyType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquiredBy: input.acquiredBy,
    isLuxuryProperty: input.isLuxuryProperty,
    acquisitionDate: args.acquisitionDate,
    acquisitionValue: taxBase,
    baseRateTax: args.baseRateTax,
    acquisitionTax,
  });
  warnings.push(...fixedDeduction.warnings);
  // 생애최초 감면으로 §13의2 중과를 걷은 계산(§36의3① 괄호)에서는 기본세율 세액이 생애최초 감면을 전제로
  // 한다 — 다른 감면은 중과세율로 다시 계산한 시나리오와 견준다(`acquisition-first-home-lift.ts`).
  if (firstHomeInfo?.liftedSurchargeRate === undefined) reductionCandidates.push(...fixedDeduction.candidates);

  // 후보 5: 민간임대사업자(지특법 §31①②·§31의3①②) — 중과 반영 세액에 건다(Q-1) · §177의2 85%는 §13①~④ 중과분 제외 세액
  let privateRentalDetail: PrivateRentalDetail | undefined;
  if (input.isPrivateRentalReduction) {
    privateRentalDetail = assessPrivateRentalReduction({
      input,
      propertyType: effectiveInput.propertyType,
      acquisitionCause: effectiveInput.acquisitionCause,
      acquisitionDate: args.acquisitionDate,
      taxBase,
      acquisitionTax,
      minTaxBaseTax: args.isCorpSurcharged13 ? args.baseRateTax : acquisitionTax,
      isCorpSurcharged13: args.isCorpSurcharged13,
      isOtherSurcharged: args.isOtherSurcharged,
      isLuxuryProperty: input.isLuxuryProperty,
    });
    warnings.push(...privateRentalDetail.warnings, ...privateRentalDetail.ineligibleReasons.map((r) => `민간임대사업자 감면 불성립 — ${r}`));
    if (privateRentalDetail.isEligible) {
      reductionCandidates.push({
        amount: privateRentalDetail.amount,
        type: "private_rental",
        legalBasis: privateRentalDetail.provision === "sec31_3" ? ACQUISITION_RENTAL.SECTION_31_3 : ACQUISITION_RENTAL.SECTION_31,
        label: "민간임대사업자 감면",
        formula: privateRentalDetail.formula,
        reductionRate: privateRentalDetail.reductionRate,
      });
    }
  }

  // 후보 6: 토지수용 등 대체취득(지특법 §73) — 동액이면 나중에 push한 후보가 이긴다(`>=`)
  let replacementDetail: ReplacementDetail | undefined;
  if (input.isReplacementReduction) {
    replacementDetail = assessReplacementReduction({
      input,
      propertyType: effectiveInput.propertyType,
      acquisitionCause: effectiveInput.acquisitionCause,
      acquisitionDate: args.acquisitionDate,
      taxBase,
      acquisitionTax,
      appliedRate: args.appliedRate,
      additional,
      ruralSpecialTax,
      recalc: args.replacementRecalc,
      isSurcharged: args.isAnySurcharged,
    });
    warnings.push(...replacementDetail.warnings, ...replacementDetail.ineligibleReasons.map((r) => `토지수용 대체취득 감면 불성립 — ${r}`));
    if (replacementDetail.isEligible) {
      reductionCandidates.push({
        amount: replacementDetail.amount,
        type: "replacement",
        legalBasis: replacementDetail.path === "repurchase" ? ACQUISITION_REPLACEMENT.SECTION_73_3 : ACQUISITION_REPLACEMENT.SECTION_73,
        label: "토지수용 대체취득 감면",
        formula: replacementDetail.formula,
        replacementSurtax: {
          localEducationTaxReduction: replacementDetail.localEducationTaxReduction,
          ruralSpecialTaxReduction: replacementDetail.ruralSpecialTaxReduction,
          isRepurchase: replacementDetail.path === "repurchase",
        },
      });
    }
  }

  // 감면되는 세액이 큰 1건 선택 (지방세특례제한법 §180)
  const bestReduction = reductionCandidates.reduce(
    (best, c) => (c.amount >= best.amount ? c : best),
    { amount: 0, type: "first_home" as AcquisitionReductionType, legalBasis: "", label: "" } as ReductionCandidate
  );

  const reductionAmount = bestReduction.amount;
  const reductionType = reductionAmount > 0 ? bestReduction.type : undefined;
  // 감면받은 취득세의 부가세 — 지방교육세 감면(§151①1호 다목1)) · 감면분 농특세(농특세법 §5①1호)
  const reductionSurtax = computeReductionSurtax({
    reductionType,
    reductionAmount,
    reductionRate: bestReduction.reductionRate,
    eligibleAreaShare: bestReduction.eligibleAreaShare,
    fixedDeductionCap: bestReduction.fixedDeductionCap,
    replacementSurtax: bestReduction.replacementSurtax,
    localEducationTax: additional.localEducationTax,
    propertyType: input.propertyType,
    areaSqm: input.areaSqm,
    isRuralRegion: input.isRuralRegion,
    ruralSpecialTax,
    ruralSpecialTaxBase: additional.ruralSpecialTaxBase,
    firstHome: reductionType === "first_home" && firstHomeInfo?.regime
      ? { regime: firstHomeInfo.regime, acquisitionValue: taxBase, maxReductionAmount: firstHomeInfo.maxReductionAmount }
      : undefined,
  });
  warnings.push(...reductionSurtax.warnings);
  if (reductionType) legalBasis.push(...reductionSurtax.legalBasis);
  if (reductionType === "private_rental" && privateRentalDetail) legalBasis.push(...privateRentalDetail.legalBasis);
  if (reductionType === "replacement" && replacementDetail) legalBasis.push(...replacementDetail.legalBasis);
  const totalTaxAfterReduction = Math.max(
    0,
    args.totalTax - reductionAmount - reductionSurtax.localEducationTaxReduction - reductionSurtax.ruralSpecialTaxReduction
      + reductionSurtax.ruralSpecialTaxOnReduction,
  );


  return { reductionAmount, reductionType, bestReduction, reductionSurtax, totalTaxAfterReduction, warnings, legalBasis, privateRentalDetail, replacementDetail };
}
