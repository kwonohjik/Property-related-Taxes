/**
 * 생애최초 주택 구입 취득세 감면(지방세특례제한법 §36의3) — 취득일 연혁 단일 소스.
 *
 * 계획: docs/00-pm/acquisition-first-home-era.plan.md (결정 (가) · Q-1 (가))
 *
 * | 구간 (§20 취득일) | 체계 |
 * |---|---|
 * | ~2020.7.9. | §36의3 없음 (법률 제17474호 부칙 제4조) — 구 §36의2는 계산하지 않고 고지 |
 * | 2020.7.10.~2022.6.20. | 종전 ①: 합산소득 7천만원 이하 · 3억(수도권 4억) 이하 · 1.5억 이하 면제 · 초과 50% |
 * | 2022.6.21.~2024.12.31. | 12억 · 200만원 (법률 제19232호 부칙 제5조) |
 * | 2025.1.1.~2025.12.31. | + ①1호 소형주택 300만원 (법률 제20632호) |
 * | 2026.1.1.~2028.12.31. | + ①1호 라목 인구감소지역 (법률 제21309호) |
 * | 2029.1.1.~ | 현행 ① 「2028년 12월 31일까지」 경과 |
 *
 * 화면(`components/calc/acquisition/Step5.tsx` — PR-2)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { applyRate } from "./tax-utils";

export type FirstHomeRegime =
  | "before_36_3"
  | "pre_19232"
  | "cap_200"
  | "small_300"
  | "small_300_depop"
  | "sunset";

/** 취득일(YYYY-MM-DD) → §36의3 구간. 경계 당일은 새 체계(부칙 「이후」). */
export function resolveFirstHomeRegime(acquisitionDate: string): FirstHomeRegime {
  const d = acquisitionDate.slice(0, 10);
  if (d < ACQUISITION_CONST.FIRST_HOME_36_3_FROM) return "before_36_3";
  if (d < ACQUISITION_CONST.FIRST_HOME_19232_FROM) return "pre_19232";
  if (d < ACQUISITION_CONST.FIRST_HOME_SMALL_FROM) return "cap_200";
  if (d < ACQUISITION_CONST.FIRST_HOME_DEPOP_FROM) return "small_300";
  if (d <= ACQUISITION_CONST.FIRST_HOME_UNTIL) return "small_300_depop";
  return "sunset";
}

/** ①1호 소형주택(300만원) 구간인가 — 2025.1.1. 이후 · 일몰 전 */
export function isFirstHomeSmallTierInForce(regime: FirstHomeRegime): boolean {
  return regime === "small_300" || regime === "small_300_depop";
}

export interface FirstHomeEligibility {
  isEligible: boolean;
  /** 감면 한도 — 종전 구간은 한도가 없어 undefined (면제 또는 50%) */
  maxReductionAmount?: number;
  warnings: string[];
}

/**
 * 추징 사유 고지 — ④ 연혁
 * - 2020.7.10.~2021.12.31. 취득: 2020.8.12. 시행본 ④ (법률 제18656호 부칙 제12조 「이 법 시행 전에 감면받은
 *   취득세의 추징에 관하여는 … 종전의 규정에 따른다」)
 * - 2022.1.1.~2025.12.31. 취득: 2022.1.1. 시행본 ④ — 2026.1.1. 이후 발생 사유는 현행 ④(법률 제21309호 부칙 제5조②)
 * - 2026.1.1. 이후 취득: 현행 ④
 */
function clawbackNotice(acquisitionDate: string): string {
  const d = acquisitionDate.slice(0, 10);
  const C = ACQUISITION_CONST;
  const current = `취득일(임대인 지위를 승계한 경우 남은 임대차기간 만료일)부터 3년 이내 매각·증여(배우자 지분 제외)하거나 다른 용도(임대 포함)로 사용하면 감면세액을 추징합니다 (${ACQUISITION.FIRST_HOME_CLAWBACK}).`;
  if (d >= C.FIRST_HOME_DEPOP_FROM) return current;
  if (d < C.FIRST_HOME_CLAWBACK_18656_FROM) {
    return `취득일부터 3개월 이내 상시 거주를 시작하지 않거나 1가구 1주택이 되지 않은 경우, 상시 거주 3년 미만 상태에서 매각·증여하거나 다른 용도(임대 포함)로 사용한 경우 감면세액을 추징합니다 (2020.8.12. 시행 ${ACQUISITION.FIRST_HOME_CLAWBACK}).`;
  }
  return `취득일부터 3개월 이내 상시 거주를 시작하지 않거나 추가로 주택을 취득한 경우, 상시 거주 3년 미만 상태에서 매각·증여(배우자 지분 제외)하거나 다른 용도(임대 포함)로 사용한 경우 감면세액을 추징합니다 (${ACQUISITION.FIRST_HOME_CLAWBACK}). 2026.1.1. 이후 발생하는 사유는 현행 ④(3년 이내 매각·증여·다른 용도)로 판정합니다 (${ACQUISITION.FIRST_HOME_21309_CLAWBACK_TRANSITION}).`;
}

/**
 * 구간별 감면 대상 판정 — 12억(현행)·3억/4억+소득(종전) 요건과 고지.
 * 중과세율 배제(「§13의2의 세율을 적용하지 아니한다」 전 구간 공통)는 호출부가 먼저 본다.
 */
export function judgeFirstHomeEligibility(args: {
  regime: FirstHomeRegime;
  /** §20 취득일 — 추징 고지(④ 연혁) 선택 */
  acquisitionDate: string;
  acquisitionValue: number;
  isMetropolitanRegion?: boolean;
  /** 종전 ① 부부 합산소득 7천만원 이하 — 미입력 = 미충족(확인 필요) */
  incomeWithin70M?: boolean;
  isSmallHouseFirstHome?: boolean;
}): FirstHomeEligibility {
  const { regime, acquisitionValue } = args;
  const C = ACQUISITION_CONST;
  if (regime === "before_36_3") {
    return {
      isEligible: false,
      warnings: [
        `생애최초 감면 미적용 — ${ACQUISITION.FIRST_HOME_REDUCTION}는 2020.7.10. 이후 취득분부터 적용합니다 (${ACQUISITION.FIRST_HOME_17474_APPLICATION}). 그 전 구 §36의2(2013년 생애최초 주택 면제·생애최초 주택 구입 신혼부부 경감)는 이 계산기가 계산하지 않습니다.`,
      ],
    };
  }
  if (regime === "sunset") {
    return {
      isEligible: false,
      warnings: [
        `생애최초 감면 미적용 — 현행 ${ACQUISITION.FIRST_HOME_REDUCTION}①은 2028.12.31.까지 취득분을 감면합니다. 그 뒤 취득은 감면 기한 연장 여부를 확인하세요.`,
      ],
    };
  }
  if (regime === "pre_19232") {
    const limit = args.isMetropolitanRegion
      ? C.FIRST_HOME_PRE_19232_PRICE_LIMIT_METRO
      : C.FIRST_HOME_PRE_19232_PRICE_LIMIT;
    if (acquisitionValue > limit) {
      return {
        isEligible: false,
        warnings: [
          `생애최초 감면 불가 — 2022.6.20. 이전 취득은 취득 당시의 가액 ${limit.toLocaleString()}원(${args.isMetropolitanRegion ? "수도권" : "수도권 외"}) 이하만 감면합니다(종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①). 취득가액 ${acquisitionValue.toLocaleString()}원.`,
        ],
      };
    }
    if (args.incomeWithin70M !== true) {
      return {
        isEligible: false,
        warnings: [
          `생애최초 감면 미적용(확인 필요) — 2022.6.20. 이전 취득은 취득자와 배우자의 합산소득 7천만원 이하가 요건입니다(종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①·②). 충족하면 「부부 합산소득 7천만원 이하」를 선택하세요.`,
        ],
      };
    }
    return {
      isEligible: true,
      warnings: [
        `종전 ${ACQUISITION.FIRST_HOME_REDUCTION}① 적용(2022.6.20. 이전 취득) — 1억5천만원 이하 면제 · 초과 시 50% 경감. 12억원·200만원 체계는 2022.6.21. 이후 취득분부터입니다 (${ACQUISITION.FIRST_HOME_19232_APPLICATION}).`,
        clawbackNotice(args.acquisitionDate),
      ],
    };
  }
  if (acquisitionValue > C.FIRST_HOME_PRICE_LIMIT) {
    return {
      isEligible: false,
      maxReductionAmount: C.FIRST_HOME_MAX_REDUCTION,
      warnings: [
        `생애최초 감면 불가 — 취득가액(${acquisitionValue.toLocaleString()}원)이 한도(${C.FIRST_HOME_PRICE_LIMIT.toLocaleString()}원) 초과`,
      ],
    };
  }
  const smallInForce = isFirstHomeSmallTierInForce(regime);
  const warnings: string[] = [];
  if (args.isSmallHouseFirstHome && !smallInForce) {
    warnings.push(
      `소형주택 300만원 한도는 2025.1.1. 이후 취득분부터입니다 (${ACQUISITION.FIRST_HOME_20632_APPLICATION}) — 200만원 한도로 계산했습니다.`,
    );
  }
  warnings.push(`생애최초 주택 취득 감면 적용. ${clawbackNotice(args.acquisitionDate)}`);
  return {
    isEligible: true,
    maxReductionAmount:
      args.isSmallHouseFirstHome && smallInForce ? C.FIRST_HOME_MAX_REDUCTION_SMALL : C.FIRST_HOME_MAX_REDUCTION,
    warnings,
  };
}

/**
 * 감면액·감면율·결과 화면 산식 — 판정이 대상일 때만 호출.
 * 감면율(지방세법 §151①1호 다목1) 지방교육세 연동): 종전 ① 면제 1·50% 0.5 · 현행 산출세액이 한도 이하 「면제」 1
 * (사용자 결정 (가) — `acquisition-reduction-surtax.plan.md`) · 한도 초과 「공제」는 정액이라 undefined.
 */
export function calcFirstHomeReductionAmount(args: {
  regime: FirstHomeRegime;
  acquisitionTax: number;
  acquisitionValue: number;
  maxReductionAmount?: number;
}): { amount: number; formula: string; reductionRate?: number } {
  const { acquisitionTax } = args;
  const C = ACQUISITION_CONST;
  if (args.regime === "pre_19232") {
    if (args.acquisitionValue <= C.FIRST_HOME_PRE_19232_EXEMPT_LIMIT) {
      return {
        amount: acquisitionTax,
        reductionRate: 1,
        formula: `취득 당시의 가액 1억5천만원 이하 — 취득세 본세 전액 면제 = ${acquisitionTax.toLocaleString()} (종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①1호)`,
      };
    }
    const amount = applyRate(acquisitionTax, C.FIRST_HOME_PRE_19232_REDUCTION_RATE);
    return {
      amount,
      reductionRate: C.FIRST_HOME_PRE_19232_REDUCTION_RATE,
      formula: `취득세 본세 ${acquisitionTax.toLocaleString()} × 50% = ${amount.toLocaleString()} (종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①2호)`,
    };
  }
  const cap = args.maxReductionAmount ?? C.FIRST_HOME_MAX_REDUCTION;
  if (acquisitionTax <= cap) {
    return {
      amount: acquisitionTax,
      reductionRate: 1,
      formula: `산출세액 ${acquisitionTax.toLocaleString()} ≤ ${cap.toLocaleString()}원 — 취득세 전액 감면(면제) = ${acquisitionTax.toLocaleString()}`,
    };
  }
  return {
    amount: cap,
    formula: `산출세액 ${acquisitionTax.toLocaleString()} > ${cap.toLocaleString()}원 — ${cap.toLocaleString()}원 공제 감면 = ${cap.toLocaleString()}`,
  };
}
