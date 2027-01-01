/**
 * 사치성 재산 중과세율 판정 모듈
 *
 * [P1-1] calcLuxurySurchargeRate — 3분기 (단독/다주택중복/대도시법인중복)
 * [v3] §13⑦ — 사치성 + 대도시 법인(§13②) 중복 분기
 *
 * 지방세법 §13⑤: 사치성 단독 — 표준세율 + 중과기준세율×400%(=8%p)
 * 지방세법 §13의2③: 사치성 + 다주택 중복 — §13의2① 세율 + 8%p
 * 지방세법 §13⑦: 사치성 + 대도시 법인 중복
 *   - 주택 외: 표준세율×300% + 중과기준세율×200% = 4%×3 + 4%p = 16%
 *   - 주택(§11①8 — 유상거래 주택만): 해당 세율 + 중과기준세율×600% = basicRate + 12%p
 *   - 증여·상속 등 무상취득 주택은 §11①8호가 아니므로 본문
 *
 * 사치성 재산 5종: 별장·골프장·고급주택·고급오락장·고급선박
 *
 * 별장 폐지 주의 (§13⑤ 한정):
 * - 2023.3.14 이후 잔금일: 별장 중과 자체 미적용
 * - §13의2 다주택 중과와는 **무관** (별장은 주택 아님 → 다주택 카운트 미포함)
 * - 코드 주석: "별장 폐지는 사치성 분기에만 영향 — 다주택 중과 분기에서는 별장 입력 자체가 의미 없음"
 */

import { ACQUISITION, ACQUISITION_CONST } from "../legal-codes";
import { SURCHARGE_RATES } from "./multi-house";

// ============================================================
// 사치성 재산 유형
// ============================================================

/** 사치성 재산 5종 (지방세법 §13⑤) */
export type LuxuryPropertyType =
  | "villa"                // 별장 (2023.3.14 이후 중과 폐지)
  | "golf_course"          // 골프장
  | "luxury_housing"       // 고급주택
  | "luxury_entertainment" // 고급오락장
  | "luxury_vessel";       // 고급선박

// ============================================================
// P1-1: 별장 중과 폐지 시점 판정
// ============================================================

/**
 * [P1-1] 별장 중과 적용 여부 (§13⑤ 한정)
 *
 * 별장 폐지는 사치성(§13⑤) 분기에만 영향.
 * §13의2 다주택 중과 분기에서는 별장 입력 자체가 의미 없음
 * (별장은 주택이 아니므로 다주택 카운트에 미포함).
 *
 * 기준일은 **§20 취득일**이다 — 법률 제19230호 부칙 제2조 「이 법 시행 이후 납세의무가 성립하는
 * 경우부터」 + 지방세기본법 §34①1호 「과세물건을 취득하는 때」(`ACQUISITION.VILLA_ABOLITION_ADDENDA`).
 * 잔금일이 아니다 — 등기가 잔금보다 앞서면 등기일, 증여는 계약일, 신축은 사용승인일 등이 취득일이다.
 *
 * @param acquisitionDate §20 취득일 (YYYY-MM-DD)
 * @returns true이면 별장 중과 여전히 적용, false이면 폐지됨
 */
export function isVillaLuxurySurchargeApplicable(acquisitionDate: string | undefined): boolean {
  if (!acquisitionDate) return true; // 날짜 미입력 시 보수적으로 적용 (화면 경로는 ⑧이 막는다)
  // 2023.3.14. 이후 취득분: 별장 중과 폐지
  return acquisitionDate < "2023-03-14";
}

/**
 * 지방세특례제한법 §177(감면 제외대상) — 사치성 재산이면 감면에서 제외하는지(`ACQUISITION.REDUCTION_EXCLUDED_PROPERTY`).
 *
 * §177 1호(별장)는 「삭제<2023.3.14>」 — 지방세법 법률 제19230호 부칙 제16조①이 삭제했고 같은 법 부칙 제1조(공포한 날부터 시행)에
 * 따라 2023.3.14.부터 시행한다(`ACQUISITION.VILLA_ABOLITION_ADDENDA`). 납세의무 성립(§20 취득일) 당시 법을 적용하므로
 * 2023.3.14. 이후(당일 포함) 취득한 별장은 제외하지 않는다. 기준일 판정은 `isVillaLuxurySurchargeApplicable`과 같다
 * (날짜 미입력이면 제외 유지 — 화면 경로는 ⑧이 별장 + 취득일 없음을 막는다).
 * 사치성 유형을 고르지 않았으면 별장인지 알 수 없으므로 제외를 유지한다(모름 = 혜택 불성립).
 * 감면 경로와 화면 표시가 같은 술어를 쓴다.
 */
export function isLuxuryReductionExcluded(
  p: { isLuxuryProperty?: boolean; luxuryType?: string },
  acquisitionDate: string | undefined,
): boolean {
  if (!p.isLuxuryProperty) return false;
  return !(p.luxuryType === "villa" && !isVillaLuxurySurchargeApplicable(acquisitionDate));
}

/** 감면 제외 근거 조문 — 취득일 당시 번호(2013.12.31.까지 §93 · 2014.1.1.부터 §177). 취득일을 모르면 현행 */
export function reductionExclusionBasis(acquisitionDate: string | undefined): string {
  return acquisitionDate && acquisitionDate.slice(0, 10) < "2014-01-01"
    ? ACQUISITION.REDUCTION_EXCLUDED_PROPERTY_PRE_2014
    : ACQUISITION.REDUCTION_EXCLUDED_PROPERTY;
}

/** 별장 중과 폐지 안내 — 중과 판정·사치성 세율 두 경로가 같은 문구를 쓴다 */
export const VILLA_ABOLISHED_MESSAGE =
  `별장은 2023년 3월 14일 이후 취득분부터 ${ACQUISITION.LUXURY_SURCHARGE} 중과 대상에서 빠졌습니다(${ACQUISITION.VILLA_ABOLITION_ADDENDA} — 취득일 기준). 기본세율 적용.`;

// ============================================================
// P1-1: 사치성 중과세율 3분기 계산
// ============================================================

/** 사치성 중과 컨텍스트 */
export interface LuxuryContext {
  /** 취득 주택의 다주택 중과세율 (해당 시, 예: 0.08, 0.12) */
  multiHouseRate?: number;
  /** 대도시 법인(§13②) 중과 해당 여부 (§13⑦ 분기용) */
  isCorpMetroSurcharge?: boolean;
  /** 주택 여부 */
  isHousing?: boolean;
  /**
   * §11①8호 주택(유상거래를 원인으로 취득하는 주택)인지 — §13⑦ 단서는 이 주택만이다.
   * 증여·상속·원시취득 주택(§11①1~3호)은 §13⑦ 본문(표준세율×300% + 중과기준세율×200%).
   */
  isOnerousHousing?: boolean;
  /** 기본세율 (§13⑤ 및 §13⑦ 계산용) */
  basicRate: number;
  /** 사치성 재산 유형 */
  luxuryType?: LuxuryPropertyType;
  /** §20 취득일 (별장 폐지 판단용 — `isVillaLuxurySurchargeApplicable`) */
  acquisitionDate?: string;
}

/** 사치성 중과 판정 결과 */
export interface LuxurySurchargeResult {
  isSurcharged: boolean;
  surchargeRate?: number;
  appliedBranch: "luxury_solo" | "luxury_multi" | "luxury_corp" | "villa_abolished" | "none";
  reason: string;
  legalBasis: string[];
}

/**
 * [P1-1] 사치성 재산 중과세율 계산 — 3분기
 *
 * 분기 1 (단독 사치성, §13⑤): basicRate + 8%p
 * 분기 2 (사치성 + 다주택 중복, §13의2③): multiHouseRate + 8%p
 * 분기 3 (사치성 + 대도시 법인 중복, §13⑦):
 *   - §11①8호 주택(유상거래 주택): basicRate + 12%p (단서 — 2016.1.1. 이후 취득분, 법률 제13636호 부칙 제4조)
 *   - 그 외(비주택·증여 등 무상취득 주택·2016.1.1. 전 §11①8호 주택): basicRate × 3 + 4%p (본문)
 *
 * 예시 검산:
 * - 토지 매매 일반 4% → 사치성 단독: 4% + 8% = 12%
 * - 9억 초과 주택 매매 3% → 사치성 단독: 3% + 8% = 11%
 * - 6억 이하 주택 매매 1% → 사치성 단독: 1% + 8% = 9%
 * - 조정 2주택 8% + 고급주택: 8% + 8% = 16%
 * - 조정 3주택 12% + 고급주택: 12% + 8% = 20%
 * - 대도시 법인 + 사치성 토지 4%: 4%×3 + 4%p = 16%
 * - 대도시 법인 + 사치성 9억 초과 주택 3%: 3% + 12%p = 15% — 단, §13의2①·② 세율(multiHouseRate)도
 *   해당하면 §13의2③(12% + 8%p = 20%)과 비교해 높은 세율(§16⑤). 2020.8.12. 이후 법인 주택 유상취득은 20%.
 */
export function calcLuxurySurchargeRate(ctx: LuxuryContext): LuxurySurchargeResult {
  const { basicRate, multiHouseRate, isCorpMetroSurcharge, isHousing, isOnerousHousing, luxuryType, acquisitionDate } = ctx;

  // 별장 중과 폐지 확인 (§13⑤ 한정)
  if (luxuryType === "villa") {
    if (!isVillaLuxurySurchargeApplicable(acquisitionDate)) {
      return {
        isSurcharged: false,
        appliedBranch: "villa_abolished",
        reason: VILLA_ABOLISHED_MESSAGE,
        legalBasis: [ACQUISITION.LUXURY_SURCHARGE, ACQUISITION.VILLA_ABOLITION_ADDENDA],
      };
    }
  }

  // 분기 3: 사치성 + 대도시 법인 중복 (§13⑦)
  if (isCorpMetroSurcharge) {
    // §13⑦ 단서는 2016.1.1. 이후 취득분부터(법률 제13636호 부칙 제4조) — 그 전 §11①8호 주택은 본문이다.
    const isProvisoInForce = !acquisitionDate || acquisitionDate >= ACQUISITION_CONST.LUXURY_CORP_PROVISO_FROM;
    if (isHousing && isOnerousHousing === true && isProvisoInForce) {
      // §13⑦ 단서: 주택(§11①8) → 해당 세율 + 중과기준세율×600%(=12%p)
      const rate = basicRate + ACQUISITION_CONST.LUXURY_CORP_METRO_HOUSING_ADDITION;
      // 같은 주택에 §13의2①·②(법인 12%·증여 12% 등)도 해당하면 §13의2③(그 세율 + 8%p)도 해당한다 —
      //   두 세율이 해당하면 높은 세율(§16⑤). 2020.8.12. 개정으로 §13② 주택 세율이 §13의2①1호(12%)로
      //   바뀌었는데 §13⑦ 단서(「해당 세율」+12%p)는 그대로라, §13⑦만 쓰면 대도시 법인 고급주택(15%)이
      //   비대도시 법인 고급주택(§13의2③ 20%)보다 낮아지는 역전이 생긴다. §13의2가 없는 2020.8.12. 전
      //   취득분은 호출부가 multiHouseRate를 넘기지 않아 §13⑦ 그대로다.
      if (multiHouseRate !== undefined && multiHouseRate > 0) {
        const multiRate = multiHouseRate + ACQUISITION_CONST.LUXURY_SURCHARGE_ADDITION;
        if (multiRate > rate) {
          return {
            isSurcharged: true,
            surchargeRate: multiRate,
            appliedBranch: "luxury_multi",
            reason: `사치성 + 법인·다주택·증여 중과 중복(§13의2③): ${(multiHouseRate * 100).toFixed(0)}% + 8%p = ${(multiRate * 100).toFixed(0)}% — 대도시 법인 중복(§13⑦ 단서) ${(rate * 100).toFixed(4).replace(/\.?0+$/, "")}%보다 높아 높은 세율 적용(${ACQUISITION.RATE_APPLICATION_HIGHEST})`,
            legalBasis: [
              ACQUISITION.LUXURY_AND_MULTI_HOUSE,
              ACQUISITION.LUXURY_SURCHARGE,
              ACQUISITION.LUXURY_AND_CORP_METRO,
              ACQUISITION.RATE_APPLICATION_HIGHEST,
            ],
          };
        }
      }
      return {
        isSurcharged: true,
        surchargeRate: rate,
        appliedBranch: "luxury_corp",
        reason: `사치성 + 대도시 법인 중복(§13⑦ 단서) 주택: ${(basicRate * 100).toFixed(4)}% + 12%p = ${(rate * 100).toFixed(4)}%`,
        legalBasis: [ACQUISITION.LUXURY_AND_CORP_METRO, ACQUISITION.LUXURY_SURCHARGE],
      };
    } else {
      // §13⑦ 본문: §11①8호 주택 외 → 표준세율×300% + 중과기준세율×200%(=4%p)
      //   비주택 유상 4%: 4%×3 + 4%p = 16% · 증여 주택 3.5%: 3.5%×3 + 4%p = 14.5%
      // 무상취득 주택은 §11①8호가 아니어서 단서가 아니라 본문이다. 다만 §13의2②(조정 증여 12%)도
      //   해당하면 §13의2③(12% + 8%p)과 높은 세율(§16⑤) — 단서 분기와 같은 비교.
      const rate = basicRate * ACQUISITION_CONST.LUXURY_CORP_METRO_STANDARD_MULTIPLIER
        + ACQUISITION_CONST.LUXURY_CORP_METRO_ADDITION;
      const isPreProvisoHousing = isHousing === true && isOnerousHousing === true;
      if (isHousing && multiHouseRate !== undefined && multiHouseRate > 0) {
        const multiRate = multiHouseRate + ACQUISITION_CONST.LUXURY_SURCHARGE_ADDITION;
        if (multiRate > rate) {
          return {
            isSurcharged: true,
            surchargeRate: multiRate,
            appliedBranch: "luxury_multi",
            reason: `사치성 + 증여 중과 중복(§13의2③): ${(multiHouseRate * 100).toFixed(0)}% + 8%p = ${(multiRate * 100).toFixed(0)}% — 대도시 법인 중복(§13⑦ 본문) ${(rate * 100).toFixed(4).replace(/\.?0+$/, "")}%보다 높아 높은 세율 적용(${ACQUISITION.RATE_APPLICATION_HIGHEST})`,
            legalBasis: [
              ACQUISITION.LUXURY_AND_MULTI_HOUSE,
              ACQUISITION.LUXURY_SURCHARGE,
              ACQUISITION.LUXURY_AND_CORP_METRO,
              ACQUISITION.RATE_APPLICATION_HIGHEST,
            ],
          };
        }
      }
      return {
        isSurcharged: true,
        surchargeRate: rate,
        appliedBranch: "luxury_corp",
        reason: `사치성 + 대도시 법인 중복(§13⑦ 본문) ${isPreProvisoHousing ? `§11①8호 주택(2016.1.1. 전 취득 — 단서는 그 뒤 취득분부터, ${ACQUISITION.LUXURY_CORP_PROVISO_ADDENDA})` : isHousing ? "§11①8호 외 주택" : "비주택"}: ${(basicRate * 100).toFixed(4)}%×3 + 4%p = ${(rate * 100).toFixed(4)}%`,
        legalBasis: isPreProvisoHousing
          ? [ACQUISITION.LUXURY_AND_CORP_METRO, ACQUISITION.LUXURY_SURCHARGE, ACQUISITION.LUXURY_CORP_PROVISO_ADDENDA]
          : [ACQUISITION.LUXURY_AND_CORP_METRO, ACQUISITION.LUXURY_SURCHARGE],
      };
    }
  }

  // 분기 2: 사치성 + 다주택 중과 중복 (§13의2③)
  // 다주택 중과가 적용되는 경우: §13의2① 세율(8% 또는 12%)에 8%p 가산
  if (multiHouseRate !== undefined && multiHouseRate > 0) {
    const rate = multiHouseRate + ACQUISITION_CONST.LUXURY_SURCHARGE_ADDITION;
    return {
      isSurcharged: true,
      surchargeRate: rate,
      appliedBranch: "luxury_multi",
      reason: `사치성 + 다주택 중과 중복(§13의2③): ${(multiHouseRate * 100).toFixed(0)}% + 8%p = ${(rate * 100).toFixed(0)}%`,
      legalBasis: [ACQUISITION.LUXURY_AND_MULTI_HOUSE, ACQUISITION.LUXURY_SURCHARGE],
    };
  }

  // 분기 1: 단독 사치성 (§13⑤) — 표준세율 + 중과기준세율×400%(=8%p)
  const rate = basicRate + ACQUISITION_CONST.LUXURY_SURCHARGE_ADDITION;
  return {
    isSurcharged: true,
    surchargeRate: rate,
    appliedBranch: "luxury_solo",
    reason: `사치성 재산 단독 중과(§13⑤): ${(basicRate * 100).toFixed(4).replace(/\.?0+$/, "")}% + 8%p = ${(rate * 100).toFixed(4).replace(/\.?0+$/, "")}%`,
    legalBasis: [ACQUISITION.LUXURY_SURCHARGE],
  };
}

/**
 * §13⑦ 단서 대상인지 — §11①8호 주택(유상거래를 원인으로 취득하는 주택).
 * 지방교육세도 이 주택만 §151①1가 단서(나목) 쪽이고, 나머지 §13⑦은 가목(본문액 × 300%)이다.
 */
export function isLuxuryCorpProvisoHousing(propertyType: string, acquisitionCause: string | undefined): boolean {
  return propertyType === "housing" && ["purchase", "exchange", "auction", "in_kind_investment"].includes(acquisitionCause ?? "");
}

// ============================================================
// 사치성 + 다주택 중복 적용 여부 판단
// ============================================================

/**
 * 사치성 + 다주택 중과 중복 적용 여부 확인
 *
 * 고급주택이면서 다주택 중과에도 해당하는지 판단.
 * 해당 시 calcLuxurySurchargeRate에 multiHouseRate 전달.
 */
export function getLuxuryWithMultiHouseRate(
  multiHouseRate: number | undefined,
  isLuxuryHousing: boolean
): number | undefined {
  if (!isLuxuryHousing) return undefined;
  // 다주택 중과에 해당하면서 고급주택인 경우: 다주택 중과율 전달
  return multiHouseRate;
}

export const LUXURY_LEGAL_BASIS = [
  ACQUISITION.LUXURY_SURCHARGE,
  ACQUISITION.LUXURY_AND_MULTI_HOUSE,
  ACQUISITION.LUXURY_AND_CORP_METRO,
] as const;

// 재수출 (index.ts에서 활용)
export { SURCHARGE_RATES };
