/**
 * 취득세 법인·공장 중과 모듈 — 지방세법 §13①②
 *
 * [P2-2] 법인 본점·주사무소 신증축, 대도시 법인 5년 이내, 과밀억제권역 공장 신설·증설 중과
 *
 * 중과 구조:
 *   §13① 본점·주사무소 신증축: 표준세율 + 4%p
 *   §13② 대도시 법인 5년 이내: 표준세율 × 3 - 4%p
 *   §13① + §13② 중복 (본점 + 대도시 법인, 공장 §13① + §13②2호) = §13⑥: 표준세율 × 3
 *   공장 중과는 §13①·§13②2호 모두 법인 한정이 없다(개인 포함). 중과제외업종(§13② 단서)이면 §13①만 남는다.
 *   §13⑦ 사치성(§13⑤) + 대도시 법인(§13②) 중복: (주택 외) 표준세율 × 3 + 4%p (luxury.ts에서 처리)
 *
 * [v4 D8] §13②단서 vs §13의2① 1호 단서 구분:
 *   §13② 단서: 사회기반시설·은행업·해외건설·주택건설·전기통신·첨단기술·유통·운송·국가출자20%+ 9종
 *   §13의2① 1호 단서: 시행령 §28의2 8호 나목 5종만 (주택건설사업자 등)
 */

import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_NON_REALTY } from "./legal-codes";
import { isFactorySurchargeObject, isRealtyProperty, ratePercentText } from "./acquisition-non-realty-rate";
import { isLuxuryCorpProvisoHousing } from "./acquisition-surcharge/luxury";

// ============================================================
// 중과제외업종 열거 (§13②단서 — 9종)
// ============================================================

/**
 * 대도시 법인 중과 제외 업종 (지방세법 §13②단서)
 *
 * 아래 9종은 §13②(대도시 법인 5년 이내 중과)에서 제외.
 * 단, §13의2(다주택·법인 주택 중과) 단서와 혼동 금지.
 */
export type ExcludedBusinessType =
  | "infrastructure"      // 사회기반시설 사업자
  | "bank"                // 은행업
  | "overseas_construction" // 해외건설업
  | "housing_construction"  // 주택건설사업 (주택법 §4)
  | "telecom"             // 전기통신업
  | "high_tech"           // 첨단기술산업
  | "distribution"        // 유통산업
  | "transport"           // 운송사업
  | "gov_funded";         // 국가·지방자치단체 출자 20% 이상 법인

// ============================================================
// 공장 구성요소
// ============================================================

/** 공장 신설·증설로 취득하는 것 — 결과의 유형 표시에만 쓴다(세율은 물건·취득원인의 표준세율에서 나온다) */
export type FactoryComponent = "land" | "building" | "combined";

// ============================================================
// 법인 중과 입력 타입
// ============================================================

export interface CorpSurchargeInput {
  /** 기본세율 (물건·취득원인별) */
  basicRate: number;
  /** 취득자 유형 */
  acquiredBy: string;
  /** 과밀억제권역 소재 여부 (수도권정비계획법 §6①1호) */
  isMetropolitanCongestion?: boolean;
  /** 본점·주사무소 신증축 용도 여부 (§13①) */
  isHeadquarterNewBuild?: boolean;
  /** 공장 신설·증설 여부 (§13①·§13②2호) — 과밀억제권역(`isMetropolitanCongestion`)일 때만 중과 */
  isNonUrbanFactory?: boolean;
  /** 공장 구성요소 (유형 표시) */
  factoryComponent?: FactoryComponent;
  /** 법인 설립·대도시 전입 후 5년 이내 여부 (§13② 기산점) */
  isWithin5YearsOfEstablishment?: boolean;
  /** 중과제외업종 해당 여부 (§13②단서) */
  excludedBusinessType?: ExcludedBusinessType;
  /** 휴면법인 인수 여부 (과점주주 도달 시점 = 설립 시점으로 기산) */
  isDormantCorpAcquisition?: boolean;
  /** 물건 유형 (주택 여부 판단) */
  propertyType: string;
  /**
   * 취득 원인 — §13② 괄호는 §11①8호 주택(유상거래 주택)만 §13의2①1호로 보낸다. 증여·원시취득 주택은
   * §13② 본문(표준세율 × 300% − 중과기준세율 × 200%)이다.
   */
  acquisitionCause?: string;
}

// ============================================================
// 법인 중과 결과 타입
// ============================================================

export interface CorpSurchargeResult {
  /** 중과 적용 여부 */
  isSurcharged: boolean;
  /** 적용 세율 */
  surchargeRate?: number;
  /**
   * 중과 유형 식별자
   * - headquarters_new_build: §13① 본점·주사무소 신증축
   * - metro_corp_5yr: §13② 대도시 법인 5년 이내
   * - headquarters_metro_combined: §13①+§13② 중복 (표준세율 × 3)
   * - factory_metro_combined: 공장 §13① + §13②2호 → §13⑥ 표준세율 × 3
   * - factory_land: §13① 단독 — 중과제외업종의 공장 토지(표준세율 + 4%p)
   * - factory_building: §13① 단독 — 중과제외업종의 공장 건축물(표준세율 + 4%p)
   * - factory_movable: §13① 공장용 차량·기계장비(시행규칙 §7②1호 나목) — §12 세율 + 4%p
   * - excluded: 중과제외업종 해당
   * - not_applicable: 해당 없음
   * - pre17473_metro_corp_housing: 법률 제17473호 부칙 제6조 → 종전 §13② 괄호(대도시 법인 주택 =
   *   표준세율 + 중과기준세율×200%). 이 모듈이 아니라 `acquisition-tax.ts`가 부칙 적용 시 덮어쓴다.
   */
  surchargeType:
    | "pre17473_metro_corp_housing"
    // 2020.8.12. 전 대도시 법인 무상취득 주택 — 종전 §13② 본문(표준세율×300% − 중과기준세율×200%)
    | "pre17473_metro_corp_gratuitous"
    | "headquarters_new_build"
    | "metro_corp_5yr"
    | "headquarters_metro_combined"
    | "factory_metro_combined"
    | "factory_land"
    | "factory_building"
    | "factory_movable"
    | "excluded"
    | "not_applicable";
  /** 중과 추가 세율 (addRate) — surchargeRate = basicRate + addRate (또는 multiplier 적용) */
  addRate?: number;
  /** 안내 메시지 */
  reason: string;
  /** 법적 근거 */
  legalBasis: string[];
  /** 경고·안내 */
  warnings: string[];
  /**
   * §15 세율특례 적용 배제 여부
   * §13① 본점·공장 중과 대상이면 §15 특례 배제
   */
  excludesSpecialRate: boolean;
  /**
   * §13② 대도시 법인 중과 컨텍스트 여부
   * §15와 §13② 동시 적용 시 특례 산식 변경에 사용
   */
  isCorpMetroContext: boolean;
  /** §15① 단서 세율(특례 + §13② → 본문 계산 세율 × 300%)로 정해진 경우 — 계산 과정 표시용 */
  isSection15Proviso?: boolean;
  /** §13⑥에서 §13②를 뺄 때의 §13① 단독 결과 — 공유물분할 운영 예규 처리에 쓴다 */
  section13_1Only?: CorpSurchargeResult;
}

/**
 * 법인·공장 중과 유형 한국어 라벨 — 내부 id(surchargeType)를 화면·계산 과정 산식에 그대로 내보내지 않는다.
 * 결과 카드(view-18)와 계산 과정 본세 산식(acquisition-tax-steps)이 같은 표를 쓴다 (RO2612 S4).
 */
export const CORP_SURCHARGE_TYPE_LABELS = {
  pre17473_metro_corp_housing: "대도시 법인 주택 취득 (2020.8.12. 전 종전 규정)",
  pre17473_metro_corp_gratuitous: "대도시 법인 주택 무상취득 (2020.8.12. 전 종전 규정)",
  headquarters_new_build: "과밀억제권역 본점·주사무소 신축·증축",
  metro_corp_5yr: "대도시 법인 설립·전입 5년 이내 취득",
  headquarters_metro_combined: "본점·주사무소 신축·증축 + 대도시 법인 동시 중과",
  factory_metro_combined: "공장 신설·증설 중과 (§13①·② 동시)",
  factory_land: "공장 신설·증설 — 토지",
  factory_building: "공장 신설·증설 — 건축물",
  factory_movable: "공장 신설·증설 — 공장용 차량·기계장비",
  excluded: "중과 제외 업종",
  not_applicable: "해당 없음",
} satisfies Record<CorpSurchargeResult["surchargeType"], string>;

// ============================================================
// 메인 함수: assessCorpSurcharge
// ============================================================

/**
 * 법인 취득세 중과 판정 (§13①②)
 *
 * 순수 함수 — DB 직접 호출 없음.
 *
 * 판단 순서:
 * 1. 과밀억제권역 공장 신설·증설 (개인·법인) — `factorySurcharge`
 *    - 건축물·토지: §13⑥ 표준세율 × 3 · 중과제외업종이면 §13① 표준세율 + 4%p
 *    - 공장용 차량·기계장비: §13① 표준세율 + 4%p
 * 2. 법인 취득자가 아닌 경우 → 해당 없음
 * 3. 부동산 외 물건 → 해당 없음
 * 4. 본점·주사무소 신증축 + 대도시 동시 (§13① + §13②)
 *    - 표준세율 × 3 (가중 중과)
 * 5. 본점·주사무소 신증축 단독 (§13①)
 *    - 표준세율 + 4%p
 * 6. 대도시 법인 5년 이내 (§13②)
 *    - 표준세율 × 3 - 4%p
 *    - 휴면법인: 과점주주 도달 시점을 설립 시점으로 기산
 */
/**
 * 다른 중과(§13의2②·§13⑤⑦ 등)가 더 높아 최종 세율이면(§16⑤) 법인 중과는 적용된 세율이 아니다 — 사유·
 * 지방교육세 유형·법인 카드·계산 과정이 적용된 세율을 따르도록 `isSurcharged`를 내린다.
 */
export function demoteOutrankedCorpSurcharge(r: CorpSurchargeResult, otherRate: number): CorpSurchargeResult {
  return r.isSurcharged && r.surchargeRate !== undefined && r.surchargeRate < otherRate ? { ...r, isSurcharged: false } : r;
}

export function assessCorpSurcharge(input: CorpSurchargeInput): CorpSurchargeResult {
  const warnings: string[] = [];

  // 1. 공장 신설·증설 — §13①·§13②2호는 법인 한정이 없고 대상 지역은 과밀억제권역이다
  if (input.isNonUrbanFactory && input.isMetropolitanCongestion && isFactorySurchargeObject(input.propertyType)) {
    return factorySurcharge(input);
  }

  // 2. 법인 취득자 확인
  if (input.acquiredBy !== "corporation") {
    return noSurcharge("개인 취득 — 본점(§13①)·대도시 법인(§13②) 중과 미적용", false, false);
  }

  // 중과제외업종 → §13② 배제 (§13① 본점은 업종 제외 없음)
  const hasExcludedBusiness = !!input.excludedBusinessType;

  // 3. 부동산 외 물건(§12) — 본점 중과는 「건축물…과 그 부속토지」, §13②는 「부동산」이 대상이라 적용하지 않는다.
  if (!isRealtyProperty(input.propertyType)) {
    const chosen = input.isMetropolitanCongestion && (input.isHeadquarterNewBuild || input.isWithin5YearsOfEstablishment || input.isNonUrbanFactory);
    const r = noSurcharge("부동산 외 물건 — 본점·대도시 법인 중과(§13①②) 대상 아님", false, false);
    return !chosen ? r : {
      ...r,
      warnings: [`본점·주사무소 중과(${ACQUISITION.HEADQUARTERS_SURCHARGE})와 대도시 법인 중과(${ACQUISITION.METRO_CORP_SURCHARGE})는 건축물·토지만, 공장 신설·증설 중과는 여기에 공장용 차량·기계장비까지만 대상이라(${ACQUISITION_NON_REALTY.FACTORY_OBJECT_SCOPE}) 이 물건에는 적용하지 않았습니다.`],
    };
  }

  // 4. 본점·주사무소 신증축 확인 (§13①)
  // 과밀억제권역 소재 + 본점·주사무소 신증축 = §13① 해당
  const isHeadquarterSurcharge =
    !!input.isHeadquarterNewBuild && !!input.isMetropolitanCongestion;

  // 5. 대도시 법인 5년 이내 확인 (§13②)
  // 과밀억제권역 소재 + 5년 이내 + 중과제외업종 아님
  const isMetroCorpSurcharge =
    !!input.isMetropolitanCongestion &&
    !!input.isWithin5YearsOfEstablishment &&
    !hasExcludedBusiness;

  // 휴면법인 안내
  if (input.isDormantCorpAcquisition) {
    warnings.push(
      "휴면법인 인수: 과점주주 도달 시점이 법인 설립 시점으로 간주되어 " +
      "5년 기산이 소급 적용될 수 있습니다 (지방세법 §13② 해석)."
    );
  }

  // 중과제외업종 안내 (§13② 배제 but §13① 여전히 적용 가능)
  if (hasExcludedBusiness && input.isWithin5YearsOfEstablishment) {
    warnings.push(
      `중과제외업종(${input.excludedBusinessType}) 해당 — §13②(대도시 법인) 중과 배제 (${ACQUISITION.METRO_CORP_EXCLUSION}).`
    );
  }

  // 6. §13① + §13② 중복: 표준세율 × 3 (가장 높은 중과)
  if (isHeadquarterSurcharge && isMetroCorpSurcharge) {
    const surchargeRate = input.basicRate * ACQUISITION_CONST.METRO_CORP_HQ_MULTIPLIER;
    return {
      isSurcharged: true,
      surchargeRate,
      surchargeType: "headquarters_metro_combined",
      reason: `본점·주사무소 신증축 + 대도시 법인 동시 중과: ${(input.basicRate * 100).toFixed(1)}% × 3 = ${(surchargeRate * 100).toFixed(1)}%`,
      legalBasis: [ACQUISITION.HEADQUARTERS_SURCHARGE, ACQUISITION.METRO_CORP_SURCHARGE],
      warnings,
      excludesSpecialRate: true, // §13① 포함 → §15 배제
      isCorpMetroContext: true,
      section13_1Only: headquarterNewBuildSurcharge(input.basicRate, warnings),
    };
  }

  // 7. §13① 단독: 본점·주사무소 신증축 (표준세율 + 4%p)
  if (isHeadquarterSurcharge) {
    return headquarterNewBuildSurcharge(input.basicRate, warnings);
  }

  // 8-0. §11①8호 주택(유상거래 주택)은 §13② 괄호에 따라 §13의2①1호 세율 → 여기서 중과하지 않고
  // 다주택 중과(assessSurcharge §13의2)가 최종세율을 결정하도록 넘긴다. 증여·원시취득 주택은 §11①8호가
  // 아니어서 괄호가 아니라 아래 8. §13② 본문이다(표준세율 3.5%·2.8%라 ×3 − 4%p가 음수가 되지 않는다).
  if (isMetroCorpSurcharge && isLuxuryCorpProvisoHousing(input.propertyType, input.acquisitionCause)) {
    warnings.push(
      "대도시 법인의 주택 유상취득은 §13②이 아닌 §13의2①(법인 주택 중과 12%)이 적용됩니다."
    );
    // isCorpMetroContext=true 유지: 고급주택 등 §13⑦(사치성+대도시법인) 판단에 필요.
    return noSurcharge(
      "대도시 법인 주택 취득 — §13의2① 적용 (§13② 미적용)",
      false,
      true
    );
  }

  // 8. §13②: 대도시 법인 5년 이내 (표준세율 × 3 - 4%p) — §11①8호 주택 외 부동산
  if (isMetroCorpSurcharge) {
    const multiplier = ACQUISITION_CONST.METRO_CORP_MULTIPLIER; // 3
    const deduction = ACQUISITION_CONST.METRO_CORP_DEDUCTION;   // 0.04
    const surchargeRate = Math.max(0, input.basicRate * multiplier - deduction);
    return {
      isSurcharged: true,
      surchargeRate,
      surchargeType: "metro_corp_5yr",
      reason: `대도시 내 법인 설립·전입 5년 이내 취득 — §13② 중과: ${(input.basicRate * 100).toFixed(1)}% × 3 - 4%p = ${(surchargeRate * 100).toFixed(1)}%`,
      legalBasis: [ACQUISITION.METRO_CORP_SURCHARGE],
      warnings,
      excludesSpecialRate: false, // §13②는 §15 배제 대상 아님
      isCorpMetroContext: true,
    };
  }

  // 해당 없음
  const reasons: string[] = [];
  if (!input.isMetropolitanCongestion) reasons.push("과밀억제권역 미해당");
  if (!input.isHeadquarterNewBuild) reasons.push("본점·주사무소 신증축 아님");
  if (!input.isNonUrbanFactory) reasons.push("공장 신설·증설 아님");
  if (!input.isWithin5YearsOfEstablishment) reasons.push("5년 이내 아님");
  if (hasExcludedBusiness) reasons.push(`중과제외업종(${input.excludedBusinessType})`);

  return noSurcharge(`§13①②법인 중과 미해당 (${reasons.join(", ")})`, false, false);
}

// ============================================================
// 내부 헬퍼
// ============================================================

/** 공장 범위·중과 제외 사유(시행규칙 §7)는 입력받지 않는다 — 결과에 확인 필요로 알린다 */
export const FACTORY_SCOPE_NOTICE =
  "공장 중과는 시행규칙 별표2 업종(도시형 공장 제외)의 생산설비를 갖춘 건축물 연면적 500㎡ 이상인 공장이 대상입니다. " +
  "기존 공장 생산설비의 포괄 승계취득, 같은 과밀억제권역 안 이전(예외 있음), 업종 변경, 철거 후 1년 안 같은 규모 재축, " +
  "행정구역 변경 편입 전 승인, 부동산 취득일부터 5년 이상 지난 뒤의 신설·증설은 제외합니다" +
  `(${ACQUISITION_NON_REALTY.FACTORY_SCOPE_CRITERIA} · ${ACQUISITION_NON_REALTY.FACTORY_OBJECT_SCOPE}). ` +
  "이 계산기는 이 요건을 판정하지 않았으니 확인 필요입니다.";

/** 과밀억제권역 공장 신설·증설 — §13① · §13②2호 · §13⑥ */
function factorySurcharge(input: CorpSurchargeInput): CorpSurchargeResult {
  const { basicRate } = input;
  const section131Rate = basicRate + ACQUISITION_CONST.HEADQUARTERS_SURCHARGE_EXTRA;
  const section131Formula = `${ratePercentText(basicRate)} + 4%p = ${ratePercentText(section131Rate)}`;
  const section131 = {
    isSurcharged: true,
    surchargeRate: section131Rate,
    addRate: ACQUISITION_CONST.HEADQUARTERS_SURCHARGE_EXTRA,
    excludesSpecialRate: true, // §13① 중과 대상 → §15 배제
    isCorpMetroContext: false,
  };

  if (!isRealtyProperty(input.propertyType)) {
    return {
      ...section131,
      surchargeType: "factory_movable",
      reason: `공장 신설·증설 — 공장용 차량·기계장비 중과(§13①): ${section131Formula}`,
      legalBasis: [ACQUISITION.FACTORY_SURCHARGE, ACQUISITION_NON_REALTY.FACTORY_OBJECT_SCOPE],
      warnings: [
        `공장용 차량·기계장비는 공장을 신설하거나 증설한 날부터 5년 이내에 취득한 것만 중과하고, 기존 차량·기계장비를 매각·폐기한 날 전후 30일 이내의 대체취득은 제외합니다(${ACQUISITION_NON_REALTY.FACTORY_OBJECT_SCOPE}) — 요건은 확인 필요입니다.`,
      ],
    };
  }

  const only131: CorpSurchargeResult = {
    ...section131,
    surchargeType: input.factoryComponent === "land" ? "factory_land" : "factory_building",
    reason: `공장 신설·증설 — §13① 중과: ${section131Formula}`,
    legalBasis: [ACQUISITION.FACTORY_SURCHARGE],
    warnings: [FACTORY_SCOPE_NOTICE],
  };

  // §13② 단서 — 대도시 중과 제외 업종이면 §13②2호는 빠지고 §13①만 남는다(§13①에는 업종 제외가 없다)
  if (input.excludedBusinessType) {
    return {
      ...only131,
      warnings: [
        FACTORY_SCOPE_NOTICE,
        `중과제외업종(${input.excludedBusinessType}) 해당 — §13②2호 중과 배제 (${ACQUISITION.METRO_CORP_EXCLUSION}). §13① 중과만 적용했습니다.`,
      ],
    };
  }

  const surchargeRate = basicRate * ACQUISITION_CONST.METRO_CORP_HQ_MULTIPLIER;
  return {
    isSurcharged: true,
    surchargeRate,
    surchargeType: "factory_metro_combined",
    reason: `공장 신설·증설 — §13①과 §13②2호 동시 적용(§13⑥): ${ratePercentText(basicRate)} × 3 = ${ratePercentText(surchargeRate)}`,
    legalBasis: [ACQUISITION.FACTORY_SURCHARGE, ACQUISITION.METRO_CORP_SURCHARGE, ACQUISITION.LUXURY_AND_CORP_HQ],
    warnings: [FACTORY_SCOPE_NOTICE],
    excludesSpecialRate: true,
    // §13⑦ 사치성+대도시 처리는 종전대로 법인만
    isCorpMetroContext: input.acquiredBy === "corporation",
    section13_1Only: only131,
  };
}

/** §13① 본점·주사무소 신증축 단독 */
function headquarterNewBuildSurcharge(basicRate: number, warnings: string[]): CorpSurchargeResult {
  const surchargeRate = basicRate + ACQUISITION_CONST.HEADQUARTERS_SURCHARGE_EXTRA;
  return {
    isSurcharged: true,
    surchargeRate,
    surchargeType: "headquarters_new_build",
    addRate: ACQUISITION_CONST.HEADQUARTERS_SURCHARGE_EXTRA,
    reason: `과밀억제권역 내 본점·주사무소 신증축 — §13① 중과: ${(basicRate * 100).toFixed(1)}% + 4%p = ${(surchargeRate * 100).toFixed(1)}%`,
    legalBasis: [ACQUISITION.HEADQUARTERS_SURCHARGE],
    warnings,
    excludesSpecialRate: true,
    isCorpMetroContext: false,
  };
}

function noSurcharge(
  reason: string,
  excludesSpecialRate: boolean,
  isCorpMetroContext: boolean
): CorpSurchargeResult {
  return {
    isSurcharged: false,
    surchargeType: "not_applicable",
    reason,
    legalBasis: [],
    warnings: [],
    excludesSpecialRate,
    isCorpMetroContext,
  };
}
