/**
 * 상속·증여공제 입력/결과 타입 — inheritance-gift.types.ts에서 분리 (800줄 정책, 2026-06-19).
 *
 * InheritanceDeductionInput/Result·GiftDeductionInput/Result + §23 재해손실·§23의2① 부수토지지역.
 * 의존: common(CalculationStep)·heir(Heir·CohabitantDependent) + 기존 sibling 공제 상세 타입.
 */

import type { CalculationStep } from "./inheritance-gift-common.types";
import type { Heir, CohabitantDependent } from "./inheritance-gift-heir.types";
import type { FarmingInheritanceInput, FarmingDeductionDetail } from "./inheritance-farming.types";
import type { FamilyBusinessInheritanceInput, FamilyBusinessDeductionDetail } from "./inheritance-family-business.types";
import type {
  LumpSumComparisonDetail,
  SpouseDeductionDetail,
  FinancialDeductionDetail,
  CohabitDeductionDetail,
  DeductionLimitCeilingDetail,
  PersonalDeductionDetail,
  CasualtyLossDeductionDetail,
} from "./inheritance-deduction-detail.types";

// ============================================================
// §23 재해손실공제 입력 타입 (상증법 §23 + 상증령 §20)
// ============================================================

/** 재난으로 손실된 상속재산 1건 (별지 제6호서식 3. 한 줄) */
export interface CasualtyLossItemInput {
  /** 손실된 상속재산 — `estateItems[].id` */
  estateItemId: string;
  /** ① 재난으로 손실된 재산가액 (상증령 §20②) — 원 단위 정수. 그 재산의 평가액 이하 */
  lossValue: number;
  /** ② 보상금 등 (보험금 + 구상권, §23① 단서) — 미입력 시 0 */
  compensatedValue?: number;
}

/**
 * §23 재해손실공제 입력 (상증법 §23 + 상증령 §20).
 * ⚠️ §24 3호 분자 보정용 disasterLossDeduction(§54 증여세 재해손실)과 완전히 별개.
 */
export interface CasualtyLossInput {
  /** 손실된 상속재산별 명세 — 별지 제6호서식 3. (재산마다 ① 손실가액 · ② 보상금 등) */
  items: CasualtyLossItemInput[];
  /**
   * 재난 종류 (상증령 §20① — 신고서·표시용, 산식 무영향).
   * fire=화재 / collapse=붕괴 / explosion=폭발 / environmental=환경오염 / natural=자연재해 / other=기타
   */
  disasterType?: "fire" | "collapse" | "explosion" | "environmental" | "natural" | "other";
  /** 재난 발생일 (YYYY-MM-DD) — §67 신고기한 내 발생 검증용. string 비교, Date 직접변환 금지. */
  disasterDate?: string;
  /**
   * §67 신고기한 내 발생 override.
   * undefined: 자동/미정 → 기한 내 가정 (입력 강제는 validate ⑧ 담당).
   * true·false: 명시 override (기존 isFiledOnTime 패턴 일관).
   */
  isWithinFilingDeadline?: boolean;
}

/**
 * 증여세 §54 재해손실공제 입력 — **재산별**(`EstateItem.giftDisasterLoss`). 상증법 §54가 §23을 준용하고
 * 상증령 §47이 §20을 준용한다(증여재산이 재난으로 멸실·훼손된 경우의 증여세 과세가액 공제).
 *
 * 상속 `CasualtyLossInput`과 달리 `isWithinFilingDeadline` override가 없다 — 기한은 증여일(§68① 3개월)에서
 * 엔진이 판정하고, 재난 발생일은 필수다(없으면 공제 0 + 경고). 합산배제증여재산·이관 법정산식 자산에는 적용하지 않는다
 * (`giftDisasterLossApplicable`).
 */
export interface GiftDisasterLossInput {
  /** 재난으로 손실된 그 재산의 가액(상증령 §47 → §20②, 증여일 평가 기준) — 원 단위 정수 */
  lossValue: number;
  /** 보험금·구상권 등 보상금(별지 제6호서식 ②) — 미입력 0. 공제액 = max(0, 손실가액 − 보상금) */
  compensatedValue?: number;
  /** 재난 종류(상증령 §47 → §20① — 신고서·표시용, 산식 무영향) */
  disasterType?: "fire" | "collapse" | "explosion" | "environmental" | "natural" | "other";
  /** 재난 발생일 (YYYY-MM-DD) — 증여일 ≤ 발생일 ≤ 신고기한(§68① 3개월). string 비교, Date 직접변환 금지 */
  disasterDate?: string;
}

// ============================================================
// §23의2① 주택부수토지 지역 구분 (G4 Phase 3)
// ============================================================

/**
 * 주택부수토지 지역 구분 — 소득세 시행령 §154⑦ 배율 결정.
 * - metro_residential_commercial_industrial: 수도권 주거·상업·공업지역 → 3배 (2022.1.1. 전 상속은 5배)
 * - metro_green: 수도권 녹지지역 → 5배
 * - non_metro: 수도권 밖 도시지역 → 5배
 * - other: 그 밖의 토지 → 10배
 */
export type AncillaryLandRegion =
  | "metro_residential_commercial_industrial"
  | "metro_green"
  | "non_metro"
  | "other";

// ============================================================
// 상속공제 입력 (inheritance-deductions.ts)
// ============================================================

/** 상속공제 입력 (7종 + §24 종합한도) */
export interface InheritanceDeductionInput {
  heirs: Heir[];
  /**
   * 피상속인 거주자/비거주자 (§18~§24 적용범위 게이트). 미입력=거주자(하위호환).
   * 비거주자는 §18 기초공제 2억만 적용 — §19 배우자·§20 인적·§21 일괄·§22 금융·§23 재해·
   * §23의2 동거주택·§18의2 가업·§18의3 영농은 전부 "거주자의 사망으로" 한정(비거주자 배제). C-12·C-13.
   */
  decedentType?: "resident" | "non_resident";
  /** 외국에 주소를 둔 상속인이 있음 — §23 재난·상증령 §15③2호 임원 취임을 재는 신고기한 9개월(§67④). 엔진 orchestrator가 채운다 */
  foreignAddressHeir?: boolean;
  /** 배우자 실제 상속금액 (미입력 시 상속재산을 법정상속분대로 나눈 금액 — 추정상속재산·사전증여 제외) */
  spouseActualAmount?: number;
  /** 순금융재산 (§22 금융재산공제 계산용) */
  netFinancialAssets?: number;
  /** 동거주택 — 상속주택 공시가격 (gross, 담보채무 차감 전) */
  cohabitHouseStdPrice?: number;
  /** §23의2① 담보된 피상속인 채무(저당). cohabitHouseStdPrice(gross)에서 엔진이 단일 차감. */
  cohabitSecuredDebt?: number;
  /**
   * 담보된 채무로 보아 빼겠다고 입력한 동거주택 임대보증금·전세금. 미입력이면 빼지 않는다(직접 해석 미확인 —
   * 자산 카드의 leaseDeposit을 자동으로 넣지 않는다). 0은 「뺄 것 없음」. 담보채무와 같은 시기(2017.1.1. 이후).
   */
  cohabitLeaseDeposit?: number;
  /** 영농상속 — 농지·목장용지·어선 가액 */
  farmingAssetValue?: number;
  /** 2016.2.5. 전 + 영농 분류 자산(산입분) 평가액 합계를 넘는 금액 — 영농상속재산 전부를 영농 상속인이 받았다는 확인. 없으면 직접 입력액을 공제하지 않는다 */
  farmingWholeReceiptConfirmed?: boolean;
  /** 가업상속 — 가업상속재산가액 */
  familyBusinessValue?: number;
  /** 가업 영위 기간 (년) */
  familyBusinessYears?: number;
  /**
   * 상속개시일 (ISO date) — 미성년자·연로자·장애인 인적공제의 나이 기준일.
   * 상증법 §20: 상속개시일 현재 나이로 판정해야 하므로 반드시 전달해야 함.
   * 미제공 시 계산일 기준으로 fallback (소급 계산 오류 가능).
   */
  deathDate?: string;

  // ===== 종합사례 PDF Phase D·E 확장 =====
  /**
   * 가업상속공제 직접 입력 (Phase E).
   * 제공 시 요건 판정 생략하고 입력값 그대로 적용. familyBusinessValue 우선.
   */
  familyBusinessDirectAmount?: number;
  /**
   * 동거주택공제 직접 입력 (Phase E).
   * 제공 시 80% 산정 생략하고 입력값 그대로 적용 (한도 6억은 유지).
   */
  cohabitDirectAmount?: number;
  /**
   * §23의2 동거주택 자산 유형 (엔진 게이트용).
   * deriveCohabitHouseStdPrice가 EstateItem.cohabitHouseRightType을 전달.
   * general 경로(:cohabitHouseStdPrice)·directAmount 경로 양쪽에서 게이트 적용.
   *
   * - "house" | "single_redev_right" | undefined → applicable=true (적용)
   * - "one_plus_one_right" | "sale_right" → applicable=false (미적용, cappedDeduction=0)
   *
   * 법령: §23의2① (mst=276123), 조심 2021중6665 (id=34000), 재산세제과-230·237
   */
  cohabitHouseRightType?: "house" | "single_redev_right" | "one_plus_one_right" | "sale_right";
  /**
   * §19 배우자 법정상속분 직접 입력 (Phase D).
   * 제공 시 calcSpouseDeduction이 법정상속분 자동 산정 대신 입력값 사용.
   * 미입력 시 orchestrator가 PDF 책 1862 표 산식으로 자동 계산.
   */
  spouseLegalShareOverride?: number;
  // ===== Phase D §24 분자 보정 (orchestrator → calcInheritanceDeductions 전달) =====
  /** 상속인 외 자가 유증받은 재산의 과세가액 상당액 (§24 1호·§19① B). 미입력 = 협의분할에서 자동 계산(section24-bequest.ts) */
  legateeAmountNonHeir?: number;
  /**
   * §24 2호 — 선순위 상속인의 상속포기로 다음 순위 상속인이 상속받은 재산 가액 (§24 분자 차감).
   * 대습상속(§27 단서 — 선순위 사망·결격으로 그 직계비속이 대신 상속)은 상속포기가 아니므로 대상 아님.
   * 미입력 = 상속포기로 표시한 카드가 있을 때만 자동 계산(`nextRankHeirIds`), 없으면 0. (H-19)
   */
  heirWaiverAmount?: number;
  /** 증여재산공제 합계 (§24 분자 보정용) */
  priorGiftDeductionTotal?: number;
  /** 신고기한 내 재해손실공제 (§24 분자 보정용) */
  disasterLossDeduction?: number;

  // ===== §23 재해손실공제 (2026-06-07, 상증법 §23 + 상증령 §20) =====
  /**
   * §23 재해손실공제 입력. 미제공 시 공제 0.
   * ⚠️ 기존 disasterLossDeduction(§24 3호 분자 보정/§54용)과 완전히 별개 — 명칭 혼동 금지.
   */
  casualtyLoss?: CasualtyLossInput;

  // ===== 영농상속공제 정밀화 (2026-05-21, §18의3 + 시행령 §16) =====
  /**
   * 영농상속 자격·요건 입력. 미제공 시 legacy 호환 (evaluated=false, eligible=true 가정).
   * 신규 사용자는 본 객체 제공 권장.
   */
  farming?: FarmingInheritanceInput;

  // ===== 가업상속공제 정밀화 (2026-05-21, 상증법 §18의2 + 상증령 §15) =====
  /**
   * 가업상속 자격·요건 입력 (Phase B). 미제공 시 legacy 호환.
   * familyBusinessDirectAmount 제공 시 본 객체 무시 (Phase E escape hatch).
   * EstateItem 자동 합산은 orchestrator에서 InheritanceTaxInput.estateItems 직접 사용.
   */
  familyBusiness?: FamilyBusinessInheritanceInput;

  // ===== 동거가족 인적공제 (2026-06-05, §20 P1 — 시령 §18①) =====
  /**
   * 비상속인 동거가족(부양 직계존비속·형제자매) — §20①2~4호 미성년·연로자·장애인공제 대상.
   * 옵션 B: heirs[]와 별도 배열(법정상속분·§21② 오염 0). calcPersonalDeductions 3rd 인자로 전달.
   */
  cohabitantDependents?: CohabitantDependent[];

  // ===== §21① 단서 무신고 일괄공제 5억 고정 (2026-06-07, 계획 inheritance-numeric-gaps §1) =====
  /**
   * 완전 무신고(§67 정기신고·국기법 §45의3 기한후신고 모두 없음) 여부.
   * true면 §21① 단서로 일괄공제 5억 고정(기초+인적이 5억 초과해도 5억). 미입력=정기신고 간주(false).
   * ★ Pre-Do stub (2026-06-07): 타입만 추가, 엔진 분기 미구현 — anchor 실패 확보용.
   */
  isUnfiled?: boolean;
  /**
   * 2020.1.1. 전 기한후신고 — §21① 단서로 일괄공제 5억 고정(`isLumpSumFixedByLateFiling`).
   * 오케스트레이터가 filingPenalty에서 파생해 덮어쓴다. ⑫에는 두지 않는다(클라이언트 값은 지워진다).
   */
  lateFiledBefore2020?: boolean;

  // ===== Phase 3 (2026-06-07) — G4 §23의2① 주택부수토지 면적한도 =====
  /**
   * §23의2①(소득세법 §89①3호 준용) 주택부수토지 실제 면적 (㎡).
   * - 아파트·공동주택가격은 부수토지 포함이므로 입력 불필요.
   * - 단독주택은 건물·토지를 합친 한 주택 카드에 넣고, 토지가 배율 한도를 넘을 때 채운다(토지를 다른 카드로 나누면
   *   그 가액이 상속주택가액에 들어가지 않는다).
   * - 미입력 시 차감 없음 (자동 안분 fallback 금지 정책 부합).
   * - 면적 2칸·지역·토지 기준시가·건물 기준시가 다섯 칸 전부 또는 전무 입력. 일부만 입력하면 ⑧·⑫가 막는다.
   */
  ancillaryLandArea?: number;

  /**
   * 건물 정착 면적 (㎡) — 소득세 시행령 §154⑦ 배율 계산의 분모.
   * "건물이 정착된 면적에 지역별로 대통령령으로 정하는 배율을 곱하여 산정한 면적".
   * ancillaryLandArea·ancillaryLandRegion과 함께 전부 입력 또는 전부 미입력.
   */
  buildingFootprintArea?: number;

  /**
   * 주택부수토지 지역 구분 — 소득세 시행령 §154⑦ 배율 결정.
   * - metro_residential_commercial_industrial: 수도권 주거·상업·공업지역 → 3배 (§154⑦1호가, 2022.1.1. 전 상속은 5배)
   * - metro_green: 수도권 녹지지역 → 5배 (§154⑦1호나)
   * - non_metro: 수도권 밖 도시지역 → 5배 (§154⑦1호다)
   * - other: 그 밖의 토지 → 10배 (§154⑦2호)
   * ancillaryLandArea·buildingFootprintArea와 함께 전부 입력 또는 전부 미입력.
   */
  ancillaryLandRegion?: AncillaryLandRegion;

  /**
   * 부수토지 전체의 기준시가 (개별공시지가 × 면적, 원). 주택 평가액 중 토지 몫을 정하는 비율에 쓴다(`cohabitLandValue`).
   * 초과분은 토지 몫에서만 빼고 건물분은 보존한다. 토지·건물을 나눠 감정했으면 토지 감정가액.
   */
  ancillaryLandStdPrice?: number;

  /** 건물 기준시가 (국세청 건물 기준시가, 원) — 위 비율의 나머지. 토지·건물을 나눠 감정했으면 건물 감정가액. */
  ancillaryBuildingStdPrice?: number;
}

/** 상속공제 계산 결과 */
export interface InheritanceDeductionResult {
  basicDeduction: number;
  spouseDeduction: number;
  personalDeductionTotal: number;
  lumpSumDeduction: number;
  financialDeduction: number;
  cohabitationDeduction: number;
  farmingDeduction: number;
  /** 영농상속공제 상세 (2026-05-21, §18의3 정밀화). farming 미입력 시 evaluated=false. */
  farmingDetail?: FarmingDeductionDetail;
  familyBusinessDeduction: number;
  /** 가업상속공제 상세 (2026-05-21, §18의2 정밀화). familyBusiness 미입력 시 undefined (legacy). */
  familyBusinessDetail?: FamilyBusinessDeductionDetail;
  /** §24 종합한도 적용 후 최종 공제액 */
  totalDeduction: number;
  /** 일괄공제 vs 개별공제 선택 근거 */
  chosenMethod: "lump_sum" | "itemized";
  /** §21② 배우자 단독상속 → 일괄공제 배제 여부 (true면 chosenMethod="itemized" 강제) */
  lumpSumExcludedBySpouseSoleHeir?: boolean;
  /** §21① 단서 — 무신고로 일괄공제 5억 고정 여부 (★ Pre-Do stub 2026-06-07, 엔진 미구현) */
  lumpSumForcedByUnfiled?: boolean;
  breakdown: CalculationStep[];
  appliedLaws: string[];
  // ── 계산 근거 detail (2026-05-31 신설) ──────────────────────────
  /** ① §21 일괄 vs 항목별 비교 detail */
  lumpSumComparisonDetail?: LumpSumComparisonDetail;
  /** ③ §19 배우자공제 계산 근거 detail */
  spouseDeductionDetail?: SpouseDeductionDetail;
  /** ④ §22 금융재산공제 계산 근거 detail (rows[]는 orchestrator 주입) */
  financialDeductionDetail?: FinancialDeductionDetail;
  /** ⑤ §23의2 동거주택공제 계산 근거 detail */
  cohabitDeductionDetail?: CohabitDeductionDetail;
  /** ⑥ §24 종합한도 계산 근거 detail */
  deductionLimitDetail?: DeductionLimitCeilingDetail;
  /** §24 한도 적용 전 공제 합계 (rawTotal — UI 표시용) */
  rawTotalDeduction?: number;
  /** ② §20 그 밖의 인적공제 4종 계산 근거 detail (G7 echo) */
  personalDeductionDetail?: PersonalDeductionDetail;
  /** §23 재해손실공제 공제액 (top-level — 부표3 ㉘ 데이터 소스, deductionDetail 경유) */
  casualtyLossDeduction: number;
  /** §23 재해손실공제 계산 근거 detail */
  casualtyLossDeductionDetail?: CasualtyLossDeductionDetail;
}

// ============================================================
// 증여공제 입력 (gift-deductions.ts)
// ============================================================

/** 증여자와 수증자의 관계 */
export type DonorRelation =
  | "spouse"
  | "lineal_ascendant_adult"    // 성인 직계존속
  | "lineal_ascendant_minor"    // 미성년자 직계존속
  | "lineal_descendant"         // 직계비속
  | "other_relative"            // 기타 친족 — §53 제4호(4촌 이내 혈족·3촌 이내 인척)
  /**
   * 비친족·타인 — §53 각 호 **어디에도 해당하지 않는** 증여자.
   *
   * §53 본문은 "다음 각 호의 어느 하나에 해당하는 사람으로부터"라는 **한정 열거**이고
   * 잔여조항이 없다. 종전에는 이 값이 없어 비친족을 `other_relative`(제4호 1천만원)로
   * 접을 수밖에 없었고, 그것이 곧 과소과세였다.
   */
  | "none";

/** 증여공제 입력 */
export interface GiftDeductionInput {
  donorRelation: DonorRelation;
  /** 혼인 공제 (§53의2) — ≤ 1억 */
  marriageExemption?: number;
  /** 출산 공제 (§53의2) — ≤ 1억 */
  birthExemption?: number;
  /** 10년 이내 동일인(동일 관계 그룹)에 대한 기사용 공제 합산 */
  priorUsedDeduction?: number;
  /**
   * 2002.12.31. 이전 배우자 증여에서 공제받은 금액 — 배우자 · 증여일 2003~2007일 때만 읽는다.
   * 법률 제6780호 부칙 §10: 그 금액이 3억원을 넘으면 배우자 한도는 그 금액이다(max(3억, 이 값) · 최대 5억).
   * 합산 회차에는 공제액 칸이 없어 「가액 − 과세표준」으로 역산하지 않는다. ⑧·⑫는 해당 조건에서 공란을 차단한다.
   */
  spouseDeductedBefore2003?: number;
  /**
   * §53의2③ 수증자 통산 기공제액 (혼인+출산 합산 한도 1억).
   * 과거 증여에서 이미 적용된 §53의2 공제 누계액.
   * 미입력(undefined) 시 0으로 처리 — 기존 동작 100% 보존.
   * 상증법 §53의2③: "이미 공제받았거나 받을 금액을 합한 금액이 1억원을 초과하는
   * 경우 그 초과분은 공제하지 아니한다."
   */
  priorUsedMarriageBirthDeduction?: number;
  /**
   * 상증령 §46①2호 — 같은 날 *다른 동일인 그룹*으로부터 받은 동시증여.
   * 각 항목 = 한 동일인 그룹의 합산 과세가액 + 그 그룹의 donorRelation.
   * 같은 동일인(부·모)은 현재 신고 grossGiftValue에 이미 합산되므로 여기 넣지 않음.
   * 3-state: undefined=동시증여 없음 / []=ON 빈 / [...]=데이터.
   * 안분 그룹 키 = donorRelation (현재 신고와 같은 관계인 항목만 분모에 합산).
   * taxableValue = 그 건의 **합산 후** 증여세과세가액 V_j (사전증여 합산분 포함 — 교재 방식, §53 분모).
   * currentTaxableValue = 그 건의 금번 순 과세가액(사전증여 제외) — §53의2 안분 분모용. 미지정 시 taxableValue.
   * priorUsedDeduction = 그 건의 「이 건에 합산되지 않는 증여에서 받은 공제」 U_j — 캡 초과분 재배분(같은 풀 피어의 D_j·R_j 도출)용.
   *   currentTaxableValue·priorUsedDeduction 둘 다 있는 피어만으로 구성된 풀에서만 재배분한다(하나라도 없으면 재배분 안 함).
   *   오케스트레이터(`gift-simultaneous.ts`)가 주입하는 엔진 내부 값 — API 입력 필드가 아니다.
   */
  simultaneousGifts?: Array<{
    donorRelation: DonorRelation;
    taxableValue: number;
    currentTaxableValue?: number;
    priorUsedDeduction?: number;
    /** 피어의 합산 사전증여 중 당시 미공제분 — 오케스트레이터가 채운다 */
    priorUndeductedAmount?: number;
  }>;
}

/** 동시증여 안분 산출근거 (상증령 §46①2호) — echo */
export interface GiftApportionment {
  /** 분모 = 합산 후 과세가액(V_i) + 같은 donorRelation 동시 건의 합산 후 과세가액 합 */
  denominator: number;
  /** 이 건의 합산 후 증여세과세가액 (V_i) — 안분 분자 */
  currentTaxableValue: number;
  /** 합산되는 사전증여 때 받은 공제 D_i = min(P_i, 한도 − 기사용) — §46①1호 순차 공제분 */
  priorDeduction: number;
  /** 안분 대상 잔여한도 R_i = max(0, 한도 − 기사용 − D_i) */
  remainingLimit: number;
  /** 안분액 = floor(R_i × V_i / denominator). 공제 = min(V_i, D_i + 안분액) */
  apportionedAmount: number;
  /**
   * 캡 초과분 재배분액(양수 — 같은 풀의 캡 걸린 건이 못 쓴 몫을 이 건이 V 비율로 더 받은 금액).
   * 재배분이 없으면 undefined. 공제 = min(V_i, D_i + 안분액 + 재배분액).
   */
  redistributedAmount?: number;
  /** D_i + 안분액(+ 재배분액) < V_i → 안분 실효(true). 아니면 각자 전액(false) */
  binding: boolean;
  /** §53의2 혼인·출산공제 동시증여 안분 후 한도(Phase 2). 혼인/출산공제 미요청 시 undefined */
  marriageBirthApportionedLimit?: number;
}

/** 증여공제 계산 결과 */
export interface GiftDeductionResult {
  relationDeduction: number;
  marriageBirthDeduction: number;
  totalDeduction: number;
  breakdown: CalculationStep[];
  appliedLaws: string[];
  /**
   * 앞 회차에서 이미 공제받은 §53의2 혼인·출산 공제를 이번 증여재산공제에 다시 뺀 금액(부표 3 ⑨, 최대 1억원).
   * `marriageBirthDeduction`은 이번 회차 몫(⑭)만이다. 0이면 생략.
   */
  priorMarriageBirthReapplied?: number;
  /** 위 금액에 기여한 앞 회차 중 증여자가 이번 증여자와 다른 사람(부↔모)이 있음 — 결과 화면 「확인 필요」 안내용 */
  priorMarriageBirthCrossDonor?: boolean;
  /** §46①2호 안분 산출근거 — 동시증여 없을 땐 undefined (회귀 보존) */
  apportionment?: GiftApportionment;
  /** 입력값을 반영하지 않은 사유 안내(§53의2 시행 전 증여) — 없으면 undefined */
  warnings?: string[];
}
