/**
 * 조특법 §77의2 — 대토보상에 대한 양도소득세 과세특례 (40% 세액감면 모드)
 *
 * (KoreanLaw 현행 원문 확정 · 조특법 MST 280409, 시행 2026-07-01)
 *  §77의2① 사업인정고시일(고시 전 양도 시 양도일) 소급 2년 이전 취득 토지등을 2028.12.31.
 *          이전에 시행자에게 양도하고, 양도대금 중 **대토보상**(토지로 보상)받는 부분에 대해
 *          → 양도소득세의 40% 세액감면 **또는 과세이연** 중 선택.
 *  §77의2③ 추징: 현금 전환·현물출자 등 → 감면·이연세액 + 이자상당가산액.
 *
 * 본 엔진은 **40% 세액감면 모드**만 계산(P3a). 과세이연(P3b)은 취득가액 승계 + 대토 후속
 * 양도시점 정산이라 별도 — 본 파이프라인에서 감면 후보로 push되지 않는다.
 *
 * 대토보상분 안분: 총 양도대금(=현금보상+대토보상) 중 대토보상 비율로 양도소득금액 안분,
 * 기본공제는 감면율 낮은 현금보상분(0% 감면)에 우선 배정(§103② 동형, §77 패턴 재사용).
 * §133② 종합한도(양도연도별): 2025+ 연간 2억 — getInvoluntaryTransferLimits.
 * ⚠️ sunset(`REPLACEMENT_LAND_SUNSET`)은 **양도일** 기준.
 */

import { format, subYears } from "./utc-date";
import { TRANSFER } from "./legal-codes";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { clauseReductionsOf, getInvoluntaryTransferLimits, limitToEligiblePart } from "./public-expropriation-reduction";
import type { ParcelExpropriationParts, ReductionPartWise } from "./public-expropriation-reduction";

/** 조특법 §77의2① 양도기한 — 법률 제22152호(2026.12.22.)가 2026.12.31.에서 연장했다(전용 적용례 없음). */
export const REPLACEMENT_LAND_SUNSET = new Date("2028-12-31T23:59:59.999Z");
/** 화면·사유 문구용 기한 표기 — 상수에서 만든다(다음 연장 때 문구가 어긋나지 않게) */
export const REPLACEMENT_LAND_SUNSET_LABEL = `${format(REPLACEMENT_LAND_SUNSET, "yyyy.MM.dd")}.`;
export const REPLACEMENT_LAND_RATE = 0.4;
/** 고시일·취득일이 비어 §77의2① 취득시기 요건을 판정할 수 없을 때의 불성립 사유 (NBL2611-C10) */
export const REPLACEMENT_LAND_NOTICE_UNKNOWN_REASON =
  "사업인정고시일이 없어 §77의2① 취득시기 요건(고시일 소급 2년 이전 취득)을 판정할 수 없습니다 — 확인 필요";

/** 양도원인이 «일반 양도»로 명시돼 §77의2① 「공익사업의 시행자에게 양도」 요건을 충족하지 못할 때의 불성립 사유 (NBL2611-C11) */
export const REPLACEMENT_LAND_NOT_EXPROPRIATION_REASON =
  "대토보상(§77의2)은 공익사업 시행자에게 양도(수용·협의매수)한 경우에만 적용됩니다 — 양도원인이 일반 양도입니다";
/** 양도원인이 비어 §77의2① 「공익사업의 시행자에게 양도」 요건을 판정할 수 없을 때의 불성립 사유 (NBL2611-C11 · 「모름」=혜택 불성립) */
export const REPLACEMENT_LAND_CAUSE_UNKNOWN_REASON =
  "양도원인이 확인되지 않아 §77의2① 「공익사업의 시행자에게 양도」 요건을 판정할 수 없습니다 — 확인 필요";

export interface ReplacementLandInput {
  /** 현금 보상액 (원) */
  cashCompensation: number;
  /** 대토(토지) 보상액 (원) — 감면 대상 */
  replacementLandComp: number;
  transferDate: Date;
  /**
   * 양도원인 — §77의2① 「해당 공익사업의 시행자에게 양도」 요건. `public_expropriation`(수용·협의매수)만 성립한다.
   * 미입력(undefined)은 요건을 판정할 수 없어 불성립 + 확인 필요(NBL2611-C11).
   */
  transferCause?: "general" | "public_expropriation";
  /** 취득일 — §77의2① 소급 2년 취득요건 검증용. 미입력 시 요건을 판정할 수 없어 불성립(NBL2611-C10) */
  acquisitionDate?: Date;
  /** 사업인정고시일 — §77의2① '고시일(고시 전 양도 시 양도일) 소급 2년 이전 취득' 기준. 미입력 시 요건을 판정할 수 없어 불성립(NBL2611-C10) */
  businessApprovalDate?: Date;
  calculatedTax: number;
  /** 양도소득금액 = 양도차익 − 장기보유특별공제 (기본공제 차감 전) */
  transferIncome: number;
  basicDeduction: number;
  taxBase: number;
  /** 필지별 · 토지·건물별 판정(`buildParcelReductionParts` · `buildSplitReductionParts`) — 있으면 요건을 채운 필지·파트의 소득만 감면대상이다(`acquisitionDate`보다 우선) */
  parts?: ParcelExpropriationParts;
}

export interface ReplacementLandResult {
  isEligible: boolean;
  reductionRate: number;
  /** 대토보상 / (현금보상 + 대토보상) */
  replacementRatio: number;
  /** 대토보상분 감면대상 양도소득금액 (기본공제 前) — 별지84호 부표 1 ⑲ 세액감면대상금액용 echo */
  eligibleTransferIncome?: number;
  /** 대토보상분 소득 (기본공제 배정 후) */
  replacementTaxableIncome: number;
  /** 감면대상소득금액 = 대토보상분 소득 × 40% */
  reducibleIncome: number;
  rawReductionAmount: number;
  reductionAmount: number;
  cappedByAnnualLimit: boolean;
  appliedAnnualLimit: number;
  legalBasis: string;
  warnings: string[];
  notEligibleReason?: string;
  /** 다필지 — 요건을 채운 필지로 감면대상을 한정했을 때만. 위 소득·기본공제는 그 필지 몫이다. */
  partWise?: ReductionPartWise;
}

function ineligible(reason: string, annualLimit: number): ReplacementLandResult {
  return {
    isEligible: false,
    reductionRate: 0,
    replacementRatio: 0,
    replacementTaxableIncome: 0,
    reducibleIncome: 0,
    rawReductionAmount: 0,
    reductionAmount: 0,
    cappedByAnnualLimit: false,
    appliedAnnualLimit: annualLimit,
    legalBasis: TRANSFER.REDUCTION_REPLACEMENT_LAND,
    warnings: [],
    notEligibleReason: reason,
  };
}

export function calculateReplacementLandReduction(
  input: ReplacementLandInput,
): ReplacementLandResult {
  const annualLimit = getInvoluntaryTransferLimits(
    input.transferDate.getUTCFullYear(),
  ).annual;
  const total = input.cashCompensation + input.replacementLandComp;

  if (input.transferDate > REPLACEMENT_LAND_SUNSET) {
    return ineligible(`양도일이 감면 기한(${REPLACEMENT_LAND_SUNSET_LABEL})을 지났습니다 (§77의2 일몰)`, annualLimit);
  }
  if (input.replacementLandComp <= 0) {
    return ineligible("대토보상액이 0 이하입니다 (대토보상분만 감면 대상)", annualLimit);
  }
  // §77의2① 「해당 공익사업의 시행자에게 양도」 — 수용·협의매수(`public_expropriation`)만 성립한다. 일반 양도는 시행자 양도가 아니다.
  // 명시적 "general"과 미입력(모름)을 갈라 사유를 달리 둔다(NBL2611-C11 · 「모름」=혜택 불성립 + 확인 필요).
  if (input.transferCause !== "public_expropriation") {
    return ineligible(
      input.transferCause === "general"
        ? REPLACEMENT_LAND_NOT_EXPROPRIATION_REASON
        : REPLACEMENT_LAND_CAUSE_UNKNOWN_REASON,
      annualLimit,
    );
  }
  // §77의2① 취득시기 요건 — 「사업인정고시일(사업인정고시일 전에 양도하는 경우에는 양도일)부터 소급하여 2년 이전에 취득한 토지등」.
  // 고시일은 이 요건 판정의 필수 사실이다 — 비면 요건을 판정할 수 없으므로 불성립 + 확인 필요로 둔다(NBL2611-C10 ·
  // 「모름」=혜택 불성립). 종전에는 비면 검증을 건너뛰어 요건 미확인 상태로 감면이 성립했다.
  if (input.acquisitionDate === undefined || input.businessApprovalDate === undefined) {
    return ineligible(
      input.businessApprovalDate === undefined
        ? REPLACEMENT_LAND_NOTICE_UNKNOWN_REASON
        : "취득일이 없어 §77의2① 취득시기 요건(고시일 소급 2년 이전 취득)을 판정할 수 없습니다 — 확인 필요",
      annualLimit,
    );
  }
  {
    const acqBaselineDate =
      input.transferDate < input.businessApprovalDate
        ? input.transferDate
        : input.businessApprovalDate;
    if (!input.parts && input.acquisitionDate > subYears(acqBaselineDate, 2)) {
      return ineligible(
        "사업인정고시일 소급 2년 이내에 취득한 토지입니다 (§77의2① 취득시기 요건 미충족)",
        annualLimit,
      );
    }
  }
  if (input.calculatedTax <= 0 || input.transferIncome <= 0 || input.taxBase <= 0) {
    return ineligible(
      input.calculatedTax <= 0
        ? "산출세액이 0 이하입니다"
        : input.transferIncome <= 0
          ? "양도소득금액이 0 이하입니다"
          : "과세표준이 0 이하입니다",
      annualLimit,
    );
  }

  const warnings: string[] = [];

  const limited = input.parts
    ? limitToEligiblePart({ part: input.parts.parcels.unit ?? "parcels", income: input.parts.parcels.eligibleIncome, clauseBasis: input.parts.parcels.clauseBasis }, input, input.parts.parcels)
    : undefined;
  const partWise = limited?.partWise;
  const transferIncome = limited?.transferIncome ?? input.transferIncome;

  // ① 양도소득금액을 보상 비율로 안분 — 현금분 / 대토분
  const cashIncome =
    input.cashCompensation > 0
      ? safeMultiplyThenDivide(transferIncome, input.cashCompensation, total)
      : 0;
  const replacementIncome = Math.max(0, transferIncome - cashIncome);

  // ② 기본공제 배정 — 감면율 낮은 현금분(0%) 우선 (§103② 동형)
  const basicDeduction = Math.max(0, limited?.basicDeduction ?? input.basicDeduction);
  const basicDeductionOnCash = Math.min(basicDeduction, cashIncome);
  const basicDeductionOnReplacement = Math.min(
    basicDeduction - basicDeductionOnCash,
    replacementIncome,
  );
  const replacementTaxableIncome = Math.max(
    0,
    replacementIncome - basicDeductionOnReplacement,
  );

  // ③ 감면대상소득금액 = 대토보상분 소득 × 40%
  const reducibleIncome = applyRate(replacementTaxableIncome, REPLACEMENT_LAND_RATE);

  // ④ 감면세액 = 산출세액 × 감면대상소득금액 / 과세표준
  //   감면 필지의 호가 따로 있으면 그 호의 산출세액·과세표준. 둘 이상의 호면 호마다(전액 대토일 때 — 현금이 섞이면 필지별 보상 구성을 알 수 없어 합계로 한 번).
  const basis = partWise?.clauseBasis;
  const clauseReductions = input.cashCompensation <= 0 ? clauseReductionsOf(basis, REPLACEMENT_LAND_RATE) : undefined;
  if (partWise && clauseReductions) partWise.clauseReductions = clauseReductions;
  const rawReductionAmount = clauseReductions
    ? clauseReductions.reduce((s, c) => s + c.amount, 0)
    : safeMultiplyThenDivide(basis?.calculatedTax ?? input.calculatedTax, reducibleIncome, basis?.taxBase ?? input.taxBase);

  // ⑤ §133② 연간 한도 capping
  const cappedByAnnualLimit = rawReductionAmount > annualLimit;
  const reductionAmount = Math.min(rawReductionAmount, annualLimit, input.calculatedTax);
  if (cappedByAnnualLimit) {
    warnings.push(
      `감면세액이 연간 한도 ${annualLimit.toLocaleString("ko-KR")}원을 초과하여 한도로 제한되었습니다 (조특법 §133②)`,
    );
  }
  warnings.push(
    "현금 전환·현물출자 등 §77의2③ 사유 발생 시 감면세액 + 이자상당가산액이 추징됩니다.",
  );

  return {
    isEligible: reductionAmount > 0,
    reductionRate: REPLACEMENT_LAND_RATE,
    replacementRatio: total > 0 ? input.replacementLandComp / total : 0,
    eligibleTransferIncome: replacementIncome,
    replacementTaxableIncome,
    reducibleIncome,
    rawReductionAmount,
    reductionAmount,
    cappedByAnnualLimit,
    appliedAnnualLimit: annualLimit,
    legalBasis: TRANSFER.REDUCTION_REPLACEMENT_LAND,
    warnings,
    ...(partWise ? { partWise } : {}),
  };
}
