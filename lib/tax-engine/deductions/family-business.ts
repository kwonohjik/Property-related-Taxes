/**
 * 가업상속공제 (상증법 §18의2 + 상증령 §15) — 정밀화 엔진 (Phase A·B)
 *
 * KoreanLaw MCP 검증 2026-05-21:
 *   - 상증법 §18의2 mst=276123 (시행 2026-01-02)
 *   - 상증령 §15 mst=283637 (시행 2026-02-27)
 *
 * 800줄 정책으로 inheritance-deductions.ts에서 sibling 분리.
 *
 * 계획서: docs/00-pm/inheritance-family-business-deduction-expansion.plan.md (v3)
 * 디자인: docs/02-design/features/inheritance-family-business-deduction/inheritance-family-business-deduction.engine.design.md (v2)
 *
 * Phase F (사후관리·추징)는 본 PR scope 외 — 별도 PR (inheritance-family-business-postmanage).
 */

import type {
  EstateItem,
  FamilyBusinessCap,
  FamilyBusinessDeductionDetail,
  FamilyBusinessIneligibleReason,
  FamilyBusinessInheritanceInput,
  FamilyBusinessMediumGuard,
  FamilyBusinessUnit,
  Heir,
  MultipleFamilyBusinessResult,
} from "../types/inheritance-gift.types";
import {
  FAMILY_BUSINESS_CAP_10Y,
  FAMILY_BUSINESS_CAP_20Y,
  FAMILY_BUSINESS_CAP_30Y,
  FAMILY_BUSINESS_OTHER_ESTATE_RATIO,
  FAMILY_BUSINESS_SCALE_THRESHOLD,
} from "../types/inheritance-gift.types";
import {
  violatesSoleSuccessor,
  deriveFamilyBusinessValue,
  familyBusinessAssetShares,
  familyBusinessTotal,
  familyBusinessValuesFor,
  resolveFamilyBusinessHeirIds,
} from "./family-business-value";
import { FB_FRAUD_FROM, OFZ_POSTMGMT_FROM } from "../credits/family-business-postmgmt-input";
import { isUsedAdditionalBusiness, lacksScaleUpConfirmation, scaleUpExclusion } from "./family-business-scale-up";
import type { FamilyBusinessHeirShareDetail } from "../types/inheritance-family-business.types";

export { deriveFamilyBusinessValue, resolveFamilyBusinessAssetValue } from "./family-business-value";
export { appliesScaleUpRequirement, scaleUpExclusion } from "./family-business-scale-up";

const SCALE_UP_REASON = "scale_up_from_sme_unconfirmed";

// 요건 자동판정(Phase 1) — re-export로 import 사이트 단일화 (eligibility-autoderive)
export {
  calcInheritanceFilingDeadline,
  deriveFBHeirIsAdult,
  deriveFBHeirOfficerByDeadline,
  deriveFBHeirCEOWithinTwoYears,
  deriveFBHeirEngagement,
  suggestFBOperatingYears,
  resolveFamilyBusinessRequirements,
  resolveFamilyBusinessHeirId,
  deriveFBDecedentShareholding,
  getShareThresholdByDate,
  deriveFBDecedentCEO,
} from "./family-business-autoderive";

/** 개정연혁 한도 상수 (계획서 §5-6, PDF 378·381p) */
const FB_CAP_200: FamilyBusinessCap = 20_000_000_000; // 200억
const FB_CAP_300: FamilyBusinessCap = 30_000_000_000; // 300억
const FB_CAP_500: FamilyBusinessCap = 50_000_000_000; // 500억

/**
 * 영위 연수별 한도 (상증법 §18의2① 각 호 + 개정연혁, 계획서 §5-6).
 *
 * deathDate(상속개시일) 미입력 시 **현행(2023.1.1.~)** 기본 — 기존 동작 100% 보존(회귀 0).
 *   - 2023.1.1.~ : 10~20 300억 / 20~30 400억 / 30+ 600억
 *   - 2018.1.1.~2022.12.31 : 10~20 200억 / 20~30 300억 / 30+ 500억
 *   - 2014.1.1.~2017.12.31 : 10~15 200억 / 15~20 300억 / 20+ 500억 (구간 경계 다름)
 *   - 2014.1.1. 이전 : 미모델 → 현행 fallback (회귀 0)
 * - undefined operatingYears → 600억 fallback (legacy 단일 캡 / Phase E 직접입력 모드)
 * - 10년 미만 → 0 (자격 미충족)
 *
 * [[single-source-engine-helper]] [[feedback_ui_engine_dual_truth_avoidance]] [[feedback_historical_tax_tables]]
 * UI 미리보기·결과 카드·anchor 모두 본 헬퍼 import 강제. UI 자체 함수 금지.
 */
export function familyBusinessCap(
  operatingYears: number | undefined,
  deathDate?: string,
): FamilyBusinessCap {
  if (operatingYears == null) return FAMILY_BUSINESS_CAP_30Y;
  if (operatingYears < 10) return 0;

  // 시기별 한도 (deathDate YYYY-MM-DD 사전순 비교)
  if (deathDate && deathDate >= "2018-01-01" && deathDate < "2023-01-01") {
    // 2018.1.1.~2022.12.31
    if (operatingYears >= 30) return FB_CAP_500;
    if (operatingYears >= 20) return FB_CAP_300;
    return FB_CAP_200;
  }
  if (deathDate && deathDate >= "2014-01-01" && deathDate < "2018-01-01") {
    // 2014.1.1.~2017.12.31 (15년 경계)
    if (operatingYears >= 20) return FB_CAP_500;
    if (operatingYears >= 15) return FB_CAP_300;
    return FB_CAP_200;
  }

  // 현행 (2023.1.1.~) — deathDate 미입력·2014 이전 default
  if (operatingYears >= 30) return FAMILY_BUSINESS_CAP_30Y;
  if (operatingYears >= 20) return FAMILY_BUSINESS_CAP_20Y;
  return FAMILY_BUSINESS_CAP_10Y;
}

/**
 * 복수가업 순차공제 (상증령 §15④ + 상증칙 §5, 2016.2.5.~ / PDF 378·379p — PR-4).
 *
 * 피상속인이 둘 이상의 독립된 가업을 영위한 경우:
 *   - **총한도** = 계속경영기간이 가장 긴 기업의 한도 (상증칙 §5 전단)
 *   - **순서** = 영위연수 내림차순 (긴 기업의 가업상속재산가액부터 순차 공제, 상증칙 §5 후단)
 *   - 각 기업 공제 = Min(잔여 총한도, 가업상속재산가액, 영위연수별 개별한도)  ← PDF 379p 표
 *   - 합계 ≤ 총한도
 *
 * deathDate 시기별 한도는 familyBusinessCap 재사용 (개정연혁 자동 반영, 회귀 0).
 * 정수 연산 — 입력 가액·한도 모두 원(정수), Min/뺄셈만 사용 (floor 불필요).
 *
 * [[single-source-engine-helper]] UI·결과카드·anchor 모두 본 헬퍼 import 강제.
 */
export function calcMultipleFamilyBusinessDeduction(
  units: FamilyBusinessUnit[],
  deathDate?: string,
): MultipleFamilyBusinessResult {
  // 영위연수 내림차순 안정 정렬 (동률이면 입력 순 유지)
  const sorted = units
    .map((u, i) => ({ u, i }))
    .sort((a, b) => b.u.operatingYears - a.u.operatingYears || a.i - b.i)
    .map(({ u }) => u);

  // 총한도 = 가장 긴 기업의 한도 (상증칙 §5)
  const longestYears = sorted.length > 0 ? sorted[0].operatingYears : 0;
  const totalCap = familyBusinessCap(longestYears, deathDate);

  let remaining: number = totalCap;
  const lineItems = sorted.map((u, idx) => {
    const individualCap = familyBusinessCap(u.operatingYears, deathDate);
    const remainingTotalCapBefore = remaining;
    const value = Math.max(0, u.value);
    const deduction = Math.max(0, Math.min(remainingTotalCapBefore, value, individualCap));
    remaining -= deduction;
    return {
      order: idx + 1,
      operatingYears: u.operatingYears,
      value: u.value,
      individualCap,
      remainingTotalCapBefore,
      deduction,
      label: u.label,
    };
  });

  const totalDeduction = lineItems.reduce((sum, li) => sum + li.deduction, 0);
  return { totalCap, lineItems, totalDeduction };
}

/**
 * 중견기업 매출 임계 — 상속개시일 시기별 (상증령 §15②3 개정연혁, 계획서 §5-6 / PDF 367p).
 *
 * deathDate 미입력·2011 이전 → 현행 5천억 fallback (회귀 0).
 *   2023.1.1.~ 5천억 / 2022 4천억 / 2014~2021 3천억 / 2013 2천억 / 2011~2012 1500억.
 * (중소기업 자산총액 5천억(§15①3)은 별도 — 본 헬퍼는 중견 매출 전용.)
 */
export function getMediumRevenueThresholdByDate(deathDate?: string): number {
  if (!deathDate) return FAMILY_BUSINESS_SCALE_THRESHOLD;
  if (deathDate >= "2023-01-01") return 500_000_000_000; // 5천억
  if (deathDate >= "2022-01-01") return 400_000_000_000; // 4천억
  if (deathDate >= "2014-01-01") return 300_000_000_000; // 3천억
  if (deathDate >= "2013-01-01") return 200_000_000_000; // 2천억
  if (deathDate >= "2011-01-01") return 150_000_000_000; // 1500억
  return FAMILY_BUSINESS_SCALE_THRESHOLD; // 2011 이전 미모델 → 현행 fallback
}

/** 조세포탈·회계부정 배제(구 §18⑨·현 §18의2⑧1호) — 법률 제16846호 부칙 §4: 2020.1.1. 이후 상속개시분부터. 화면·엔진 공용 */
export function appliesFamilyBusinessTaxFraudRule(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= FB_FRAUD_FROM;
}

/** 기회발전특구 대표이사 취임 요건 면제(상증령 §15㉕) — 대통령령 제34267호 부칙 §2. 화면·엔진 공용 */
export function appliesFamilyBusinessOfzException(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= OFZ_POSTMGMT_FROM;
}

/** 법률 제14388호 부칙 §2 — 중견 매출을 3개년 평균으로 보는 것은 이 날 이후 상속부터. 그 전은 직전 사업연도 */
const FB_3Y_REVENUE_LAW_FROM = "2017-01-01";
/** 상증령 §15②3호(3개년 평균) 시행일 — 그 전 구간은 법과 영의 문언이 다르다 */
export const FB_3Y_REVENUE_DECREE_FROM = "2017-02-07";

/** 중견 매출 판정에 직전 사업연도 칸(priorYearRevenue)을 쓰는 상속인가. 화면·⑧·⑫·엔진 공용 */
export function usesPriorYearRevenue(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate < FB_3Y_REVENUE_LAW_FROM;
}

/** 법은 3개년 평균, 시행 중이던 영은 직전 사업연도를 적은 구간 (2017.1.1.~2.6.) */
export function hasMediumRevenueWordingGap(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate >= FB_3Y_REVENUE_LAW_FROM && deathDate < FB_3Y_REVENUE_DECREE_FROM;
}

/**
 * 가업상속 요건 판정 (상증법 §18의2 + 상증령 §15③).
 *
 * Short-circuit: 조세포탈·회계부정 형 확정 시 즉시 미충족 1건 반환 (§18의2⑧1호).
 * 그 외에는 미충족 사유 누적.
 *
 * businessType="individual" → 지분 요건 (decedentMajorShareholdingMet) skip.
 * spouseFulfillsRequirements=true → 상속인 요건 4종 skip (상증령 §15③2호 후단 간주).
 * decedentEarlyDeath=true → heir 2년 종사 요건 면제 (상증령 §15③2호 나 단서).
 */
export function evaluateFamilyBusinessEligibility(
  input: FamilyBusinessInheritanceInput,
): { eligible: boolean; reasons: FamilyBusinessIneligibleReason[] } {
  // §18의2① "거주자의 사망으로 상속이 개시되는 경우로서" — 비거주자 부적격 (C-13, short-circuit)
  if (input.decedentType === "non_resident") {
    return { eligible: false, reasons: ["decedent_non_resident"] };
  }

  // §18의2⑧1호 short-circuit
  if (input.hasTaxFraudConviction && appliesFamilyBusinessTaxFraudRule(input.deathDate)) {
    return { eligible: false, reasons: ["tax_fraud_conviction"] };
  }

  const reasons: FamilyBusinessIneligibleReason[] = [];
  // 상증령 §15③2호 「상속인이 다음 각 목의 요건을 모두 갖춘 경우」 — 수유자는 상속인이 아니다(상증법 §2 4·5호)
  if (input.heirIsStatutory === false) reasons.push("heir_not_statutory");

  // §18의2① 가업 정의 — 10년 미만
  if (input.operatingYears < 10) reasons.push("operating_years_below_10");

  // 상증령 §15①1·②1 별표 업종
  if (!input.isEligibleIndustry) reasons.push("industry_not_eligible");

  // 상증령 §15①3·②3 기업 규모
  if (input.enterpriseSize === "sme") {
    // 중소기업 — 자산총액 5천억 미만 (§15①3, 현행)
    if ((input.totalAssets ?? 0) >= FAMILY_BUSINESS_SCALE_THRESHOLD) {
      reasons.push("enterprise_size_exceeded");
    }
  } else {
    // 중견기업 — 매출 임계(시기별). 2016.12.31.까지 직전 사업연도, 2017.1.1.부터 3개년 평균
    const revenue = usesPriorYearRevenue(input.deathDate) ? input.priorYearRevenue : input.averageRevenue3Y;
    if ((revenue ?? 0) >= getMediumRevenueThresholdByDate(input.deathDate)) {
      reasons.push("enterprise_size_exceeded");
    }
  }
  if (lacksScaleUpConfirmation(input, input.deathDate)) reasons.push(SCALE_UP_REASON);

  // 피상속인 요건 — 상증령 §15③1호
  //   corporate 한정: 가목 지분 (decedentMajorShareholdingMet — UI가 isListedOnExchange hint로 40%/20% 판정)
  //   공통: 나목 대표이사 종사 (decedentCEORequirementMet)
  if (input.businessType === "corporate") {
    if (!input.decedentMajorShareholdingMet) reasons.push("decedent_majority_share_failed");
  }
  if (!input.decedentCEORequirementMet) reasons.push("decedent_ceo_requirement_failed");

  // 상속인 요건 — 상증령 §15③2호 (배우자 충족 간주 시 skip)
  if (!input.spouseFulfillsRequirements) {
    if (!input.heirIsAdult) reasons.push("heir_not_adult");
    // 2년 종사 — decedentEarlyDeath 시 면제 (나 단서)
    const engagementMet = input.heirTwoYearEngagement || input.decedentEarlyDeath === true;
    if (!engagementMet) reasons.push("heir_engagement_short");
    if (!input.heirOfficerByFilingDeadline) reasons.push("heir_officer_not_appointed");
    // 라목 (2년 내 대표이사 취임) — 기회발전특구 특례 적용 시 면제 (상증령 §15㉕)
    //   요건: 본사 특구 소재·이전 (1호) AND 상시근무인원 50%+ (2호) 모두 충족
    const ofzExempted = appliesFamilyBusinessOfzException(input.deathDate)
      && input.isInOpportunityDevelopmentZone === true
      && input.ofzWorkforceRatio50PlusMet === true;
    if (!ofzExempted && !input.heirCEOWithinTwoYears) reasons.push("heir_ceo_not_scheduled");
  }

  return { eligible: reasons.length === 0, reasons };
}

/** 중견기업 200% 배제는 2019.1.1. 이후 상속부터 — 법률 제15224호 부칙 §1 단서(구 §18③의 개정규정) */
export function appliesMediumOtherEstateLimit(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= "2019-01-01";
}

/**
 * §18의2② 중견기업 200% 판정 (상증령 §15⑥⑦) — 비교만 한다. 두 금액은 family-business-200pct-guard.ts가 구한다.
 *
 * @param taxIfNoFBD 가업상속공제를 받지 않았을 때의 그 가업상속인 부담 산출세액. undefined = 구하지 못함 → 판정하지 않는다.
 *   실제로 0원이면 0원과 비교한다(가업외 상속재산이 있으면 초과).
 * @param otherEstate 가업상속재산 외의 상속재산(채무를 뺀 금액)
 */
export function check200PercentGuard(
  input: Pick<FamilyBusinessInheritanceInput, "enterpriseSize">,
  taxIfNoFBD: number | undefined,
  otherEstate: number,
): FamilyBusinessMediumGuard | undefined {
  if (input.enterpriseSize !== "medium") return undefined;
  const otherEstateNet = Math.max(0, otherEstate);
  if (taxIfNoFBD === undefined) {
    return { taxIfNoFBD: 0, cap200pct: 0, otherEstateNet, exceeded: false, active: false };
  }
  const cap200pct = taxIfNoFBD * FAMILY_BUSINESS_OTHER_ESTATE_RATIO;
  return { taxIfNoFBD, cap200pct, otherEstateNet, exceeded: otherEstateNet > cap200pct, active: true };
}

/**
 * 가업상속공제 Phase B 통합 — 요건판정 + 200% 가드 + 캡 적용.
 *
 * Orchestrator에서 호출. 직접입력 모드(Phase E)·legacy는 orchestrator 분기.
 */
export interface Phase2FamilyBusinessResult {
  deduction: number;
  detail: FamilyBusinessDeductionDetail;
}

export function calcFamilyBusinessDeductionPhase2(args: {
  input: FamilyBusinessInheritanceInput;
  estateItems: EstateItem[] | undefined;
  familyBusinessValueOverride?: number;
  /** 상속인 — 있으면 가업상속인이 받은 몫만 센다(상증령 §15⑤). 없으면 자산 전체(단위 테스트·미리보기용) */
  heirs?: Heir[];
  /** 중견기업 200% 판정 — 가업상속인마다 1건 */
  mediumGuards?: FamilyBusinessMediumGuard[];
  lawRef: string;
  /** 요건 자동판정 메타 (resolveFamilyBusinessRequirements 결과) — detail.resolvedRequirements echo. */
  resolvedMeta?: FamilyBusinessDeductionDetail["resolvedRequirements"];
}): Phase2FamilyBusinessResult {
  const { input, estateItems, familyBusinessValueOverride: manualValue, heirs, lawRef, resolvedMeta } = args;

  // 1) 요건 판정
  const elig = evaluateFamilyBusinessEligibility(input);
  const reasons = [...elig.reasons];

  // OFZ 특례 활성 여부 (상증령 §15㉕ — 결과 detail 메타 노출용)
  const ofzExemptionActive = appliesFamilyBusinessOfzException(input.deathDate)
    && input.isInOpportunityDevelopmentZone === true
    && input.ofzWorkforceRatio50PlusMet === true;

  // 2) 가업상속인과 받은 몫 — 2016년 확인되지 않은 기업의 재산은 가업재산이 아니다
  const heirIds = heirs ? resolveFamilyBusinessHeirIds(heirs, input, input.deathDate) : [];
  if (heirs && heirIds.length === 0 && input.heirIsStatutory !== false) reasons.push("heir_not_designated");
  const allShares = heirs ? familyBusinessAssetShares(estateItems, heirs, input.deathDate) : [];
  const familyAssetIds = (estateItems ?? []).filter((e) => e.familyBusinessCategory !== undefined).map((e) => e.id);
  const scaleUp = scaleUpExclusion(input, input.deathDate, familyAssetIds);
  const unconfirmedIds = new Set([...scaleUp.mainAssetIds, ...scaleUp.additionalAssetIds]);
  const confirmedShares = allShares.filter((a) => !unconfirmedIds.has(a.estateItemId));
  // 주 가업을 추가 가업으로 대신하면 직접 입력값을 쓰지 않으므로, 입력값이 있어도 자산 카드로 판정한다
  const manualUsed = manualValue !== undefined && !(scaleUp.main && scaleUp.substitute);
  if (!manualUsed && violatesSoleSuccessor(confirmedShares, heirIds[0], input.deathDate)) reasons.push("heir_not_sole_successor");

  // 3) 200% 판정 (중견기업) — 넘은 사람이 받은 몫만 뺀다(법 §18의2② 「해당 상속인이 상속받거나 받을 가업상속재산」)
  const guards = args.mediumGuards ?? [];
  const exceededIds = new Set(guards.filter((g) => g.exceeded).map((g) => g.heirId));
  const includedIds = heirIds.filter((id) => !exceededIds.has(id));
  if (guards.length > 0 && guards.every((g) => g.exceeded)) reasons.push("medium_other_estate_exceeds_200pct");

  // 3-1) 기업마다 판정 — 다른 사유가 없고 남는 가업이 있으면 주 가업만 뺀다
  const substitute = reasons.every((r) => r === SCALE_UP_REASON) ? scaleUp.substitute : undefined;
  if (substitute) reasons.length = 0;
  const excludedIds = new Set([...scaleUp.additionalAssetIds, ...(substitute ? scaleUp.mainAssetIds : [])]);
  const shares = allShares.filter((a) => !excludedIds.has(a.estateItemId));
  const manualMain = substitute ? undefined : manualValue;
  const grossValue = shares.reduce((sum, a) => sum + a.netValue, 0);

  // 4) 가액 (직접 입력 > 자동 합산)
  const counted = heirs
    ? familyBusinessValuesFor({
        fb: input,
        shares: allShares,
        heirIds,
        ids: reasons.length === 0 ? includedIds : heirIds,
        manualMain,
      })
    : (() => {
        const mainAuto = deriveFamilyBusinessValue(estateItems?.filter((e) => !excludedIds.has(e.id)), input.deathDate);
        return {
          mainAuto,
          main: manualMain ?? mainAuto,
          additional: (input.additionalFamilyBusinesses ?? []).map((b) => b.businessValue),
        };
      })();
  const values = {
    mainAuto: substitute ? 0 : counted.mainAuto,
    main: substitute ? 0 : counted.main,
    additional: counted.additional.map((v, i) => (scaleUp.additional[i] ? 0 : v)),
  };
  if (reasons.length === 0 && grossValue > 0 && familyBusinessTotal(values) === 0) reasons.push("heir_received_nothing");
  const autoDerivedValue = values.mainAuto;
  const finalValue = values.main;

  const finalEligible = reasons.length === 0;
  const manualValueAfterExclusion = finalEligible && manualMain !== undefined && finalValue !== manualMain ? finalValue : undefined;
  const cap: FamilyBusinessCap = finalEligible
    ? familyBusinessCap(input.operatingYears, input.deathDate)
    : 0;

  // 4-1) 복수가업 순차공제 (상증령 §15④ + 상증칙 §5) — 추가 가업 입력 + 자격 충족 시
  //   주 가업(operatingYears + finalValue) + 추가 가업을 units로 모아 순차 공제.
  const additional = input.additionalFamilyBusinesses ?? [];
  const hasMultiple = finalEligible && additional.length > 0;
  let multipleBusinessDetail: MultipleFamilyBusinessResult | undefined;
  if (hasMultiple) {
    const units: FamilyBusinessUnit[] = [
      ...(substitute ? [] : [{ operatingYears: input.operatingYears, value: finalValue, label: "주 가업" }]),
      ...additional.flatMap((b, i) =>
        scaleUp.additional[i]
          ? []
          : [{ operatingYears: b.operatingYears, value: values.additional[i], label: b.label }],
      ),
    ];
    multipleBusinessDetail = calcMultipleFamilyBusinessDeduction(units, input.deathDate);
  }

  // 5) 공제액 — 복수가업이면 순차 합계, 단일이면 Min(가액, 한도)
  const deduction = multipleBusinessDetail
    ? multipleBusinessDetail.totalDeduction
    : cap > 0
      ? Math.min(finalValue, cap)
      : 0;

  // 5-0) 결과 표시용 한도·가액 — 복수가업: 총한도 / 전체 가업가액 합
  const effectiveCap: FamilyBusinessCap = multipleBusinessDetail
    ? multipleBusinessDetail.totalCap
    : cap;
  const effectiveFinalValue = multipleBusinessDetail
    ? multipleBusinessDetail.lineItems.reduce((s, li) => s + li.value, 0)
    : finalValue;

  // 5-1) 적용률 (소령 §163의2③ — Track 2/4 prefill). 복수가업은 전체 가업가액 합 기준 통일 산식.
  const appliedRate = effectiveFinalValue > 0 ? deduction / effectiveFinalValue : 0;

  // 5-2) 2016년 확인이 없어 뺀 가업
  const excludedBusinesses = [
    ...(substitute ? [{ label: "주 가업", reason: SCALE_UP_REASON as FamilyBusinessIneligibleReason }] : []),
    ...additional.flatMap((b, i) =>
      scaleUp.additional[i] && isUsedAdditionalBusiness(b, familyAssetIds)
        ? [{ label: b.label?.trim() || `추가 가업 ${i + 1}`, reason: SCALE_UP_REASON as FamilyBusinessIneligibleReason }]
        : [],
    ),
  ];
  // 주 가업을 뺐으면 연수·규모는 남은 첫 추가 가업의 것
  const operatingYears = substitute?.operatingYears ?? input.operatingYears;

  // 6) breakdown
  const breakdown = buildPhase2Breakdown({
    operatingYears,
    excluded: excludedBusinesses.map((b) => b.label),
    autoDerivedValue,
    manualValue: manualMain,
    cap: effectiveCap,
    deduction,
    exceeded: guards.filter((g) => g.exceeded && (!finalEligible || g.familyBusinessValue !== 0)),
    manualValueAfterExclusion,
    heirNameOf: (id) => heirs?.find((h) => h.id === id)?.name?.trim() || "가업상속인",
    finalEligible,
    lawRef,
    multipleBusinessDetail,
    heirShareOnly: heirs !== undefined,
  });
  const echoIds = includedIds.length > 0 ? includedIds : heirIds;
  const heirShare: FamilyBusinessHeirShareDetail | undefined =
    heirIds.length > 0 && shares.length > 0
      ? {
          heirIds: echoIds,
          grossValue,
          receivedValue: shares.reduce((sum, a) => sum + echoIds.reduce((t, id) => t + (a.byHeir[id] ?? 0), 0), 0),
          usedLegalShare: shares.some(
            (a) => !a.allocated && echoIds.reduce((t, id) => t + (a.weights[id] ?? 0), 0) < a.weightTotal,
          ),
          assets: shares,
        }
      : undefined;

  return {
    deduction,
    detail: {
      eligible: finalEligible,
      ineligibleReasons: reasons.length > 0 ? reasons : undefined,
      enterpriseSize: substitute?.enterpriseSize ?? input.enterpriseSize,
      appliedCap: effectiveCap,
      operatingYears,
      autoDerivedValue,
      manualValue: manualMain,
      ...(manualValueAfterExclusion !== undefined ? { manualValueAfterExclusion } : {}),
      finalValue: effectiveFinalValue,
      deduction,
      appliedRate,
      usedDirectInput: false,
      mediumGuard: guards[0],
      ...(guards.length > 1 ? { mediumGuards: guards } : {}),
      ...(heirShare ? { heirShare } : {}),
      multipleBusinessDetail,
      ...(excludedBusinesses.length > 0
        ? { excludedBusinesses, excludedEstateItemIds: [...excludedIds] }
        : {}),
      ...(substitute ? { substituteBusiness: { label: substitute.label, estateItemIds: substitute.estateItemIds ?? [] } } : {}),
      ofzExemptionActive: ofzExemptionActive || undefined,
      resolvedRequirements: resolvedMeta,
      breakdown,
    },
  };
}

/**
 * 금액을 직접 입력한 방식의 경영 연수 — 요건 객체가 있으면 가장 오래 경영한 가업(상증령 §15④·상증칙 §5), 0이면 미입력.
 * 객체가 있으면 `familyBusinessYears`로 되돌아가지 않는다(화면에 보이지 않는 값이다).
 */
export function familyBusinessDirectYears(di: {
  familyBusiness?: Pick<FamilyBusinessInheritanceInput, "operatingYears" | "additionalFamilyBusinesses">;
  familyBusinessYears?: number;
}): number | undefined {
  const fb = di.familyBusiness;
  if (!fb) return di.familyBusinessYears;
  const longest = Math.max(fb.operatingYears, ...(fb.additionalFamilyBusinesses ?? []).map((b) => b.operatingYears));
  return longest > 0 ? longest : undefined;
}

/**
 * Phase E 직접입력 모드 — 요건 판정은 우회하고 경영 연수별 한도만 적용한다. 연수 없이 부르면 600억(화면·API는 ⑧·⑫가 연수를 요구한다).
 */
export function calcFamilyBusinessDeductionDirect(
  directAmount: number,
  lawRef: string,
  operatingYears?: number,
  deathDate?: string,
): Phase2FamilyBusinessResult {
  const cap = familyBusinessCap(operatingYears, deathDate);
  const capped = Math.min(directAmount, cap);
  // 직접입력 모드 — finalValue = capped이므로 capped > 0이면 1.0 (전액 공제), 0이면 0
  const appliedRate = capped > 0 ? 1 : 0;
  return {
    deduction: capped,
    detail: {
      eligible: cap > 0,
      ineligibleReasons: cap === 0 ? ["operating_years_below_10"] : undefined,
      appliedCap: cap,
      operatingYears: operatingYears ?? 0,
      finalValue: capped,
      deduction: capped,
      appliedRate,
      usedDirectInput: true,
      breakdown: [
        {
          label: `가업상속공제 (직접 입력${operatingYears === undefined ? "," : ` ${operatingYears}년 /`} 한도 ${formatBillion(cap)})`,
          amount: capped,
          lawRef,
        },
      ],
    },
  };
}

/**
 * legacy — familyBusinessValue + familyBusinessYears 단독 사용 (Phase B 객체 미제공).
 * familyBusinessYears 미입력 시 600억 fallback (기존 동작 보존).
 */
export function calcFamilyBusinessDeductionLegacy(
  familyBusinessValue: number,
  operatingYears: number | undefined,
  lawRef: string,
  deathDate?: string,
): Phase2FamilyBusinessResult {
  if (familyBusinessValue <= 0) {
    return {
      deduction: 0,
      detail: {
        eligible: false,
        appliedCap: 0,
        operatingYears: operatingYears ?? 0,
        finalValue: 0,
        deduction: 0,
        appliedRate: 0,
        usedDirectInput: false,
        breakdown: [],
      },
    };
  }
  const cap = familyBusinessCap(operatingYears, deathDate);
  const deduction = Math.min(familyBusinessValue, cap);
  const appliedRate = familyBusinessValue > 0 ? deduction / familyBusinessValue : 0;
  return {
    deduction,
    detail: {
      eligible: cap > 0,
      ineligibleReasons: cap === 0 ? ["operating_years_below_10"] : undefined,
      appliedCap: cap,
      operatingYears: operatingYears ?? 0,
      manualValue: familyBusinessValue,
      finalValue: familyBusinessValue,
      deduction,
      appliedRate,
      usedDirectInput: false,
      breakdown: [
        { label: "가업상속재산가액 (종전 방식)", amount: familyBusinessValue },
        {
          label: `가업상속공제 (종전 방식 ${operatingYears ?? "?"}년 / 한도 ${formatBillion(cap)})`,
          amount: deduction,
          lawRef,
        },
      ],
    },
  };
}

// ============================================================
// 내부 헬퍼
// ============================================================

function buildPhase2Breakdown(args: {
  operatingYears: number;
  autoDerivedValue: number;
  manualValue: number | undefined;
  cap: FamilyBusinessCap;
  deduction: number;
  exceeded: FamilyBusinessMediumGuard[];
  manualValueAfterExclusion: number | undefined;
  heirNameOf: (id: string | undefined) => string;
  finalEligible: boolean;
  lawRef: string;
  multipleBusinessDetail?: MultipleFamilyBusinessResult;
  heirShareOnly: boolean;
  /** 2016년 규모 확대 요건을 확인하지 않아 뺀 가업 */
  excluded: string[];
}) {
  const { operatingYears, autoDerivedValue, manualValue, cap, deduction, exceeded, finalEligible, lawRef, multipleBusinessDetail } = args;
  const steps: Array<{ label: string; amount: number; lawRef?: string }> = args.excluded.map((name) => ({
    label: `${name} — 「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」 확인이 없어 공제에서 제외 (상증법 §18②1 · 2016년 상속)`,
    amount: 0,
  }));

  if (autoDerivedValue > 0) {
    steps.push({
      label: args.heirShareOnly
        ? "가업상속재산가액 (가업으로 분류한 자산 중 가업상속인이 받은 몫)"
        : "가업상속재산가액 (가업으로 분류한 자산 합계)",
      amount: autoDerivedValue,
    });
  }
  if (manualValue !== undefined) {
    steps.push({ label: "가업상속재산가액 (직접 입력)", amount: manualValue });
  }

  const afterExclusion =
    args.manualValueAfterExclusion !== undefined
      ? [{ label: "가업상속재산가액 (직접 입력한 금액에서 200%를 넘은 가업상속인의 몫을 뺀 금액)", amount: args.manualValueAfterExclusion }]
      : [];
  const guardSteps = exceeded.map((g) => ({
    label: `${finalEligible ? `${args.heirNameOf(g.heirId)}이(가) 받은 몫만 제외 — ` : ""}가업상속재산 외의 상속재산 ${g.otherEstateNet.toLocaleString("ko-KR")}원이 가업상속인 부담 상속세의 200%인 ${g.cap200pct.toLocaleString("ko-KR")}원을 초과 → 공제 배제 (§18의2②)`,
    amount: 0,
    lawRef,
  }));

  // 복수가업 순차공제 (상증령 §15④ + 상증칙 §5) — 기업별 명세
  if (multipleBusinessDetail) {
    steps.push(...guardSteps, ...afterExclusion, {
      label: `복수가업 총한도 (가장 긴 기업 → ${formatBillion(multipleBusinessDetail.totalCap)})`,
      amount: multipleBusinessDetail.totalCap,
      lawRef: "상증령 §15④ · 상증칙 §5",
    });
    for (const li of multipleBusinessDetail.lineItems) {
      steps.push({
        label: `${li.order}순위 ${li.label ?? `영위 ${li.operatingYears}년`} — 잔여 ${formatBillion(li.remainingTotalCapBefore)} · 가액 ${formatBillion(li.value)} · 개별한도 ${formatBillion(li.individualCap)} 중 가장 작은 금액`,
        amount: li.deduction,
      });
    }
    steps.push({
      label: finalEligible ? "복수가업 공제 합계" : "가업상속공제 — 자격 미충족",
      amount: deduction,
    });
    return steps;
  }

  steps.push({
    label: finalEligible
      ? `가업상속공제 한도 (영위 ${operatingYears}년 → ${formatBillion(cap)})`
      : "가업상속공제 한도 (요건 미충족)",
    amount: cap,
    lawRef,
  });
  steps.push(...guardSteps, ...afterExclusion);
  steps.push({
    label: finalEligible ? "가업상속공제 적용액" : "가업상속공제 — 자격 미충족",
    amount: deduction,
  });
  return steps;
}

function formatBillion(amount: number): string {
  if (amount === 0) return "0";
  const eok = amount / 100_000_000;
  return `${eok.toLocaleString("ko-KR")}억`;
}
