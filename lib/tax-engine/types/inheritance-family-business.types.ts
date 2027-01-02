/**
 * 가업상속공제 타입 (상증법 §18의2 + 상증령 §15)
 *
 * KoreanLaw MCP 검증 2026-05-21:
 *   - 상증법 §18의2 mst=276123 (시행 2026-01-02)
 *   - 상증령 §15 mst=283637 (시행 2026-02-27)
 *
 * 800줄 정책으로 inheritance-gift.types.ts에서 분리.
 * barrel: inheritance-gift.types.ts에서 re-export.
 *
 * 계획서: docs/00-pm/inheritance-family-business-deduction-expansion.plan.md (v3)
 * 디자인: docs/02-design/features/inheritance-family-business-deduction/inheritance-family-business-deduction.engine.design.md (v2)
 */

import type { CalculationStep } from "./inheritance-gift.types";

/**
 * EstateItem.familyBusinessCategory — 가업상속 자산 분류 (상증법 §18의2 + 상증령 §15⑤).
 * UI에서 사용자가 EstateItem 카드에서 선택. farmingCategory와 동시 선택 불가 (validate 차단).
 */
export type FamilyBusinessCategory =
  | "business_real_estate"  // 가업용 부동산 (사업장·공장·창고·부속토지)
  | "business_equipment"    // 가업용 기계장치·설비
  | "corporate_stock"       // 가업 법인 주식 (사업무관자산 차감 후 — businessType="corporate" 한정)
  | "intangible_asset"      // 영업권·특허 등 가업 무형자산
  | "inventory"             // 가업 재고자산
  | "other";                // 기타 가업용 자산

/**
 * 가업상속 자격·요건 입력 (상증법 §18의2 + 상증령 §15).
 *
 * 신규 사용자는 본 객체 제공 권장. 미제공 시 legacy familyBusinessYears + familyBusinessValue fallback.
 * familyBusinessDirectAmount 제공 시 본 객체 무시 (Phase E escape hatch).
 */
export interface FamilyBusinessInheritanceInput {
  /** 가업 유형 — individual(소득세법 개인사업) / corporate(법인세법 법인). 지분 요건 분기 결정. */
  businessType: "individual" | "corporate";

  /** 영위 연수 (10/20/30년 한도 결정 — §18의2① 각 호). 10년 미만 시 자격 미충족. */
  operatingYears: number;

  /** 피상속인 사망일 (ISO date) — 신고기한 산정용. 미입력 시 InheritanceDeductionInput.deathDate fallback. */
  deathDate?: string;
  /** 피상속인 거주자/비거주자 — §18의2① "거주자의 사망으로" 요건. 비거주자면 부적격 (C-13). 미입력=거주자. */
  decedentType?: "resident" | "non_resident";
  /** 가업상속인이 상속세법상 상속인인가 — 엔진·화면이 `statutoryHeirIds`로 채운다(입력 칸 아님). undefined=미판정 */
  heirIsStatutory?: boolean;

  /** 기업 규모 — sme(중소) / medium(중견). medium은 §18의2② 200% 가드 활성화. */
  enterpriseSize: "sme" | "medium";
  /** 직전 3개 과세기간 평균 매출액 (원) — 중견기업 5천억 가드 (상증령 §15②3). 2017.1.1. 이후 상속 */
  averageRevenue3Y?: number;
  /** 직전 사업연도 매출액 (원) — 2016.12.31. 이전 상속의 중견 매출 요건 (상증법 §18②1·구 상증령 §15③) */
  priorYearRevenue?: number;
  /** 자산총액 (원) — 중소기업 5천억 가드 (상증령 §15①3). */
  totalAssets?: number;
  /**
   * 2016년 상속의 중견기업 — 「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」이 맞다는 확인 (상증법 §18②1).
   * 미입력=확인 안 함(그 기업은 공제하지 않는다). 2017.1.1. 이후 상속은 읽지 않는다.
   */
  scaleUpFromSmeConfirmed?: boolean;
  /** 별표 업종 영위 자기확인 (상증령 §15①1·②1). */
  isEligibleIndustry: boolean;

  // ─ 피상속인 요건 (상증령 §15③1호) ─
  /**
   * [corporate 전용] 최대주주등 + 특수관계인 합산 지분 — 40% (상장 20%) × 10년 보유 충족.
   * UI에서 사용자가 isListedOnExchange 토글의 hint를 보고 boolean 입력.
   */
  decedentMajorShareholdingMet?: boolean;
  /** 거래소 상장 여부 (corporate 전용) — UI hint 분기 (40% vs 20%). */
  isListedOnExchange?: boolean;
  /** 대표이사 종사 요건 (피상속인 재직 50%+ / 10년+[상속인이 승계해 계속 재직] / 10년 중 5년+ 중 1) — 상증령 §15③1호 나. */
  decedentCEORequirementMet: boolean;

  // ─ 상속인 요건 (상증령 §15③2호) ─
  /**
   * 18세 이상 — 가. (legacy boolean — 자동도출/override 미입력 시 fallback)
   * resolve 우선순위: heirIsAdultOverride > (heirId.birthDate ?? heirBirthDate 기반 자동) > 본 boolean.
   */
  heirIsAdult: boolean;
  /** 상속개시 전 영위기간 중 2년 이상 직접 가업 종사 — 나. (legacy boolean) */
  heirTwoYearEngagement: boolean;
  /** 피상속인 65세 이전(2016.2.5. 전 60세) 사망 or 천재지변·인재 사망 (2년 요건 면제) — 나 단서. (수동 토글 유지) */
  decedentEarlyDeath?: boolean;
  /** 신고기한까지 임원 취임 — 다. (legacy boolean) */
  heirOfficerByFilingDeadline: boolean;
  /** 신고기한 후 2년 이내 대표이사 취임 예정 — 라. (legacy boolean) */
  heirCEOWithinTwoYears: boolean;

  // ─ 요건 자동판정 기초데이터 (Phase 1, 2026-06-02) ─
  // store=기초데이터, 엔진=resolveFamilyBusinessRequirements가 계산 시점에 도출. (eligibility-autoderive.engine.design.md)
  /**
   * 가업상속인 Heir.id — 지정 상속인의 Heir.birthDate를 18세 판정에 재사용 (§20·§27과 단일소스).
   * corporate(영리법인)는 지정 불가(자연인 요건). orchestrator가 input.heirs에서 birthDate 도출.
   */
  heirId?: string;
  /** 요건(상증령 §15③2호 각 목)을 모두 갖췄다고 고른 다른 상속인 — 2016.2.5. 이후 상속의 공동 가업상속인. 받은 몫을 더한다 */
  coHeirIds?: string[];
  /** 가업상속인 생년월일 — heirId의 Heir.birthDate 미입력 시 fallback (ISO date). */
  heirBirthDate?: string;
  /** 상속인 가업종사 시작일 — 2년 종사(나목) 자동판정 (ISO date, 기존 heirEngagementPeriod string 승격). */
  heirEngagementStartDate?: string;
  /** 상속인 대표이사 취임(예정)일 — 라목 2년내 자동판정 (ISO date). */
  heirCEOAppointDate?: string;

  // ─ 요건 수동 override 3-state (undefined=자동도출 / true·false=수동, 상증령 §15③2호) ─
  /** 18세(가목) override — undefined=birthDate 자동, true/false=수동. */
  heirIsAdultOverride?: boolean;
  /** 2년 종사(나목) override. */
  heirTwoYearEngagementOverride?: boolean;
  /** 신고기한 임원취임(다목) override. */
  heirOfficerByFilingDeadlineOverride?: boolean;
  /** 2년내 대표이사(라목) override. */
  heirCEOWithinTwoYearsOverride?: boolean;

  // ─ 피상속인 요건 자동판정 기초데이터 (Phase 2, 2026-06-02, corporate) ─
  /** 가목 — 최대주주등+특수관계인 합산 지분율 (소수 0~1, 예 0.45). isListedOnExchange와 결합해 40%/20% 비교. */
  decedentShareRatioNum?: number;
  /** 가목 — 지분 취득(보유 시작)일 (ISO date). deathDate 기준 10년 이상 보유 자동판정. "계속 보유"는 override. */
  decedentShareAcquiredDate?: string;
  /** 나목 — 피상속인 대표이사 재직 구간 목록(겹치면 한 번만 센다). 1)(50%)·3)(10년 중 5년) 자동. 2)(상속인 승계)는 override. */
  decedentCEOPeriods?: Array<{ startDate: string; endDate: string }>;
  /** 가목 지분 요건 override — undefined=자동 / true·false=수동(계속보유 등). */
  decedentMajorShareholdingMetOverride?: boolean;
  /** 나목 대표이사 종사 override — undefined=자동(1·3호) / true·false=수동(2호 승계 등). */
  decedentCEORequirementMetOverride?: boolean;
  /**
   * 상속인의 배우자가 가~라 요건 모두 충족 → 상속인 충족 간주 (상증령 §15③2호 후단).
   * true 시 heirIsAdult·heirTwoYearEngagement·heirOfficerByFilingDeadline·heirCEOWithinTwoYears 평가 skip.
   */
  spouseFulfillsRequirements?: boolean;

  // ─ 복수가업 순차공제 (상증령 §15④ + 상증칙 §5, 2016.2.5.~) ─
  /**
   * 추가 가업 목록 — 피상속인이 둘 이상의 독립된 가업을 영위한 경우 (PR-4).
   * 주 가업(본 객체의 operatingYears + 가업가액)에 더해 영위연수·가업상속재산가액만 입력.
   * 업종·지분·재직·상속인 요건·규모는 기업마다 판정한다(18세·상속인 여부·배우자 충족 간주·65세 이전 사망은 한 번).
   * 미입력·빈 배열 = 단일 가업(기존 동작).
   * 총한도 = 가장 긴 기업 한도, 영위연수 내림차순 순차 공제 (상증칙 §5).
   */
  additionalFamilyBusinesses?: Array<{
    /** 추가 가업 영위 연수 (개별한도 결정). */
    operatingYears: number;
    /** 추가 가업의 가업상속재산가액 (원, 차감 후 가업상속인이 받은 몫) — 연결한 자산이 있으면 쓰지 않는다. */
    businessValue: number;
    /** 이 가업에 속한 자산 카드 — 가액을 여기서 구하고 주 가업 합계에서 뺀다. */
    estateItemIds?: string[];
    /** 표시용 라벨 (예: "B 제조법인"). 계산 미사용. */
    label?: string;
    /** 개인사업·법인 — 지분 요건은 법인만(⑧·⑫가 요구) */
    businessType?: "individual" | "corporate";
    /** 이 가업의 요건 확인 칸 — 끈(빈) 칸은 미충족. 주 가업의 같은 이름 칸과 뜻이 같다 (상증령 §15①~③) */
    isEligibleIndustry?: boolean;
    decedentMajorShareholdingMet?: boolean;
    decedentCEORequirementMet?: boolean;
    heirTwoYearEngagement?: boolean;
    heirOfficerByFilingDeadline?: boolean;
    heirCEOWithinTwoYears?: boolean;
    /** 이 가업의 규모 — 기업마다 판정한다(⑧·⑫가 요구). 공제액 직접 입력은 묻지 않는다 */
    enterpriseSize?: "sme" | "medium";
    /** 2016년 상속의 중견기업 — 주 가업의 `scaleUpFromSmeConfirmed`와 같은 확인 */
    scaleUpFromSmeConfirmed?: boolean;
    /** 자산총액(중소) · 직전 3개 사업연도 평균 매출(중견) · 직전 사업연도 매출(중견, 2016.12.31. 이전) — 주 가업의 같은 이름 칸과 뜻이 같다 */
    totalAssets?: number;
    averageRevenue3Y?: number;
    priorYearRevenue?: number;
    /** 이 가업의 기회발전특구 두 요건 (상증령 §15㉕ 후단 — 기업별 판단) */
    isInOpportunityDevelopmentZone?: boolean;
    ofzWorkforceRatio50PlusMet?: boolean;
  }>;

  // ─ §18의2② 중견기업 외 상속재산 비율 가드 (200%) ─
  /** 가업상속인의 가업상속재산 외 상속재산 가액 (원) — 직접 입력. 미입력이면 배부표에서 구한다(상증령 §15⑥). */
  heirOtherEstateValue?: number;
  /** 위 직접 입력액에서 뺄 채무 (원, 상증령 §15⑥1호) — 직접 입력했을 때만 쓴다. */
  heirDebt?: number;

  // ─ 안내 동의 (사업무관자산 §15⑤2호 + 사후관리 §18의2⑤) ─
  /** 사업무관자산 차감 후 가액 직접 입력 동의 (UI sky tone 안내 카드). */
  unrelatedAssetsAcknowledged: boolean;
  /** 5년 사후관리 의무 인지·동의 (UI amber tone 안내 카드). */
  postManagementAcknowledged: boolean;

  // ─ 기회발전특구 특례 (상증령 §15㉕, 2026-05-21 추가) ─
  /**
   * 본사 기회발전특구 소재·이전 (상증령 §15㉕1호 가·나).
   * - 가목: 본사를 기회발전특구로 이전
   * - 나목: 본사가 기회발전특구에 소재
   */
  isInOpportunityDevelopmentZone?: boolean;
  /**
   * 기회발전특구 상시근무인원 연평균이 전체 상시근무인원 연평균의 100분의 50 이상 (상증령 §15㉕2호).
   * isInOpportunityDevelopmentZone=true + 본 필드=true 모두 충족 시 다음 면제:
   *   - 상증령 §15③2호 라목 (신고기한 후 2년 내 대표이사 취임) 적용 배제
   *   - Phase F (사후관리) §15⑪1호 (대표이사 미종사) + §15⑪2호 (업종 변경) 적용 배제
   */
  ofzWorkforceRatio50PlusMet?: boolean;

  // ─ 조세포탈·회계부정 §18의2⑧1호 ─
  /** 형 확정 (공제 배제) — short-circuit. */
  hasTaxFraudConviction?: boolean;

  // ─ 별지 제1호서식 식별정보 (신고서 자동채움) ─
  //   ⚠️ 이 블록은 원래 「계산 미사용」이었으나 openingDate·heirOfficerAppointDate 둘은
  //      요건 자동판정이 실제로 소비한다(family-business-autoderive.ts:345·:291).
  //      두 필드는 Zod ⑫(family-business-inheritance-schema.ts)에도 반드시 있어야 한다.
  //      나머지는 UI가 폼 상태에서 직접 렌더하므로 서버 왕복이 필요 없다.
  /** 가. 사업자등록번호 */
  businessRegistrationNumber?: string;
  /** 가. 성명(대표자) */
  representativeName?: string;
  /** 가. 대표자 주민등록번호 */
  representativeResidentNumber?: string;
  /** 가. 개업연월일 (ISO date) */
  openingDate?: string;
  /** 가. 업종 */
  industryName?: string;
  /** 다. 피상속인 대표이사 재직기간 (표시 텍스트, 예 "20년") */
  decedentCeoTenure?: string;
  /** 다. 특수관계인포함 지분율 (표시 텍스트, 예 "60%") */
  decedentShareRatio?: string;
  /** 라. 가업상속인 가업종사기간 (표시 텍스트) */
  heirEngagementPeriod?: string;
  /** 라. 임원/대표이사 취임일 (ISO date) */
  heirOfficerAppointDate?: string;
}

/**
 * 가업상속공제 미충족 사유 (상증법 §18의2 + 상증령 §15 기반 11종).
 */
export type FamilyBusinessIneligibleReason =
  | "operating_years_below_10"           // §18의2① 가업 정의 (10년 미만)
  | "enterprise_size_exceeded"           // 상증령 §15①3·②3 (자산 5천억 / 매출 5천억)
  | "scale_up_from_sme_unconfirmed"      // 2016년 상속 중견기업 — 상증법 §18②1 「규모의 확대 등」 미확인
  | "industry_not_eligible"              // 상증령 §15①1·②1 별표 업종
  | "decedent_ceo_requirement_failed"    // 상증령 §15③1호 나
  | "decedent_majority_share_failed"     // 상증령 §15③1호 가 (40%/20%)
  | "heir_not_adult"                     // 상증령 §15③2호 가
  | "heir_engagement_short"              // 상증령 §15③2호 나
  | "heir_officer_not_appointed"         // 상증령 §15③2호 다
  | "heir_ceo_not_scheduled"             // 상증령 §15③2호 라
  | "medium_other_estate_exceeds_200pct" // §18의2② + 상증령 §15⑥⑦
  | "tax_fraud_conviction"               // §18의2⑧1호 (short-circuit)
  | "heir_not_designated"                // 상속인이 둘 이상인데 가업상속인을 고르지 않음
  | "heir_received_nothing"              // 상증령 §15⑤ — 가업상속인이 받은 가업재산이 없음
  | "heir_not_sole_successor"            // 구 상증령 §15④2호다목(2016.2.5. 전) — 상속인 1명이 가업 전부를 상속
  | "heir_not_statutory"                 // 상증령 §15③2호 — 가업상속인이 상속인이 아님(수유자·뒤 순위 친족)
  | "decedent_non_resident";             // §18의2① "거주자의 사망으로" — 비거주자 배제 (C-13)

/**
 * 가업상속공제 한도 (상증법 §18의2① 각 호 + 개정연혁).
 *   0: 자격 미충족 또는 10년 미만
 *   현행(2023.1.1.~): 300억(10~20) / 400억(20~30) / 600억(30+)
 *   개정연혁(deathDate 시기별): 200억·500억 추가 (2014~2017·2018~2022본)
 *     - 2018~2022: 200억(10~20) / 300억(20~30) / 500억(30+)
 *     - 2014~2017: 200억(10~15) / 300억(15~20) / 500억(20+)
 */
export type FamilyBusinessCap =
  | 0
  | 20_000_000_000
  | 30_000_000_000
  | 40_000_000_000
  | 50_000_000_000
  | 60_000_000_000;

/**
 * 복수가업 순차공제 단위 (상증칙 §5 — PR-4).
 * 주 가업 + 추가 가업을 동일 형태로 모아 순차 공제.
 */
export interface FamilyBusinessUnit {
  /** 영위 연수 (개별한도·순서 결정) */
  operatingYears: number;
  /** 가업상속재산가액 (원, 사업무관자산 차감 후) */
  value: number;
  /** 표시용 라벨 */
  label?: string;
  /** 0 = 주 가업, k = 추가 가업 k번째 */
  businessKey?: number;
  /** 이 기업의 기회발전특구 요건 충족 (상증령 §15㉕) */
  ofzExempt?: boolean;
}

/** 복수가업 순차공제 명세 행 (영위연수 내림차순 1행 = 1기업) */
export interface MultipleFamilyBusinessLineItem {
  /** 공제 순서 (1부터, 영위연수 긴 순) */
  order: number;
  operatingYears: number;
  /** 가업상속재산가액 */
  value: number;
  /** 영위연수별 개별한도 (familyBusinessCap) */
  individualCap: FamilyBusinessCap;
  /** 차감 전 잔여 총한도 (해당 행 진입 시점) */
  remainingTotalCapBefore: number;
  /** 공제액 = Min(잔여 총한도, 가업가액, 개별한도) */
  deduction: number;
  label?: string;
  /** 0 = 주 가업, k = 추가 가업 k번째 — 옛 저장 결과에는 없다 */
  businessKey?: number;
  ofzExempt?: boolean;
}

/**
 * 복수가업 순차공제 결과 (상증령 §15④ + 상증칙 §5).
 *   - totalCap = 가장 긴 기업의 한도 (총한도)
 *   - 영위연수 내림차순으로 잔여 총한도를 차감하며 순차 공제
 *   - totalDeduction ≤ totalCap
 */
export interface MultipleFamilyBusinessResult {
  /** 총한도 (가장 긴 기업의 한도) */
  totalCap: FamilyBusinessCap;
  /** 기업별 명세 (영위연수 내림차순) */
  lineItems: MultipleFamilyBusinessLineItem[];
  /** 공제 합계 (≤ totalCap) */
  totalDeduction: number;
}

/**
 * §18의2② 200% 가드 메타 (중견기업 한정 — enterpriseSize === "medium"일 때만 산정).
 */
export interface FamilyBusinessMediumGuard {
  /** 판정한 가업상속인 */
  heirId?: string;
  /** 이 사람의 가업상속 재산가액 (상증령 §15⑥2호 — 남은 가업 전부) */
  familyBusinessValue?: number;
  /** 그중 중견기업 몫 — 200%를 넘으면 이것만 뺀다. 0이면 뺄 몫이 없다 */
  mediumValue?: number;
  /** 가업외 상속재산을 직접 입력한 금액으로 판정했다 */
  typedOtherEstate?: boolean;
  /** 증여세액공제를 뺀 세액으로 비교하면 결과가 달라진다 (확인 필요 고지용) */
  differsAfterGiftCredit?: boolean;
  /** 사업무관자산 몫을 가업외 상속재산에 넣지 않으면 결과가 달라진다 (확인 필요 고지용) */
  differsWithoutNonBusiness?: boolean;
  /** 추정상속재산(금액)을 가업외 상속재산에 넣으면 200%를 넘는다 — 넣지 않았다 (확인 필요 고지용) */
  differsWithPresumed?: number;
  /** 비과세·불산입 재산(금액)을 빼면 200%를 넘지 않는다 — 빼지 않았다 (확인 필요 고지용) */
  differsWithoutExempt?: number;
  /** 비교 세액에 세대생략 할증(§27)을 넣지 않았다 — 초과 판정인 세대생략 상속인 (확인 필요 고지용) */
  surchargeExcluded?: boolean;
  /** 가업상속공제 미적용 시 산출세액 (가업상속인 부담분) */
  taxIfNoFBD: number;
  /** taxIfNoFBD × 2 (200% 상한) */
  cap200pct: number;
  /** 가업상속재산 외의 상속재산 (상증령 §15⑥ — 채무·가업상속 재산가액을 뺀 금액) */
  otherEstateNet: number;
  /** otherEstateNet > cap200pct → 공제 배제 */
  exceeded: boolean;
  /**
   * 가드 평가 활성 여부 (안전장치, 계획서 §5-1).
   * 비교할 세액을 구하지 못했으면 false → exceeded 강제 false. 세액이 실제로 0원이면 true(0원과 비교).
   * true일 때만 200% 비교가 유효. UI는 false 시 "미평가" 안내.
   */
  active: boolean;
}

/** 가업으로 분류한 자산 1건의 가액과 받은 비율 */
export interface FamilyBusinessAssetShare {
  estateItemId: string;
  /** 담보채무·사업무관자산을 뺀 가액 */
  netValue: number;
  /** 협의분할 입력 여부 — false면 법정상속분 */
  allocated: boolean;
  /** 사람별 받은 비율 = weights[id] / weightTotal */
  weightTotal: number;
  weights: Record<string, number>;
  /** 사람별 가액 (합 = netValue) */
  byHeir: Record<string, number>;
  /** 이 자산에서 공제를 받는 사람이 전체(`heirIds`)와 다를 때 — 중견기업 200% 배제 */
  receiverIds?: string[];
}

export interface FamilyBusinessHeirShareDetail {
  /** 공제를 받는 가업상속인 (첫 번째 = 지정한 사람) — 200%를 넘어 받는 공제가 없는 사람은 제외 */
  heirIds: string[];
  /** 가업으로 분류한 자산 전체의 가액 */
  grossValue: number;
  /** 그중 heirIds가 받은 몫 */
  receivedValue: number;
  /** 협의분할이 없는 자산이 있어 법정상속분으로 나눴고, 그래서 전액이 아니다 */
  usedLegalShare: boolean;
  assets: FamilyBusinessAssetShare[];
}

export type FamilyBusinessRequirementKey =
  | "heirIsAdult"
  | "heirTwoYearEngagement"
  | "heirOfficerByFilingDeadline"
  | "heirCEOWithinTwoYears"
  | "decedentMajorShareholdingMet"
  | "decedentCEORequirementMet";

/**
 * 가업상속공제 상세 결과 (정밀화 Phase B).
 */
export interface FamilyBusinessDeductionDetail {
  /** 자격 충족 여부 */
  eligible: boolean;
  /** 미충족 사유 (eligible=false 시) */
  ineligibleReasons?: FamilyBusinessIneligibleReason[];
  /** 판정에 쓴 기업 규모 — 사유 문구용. 직접 입력 방식과 옛 저장 결과에는 없다 */
  enterpriseSize?: "sme" | "medium";
  /** 적용 한도 (영위연수 기반, 자격 미충족 시 0) */
  appliedCap: FamilyBusinessCap;
  /** 영위 연수 (캡 결정 근거) */
  operatingYears: number;
  /** 자동 합산 가업 자산가액 (EstateItem familyBusinessCategory 합) */
  autoDerivedValue?: number;
  /** 사용자 수동 override 가액 (familyBusinessValue) */
  manualValue?: number;
  /** 직접 입력한 가액에서 200%를 넘은 가업상속인의 몫을 뺀 금액 — 뺀 것이 있을 때만 */
  manualValueAfterExclusion?: number;
  /** 최종 사용 가액 (manual ?? auto, 직접입력 모드 시 directAmount) */
  finalValue: number;
  /** 공제액 (eligible=false 시 0, 그 외 min(finalValue, appliedCap)) */
  deduction: number;
  /**
   * 가업상속공제 적용률 (소득세법 시행령 §163의2③ — Track 2/4 prefill 소스).
   * 산식: deduction / finalValue (분모 0 시 0).
   * 개인가업(§163의2③1호) + 법인가업(§163의2③2호) 자산별 단순화 — 본 PR 통일 산식.
   * 자산별 분리(법인 사업관련자산 / 총자산)는 후속 PR transfer-fb-cgt-credit-integration.
   * 범위: 0 ≤ appliedRate ≤ 1.
   */
  appliedRate: number;
  /** 직접 입력 모드 사용 여부 (familyBusinessDirectAmount 사용 시 true) */
  usedDirectInput: boolean;
  /** 200% 가드 산정 메타 (중견기업 한정) */
  mediumGuard?: FamilyBusinessMediumGuard;
  /** 공동 가업상속인이 있을 때 사람별 200% 판정 (첫 번째 = mediumGuard) */
  mediumGuards?: FamilyBusinessMediumGuard[];
  /** 가업상속인이 받은 몫의 근거 — 상속인 정보 없이 계산한 경우와 옛 저장 결과에는 없다 */
  heirShare?: FamilyBusinessHeirShareDetail;
  /**
   * 복수가업 순차공제 명세 (상증령 §15④ + 상증칙 §5 — PR-4).
   * additionalFamilyBusinesses 입력 시에만 존재. 단일 가업이면 undefined.
   * 이 경우 deduction = totalDeduction, appliedCap = totalCap, finalValue = 전체 가업가액 합.
   */
  multipleBusinessDetail?: MultipleFamilyBusinessResult;
  /** 기업별 판정에서 뺀 가업 — 뺀 것이 있을 때만. 사유가 둘이면 두 행 */
  excludedBusinesses?: Array<{ label: string; reason: FamilyBusinessIneligibleReason; enterpriseSize?: "medium" }>;
  /** 뺀 가업 — 0 = 주 가업, k = 추가 가업 k번째 */
  excludedBusinessKeys?: number[];
  /** 뺀 가업의 재산 — 부표·이력 후보·사후관리에서 뺀다 */
  excludedEstateItemIds?: string[];
  /** 주 가업을 뺐을 때 — 부표의 상호를 적을 첫 추가 가업 */
  substituteBusiness?: { label?: string; estateItemIds: string[]; businessKey?: number };
  /** 중소·중견이 섞인 채 200%를 판정했다 (확인 필요 고지용) */
  mixedSizeGuard?: boolean;
  /**
   * 기회발전특구 특례 활성 여부 (상증령 §15㉕) — 남은 기업이 모두 특구일 때.
   * true 시 heirCEOWithinTwoYears 요건 면제 적용. UI 결과 카드에 emerald tone 안내.
   */
  ofzExemptionActive?: boolean;
  /**
   * 요건 자동판정 메타 (Phase 1, 2026-06-02) — resolveFamilyBusinessRequirements 결과.
   * UI 결과카드가 신고기한·요건별 판정근거(auto/override/legacy) 노출. 미제공 시(legacy 경로) undefined.
   */
  resolvedRequirements?: {
    /** §67 신고기한 (다목·라목 판정 근거 — 결과 표시용) */
    filingDeadline: string;
    /** 요건별 판정 출처 (Phase 1 heir 4종 + Phase 2 decedent 2종) */
    source: Partial<Record<FamilyBusinessRequirementKey, "auto" | "override" | "legacy">>;
    /** 판정에 쓴 값 — source가 legacy인 줄에서 「직접 선택」과 「판정 자료 없음」을 가른다 */
    met?: Partial<Record<FamilyBusinessRequirementKey, boolean>>;
    /** 보지 않은 요건 — 배우자 간주 충족(§15③2호 후단) · 기회발전특구의 라목(§15㉕) */
    waived?: Partial<Record<FamilyBusinessRequirementKey, "spouse" | "ofz">>;
    /** 대표이사 재직 50%가 날수로 세면 반대로 나온다 (확인 필요 고지용) */
    ceoHalfDependsOnUnit?: boolean;
    /** 나누어 재직한 5년이 합치는 방법에 따라 갈릴 수 있다 (확인 필요 고지용) */
    ceoFiveYearsDependsOnMethod?: boolean;
    /** 상속개시일 당일까지 세면 5년이 되어 판정이 달라진다 (확인 필요 고지용) */
    ceoFiveYearsDependsOnDeathDay?: boolean;
  };
  /** breakdown — orchestrator가 전체 결과에 병합 */
  breakdown: CalculationStep[];
}

/**
 * 한도 (상증법 §18의2①).
 */
export const FAMILY_BUSINESS_CAP_10Y: FamilyBusinessCap = 30_000_000_000;  // 1호
export const FAMILY_BUSINESS_CAP_20Y: FamilyBusinessCap = 40_000_000_000;  // 2호
export const FAMILY_BUSINESS_CAP_30Y: FamilyBusinessCap = 60_000_000_000;  // 3호

/**
 * 중소·중견 5천억 임계 (상증령 §15①3·②3).
 */
export const FAMILY_BUSINESS_SCALE_THRESHOLD = 500_000_000_000;

/**
 * §18의2② 200% 비율 (상증령 §15⑦).
 */
export const FAMILY_BUSINESS_OTHER_ESTATE_RATIO = 2;
