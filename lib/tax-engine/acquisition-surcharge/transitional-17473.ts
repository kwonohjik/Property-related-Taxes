/**
 * 법률 제17473호(2020.8.12.) 부칙 제6조 — 법인의 주택 취득 등 중과에 대한 경과조치 (계획서 E-6)
 *
 * 부칙 제6조 (DRF target=law MST 220927 부칙단위 실독 2026-09-30):
 *  「제13조제2항 및 제13조의2의 개정규정을 적용할 때 법인 및 국내에 주택을 1개 이상 소유하고 있는
 *   1세대가 2020년 7월 10일 이전에 주택에 대한 매매계약(공동주택 분양계약을 포함한다)을 체결한
 *   경우에는 그 계약을 체결한 당사자의 해당 주택의 취득에 대하여 종전의 규정을 적용한다. 다만,
 *   해당 계약이 계약금을 지급한 사실 등이 증빙서류에 의하여 확인되는 경우에 한정한다.」
 *
 * 「종전의 규정」 = 법률 제16855호(2020.1.1. 시행, MST 213055):
 *  - §11①8호 — 주택 유상거래 1~3%(6~9억 산식은 현행과 같은 문언)
 *  - §11④2호 — 「대통령령으로 정하는 1세대 4주택 이상에 해당하는 주택」은 §11①8호 미적용 → §11①7호나목 4%.
 *    종전 시행령 §22의2①(MST 220529): 「국내에 주택을 3개 이상 소유하고 있는 1세대가 추가로 취득하는
 *    모든 주택」(공유지분·부속토지 포함 — 입주권·분양권·오피스텔 가산·제외 규정 없음)
 *  - §13② 괄호 — 대도시 법인이 §11①8호 주택을 취득하면 「같은 조 제1항의 표준세율과 중과기준세율의
 *    100분의 200을 합한 세율」
 *  - §13의2 — 없음(법률 제17473호 신설)
 *
 * 조세심판원 선례(적용 방향 확인):
 *  - 조심 2021지5664(2023.1.11.) — 법인이 2020.7.10. 이전 계약(판결로 확인)한 주택: 「§11①8호에 따른 세율」로 경정
 *  - 조심 2023지3609(2023.11.23.) — 동·호 지정계약(2020.7.6.)을 계약일로 보아 1세대 2주택에 종전 §11①8호가목 1%
 *  - 조심 2021지2963(2021.11.29.) — 계약금 지급이 2020.7.15.로 확인 → 단서 불충족(기각)
 *
 * 적용 범위(이 모듈):
 *  - 부칙 제6조: 유상거래 중 **매매**(`purchase`)만 — 부칙 문언이 「매매계약(공동주택 분양계약 포함)」이다.
 *    취득일(§20)이 2020.8.12. 이후일 때만 본다.
 *  - 부칙 제2조(시행 이후 납세의무 성립분부터): 취득일 < 2020.8.12.이면 §13의2 대상 원인 **전부**
 *    (유상거래 4원인 + 증여·기부·부담부증여)에 §13의2를 적용하지 않고 종전 규정으로 계산한다
 *    (계획서 acquisition-pre-17473-era PR-1). 종전 §11④2호(4주택 이상 4%)는 법률 제16855호 시행
 *    (2020.1.1.) 이후 취득분부터라 그 전 취득에는 쓰지 않는다.
 *  - 「국내에 주택을 1개 이상 소유하고 있는 1세대」는 계약 당시 보유 여부를 **자기선언**으로 받는다
 *    (그 뒤 처분한 주택은 보유 주택 목록에 없어 목록으로는 판정할 수 없다).
 */

import type { CorpSurchargeResult } from "../acquisition-corp-surcharge";
import { ACQUISITION, ACQUISITION_CONST } from "../legal-codes";
import type { HouseCountInput } from "../house-count/types";

export interface Transitional17473Input {
  propertyType: string;
  acquisitionCause: string;
  acquiredBy: string;
  /** §20 확정 취득일 (YYYY-MM-DD) */
  acquisitionDate: string;
  /** 매매계약일(공동주택 분양계약일 포함) */
  saleContractDate?: string;
  /** 계약금 지급 사실이 증빙서류로 확인되는지 (부칙 제6조 단서) */
  hasContractDepositProof?: boolean;
  /** 계약 당시 1세대가 국내에 주택을 1개 이상 소유했는지 (개인만) */
  ownedHouseAtSaleContract?: boolean;
}

/**
 * 종전 규정을 쓰는 이유 — `before_enforcement` 법률 제17473호 시행 전 취득(부칙 제2조) ·
 * `addenda_6` 2020.7.10. 이전 매매계약 경과조치(부칙 제6조).
 */
export type Pre17473Regime = "before_enforcement" | "addenda_6";

export interface Transitional17473Result {
  applies: boolean;
  regime?: Pre17473Regime;
  warnings: string[];
}

/** §13의2① 유상거래 원인 (다주택 중과 판정 `isOnerousForMultiHouseCheck`와 같은 4원인) */
export function isOnerousHousingCause(cause: string): boolean {
  return ["purchase", "exchange", "auction", "in_kind_investment"].includes(cause);
}

/** §13의2 대상 원인 — ① 유상거래 4원인 + ② 무상취득(증여·기부) + 부담부증여(두 부분) */
function isSection13of2Cause(cause: string): boolean {
  return isOnerousHousingCause(cause) || ["gift", "donation", "burdened_gift"].includes(cause);
}

/** 취득일이 법률 제17473호 시행(2020.8.12.) 전인지 — 그 전 취득에는 §13의2가 없다(부칙 제2조) */
export function isBeforeSurcharge17473(acquisitionDate: string): boolean {
  return acquisitionDate < ACQUISITION_CONST.SURCHARGE_17473_FROM;
}

/** 종전 §11④2호(유상 4주택 이상 4%)가 그 취득일에 시행 중인지 — 법률 제16855호 부칙 제3조 */
export function isPre17473FourHouseRuleInForce(acquisitionDate: string): boolean {
  return acquisitionDate >= ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_FROM;
}

/** 부칙 제2조(시행 전 취득)·제6조(이전 매매계약) 적용 여부 */
export function resolveTransitional17473(input: Transitional17473Input): Transitional17473Result {
  const warnings: string[] = [];
  if (input.propertyType !== "housing" || !isSection13of2Cause(input.acquisitionCause)) {
    return { applies: false, warnings };
  }
  if (isBeforeSurcharge17473(input.acquisitionDate)) {
    warnings.push(
      `취득일(${input.acquisitionDate})이 2020.8.12. 전입니다 — §13의2(다주택·법인 주택·무상취득 중과)는 법률 제17473호 시행(2020.8.12.) 이후 납세의무가 성립하는 분부터 적용되므로(${ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION}) §13의2를 적용하지 않고 취득 당시 규정으로 계산했습니다.`
    );
    return { applies: true, regime: "before_enforcement", warnings };
  }
  if (input.acquisitionCause !== "purchase") {
    return { applies: false, warnings };
  }
  const contractDate = input.saleContractDate;
  if (!contractDate || contractDate > ACQUISITION_CONST.SURCHARGE_17473_CONTRACT_CUTOFF) {
    return { applies: false, warnings };
  }
  const basis = ACQUISITION.SURCHARGE_17473_TRANSITION;
  if (!input.hasContractDepositProof) {
    warnings.push(
      `매매계약일(${contractDate})이 2020.7.10. 이전이지만 계약금 지급 사실이 증빙서류로 확인되지 않아 ${basis} 단서에 따라 종전 규정을 적용하지 않았습니다.`
    );
    return { applies: false, warnings };
  }
  if (input.acquiredBy === "individual" && !input.ownedHouseAtSaleContract) {
    warnings.push(
      `매매계약일(${contractDate})이 2020.7.10. 이전이지만 계약 당시 국내에 주택을 1개 이상 소유한 1세대가 아니어서 ${basis}(「법인 및 국내에 주택을 1개 이상 소유하고 있는 1세대」)를 적용하지 않았습니다.`
    );
    return { applies: false, warnings };
  }
  return { applies: true, regime: "addenda_6", warnings };
}

/**
 * 종전 §11④2호 — 「1세대 4주택 이상」 주택 수 (취득하는 주택 포함).
 *
 * 보유 주택 목록이 있으면 **주택 행만** 센다 — 종전 시행령 §22의2①은 「주택」(공유지분·부속토지 포함)만
 * 세고 입주권·분양권·오피스텔 가산이나 현행 §28의4⑥ 제외 규정이 없다. 목록이 없으면 직접 입력한
 * 주택 수(현행 산정 기준)를 쓰고 고지한다.
 */
export function countHousesForPre17473(
  houseCountInput: HouseCountInput | undefined,
  houseCountAfter: number | undefined
): { count: number; warning?: string } {
  if (houseCountInput) return { count: houseCountInput.houses.length + 1 };
  return {
    count: houseCountAfter ?? 1,
    warning:
      "보유 주택 목록 없이 입력한 주택 수를 종전 시행령 §22의2(1세대 4주택 이상 — 주택만, 공유지분·부속토지 포함) 기준으로 그대로 썼습니다 — 조합원입주권·주택분양권·오피스텔은 종전 규정상 주택 수에 들어가지 않습니다.",
  };
}

export interface Pre17473Rate {
  /** 개인 종전 §11④2호 — 4주택 이상이면 4% (아니면 undefined → 종전 §11①8호 = 현행 기본세율 산식) */
  fourHouseRate?: number;
  /** 대도시 법인 종전 §13② 괄호 — 표준세율 + 중과기준세율×200% */
  metroCorpHousingRate?: number;
  /** 대도시 법인 무상취득 주택 — 종전 §13② 본문 표준세율×300% − 중과기준세율×200% */
  metroCorpGratuitousRate?: number;
  /** 결과 화면(중과 판정 사유)에 쓸 설명 */
  exception: string;
  warnings: string[];
  legalBasis: string[];
}

/**
 * 종전 규정 세율 — 부칙 제6조(2020.7.10. 이전 매매계약) 또는 부칙 제2조(2020.8.12. 전 취득).
 *
 * - 개인 유상 4주택 이상: 종전 §11④2호 4% — 그 취득일에 §11④2호가 시행 중일 때만(2020.1.1.~).
 * - 대도시 법인 유상 주택: 종전 §13② 괄호(2019년 시행본은 단서) 표준세율 + 중과기준세율×200%.
 * - 대도시 법인 무상취득 주택: §13② 괄호·단서는 §11①8호 주택 한정이라 본문 — 표준세율×300% − 중과기준세율×200%.
 * - 그 밖: 표준세율 그대로(§13의2 미적용).
 */
export function resolvePre17473Rate(args: {
  regime: Pre17473Regime;
  acquiredBy: string;
  acquisitionCause: string;
  acquisitionDate: string;
  basicRate: number;
  saleContractDate: string;
  houseCount: { count: number; warning?: string };
  isCorpMetro: boolean;
  /** 공유물·합유물 분할(§11①5호·6호) — 종전 §11④2호는 §11①8호 주택에만 걸려 닿지 않는다 */
  isCoOwnershipSplit?: boolean;
}): Pre17473Rate {
  const warnings: string[] = [];
  const isAddenda6 = args.regime === "addenda_6";
  const legalBasis: string[] = [
    isAddenda6 ? ACQUISITION.SURCHARGE_17473_TRANSITION : ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION,
  ];
  const head = isAddenda6
    ? `${args.saleContractDate} 매매계약(계약금 증빙) — ${ACQUISITION.SURCHARGE_17473_TRANSITION}에 따라 §13②·§13의2 개정규정 대신 종전 규정 적용`
    : `취득일 ${args.acquisitionDate} — 법률 제17473호 시행(2020.8.12.) 전 취득이라 ${ACQUISITION.SURCHARGE_17473_GENERAL_APPLICATION}에 따라 §13의2 대신 취득 당시 규정 적용`;
  const pct = (r: number) => `${(r * 100).toFixed(4).replace(/\.?0+$/, "")}%`;
  const isOnerous = isOnerousHousingCause(args.acquisitionCause);

  // 부담부증여는 유상분·무상분 세율을 분리 계산(`acquisition-tax-burdened.ts`)이 정한다 — 여기서는 사유만.
  if (args.acquisitionCause === "burdened_gift") {
    return {
      exception: `${head}: 유상·무상 분리 계산 — 유상분·무상분 모두 §13의2 미적용(부분별 세율은 세액 명세)`,
      warnings,
      legalBasis,
    };
  }

  if (args.isCoOwnershipSplit) {
    return {
      exception: `${head}: 공유물·합유물 분할 → ${ACQUISITION.RATE_CO_OWNERSHIP_SPLIT} 표준세율 ${pct(args.basicRate)}`,
      warnings,
      legalBasis,
    };
  }

  if (args.acquiredBy === "individual") {
    if (!isOnerous) {
      return {
        exception: `${head}: 무상취득 → §11①2호 ${pct(args.basicRate)} (§13의2② 미적용)`,
        warnings,
        legalBasis,
      };
    }
    if (!isPre17473FourHouseRuleInForce(args.acquisitionDate)) {
      return {
        exception: `${head}: 종전 §11④2호(4주택 이상 4%)는 2020.1.1. 이후 취득분부터라 적용하지 않음 → §11①8호 ${pct(args.basicRate)}`,
        warnings,
        legalBasis,
      };
    }
    if (args.houseCount.warning) warnings.push(args.houseCount.warning);
    if (args.houseCount.count >= ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_COUNT) {
      legalBasis.push(ACQUISITION.PRE_17473_FOUR_HOUSE_RATE);
      return {
        fourHouseRate: ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_RATE,
        exception: `${head}: 1세대 ${args.houseCount.count}주택(4주택 이상) → 종전 §11④2호로 §11①8호 미적용 → §11①7호나목 4%`,
        warnings,
        legalBasis,
      };
    }
    return {
      exception: `${head}: 1세대 ${args.houseCount.count}주택(4주택 미만) → 종전 §11①8호 ${pct(args.basicRate)}`,
      warnings,
      legalBasis,
    };
  }

  if (args.isCorpMetro && !isOnerous) {
    legalBasis.push(ACQUISITION.METRO_CORP_SURCHARGE);
    const rate = Math.max(
      0,
      args.basicRate * ACQUISITION_CONST.METRO_CORP_MULTIPLIER - ACQUISITION_CONST.METRO_CORP_DEDUCTION
    );
    return {
      metroCorpGratuitousRate: rate,
      exception: `${head}: 대도시 법인 무상취득 주택 → 종전 §13② 본문 — 표준세율 ${pct(args.basicRate)} × 3 − 중과기준세율×200% 4% = ${pct(rate)}`,
      warnings,
      legalBasis,
    };
  }
  if (args.isCorpMetro) {
    legalBasis.push(ACQUISITION.PRE_17473_METRO_CORP_HOUSING);
    const rate = args.basicRate + ACQUISITION_CONST.HEAVY_TAX_BASE_RATE * 2;
    return {
      metroCorpHousingRate: rate,
      exception: `${head}: 대도시 법인 주택 → 종전 §13② 괄호 — 표준세율 ${pct(args.basicRate)} + 중과기준세율×200% 4% = ${pct(rate)}`,
      warnings,
      legalBasis,
    };
  }
  return {
    exception: isOnerous
      ? `${head}: 법인 주택 → 종전 §11①8호 ${pct(args.basicRate)} (§13의2①1호 12% 미적용)`
      : `${head}: 법인 무상취득 주택 → §11①2호 ${pct(args.basicRate)} (§13의2② 미적용)`,
    warnings,
    legalBasis,
  };
}

/**
 * 종전 §13② 대도시 법인 세율이 더 높은 사치성 중과(§13⑦ · §16⑤)에 밀렸으면 배제 항목 문구에 그 사실을 붙인다 —
 * 「종전 §13② 괄호 … = 7%」만 남으면 적용 세율(13%·15%)과 어긋난다.
 */
export function withOutrankedPre17473Exception<T extends { exceptions?: string[] }>(
  decision: T,
  exception: string | undefined,
  corp: { isSurcharged: boolean; surchargeType: string; isSection15Proviso?: boolean },
  appliedRate: number,
): T {
  // 종전 §13② 세율이 `demoteOutrankedCorpSurcharge`로 내려간 경우(적용 세율이 아님) ·
  // 세율특례와 함께 해당해 §15① 단서 세율로 바뀐 경우
  const isPre17473Corp = corp.surchargeType.startsWith("pre17473_metro_corp");
  const outranked = !corp.isSurcharged && isPre17473Corp;
  const proviso = corp.isSurcharged && isPre17473Corp && corp.isSection15Proviso === true;
  if ((!outranked && !proviso) || !exception || !decision.exceptions?.includes(exception)) return decision;
  const pct = `${(appliedRate * 100).toFixed(4).replace(/\.?0+$/, "")}%`;
  const suffix = proviso
    ? `세율특례와 함께 해당하여 ${ACQUISITION.SPECIAL_RATE_WITH_METRO_CORP} 세율(본문 계산 세율의 300% = ${pct}) 적용`
    : `사치성 중과 세율(${pct})이 더 높아 그 세율 적용(${ACQUISITION.RATE_APPLICATION_HIGHEST})`;
  return {
    ...decision,
    exceptions: decision.exceptions.map((e) => (e === exception ? `${e} — ${suffix}` : e)),
  };
}

/** 종전 §13② 대도시 법인 세율(주택·무상)을 법인 중과 판정에 얹는다 — 해당 없으면 그대로 */
export function applyPre17473CorpRate(corp: CorpSurchargeResult, pre17473: ReturnType<typeof resolvePre17473Rate> | undefined): CorpSurchargeResult {
  let result = corp;
  if (pre17473?.metroCorpHousingRate !== undefined) {
    result = {
      ...result,
      isSurcharged: true,
      surchargeRate: pre17473.metroCorpHousingRate,
      surchargeType: "pre17473_metro_corp_housing",
      reason: pre17473.exception,
      legalBasis: [ACQUISITION.PRE_17473_METRO_CORP_HOUSING],
      isCorpMetroContext: true,
    };
  }
  if (pre17473?.metroCorpGratuitousRate !== undefined) {
    result = {
      ...result,
      isSurcharged: true,
      surchargeRate: pre17473.metroCorpGratuitousRate,
      surchargeType: "pre17473_metro_corp_gratuitous",
      reason: pre17473.exception,
      legalBasis: [ACQUISITION.METRO_CORP_SURCHARGE],
      isCorpMetroContext: true,
    };
  }
  return result;
}
