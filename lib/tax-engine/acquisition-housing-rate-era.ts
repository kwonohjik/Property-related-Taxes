/**
 * §11①8호 주택 유상거래 세율 연혁 (계획: docs/00-pm/acquisition-pre-17473-era.plan.md PR-3 · Q-1 (나))
 *
 * | 취득일 | 6억 초과 9억 이하 | 근거 |
 * |---|---|---|
 * | ~2013.8.27. | 계산하지 않음(고지만) | 법률 제12118호 부칙 제2조① 「2013년 8월 28일 이후 최초로 취득하는 분부터」 |
 * | 2013.8.28.~2019.12.31. | 2% | 종전 §11①8호(법률 제16855호 부칙 제3조 — 산식은 2020.1.1. 이후 납세의무 성립분부터) |
 * | 2020.1.1.~ | 산식(나목) | 현행 |
 *
 * 법률 제16855호 부칙 제14조: 2019.12.31. 이전 매매계약(취득당시가액 7.5억 초과 9억 이하) + 2020.1.1.부터
 * 3개월(공동주택 분양계약 3년) 내 취득 → 종전 §11①8호(2%). 만료일은 ACQUISITION_CONST 주석(민법 §157 단서·§160).
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";

/** `pre_16855` 2020.1.1. 전 취득 · `addenda_14` 법률 제16855호 부칙 제14조 */
export type HousingRateEra = "pre_16855" | "addenda_14";

const ONEROUS = ["purchase", "exchange", "auction", "in_kind_investment"];

/** 6억 초과 9억 이하 — 종전 2% 구간(종전 문언 「6억원 초과 9억원 이하」) */
export function isPre16855MidBracket(rateBasisValue: number): boolean {
  return rateBasisValue > ACQUISITION_CONST.HOUSING_BRACKET_LOW && rateBasisValue <= ACQUISITION_CONST.HOUSING_BRACKET_HIGH;
}

/** 취득일이 종전 3단 체계(2013.8.28.~2019.12.31.) 안인지 */
export function isPre16855HousingRateDate(acquisitionDate: string): boolean {
  return (
    acquisitionDate >= ACQUISITION_CONST.HOUSING_RATE_12118_FROM &&
    acquisitionDate < ACQUISITION_CONST.HOUSING_RATE_16855_FROM
  );
}

/** §11①8호 후단(지분 취득 주택 전체가액 기준)이 그 취득일에 시행 중인지 — 법률 제13427호 부칙 제2조 */
export function isHousingShareBasisInForce(acquisitionDate: string | undefined): boolean {
  return acquisitionDate === undefined || acquisitionDate >= ACQUISITION_CONST.HOUSING_SHARE_BASIS_FROM;
}

export interface HousingRateEraInput {
  propertyType: string;
  acquisitionCause: string;
  /** §20 취득일 */
  acquisitionDate: string;
  /** 세율 판정 가액(지분이면 전체가액) */
  rateBasisValue: number;
  /** 매매계약일(공동주택 분양계약일 포함) — 주택 매매만 */
  saleContractDate?: string;
  /** 그 계약이 공동주택 분양계약인지 — 부칙 제14조 기한 3년 */
  isApartmentPresaleContract?: boolean;
}

export interface HousingRateEraResult {
  era?: HousingRateEra;
  warnings: string[];
  legalBasis: string[];
}

export function resolveHousingRateEra(input: HousingRateEraInput): HousingRateEraResult {
  const warnings: string[] = [];
  const legalBasis: string[] = [];
  // 부담부증여는 유상분(채무 승계액)이 §11①8호 유상거래다 — 날짜 연혁은 같고 부칙 제14조(매매계약)는 해당 없다.
  if (
    input.propertyType !== "housing" ||
    !(ONEROUS.includes(input.acquisitionCause) || input.acquisitionCause === "burdened_gift")
  ) {
    return { warnings, legalBasis };
  }
  const d = input.acquisitionDate;
  const mid = isPre16855MidBracket(input.rateBasisValue);

  if (d < ACQUISITION_CONST.HOUSING_RATE_12118_FROM) {
    warnings.push(
      `취득일(${d})이 2013.8.28. 전입니다 — 주택 유상거래 1~3% 세율 체계는 ${ACQUISITION.HOUSING_RATE_12118_APPLICATION}에 따라 2013.8.28. 이후 취득분부터라 그 전 세율은 반영하지 않았습니다 — 확인이 필요합니다.`
    );
    return { warnings, legalBasis };
  }

  if (d < ACQUISITION_CONST.HOUSING_RATE_16855_FROM) {
    if (mid) {
      legalBasis.push(ACQUISITION.HOUSING_RATE_16855_APPLICATION);
      warnings.push(
        `취득일(${d})이 2020.1.1. 전입니다 — 6억원 초과 9억원 이하 주택 세율 산식(§11①8호 나목)은 ${ACQUISITION.HOUSING_RATE_16855_APPLICATION}에 따라 2020.1.1. 이후 취득분부터라 종전 §11①8호 2%를 적용했습니다.`
      );
    }
    return { era: "pre_16855", warnings, legalBasis };
  }

  // 부칙 제14조 — 2019.12.31. 이전 매매계약 · 7.5억 초과 9억 이하 · 3개월(분양 3년) 내 취득
  const c = input.saleContractDate;
  const inRange =
    input.rateBasisValue > ACQUISITION_CONST.HOUSING_RATE_16855_TRANSITION_LOW &&
    input.rateBasisValue <= ACQUISITION_CONST.HOUSING_BRACKET_HIGH;
  if (input.acquisitionCause !== "purchase" || !c || c >= ACQUISITION_CONST.HOUSING_RATE_16855_FROM || !inRange) {
    return { warnings, legalBasis };
  }
  const until = input.isApartmentPresaleContract
    ? ACQUISITION_CONST.HOUSING_RATE_16855_TRANSITION_PRESALE_UNTIL
    : ACQUISITION_CONST.HOUSING_RATE_16855_TRANSITION_SALE_UNTIL;
  const basis = ACQUISITION.HOUSING_RATE_16855_TRANSITION;
  if (d <= until) {
    legalBasis.push(basis);
    warnings.push(
      `매매계약일(${c})이 2020.1.1. 전이고 ${until}까지 취득한 7.5억원 초과 9억원 이하 주택 — ${basis}에 따라 종전 §11①8호 2%를 적용했습니다.`
    );
    return { era: "addenda_14", warnings, legalBasis };
  }
  if (!input.isApartmentPresaleContract && d <= ACQUISITION_CONST.HOUSING_RATE_16855_TRANSITION_PRESALE_UNTIL) {
    warnings.push(
      `매매계약일(${c})이 2020.1.1. 전이지만 취득일이 2020.3.31. 뒤라 ${basis}(매매계약 3개월)를 적용하지 않았습니다 — 그 계약이 공동주택 분양계약이면 2022.12.31.까지 취득분에 종전 2%가 적용되니 「공동주택 분양계약」을 켜고 확인하세요.`
    );
  }
  return { warnings, legalBasis };
}
