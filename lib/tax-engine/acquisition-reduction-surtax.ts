/**
 * 감면받은 취득세의 부가세 — 지방교육세 감면 · 감면분 농어촌특별세 (계획: docs/00-pm/acquisition-reduction-surtax.plan.md)
 *
 * - 지방교육세: 지방세법 §151①1호 다목1) — 지방세감면법령이 취득세 **감면율**을 정하면 지방교육세도 같은
 *   감면율로 감면. 정액 공제(현행 §36의3① 한도 초과분)는 다목 1)~3) 어디에도 해당하지 않아 감면하지 않는다.
 * - 감면분 농특세: 농어촌특별세법 §5①1호 — 감면세액 × 100분의 20. 비과세: 자경농지 §6①(§4 10호),
 *   서민주택(§4 9호 · 영 §4⑤ 국민주택 규모 이하).
 *
 * 원 미만: 교육세 감면액을 절사하고 남은 금액 = 교육세 − 감면액 — 본세 감면(§6① 50% 경감액 절사)과 같은 방식.
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { applyRate } from "./tax-utils";
import { isNationalHousingScale } from "./acquisition-tax-rate";

export interface ReductionSurtaxResult {
  /** 지방교육세 감면액 (0이면 감면율 없음 · 감면 없음) */
  localEducationTaxReduction: number;
  /** 적용한 취득세 감면율 (산식 표시용) */
  reductionRate?: number;
  /** 감면분 농어촌특별세 (0이면 비과세 또는 감면 없음) */
  ruralSpecialTaxOnReduction: number;
  warnings: string[];
  legalBasis: string[];
}

export function computeReductionSurtax(args: {
  reductionType?: "first_home" | "self_cultivation";
  /** 취득세 감면세액 */
  reductionAmount: number;
  /** 감면법령이 정한 취득세 감면율 (1 = 면제 · 0.5 = 50% 경감) — 정액 공제면 undefined */
  reductionRate?: number;
  /** 감면 전 지방교육세 (§151①1호 본문 계산액) */
  localEducationTax: number;
  propertyType: string;
  areaSqm?: number;
  isRuralRegion?: boolean;
}): ReductionSurtaxResult {
  const none: ReductionSurtaxResult = { localEducationTaxReduction: 0, ruralSpecialTaxOnReduction: 0, warnings: [], legalBasis: [] };
  if (!args.reductionType || args.reductionAmount <= 0) return none;

  const warnings: string[] = [];
  const legalBasis: string[] = [];

  const localEducationTaxReduction =
    args.reductionRate !== undefined ? applyRate(args.localEducationTax, args.reductionRate) : 0;
  if (localEducationTaxReduction > 0) legalBasis.push(ACQUISITION.LOCAL_EDU_REDUCTION_LINK);

  let ruralSpecialTaxOnReduction = 0;
  if (args.reductionType === "self_cultivation") {
    legalBasis.push(ACQUISITION.RURAL_EXEMPT_FARMLAND);
  } else if (isNationalHousingScale(args)) {
    legalBasis.push(ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION);
  } else {
    ruralSpecialTaxOnReduction = applyRate(args.reductionAmount, ACQUISITION_CONST.RURAL_ON_REDUCTION_RATE);
    legalBasis.push(ACQUISITION.RURAL_ON_REDUCTION);
    if (args.areaSqm === undefined) {
      warnings.push(
        `감면분 농어촌특별세 부과(확인 필요) — 전용면적 미입력. 국민주택 규모(85㎡, 수도권 외 읍·면 100㎡) 이하 주택이면 비과세입니다 (${ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION}).`,
      );
    }
  }
  return { localEducationTaxReduction, reductionRate: args.reductionRate, ruralSpecialTaxOnReduction, warnings, legalBasis };
}
