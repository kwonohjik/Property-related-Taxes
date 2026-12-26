/**
 * §167조의3①2호 목별 판정 canonical predicate — §155⑳·다주택 중과 공용 (Phase 2 C2·C3).
 *
 * checkRentalArticle: 정규화 입력(NormalizedRentalUnit) → 목별 요건 검사 →
 *   { passed, failCodes, requiredYears, stdPriceCap }.
 * §155⑳는 failCodes를 한국어 메시지로 매핑(eligibility.ts), 다주택은 passed만 사용(isLongTermRentalHousingExempt).
 *
 * C3: 다주택 checkRentalType_A~I(가~자 전 목)를 본 predicate로 흡수. 나·라·사목 게이트 추가.
 *   - 가·다목 등록상한(2018.4.2)은 §155⑳ derive(2020.7.11 경계)와 충돌 → 공용 predicate 미적용,
 *     다주택 isLongTermRentalHousingExempt-side 잔여 게이트로 유지.
 *   - 마목 아파트 = date-derived(§155⑳) OR isExcludedAfter20200711Apt(다주택) 결합.
 *   - 마·아목 918 = isExcluded918Rule && !hasContractDepositProof — 마목 1) 괄호 「조정대상지역의 공고가 있은 날 이전에
 *     … 취득하거나 … 매매계약을 체결하고 계약금을 지급한 사실이 증빙서류에 의해 확인되는 경우는 제외한다」·아목 4) 단서
 *     (공고일 이전 취득·계약금 지급 증명 → 조정대상지역 주택으로 보지 않음).
 *     마목 단서는 2018.10.23. 이후 양도분부터(대통령령 제29242호 부칙 제4조① — `isMa918ProvisoInForce`).
 *
 * 판정 상수는 rules.ts 단일 소스. 아파트 제한은 isApartmentRestrictedForArticle 공용.
 *
 * Q-1(2026-09-30 대통령령 제36737호, 2026.10.1. 시행): 가목2)·나목2)·라목8)·마목4) 아파트 양도기한
 * (§167조의3⑪, 바닥 2027.12.31) 게이트 추가. 사목 base 검사(skipAptDeadline)·§155㉓ 경로
 * (skipAptTransferDeadlineGate)는 각자의 양도기한이 대체하므로 이 게이트에서 빠진다.
 *
 * Q-1 후속: 바닥 초과인데 ⑪ 연장 사실(세 호 날짜·「연장 사유 없음」 확인)이 전무하면 "모름" — 기한을 바닥
 * (2027.12.31.)으로 보고 실패 코드를 넣으면서 `ArticleCheckResult.aptDeadlinePending`을 세운다(호출부가 확인 필요
 * 고지 · 사용자 결정 2026-10-04 「모름은 불리 적용」 — 종전 #1910은 실패 코드 없이 종전 기준 유지였다).
 * 입력은 2호 명부 행·양도 주택·§155⑳ 임대주택 카드.
 */

import {
  rentalStdPriceCap,
  rentalRequiredYears,
  RA_CUT,
  passesExistingBusinessRegGate,
  judgeAptTransferDeadline,
  saMokTransferDeadline,
  type AptDeadlinePendingReason,
  type AptTransferDeadlineExtension,
} from "./rules";
import { isOnOrBeforeDeadline } from "../civil-period";
import type { SharedRentalArticle } from "./types";
import { registeredDateOf } from "./registered-date";

/** 목별 요건 미충족 코드 (C3: 전 목·게이트 집합). */
export type ArticleFailCode =
  | "BOTH_REG_REQUIRED"
  | "REG_DATE_GATE"
  | "RENTAL_PERIOD_SHORT"
  | "STANDARD_PRICE_EXCEEDED"
  | "APARTMENT_RESTRICTED"
  | "SHORT_TERM_REGULATED"
  | "SHORT_TO_LONG_CHANGE"
  | "SIZE_REQUIRED"
  | "SIZE_EXCEEDED"
  | "MIN_UNITS_NOT_MET"
  | "NATIONAL_SIZE_REQUIRED"
  | "REGION_RESTRICTED"
  | "RENTAL_TERMINATION_RESTRICTED"
  | "SAMOK_BASE_REQUIRED"
  | "REQUIREMENTS_NOT_CONFIRMED"
  | "APT_TRANSFER_DEADLINE_EXCEEDED"
  /** §155⑳2호 「양도일 현재」 등록 — 세무서·지자체 등록일 중 하나라도 양도일 뒤(⑳ 경로 전용, eligibility.ts) */
  | "REGISTERED_AFTER_TRANSFER";

/** 사목 base 목 (§167조의3①2호 "가목 및 다목부터 마목까지") */
export type SaMokBaseArticle = "가" | "다" | "라" | "마";

/** 두 feature 어댑터가 채우는 정규화 입력 (필드명 차이 흡수). */
export type NormalizedRentalUnit = {
  /** 세무서 §168 사업자등록일 (나목 게이트 ≤2003.10.29·등록완비 판정) */
  businessRegistrationDate: Date | null;
  /** 지자체 민특법§5 임대사업자등록신청일 — 「등록 신청」 경계(2020.7.11.·8.18.) */
  rentalRegistrationDate: Date | null;
  /** 지자체 임대사업자 등록일 — 「등록을 한」 경계(V-3 · `registeredDateOf`). 미제공이면 신청일 */
  rentalRegisteredDate?: Date | null;
  /** 수도권 여부 (다주택 region==="capital" / §155⑳ region==="seoul-metro" 정규화) */
  isCapitalArea: boolean;
  isApartment: boolean;
  /** 도시형 생활주택인 아파트 — (m) 양도기한 게이트에서만 아파트로 보지 않는다(가목2) 괄호). 미제공 = 아님. */
  isUrbanLifeHousingApartment?: boolean;
  /** 임대개시일 기준시가 (원) */
  rentalStartOfficialPrice: number;
  /** 취득당시 기준시가 (원) — 나·라목 cap 측정시점 */
  acquisitionOfficialPrice: number;
  /** 실제 임대연수 (분수 허용 — §155⑳ rentalMonths/12) */
  rentalYears: number;
  landAreaM2?: number;
  totalFloorAreaM2?: number;
  hasMinimum2Units: boolean;
  /** 같은 시·군 5호+ (라목) */
  hasMinimum5UnitsInCity?: boolean;
  /** 국민주택규모 (나목) */
  isNationalSizeHousing?: boolean;
  /** 5%룰 (§155⑳는 requirementsConfirmed 묶음에서 매핑) */
  rentIncreaseUnder5Pct: boolean;
  /**
   * 5%를 넘게 올린 임대차계약의 체결·갱신일(여럿이면 가장 늦은 날) — `rentIncreaseUnder5Pct`가 false일 때만 본다.
   * 가·다·마·바목 5%는 2019-02-12 이후 체결·갱신 계약분부터다(`isRentCapContractSubject`).
   */
  rentIncreaseContractDate?: Date;
  /** 양도일 — 2019-02-12 전 양도분에는 가·다·마·바목 5% 문언이 없었다. 미제공이면 이 게이트를 보지 않는다. */
  transferDate?: Date;
  /** 918 조정취득 배제 (마·아목 — 양 feature 공용, C4서 §155⑳도 이 필드로 통일) */
  isExcluded918Rule?: boolean;
  /** 마·아목 918 carve-out — 조정대상지역 공고 전 취득 또는 매매계약 + 계약금 지급 증빙 */
  hasContractDepositProof?: boolean;
  /** 라목 최초 분양계약일 */
  firstSaleContractDate?: Date;
  /** 다·바목 분양전환 (의무기간 bypass) */
  isConvertedToSale?: boolean;
  /** 사목 자진말소일 */
  rentalCancellationDate?: Date;
  /** 사목 의무기간 1/2+ 충족 */
  hasHalfDutyPeriodMet?: boolean;
  /** 사목 base 목(가·다·라·마) — "해당 목의 다른 요건" 검증 대상 */
  saMokBaseArticle?: SaMokBaseArticle;
  /** 마·라목 2020.7.11 이후 등록 아파트 배제(다주택 자기선언 flag) */
  isExcludedAfter20200711Apt?: boolean;
  /** 마·바·라목 단기→장기 변경신고 배제 */
  isExcludedShortToLongChange?: boolean;
  /**
   * 가목2)·나목2)·라목8)·마목4) 양도기한(§167조의3⑪) 판정용 — 이 주택 자신의 양도일.
   * 다주택 중과는 양도 당사자 주택의 `transferDate`와 같은 값, §155⑳은 거주주택 양도일(ctx.transferDate)을
   * 쓴다. 미제공이면 이 게이트를 보지 않는다(날짜를 모르면 기한 위반으로 단정하지 않는다).
   */
  aptTransferDate?: Date;
  /** ⑪ 각 호 연장 사실(또는 「연장 사유 없음」 확인) — 전부 미제공(모름)이면 기한 = 바닥 + 확인 필요 고지. */
  aptDeadlineExtension?: AptTransferDeadlineExtension;
  /**
   * §155㉓(말소 후 5년 내 거주주택 양도 특례) 경로 전용 — 그 호의 가목2)·라목8)·마목4) 요건은
   * 적용하지 않는다(소령 §155㉓ 괄호, 대통령령 제36737호). 사목 경로는 opts.skipAptDeadline로
   * 별도 처리(사목 자체 양도기한이 적용되므로 이 플래그가 필요 없다).
   */
  skipAptTransferDeadlineGate?: boolean;
};

export type ArticleCheckResult = {
  passed: boolean;
  failCodes: ArticleFailCode[];
  requiredYears: number;
  stdPriceCap: number;
  /**
   * Q-1 후속 — 아파트·바닥(2027.12.31) 초과인데 ⑪ 연장 사실(세 호 전부)도 「연장 사유 없음」 확인도 없다(모름).
   * `failCodes`에 APT_TRANSFER_DEADLINE_EXCEEDED를 넣고(기한 = 바닥 · 불리 적용) 이 플래그로 호출부가
   * 확인 필요 고지(`aptDeadlineConfirmNotice("NO_FACT")`)를 낸다.
   */
  aptDeadlinePending: boolean;
  /**
   * ⑪3호 판정 보류 — 인가·지정일 · 이전고시일 · 단서(협의·수용재결·매도청구소송) 중 결론을 가른 미확인 사실
   * (`judgeAptTransferDeadline`의 NO_FACT 외 사유). 결론은 그 함수가 정한 대로 두고 호출부가 확인 필요 고지를 낸다.
   */
  aptDeadlineConfirmReasons: AptDeadlinePendingReason[];
};

/** 목별 게이트 메타 (판정 순서 제어). 숫자 상한(cap·기간)은 rules.ts 위임. */
type ArticleGate = {
  priceAt: "rentalStart" | "acquisition";
  fivePct: boolean;
  size?: boolean;
  min2?: boolean;
  min5City?: boolean;
  national?: boolean;
  apartmentBlanket?: boolean; // 아·자
  regDateMin?: number; // 아·자
  existingBusinessGate?: boolean; // 나 — 지자체 ≤ 기존사업자기준일 · 세무서 ≤ 2004.6.30.(의제 포함) — `passesExistingBusinessRegGate`
  saleWindow?: readonly [number, number]; // 라
  nonCapitalOnly?: boolean; // 라
  carveout918?: boolean; // 마·아
  shortToLong?: boolean; // 마·바·라
  cancellationOnly?: boolean; // 사 — period/price/size 등 skip
  aptDeadlineGate?: boolean; // 가·나·라·마·구법 (§167조의3⑪, 대통령령 제36737호 · 구법 = 가목 매입 — V-6 ⓑ)
};

const GATES: Record<SharedRentalArticle, ArticleGate> = {
  가: { priceAt: "rentalStart", fivePct: true, aptDeadlineGate: true },
  나: {
    priceAt: "acquisition",
    fivePct: false,
    existingBusinessGate: true,
    national: true,
    min2: true,
    aptDeadlineGate: true,
  },
  다: { priceAt: "rentalStart", fivePct: true, size: true, min2: true },
  라: {
    priceAt: "acquisition",
    fivePct: false,
    size: true,
    min5City: true,
    saleWindow: [RA_CUT.Y2008_06_11, RA_CUT.Y2009_06_30],
    nonCapitalOnly: true,
    shortToLong: true, // 라목 7) — 마목 3)과 같은 문언(SR1225-64)
    aptDeadlineGate: true,
  },
  마: { priceAt: "rentalStart", fivePct: true, carveout918: true, shortToLong: true, aptDeadlineGate: true },
  바: { priceAt: "rentalStart", fivePct: true, size: true, min2: true, shortToLong: true },
  사: { priceAt: "rentalStart", fivePct: false, cancellationOnly: true },
  아: { priceAt: "rentalStart", fivePct: true, regDateMin: RA_CUT.Y2025_06_04, apartmentBlanket: true, carveout918: true },
  자: { priceAt: "rentalStart", fivePct: true, regDateMin: RA_CUT.Y2025_06_04, apartmentBlanket: true, size: true, min2: true },
  구법: { priceAt: "rentalStart", fivePct: true, aptDeadlineGate: true },
};

/**
 * 대통령령 제29523호(2019.2.12.) 부칙 제6조 — 「제154조제1항제4호, 제155조제20항제2호 및 제167조의3제1항제2호
 * (제167조의10제1항제2호가 적용되는 경우를 포함한다)의 개정규정은 이 영 시행 이후 주택 임대차계약을 체결하거나
 * 기존 계약을 갱신하는 분부터 적용한다.」(MST 207800 부칙단위 실독 2026-09-29)
 *
 * 5% 문언(「임대보증금 또는 임대료의 연 증가율이 100분의 5를 초과하지 않는」)은 이 개정에서 **가·다·마·바목**에
 * 들어왔다(직전 시행본 MST 204914에는 없다). 아·자목(2025.6.4. 신설)의 5%는 그 개정의 부칙을 따르므로 대상이 아니다.
 * 사목은 base 목(가·다·마)의 5%를 그대로 본다.
 *
 * ⚠️ 이 날 이후 계약 중 **처음** 체결·갱신한 표준임대차계약은 비교 기준이다(서면-2021-법규재산-3399 ·
 *    서면-2020-부동산-3300 · 조심 2022서7263) — 그 계약의 증액은 사용자가 5% 선언에서 뺀다(화면 안내). 엔진은
 *    계약일만 본다.
 */
export const RENT_CAP_29523_ARTICLES: readonly SharedRentalArticle[] = ["가", "다", "마", "바"];

/** 그 체결·갱신일의 임대차계약에 가·다·마·바목 5% 요건이 걸리는가 (부칙<제29523호> 제6조) — 단일 술어. */
export function isRentCapContractSubject(contractDate: Date): boolean {
  return contractDate.getTime() >= RA_CUT.Y2019_02_12;
}

/**
 * 그 양도일에 마목 단서(1주택 이상 보유 중 새로 취득한 조정대상지역 장기일반민간임대주택 → 제외)가 있었는가.
 * 단서는 대통령령 제29242호(2018.10.23. 시행)가 신설했다(2018.7.17. 시행본에는 없음) — 부칙 제4조① 「이 영 시행
 * 이후 양도하는 분부터 적용」. 2018.9.13. 이전 취득·계약(부칙 제4조②)은 `isExcluded918Rule` 질문 자체가 거른다.
 */
export function isMa918ProvisoInForce(transferDate: Date): boolean {
  return transferDate.getTime() >= RA_CUT.Y2018_10_23;
}

/**
 * 5% 미충족 선언이 실제로 요건 위반인가. 가·다·마·바목에서만 두 경계를 본다:
 * - 양도일이 2019-02-12 전 — 5% 문언이 없던 시행본(부칙 제2조② 「이 영 시행 이후 양도하는 분부터」).
 * - 초과 증액 계약(가장 늦은 것)이 2019-02-12 전 — 부칙 제6조.
 */
function isRentCapBreached(article: SharedRentalArticle, u: NormalizedRentalUnit): boolean {
  if (u.rentIncreaseUnder5Pct) return false;
  if (!RENT_CAP_29523_ARTICLES.includes(article)) return true;
  if (u.transferDate && !isRentCapContractSubject(u.transferDate)) return false;
  if (u.rentIncreaseContractDate && !isRentCapContractSubject(u.rentIncreaseContractDate)) return false;
  return true;
}

/** 건설임대(다·바·자) — perUnitVerdict.sizeRequired 표시용(§155⑳ 도출 목 한정). */
export function isConstructionArticle(article: SharedRentalArticle): boolean {
  return article === "다" || article === "바" || article === "자";
}

/** 등록기준일 = max(세무서, 지자체). 하나라도 null/Invalid이면 null(사업자등록등 미완비). */
function deriveEffectiveRegDate(biz: Date | null, rent: Date | null): Date | null {
  const b = biz?.getTime?.();
  const r = rent?.getTime?.();
  if (b == null || r == null || Number.isNaN(b) || Number.isNaN(r)) return null;
  return new Date(Math.max(b, r));
}

/**
 * 지자체 임대사업자등록 **신청일** ts — 2020.7.11.(마목 2) 아파트)·2020.8.18.(마·바목 의무기간 8→10년) 컷오프의 기준.
 * 법문이 「임대사업자등록 신청」(소득세법 시행령 §155⑳ 본문·§167의3①2호 마목 2)·부칙<제31083호> 제5조)이라
 * 세무서 사업자등록일은 넣지 않는다. 등록 완비(두 등록 모두)가 아니면 0 — `deriveEffectiveRegDate`의 null과 같은 규칙.
 */
function regApplicationTs(effRegDate: Date | null, rent: Date | null): number {
  return effRegDate && rent ? rent.getTime() : 0;
}

/**
 * 등록 기준 세 값 — 등록 완비일(세무서·지자체 **등록일** 중 늦은 날)·신청일 ts·지자체 등록일 ts(V-3).
 * 등록일 ts는 바목 2025.2.28. 상한·아·자목 2025.6.4. 하한(부칙<제35349호> 제15조 「민간임대주택으로 등록한」)의 기준이다.
 * 등록 완비가 아니면 두 ts 모두 0.
 */
function regBasis(u: NormalizedRentalUnit): { effRegDate: Date | null; appTs: number; regTs: number } {
  const registered = registeredDateOf(u.rentalRegisteredDate, u.rentalRegistrationDate);
  const effRegDate = deriveEffectiveRegDate(u.businessRegistrationDate, registered);
  return {
    effRegDate,
    appTs: regApplicationTs(effRegDate, u.rentalRegistrationDate),
    regTs: effRegDate && registered ? registered.getTime() : 0,
  };
}

/**
 * 아파트 등록 제한 (§167조의3①2호 목별 — 다주택 checkRentalType_* 정합).
 * - 단기(아/자): 아파트 제외 — 다만 도시형 생활주택인 아파트는 아니다(SR1225-01 · 민간임대주택법 §2 6호의2 괄호
 *   「아파트(「주택법」 제2조제20호의 도시형 생활주택이 아닌 것을 말한다)는 제외한다」 — 아·자목은 이 호를 인용한다).
 * - 매입 장기(가/마): 지자체 등록 신청일 ≥ 2020.7.11 & 아파트 → 제한(마목 2) 「2020년 7월 11일 이후 … 임대사업자등록 신청」).
 *   마목 2)의 「종전의 … 제2조제5호에 따른 장기일반민간임대주택 중 아파트를 임대하는 민간매입임대주택」은 2021.3.16. 시행
 *   민간임대주택법 §2 5호 괄호(도시형 생활주택이 아닌 아파트)를 따르므로 그날 이후 신청한 도시형 아파트는 제한하지 않는다
 *   (SR1225-01 · 서면-2023-부동산-2061 · 사전-2022-법규재산-0514 — 중과 쪽 정면 해석은 없어 확인 필요 고지).
 * - 라목 6)(SR1225-64): 마목 2)와 같은 문언 — 같은 규칙.
 * - 마목 2)·라목 6)과 ⑳ 본문의 2020.7.10. 한정은 대통령령 제31083호(2020.10.7. 시행)가 만들었다 — 부칙 제2조로 그 전 양도에는
 *   적용하지 않는다(SR1225-21 · 양도일을 모르면 종전대로 본다).
 * - 건설 장기(다/바)·구법·나: 일반 아파트 허용(다주택 checkRentalType_C/F에 isApartment 검사 없음).
 *   ※ 마·라 단기→장기/2020.7.11 이후 등록 아파트 배제는 isExcludedAfter20200711Apt 별도 flag(checkRentalArticle에서 결합).
 */
export function isApartmentRestrictedForArticle(
  article: SharedRentalArticle,
  /** 지자체 임대사업자등록 신청일(두 등록 완비 시) — 세무서 사업자등록일과의 max가 아니다. */
  regApplicationDate: Date | null,
  isApartment: boolean,
  /** 도시형 생활주택인 아파트(SR1225-01). 미제공 = 아님. */
  isUrbanLifeHousingApartment = false,
  /** 양도일(SR1225-21). 미제공이면 2020.10.7. 게이트를 보지 않는다. */
  transferDate?: Date,
): boolean {
  if (!isApartment) return false;
  if (article === "아" || article === "자") return !isUrbanLifeHousingApartment;
  if (article === "가" || article === "마" || article === "라") {
    if (transferDate && transferDate.getTime() < RA_CUT.Y2020_10_07) return false;
    const appTs = regApplicationDate?.getTime() ?? 0;
    if (appTs < RA_CUT.Y2020_07_11) return false;
    return !isUrbanAptOutsideArticle2Ma(article, appTs, isUrbanLifeHousingApartment);
  }
  return false;
}

/** SR1225-01 — 마·라목: 2021.3.16. 이후 신청한 도시형 생활주택인 아파트는 마목 2)·라목 6)의 아파트가 아니다. */
function isUrbanAptOutsideArticle2Ma(article: SharedRentalArticle, appTs: number, urban: boolean): boolean {
  return urban && (article === "마" || article === "라") && appTs >= RA_CUT.Y2021_03_16;
}

/**
 * SR1225-02 — 사목 「등록 말소 이후 1년 이내 양도하는 주택」을 날짜로 본다(종전 자기 선언 칸 삭제): 말소일 ≤ 양도일 ≤ 말소일부터
 * 1년이 되는 날(`saMokTransferDeadline` · 민법 §161 `isOnOrBeforeDeadline`). 양도된 뒤 말소된 주택은 사목이 아니다
 * (서면-2021-법규재산-6894). 양도일을 모르면 불성립.
 */
function isSoldWithinSaMokDeadline(u: NormalizedRentalUnit): boolean {
  const t = u.transferDate ?? u.aptTransferDate;
  const c = u.rentalCancellationDate;
  if (!t || !c || Number.isNaN(t.getTime()) || Number.isNaN(c.getTime())) return false;
  if (c.getTime() > t.getTime()) return false;
  const deadline = saMokTransferDeadline(c);
  return deadline !== null && isOnOrBeforeDeadline(t, deadline);
}

/** 사목 base 목 (가·다·라·마) — "해당 목의 다른 요건" 검증 대상. */
const SA_MOK_BASE: readonly SharedRentalArticle[] = ["가", "다", "라", "마"];

/**
 * 목별 요건 게이트 (사목 제외 — 등록기준일 경계·기간·기준시가·규모·호수·국민주택·아파트·918·단→장·5%룰).
 * opts.skipPeriod: 사목의 base 목 검사에서 임대기간요건만 면제(법령 "임대기간요건 외에 해당 목의 다른 요건").
 */
function checkArticleGates(
  article: SharedRentalArticle,
  u: NormalizedRentalUnit,
  opts: { skipPeriod?: boolean; skipAptDeadline?: boolean } = {},
): { fails: ArticleFailCode[]; aptDeadlinePending: boolean; aptDeadlineConfirmReasons: AptDeadlinePendingReason[] } {
  const gate = GATES[article];
  const { appTs, regTs } = regBasis(u);
  const requiredYears = rentalRequiredYears(article, appTs);
  const stdPriceCap = rentalStdPriceCap(article, u.isCapitalArea, regTs);
  const fails: ArticleFailCode[] = [];

  // (b) 등록기준일 경계 게이트
  // 아·자 — 부칙<제35349호> 제15조② 「2025년 6월 4일 이후 민간임대주택으로 등록한」: 지자체 등록일(세무서 사업자등록일 아님 · V-3)
  if (gate.regDateMin != null && regTs < gate.regDateMin) fails.push("REG_DATE_GATE");
  if (gate.existingBusinessGate) {
    // 나 — 세무서·지자체 두 등록일을 함께 본다(S06-12: 세무서 단독 비교는 의제 방향 불통과·역방향 통과 오류)
    // 「기존사업자기준일 이전에 사업자등록등」 — 지자체는 등록일(V-3 · 서면-2021-법규재산-3280)
    const registered = registeredDateOf(u.rentalRegisteredDate, u.rentalRegistrationDate);
    if (!passesExistingBusinessRegGate(u.businessRegistrationDate?.getTime(), registered?.getTime())) fails.push("REG_DATE_GATE");
  }
  if (gate.saleWindow) {
    const scTs = u.firstSaleContractDate?.getTime();
    if (scTs == null || scTs < gate.saleWindow[0] || scTs > gate.saleWindow[1]) fails.push("REG_DATE_GATE"); // 라
  }

  // (c) 의무임대기간 (건설임대 분양전환 시 bypass · 사목 base 검사 시 면제)
  // 분양전환 대안은 다목·바목 법문에만 있다(라목 「5년 이상 임대한 것」·자목 「6년 이상 임대하는 것」에는 없다).
  const convertedToSale = (article === "다" || article === "바") && !!u.isConvertedToSale;
  if (!opts.skipPeriod && u.rentalYears < requiredYears && !convertedToSale) {
    fails.push("RENTAL_PERIOD_SHORT");
  }

  // (d) 기준시가 상한 (측정시점 분기)
  const price = gate.priceAt === "acquisition" ? u.acquisitionOfficialPrice : u.rentalStartOfficialPrice;
  if (price > stdPriceCap) fails.push("STANDARD_PRICE_EXCEEDED");

  // (e) 라목 — 비수도권만
  if (gate.nonCapitalOnly && u.isCapitalArea) fails.push("REGION_RESTRICTED");

  // (f) 규모 (건설·라)
  if (gate.size) {
    if (u.landAreaM2 == null || u.totalFloorAreaM2 == null) fails.push("SIZE_REQUIRED");
    else if (u.landAreaM2 > 298 || u.totalFloorAreaM2 > 149) fails.push("SIZE_EXCEEDED");
  }

  // (g) 호수
  if (gate.min2 && !u.hasMinimum2Units) fails.push("MIN_UNITS_NOT_MET");
  if (gate.min5City && !u.hasMinimum5UnitsInCity) fails.push("MIN_UNITS_NOT_MET");

  // (h) 국민주택규모 (나)
  if (gate.national && !u.isNationalSizeHousing) fails.push("NATIONAL_SIZE_REQUIRED");

  // (i) 아파트 — 아·자 blanket / 가·마·라 date / 마·라 flag 결합
  const transferTs = (u.transferDate ?? u.aptTransferDate)?.getTime();
  const beforeOct7 = transferTs != null && transferTs < RA_CUT.Y2020_10_07; // SR1225-21
  const urban = u.isUrbanLifeHousingApartment === true;
  const aptRestricted =
    isApartmentRestrictedForArticle(article, appTs ? new Date(appTs) : null, u.isApartment, urban, u.transferDate ?? u.aptTransferDate) ||
    (!!u.isExcludedAfter20200711Apt &&
      (article === "마" || article === "라") &&
      !beforeOct7 &&
      !isUrbanAptOutsideArticle2Ma(article, appTs, urban));
  if (aptRestricted) fails.push("APARTMENT_RESTRICTED");

  // (j) 918 조정취득 배제 — 마목 1)·아목 4): 공고 전 취득·계약금 지급 증빙이 없으면 배제.
  //     마목 단서는 2018.10.23. 이후 양도분부터(양도일 미제공이면 종전대로 본다).
  const ma918NotYet = article === "마" && !!u.transferDate && !isMa918ProvisoInForce(u.transferDate);
  if (gate.carveout918 && u.isExcluded918Rule && !u.hasContractDepositProof && !ma918NotYet) {
    fails.push("SHORT_TERM_REGULATED");
  }

  // (k) 단기→장기 변경 배제 (마목 3)·바목 단서·라목 7) — SR1225-64) — 2020.10.7. 이후 양도분부터(SR1225-21)
  if (gate.shortToLong && u.isExcludedShortToLongChange && !beforeOct7) fails.push("SHORT_TO_LONG_CHANGE");

  // (l) 5%룰·기타 요건 (나·라·사 제외) — 가·다·마·바는 부칙<제29523호> 제6조 적용 시기
  if (gate.fivePct && isRentCapBreached(article, u)) fails.push("REQUIREMENTS_NOT_CONFIRMED");

  // (m) 가목2)·나목2)·라목8)·마목4) 양도기한(§167조의3⑪, 대통령령 제36737호) — 아파트만.
  // 도시형 생활주택인 아파트는 이 게이트에서 아파트가 아니다(가목2) 괄호 「이하 이 목, 나목2)ㆍ라목8) 및 마목4)에서 같다」).
  // 사목 base 검사(skipAptDeadline)·§155㉓ 경로(skipAptTransferDeadlineGate)는 각각 사목 자체
  // 양도기한·㉓ 괄호의 명시 비적용으로 대체되므로 이 게이트를 보지 않는다.
  let aptDeadlinePending = false;
  let aptDeadlineConfirmReasons: AptDeadlinePendingReason[] = [];
  if (
    gate.aptDeadlineGate &&
    u.isApartment &&
    u.isUrbanLifeHousingApartment !== true &&
    !opts.skipAptDeadline &&
    !u.skipAptTransferDeadlineGate
  ) {
    const t = u.aptTransferDate?.getTime();
    if (t != null && !Number.isNaN(t)) {
      /**
       * Q-1 후속 — 바닥(2027.12.31)을 넘겼는데 ⑪ 연장 세 호(등록말소일·조정대상지역 신규지정 공고일·
       * 이전고시일)도 「연장 사유 없음」 확인도 없으면 기한을 바닥으로 보고 경과로 판정한다(사용자 결정
       * 2026-10-04 — 모르는 채 유리하게 적용하면 가산세 부담) + `aptDeadlinePending`으로 확인 필요 고지.
       * 사실이 있으면 정상 판정한다(기한 말일 민법 §161 연장 · 3호 인가 시점 · 단서 포함 —
       * `judgeAptTransferDeadline`). 3호 사실 중 결론을 가른 미확인분은 `aptDeadlineConfirmReasons`로 고지.
       */
      const verdict = judgeAptTransferDeadline(new Date(t), u.aptDeadlineExtension);
      if (!verdict.within) fails.push("APT_TRANSFER_DEADLINE_EXCEEDED");
      aptDeadlinePending = verdict.pending.includes("NO_FACT");
      aptDeadlineConfirmReasons = verdict.pending.filter((r) => r !== "NO_FACT");
    }
  }

  return { fails, aptDeadlinePending, aptDeadlineConfirmReasons };
}

/**
 * 목별 요건 검사. 미충족 사유를 모두 failCodes로 수집(§155⑳ 다중 사유 표시 보존).
 * 사목: 말소 게이트 + base 목(가·다·라·마) "해당 목의 다른 요건"(임대기간요건만 면제, §167조의3①2호 사목 단서).
 * 그 외: checkArticleGates.
 */
export function checkRentalArticle(
  article: SharedRentalArticle,
  u: NormalizedRentalUnit,
): ArticleCheckResult {
  const { effRegDate, appTs, regTs } = regBasis(u);
  const requiredYears = rentalRequiredYears(article, appTs);
  const stdPriceCap = rentalStdPriceCap(article, u.isCapitalArea, regTs);
  const fails: ArticleFailCode[] = [];

  // (a) 등록 완비
  if (effRegDate === null) fails.push("BOTH_REG_REQUIRED");

  if (GATES[article].cancellationOnly) {
    // 사목 — 말소 게이트 + base 목 다른 요건(임대기간요건 면제)
    const cancelTs = u.rentalCancellationDate?.getTime();
    if (cancelTs == null || cancelTs < RA_CUT.Y2020_08_18) fails.push("RENTAL_TERMINATION_RESTRICTED");
    if (!u.hasHalfDutyPeriodMet) fails.push("RENTAL_TERMINATION_RESTRICTED");
    if (!isSoldWithinSaMokDeadline(u)) fails.push("RENTAL_TERMINATION_RESTRICTED");
    const base = u.saMokBaseArticle;
    if (base == null || !SA_MOK_BASE.includes(base)) {
      fails.push("SAMOK_BASE_REQUIRED");
    } else {
      // 사목 base 검사는 skipAptDeadline로 이 게이트 자체를 보지 않으므로 aptDeadlinePending은 항상 false.
      fails.push(...checkArticleGates(base, u, { skipPeriod: true, skipAptDeadline: true }).fails);
    }
    return {
      passed: fails.length === 0,
      failCodes: fails,
      requiredYears,
      stdPriceCap,
      aptDeadlinePending: false,
      aptDeadlineConfirmReasons: [],
    };
  }

  const gated = checkArticleGates(article, u);
  fails.push(...gated.fails);
  return {
    passed: fails.length === 0,
    failCodes: fails,
    requiredYears,
    stdPriceCap,
    aptDeadlinePending: gated.aptDeadlinePending,
    aptDeadlineConfirmReasons: gated.aptDeadlineConfirmReasons,
  };
}
