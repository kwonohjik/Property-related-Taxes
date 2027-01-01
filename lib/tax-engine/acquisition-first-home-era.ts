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
 * | 2026.1.1.~2026.12.31. | + ①1호 라목 인구감소지역 (법률 제21309호) |
 * | 2027.1.1.~2028.12.31. | + ①1호 바목 40세 미만 · 라목 오피스텔 · 인구감소지역은 마목 (법률 제22178호) |
 * | 2029.1.1.~ | 현행 ① 「2028년 12월 31일까지」 경과 |
 *
 * 화면(`components/calc/acquisition/Step5.tsx` — PR-2)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 */
import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_FIRST_HOME, ACQUISITION_FIRST_HOME_CONST } from "./legal-codes";
import { applyRate } from "./tax-utils";

export type FirstHomeRegime =
  | "before_36_3"
  | "pre_19232"
  | "cap_200"
  | "small_300"
  | "small_300_depop"
  | "small_300_under40"
  | "sunset";

/** 취득일(YYYY-MM-DD) → §36의3 구간. 경계 당일은 새 체계(부칙 「이후」). */
export function resolveFirstHomeRegime(acquisitionDate: string): FirstHomeRegime {
  const d = acquisitionDate.slice(0, 10);
  if (d < ACQUISITION_CONST.FIRST_HOME_36_3_FROM) return "before_36_3";
  if (d < ACQUISITION_CONST.FIRST_HOME_19232_FROM) return "pre_19232";
  if (d < ACQUISITION_CONST.FIRST_HOME_SMALL_FROM) return "cap_200";
  if (d < ACQUISITION_CONST.FIRST_HOME_DEPOP_FROM) return "small_300";
  if (d < ACQUISITION_FIRST_HOME_CONST.FROM_22178) return "small_300_depop";
  if (d <= ACQUISITION_CONST.FIRST_HOME_UNTIL) return "small_300_under40";
  return "sunset";
}

/** ①1호 소형주택(300만원) 구간인가 — 2025.1.1. 이후 · 일몰 전 */
export function isFirstHomeSmallTierInForce(regime: FirstHomeRegime): boolean {
  return regime === "small_300" || isFirstHomeDepopTierInForce(regime);
}

/** ①1호 인구감소지역(2026년 라목 · 2027년 마목) 구간인가 — 2026.1.1. 이후 · 일몰 전 */
export function isFirstHomeDepopTierInForce(regime: FirstHomeRegime): boolean {
  return regime === "small_300_depop" || regime === "small_300_under40";
}

/** 인구감소지역 목 표기 — 취득일이 2027.1.1. 이후면 마목(40세 미만·오피스텔 신설로 목 이동) */
export function firstHomeDepopBasis(regime: FirstHomeRegime): string {
  return regime === "small_300_under40" ? ACQUISITION_FIRST_HOME.DEPOP_HOUSE_2027 : ACQUISITION.FIRST_HOME_DEPOP_HOUSE;
}

/** ① 「주택등」 — 주택, 또는 「주택법」 §2 4호 준주택 중 오피스텔로 표시한 건물(2027.1.1. 이후 · 취득일은 판정에서 본다) */
export function isFirstHomeTargetProperty(input: { propertyType: string; isOfficetelFirstHome?: boolean }): boolean {
  return input.propertyType === "housing" || (input.propertyType === "building" && input.isOfficetelFirstHome === true);
}

/** ⑧·⑫가 오피스텔 칸(면적·수도권)을 확인하는 조건 — 엔진이 오피스텔 감면을 판정하는 경우와 같다 */
export function isOfficetelCheckApplicable(p: { acquisitionCause: string; acquisitionDate: string }): boolean {
  return (
    FIRST_HOME_ONEROUS_CAUSES.includes(p.acquisitionCause) &&
    resolveFirstHomeRegime(p.acquisitionDate) === "small_300_under40"
  );
}

/**
 * 오피스텔 라목(300만원) 판정에 필요한 값이 빠졌는가 — 면적·수도권 미입력만 차단한다.
 * 60㎡·3억(6억) 초과는 2호 200만원이라 오류가 아니다.
 */
export function officetelInputIssue(p: {
  areaSqm?: number;
  acquisitionValue: number;
  isMetropolitanRegion?: boolean;
}): "area_missing" | "metro_missing" | undefined {
  const issue = smallHouseRequirementIssue(p);
  return issue === "area_missing" || issue === "metro_missing" ? issue : undefined;
}

export function officetelInputIssueMessage(issue: "area_missing" | "metro_missing"): string {
  return issue === "area_missing"
    ? `생애최초 오피스텔 감면은 전용면적이 필요합니다 — 60㎡ 이하 여부로 한도(300만원·200만원)가 갈립니다 (${ACQUISITION_FIRST_HOME.OFFICETEL})`
    : `취득당시가액 3억원 초과 6억원 이하 오피스텔은 수도권 소재 여부가 필요합니다 — 300만원 한도가 수도권 6억원·수도권 외 3억원입니다 (${ACQUISITION_FIRST_HOME.OFFICETEL})`;
}

/** ① 「유상거래(부담부증여는 제외한다)」 — 엔진이 생애최초 감면을 판정하는 취득원인 */
export const FIRST_HOME_ONEROUS_CAUSES: readonly string[] = ["purchase", "auction", "exchange"];

/**
 * ⑧·⑫가 소형주택(가~다목) 요건을 대조하는 조건 — 엔진이 그 요건을 실제로 보는 경우와 같다:
 * 유상거래 취득원인이고 취득일이 300만원 구간. 그 밖이면 엔진은 200만원 한도·감면 제외로 계산하고 고지한다.
 */
export function isSmallHouseCheckApplicable(p: { acquisitionCause: string; acquisitionDate: string }): boolean {
  return FIRST_HOME_ONEROUS_CAUSES.includes(p.acquisitionCause) && isFirstHomeSmallTierInForce(resolveFirstHomeRegime(p.acquisitionDate));
}

/**
 * §36의3①1호 가~다목 요건 위반 사유 — ⑧(`lib/calc/acquisition-tax-validate.ts`)·⑫(`lib/validators/acquisition-input.ts`)·
 * 엔진이 같이 쓴다(3중 패턴). 가목 「아파트는 제외」는 주택 종류 칸이 없어 판정하지 않는다(토글 설명 안내).
 * - 가액: ⑧·⑫는 신고가액, 엔진은 취득당시가액(과세표준) — 매매 경로에서 과세표준 ≥ 신고가액(계획서 V-1)
 * - 수도권 여부를 모르면 3억~6억 구간을 한쪽으로 읽지 않는다(⑫ 저가주택 규칙과 같은 원칙)
 */
export type SmallHouseIssue = "area_missing" | "area_over" | "metro_missing" | "price_over";

export function smallHouseRequirementIssue(p: {
  areaSqm?: number;
  acquisitionValue: number;
  isMetropolitanRegion?: boolean;
}): SmallHouseIssue | undefined {
  const C = ACQUISITION_CONST;
  if (p.areaSqm === undefined || !(p.areaSqm > 0)) return "area_missing";
  if (p.areaSqm > C.FIRST_HOME_SMALL_AREA_SQM) return "area_over";
  if (p.acquisitionValue > C.FIRST_HOME_SMALL_PRICE_LIMIT_METRO) return "price_over";
  if (p.acquisitionValue > C.FIRST_HOME_SMALL_PRICE_LIMIT) {
    if (p.isMetropolitanRegion === undefined) return "metro_missing";
    if (!p.isMetropolitanRegion) return "price_over";
  }
  return undefined;
}

/** 위반 사유 문구 — ⑧·⑫·엔진 고지 공용 */
export function smallHouseIssueMessage(issue: SmallHouseIssue, isMetropolitanRegion?: boolean, acquisitionDate?: string): string {
  const basis = ACQUISITION.FIRST_HOME_SMALL_REDUCTION;
  // 이 목이 아니면 소형주택 토글을 꺼야 풀린다 — 다른 목 토글을 이미 켠 상태에서도 같다
  const off = "「소형주택」 토글을 끄세요";
  const otherItemHint =
    acquisitionDate !== undefined && acquisitionDate.slice(0, 10) >= ACQUISITION_FIRST_HOME_CONST.FROM_22178
      ? ` 인구감소지역 주택이면 「인구감소지역 주택 (마목)」, 40세 미만이면 「40세 미만 (바목)」으로 300만원 한도를 적용합니다 (${ACQUISITION_FIRST_HOME.DEPOP_HOUSE_2027} · ${ACQUISITION_FIRST_HOME.UNDER40}).`
      : ` 2026.1.1. 이후 취득한 인구감소지역 주택이면 「인구감소지역 주택 (라목)」을 쓰세요 (${ACQUISITION.FIRST_HOME_DEPOP_HOUSE}).`;
  switch (issue) {
    case "area_missing":
      return `소형주택(가~다목)은 전용 60㎡ 이하가 요건입니다 — 「물건 상세」에 전용면적을 입력하세요 (${basis})`;
    case "area_over":
      return `전용면적 60㎡ 초과 — 소형주택(가~다목)이 아닙니다 (${basis}). ${off}.${otherItemHint}`;
    case "metro_missing":
      return `취득당시가액 3억원 초과 6억원 이하 — 소형주택(가~다목) 한도가 수도권 6억원·수도권 외 3억원이라 수도권 소재 여부가 필요합니다 (${basis})`;
    case "price_over":
      return isMetropolitanRegion
        ? `취득당시가액 6억원(수도권) 초과 — 소형주택(가~다목)이 아닙니다 (${basis}). ${off}.${otherItemHint}`
        : `취득당시가액 3억원(수도권 외) 초과 — 소형주택(가~다목)이 아닙니다 (${basis}). 수도권 주택이면 「중과 분기」의 「수도권 소재」를 켜고(한도 6억원), 아니면 ${off}.${otherItemHint}`;
  }
}

export interface FirstHomeEligibility {
  isEligible: boolean;
  /** 감면 한도 — 종전 구간은 한도가 없어 undefined (면제 또는 50%) */
  maxReductionAmount?: number;
  /** 300만원 한도 근거 — 가~다목 소형주택 / 인구감소지역 / 40세 미만 (여럿 충족이면 앞의 것) */
  smallTierBasis?: "small_house" | "officetel" | "depopulation_area" | "under_40";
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
  const current = `취득일부터 3년 이내 매각·증여(배우자 지분 제외)하거나 다른 용도(임대 포함)로 사용하면 감면세액을 추징합니다. 임대인 지위를 승계했고 그 임차인이 계속 거주하며 취득일 기준 남은 임대차기간이 1년 이내이면 그 임대차기간 만료일부터 3년입니다 (${ACQUISITION.FIRST_HOME_CLAWBACK}).`;
  if (d >= C.FIRST_HOME_DEPOP_FROM) return current;
  if (d < C.FIRST_HOME_CLAWBACK_18656_FROM) {
    return `취득일부터 3개월 이내 상시 거주를 시작하지 않거나 1가구 1주택이 되지 않은 경우, 상시 거주 3년 미만 상태에서 매각·증여하거나 다른 용도(임대 포함)로 사용한 경우 감면세액을 추징합니다 (2020.8.12. 시행 ${ACQUISITION.FIRST_HOME_CLAWBACK}).`;
  }
  return `취득일부터 3개월 이내 상시 거주를 시작하지 않거나 추가로 주택을 취득한 경우, 상시 거주 3년 미만 상태에서 매각·증여(배우자 지분 제외)하거나 다른 용도(임대 포함)로 사용한 경우 감면세액을 추징합니다 (${ACQUISITION.FIRST_HOME_CLAWBACK}). 2026.1.1. 이후 발생하는 사유는 현행 ④(3년 이내 매각·증여·다른 용도)로 판정합니다 (${ACQUISITION.FIRST_HOME_21309_CLAWBACK_TRANSITION}).`;
}

/**
 * 구간별 감면 대상 판정 — 12억(현행)·3억/4억+소득(종전) 요건과 고지.
 * 「§13의2의 세율을 적용하지 아니한다」(전 구간 공통)는 호출부(`acquisition-surcharge` 8단계)가 다주택 중과를 걷어 반영한다.
 */
export function judgeFirstHomeEligibility(args: {
  regime: FirstHomeRegime;
  /** §20 취득일 — 추징 고지(④ 연혁) 선택 */
  acquisitionDate: string;
  acquisitionValue: number;
  isMetropolitanRegion?: boolean;
  /** 종전 ① 부부 합산소득 7천만원 이하 — 미입력 = 미충족(확인 필요) */
  incomeWithin70M?: boolean;
  /** 「주택법」 §2 4호 오피스텔 취득 — 라목은 면적·가액으로 자동 판정(소형주택 토글은 보지 않는다) */
  isOfficetel?: boolean;
  /** ①1호 가~다목 소형주택 토글 — 면적·가액을 `smallHouseRequirementIssue`로 대조 */
  isSmallHouseFirstHome?: boolean;
  /** ①1호 인구감소지역 주택(2026년 라목 · 2027년 마목) 토글 — 2026.1.1. 이후 취득만 */
  isDepopulationAreaFirstHome?: boolean;
  /** ①1호 바목 — 취득일 현재 40세 미만 토글 — 2027.1.1. 이후 취득만 */
  isUnder40FirstHome?: boolean;
  /** 전용면적 (㎡) — 가~다목 60㎡ 요건 */
  areaSqm?: number;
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
  if (args.isOfficetel && regime !== "small_300_under40") {
    return {
      isEligible: false,
      warnings: [
        `생애최초 감면 미적용 — 오피스텔은 2027.1.1. 이후 취득분부터 감면 대상입니다 (${ACQUISITION.FIRST_HOME_REDUCTION}① · ${ACQUISITION_FIRST_HOME.APPLICATION_22178}).`,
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
          `생애최초 감면 불가 — 2022.6.20. 이전 취득은 취득 당시의 가액 ${limit.toLocaleString("ko-KR")}원(${args.isMetropolitanRegion ? "수도권" : "수도권 외"}) 이하만 감면합니다(종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①). 취득가액 ${acquisitionValue.toLocaleString("ko-KR")}원.`,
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
        `생애최초 감면 불가 — 취득가액(${acquisitionValue.toLocaleString("ko-KR")}원)이 한도(${C.FIRST_HOME_PRICE_LIMIT.toLocaleString("ko-KR")}원) 초과`,
      ],
    };
  }
  const smallInForce = isFirstHomeSmallTierInForce(regime);
  const warnings: string[] = [];
  const isSmallHouseClaim = args.isSmallHouseFirstHome === true && !args.isOfficetel;
  if (isSmallHouseClaim && !smallInForce) {
    warnings.push(
      `소형주택 300만원 한도는 2025.1.1. 이후 취득분부터입니다 (${ACQUISITION.FIRST_HOME_20632_APPLICATION}) — 200만원 한도로 계산했습니다.`,
    );
  }
  // ①1호 — 인구감소지역 주택 (2026.1.1. 이후 취득)
  const depopInForce = isFirstHomeDepopTierInForce(regime);
  const depopMet = args.isDepopulationAreaFirstHome === true && depopInForce;
  const depopItem = regime === "small_300_under40" ? "마목" : "라목";
  // ①1호 바목 — 40세 미만 (2027.1.1. 이후 취득)
  const under40InForce = regime === "small_300_under40";
  const under40Met = args.isUnder40FirstHome === true && under40InForce;
  // ①1호 가~다목 — 면적·가액 대조(모순이면 200만원 + 고지 · 다른 목을 충족하면 그 목 300만원)
  let smallHouseMet = false;
  if (isSmallHouseClaim && smallInForce) {
    const issue = smallHouseRequirementIssue(args);
    if (issue) {
      warnings.push(
        `소형주택(가~다목) 요건 불충족 — ${smallHouseIssueMessage(issue, args.isMetropolitanRegion, args.acquisitionDate)} — ${
          depopMet
            ? `인구감소지역 주택(${depopItem})으로 300만원 한도를 적용했습니다.`
            : under40Met
              ? "40세 미만(바목)으로 300만원 한도를 적용했습니다."
              : "200만원 한도로 계산했습니다."
        }`,
      );
    } else {
      smallHouseMet = true;
    }
  }
  // ①1호 라목 — 오피스텔: 전용 60㎡·3억(수도권 6억) 이하
  const officetelMet = args.isOfficetel === true && smallHouseRequirementIssue(args) === undefined;
  if (args.isOfficetel) {
    const missing = officetelInputIssue(args);
    if (missing) warnings.push(`${officetelInputIssueMessage(missing)} — 라목은 판정하지 않았습니다.`);
    warnings.push(
      `오피스텔은 본인이 거주할 목적으로 취득해야 감면합니다. 「주택법」의 주택이 아니라 농어촌특별세 서민주택 비과세 대상이 아니므로 감면세액의 20%를 감면분 농어촌특별세로 과세했습니다(조세심판원 조심 2021지2081).`,
    );
  }
  if (args.isDepopulationAreaFirstHome && !depopInForce) {
    warnings.push(
      `인구감소지역 주택(${ACQUISITION.FIRST_HOME_DEPOP_HOUSE})은 2026.1.1. 이후 취득분부터입니다 (${ACQUISITION.FIRST_HOME_21309_APPLICATION}) — 200만원 한도로 계산했습니다.`,
    );
  }
  if (args.isUnder40FirstHome && !under40InForce) {
    warnings.push(
      `40세 미만인 사람의 300만원 한도(${ACQUISITION_FIRST_HOME.UNDER40})는 2027.1.1. 이후 취득분부터입니다 (${ACQUISITION_FIRST_HOME.APPLICATION_22178}) — ${
        smallHouseMet || depopMet ? "이 근거는 적용하지 않았습니다." : "200만원 한도로 계산했습니다."
      }`,
    );
  }
  if (under40Met) {
    warnings.push(
      `40세 미만 300만원 한도(${ACQUISITION_FIRST_HOME.UNDER40}) — 취득일 현재 나이로 판정했습니다. 행정안전부 「생애최초 주택 구입에 대한 취득세 감면 운영기준」(고시 제2026-3호)은 2027년 개정 전이라 나이 판정 기준을 정하고 있지 않습니다(확인 필요).`,
    );
  }
  if (depopInForce) {
    warnings.push(
      `2026.1.1. 이후 취득은 본인이 대한민국 국민이고 본인이 거주할 목적으로 취득해야 감면합니다 (${ACQUISITION.FIRST_HOME_REDUCTION}① · ${ACQUISITION.FIRST_HOME_21309_APPLICATION}①) — 이 계산은 두 요건을 갖춘 것으로 보고 감면했습니다.`,
    );
  }
  warnings.push(`생애최초 ${args.isOfficetel ? "오피스텔" : "주택"} 취득 감면 적용. ${clawbackNotice(args.acquisitionDate)}`);
  return {
    isEligible: true,
    maxReductionAmount: smallHouseMet || officetelMet || depopMet || under40Met ? C.FIRST_HOME_MAX_REDUCTION_SMALL : C.FIRST_HOME_MAX_REDUCTION,
    smallTierBasis: smallHouseMet ? "small_house" : officetelMet ? "officetel" : depopMet ? "depopulation_area" : under40Met ? "under_40" : undefined,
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
        formula: `취득 당시의 가액 1억5천만원 이하 — 취득세 본세 전액 면제 = ${acquisitionTax.toLocaleString("ko-KR")} (종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①1호)`,
      };
    }
    const amount = applyRate(acquisitionTax, C.FIRST_HOME_PRE_19232_REDUCTION_RATE);
    return {
      amount,
      reductionRate: C.FIRST_HOME_PRE_19232_REDUCTION_RATE,
      formula: `취득세 본세 ${acquisitionTax.toLocaleString("ko-KR")} × 50% = ${amount.toLocaleString("ko-KR")} (종전 ${ACQUISITION.FIRST_HOME_REDUCTION}①2호)`,
    };
  }
  const cap = args.maxReductionAmount ?? C.FIRST_HOME_MAX_REDUCTION;
  if (acquisitionTax <= cap) {
    return {
      amount: acquisitionTax,
      reductionRate: 1,
      formula: `산출세액 ${acquisitionTax.toLocaleString("ko-KR")} ≤ ${cap.toLocaleString("ko-KR")}원 — 취득세 전액 감면(면제) = ${acquisitionTax.toLocaleString("ko-KR")}`,
    };
  }
  return {
    amount: cap,
    formula: `산출세액 ${acquisitionTax.toLocaleString("ko-KR")} > ${cap.toLocaleString("ko-KR")}원 — ${cap.toLocaleString("ko-KR")}원 공제 감면 = ${cap.toLocaleString("ko-KR")}`,
  };
}
