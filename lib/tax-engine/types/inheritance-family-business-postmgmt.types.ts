/**
 * 가업상속공제 사후관리(추징) 시뮬레이터 타입 (Phase F 통합)
 *
 * 법령: 상증법 §18의2⑤⑥⑦⑨⑩ + 상증령 §15⑧⑩⑪⑫⑬⑮⑯⑰⑱㉕
 * KoreanLaw MCP 검증 2026-06-04: §18의2(mst=276123)·§15(mst=283637).
 *
 * 산식 헬퍼는 family-business-postmanagement.ts(동결). 본 타입은 orchestrator·UI·API 공용.
 * 계획서: docs/00-pm/inheritance-family-business-postmgmt.plan.md (v3)
 */

import type { FamilyBusinessViolationType } from "../credits/family-business-postmanagement";
import type { PostMgmtExcludedPeriod } from "../deductions/postmgmt-excluded-period";
import type { PostMgmtPeriod } from "../deductions/postmgmt-excluded-period";
import type {
  OriginalReturnForRecapture,
  RecaptureRecalculation,
} from "./inheritance-deduction-detail.types";

/** 사후관리 자산 타입 (EstateItem.category → 매핑) */
export type PostMgmtAssetType = "land" | "building" | "stock" | "other";

/**
 * 가업상속공제 사후관리 트래킹 메타 (계획 §2-1, E1).
 * 가업상속공제 > 0 시에만 채워짐(직접입력 모드 포함). UI 시뮬레이터 prefill 소스.
 */
export interface FamilyBusinessPostMgmtMeta {
  /** 가업상속공제 적용액 (추징 원금) */
  appliedDeduction: number;
  /** 상속개시 당시 상속세 과세표준 (가업상속공제 적용 후) — 추징 재계산 base prefill, §18의2⑤ */
  baseTaxableAmount: number;
  /** 상속개시일(사망일) — 사후관리 5년 가드 prefill, YYYY-MM-DD */
  deathDate: string;
  /** 상속세 신고기한 — 상증법 §67 (사망일이 속하는 달 말일 + 6개월, 국세기본법 §5① 연장 후), YYYY-MM-DD */
  filingDeadline: string;
  /** OFZ 특례 활성 (§15㉕ → §15⑪1호·2호 사후관리 면제 사전 정보) — 가업이 둘 이상이면 전부 특구일 때만 */
  ofzExemptionActive: boolean;
  /** 영위 10년 이상 가업이 둘 이상일 때만 — 순차공제의 기업별 공제분(합 = `appliedDeduction`) */
  businesses?: Array<{ key: number; operatingYears: number; deduction: number; ofzExempt: boolean }>;
  /** 직접입력 모드(usedDirectInput) — 요건 우회 사례도 사후관리 대상 */
  usedDirectInput: boolean;
  /** 가업상속재산 자산 이력 (자산처분 비율 산정 기준) */
  inheritedAssets: Array<{ id: string; value: number; type: PostMgmtAssetType }>;
}

/**
 * §15⑧ 정당사유 enum (계획 §2-2) + 법 §18의2⑤3호 단서(물납).
 * KoreanLaw MCP 검증 — 1호 가~사 7건 + 2호 가~다 3건 + 3호 가~사 7건 + 물납 + OFZ + 5년외.
 */
export type JustifiableReasonCode =
  // §15⑧ 1호 가~사 (자산처분 위반 예외 7건)
  | "expropriation"             // 가. 수용·협의매수·국가지자체 양도·시설개체·사업장이전
  | "state_donation_asset"      // 나. 국가지자체 증여
  | "heir_death"                // 다. 가업상속인 사망
  | "reorganization"            // 라. 합병·분할·통합·법인전환
  | "useful_life"               // 마. 내용연수 도래
  | "industry_change_replace"   // 바. 업종 변경 대체취득
  | "rnd_use"                   // 사. 처분금액 R&D 사용 (조특법 §10)
  // §15⑧ 2호 가~다 (가업 미종사 위반 예외 3건)
  | "heir_death_cessation"      // 가. 가업상속인 사망
  | "state_donation_cessation"  // 나. 국가지자체 증여
  | "military_illness"          // 다. 병역·질병 부득이한 사유
  // §15⑧ 3호 가~사 (지분 감소 위반 예외 7건)
  | "reorg_share_transfer"      // 가. 조직변경 주식 처분
  | "third_party_dilution"      // 나. 특수관계인 외 유상증자 희석
  | "heir_death_succession"     // 다. 상속인 사망 (승계자 종사)
  | "state_donation_share"      // 라. 국가지자체 증여
  | "listing_dilution"          // 마. 상장요건 충족 감자
  | "uniform_capital_decrease"  // 바. 균등 감자
  | "court_decision"            // 사. 법원결정 무상감자·출자전환
  // 법 §18의2⑤3호 단서 (지분 감소) — §73 물납. 상속인이 §22②의 최대주주·최대출자자일 것
  | "payment_in_kind"
  // 자동 면제
  | "ofz_exemption"             // §15㉕ OFZ (§15⑪1·2호 한정)
  | "outside_five_year_period"  // L2 — 상속개시일 + 5년 초과 위반
  // 추징 없음·합산 (면제가 아니라 그 행에 부과액이 없는 사유)
  | "below_disposal_threshold"        // §18의2⑤1호 — 처분 누계 40% 미만
  | "merged_into_threshold_disposal"  // 40% 도달 처분의 산입액에 합산
  | "fraud_act_outside_window"        // §18의2⑧ 행위 기간(상속개시일 전 10년~후 5년) 밖
  | "fraud_act_before_2020";          // 법률 제16846호 부칙 §4 — 2020.1.1. 이후 행위부터 적용

/** 상속개시일 2023.1.1. 전 — 그 전에 사후관리 위반으로 부과받은 이력 (법률 제19195호 부칙 §7②) */
export type Pre2023AssessmentStatus = "none" | "asset_disposal_only" | "other";

/** §15⑪ business_cessation sub-type (OFZ 면제는 1·2호만, 3호 휴/폐업 제외) */
export type CessationSubType = "ceo_not_serving" | "industry_change" | "business_pause";

/** 5년 추적 — 위반 사건 (계획 §2-2) */
export interface ViolationEvent {
  /** 위반 발생일 (ISO date) — 조세포탈·회계부정은 상속인에 대한 형 확정일 */
  date: string;
  /** §18의2⑤ 1~4호 위반 유형 · §18의2⑧2호 */
  type: FamilyBusinessViolationType;
  /** §15⑪ sub-type (type="business_cessation" 한정) */
  cessationSubType?: CessationSubType;
  /** 1호 자산처분 — 이번에 처분한 자산의 상속개시일 현재 가액 (§15⑩2호) */
  disposedAssetValue?: number;
  /** ⑧2호 — 조세포탈·회계부정 행위일 (ISO date) */
  actDate?: string;
  /** 기회발전특구 — 업종 변경이 상증령 별표 업종으로의 변경인지 (§15㉕) */
  ofzListedIndustryConfirmed?: boolean;
  /** 위반한 기업(0 = 주 가업, k = 추가 가업 k번째) — `businesses`가 둘 이상이면 필수 */
  businessKey?: number;
}

/** 가업이 둘 이상일 때 기업 하나의 사후관리 입력 */
export interface PostMgmtBusinessInput {
  key: number;
  /** 이 기업에서 공제받은 금액 */
  deduction: number;
  /** 이 기업의 기회발전특구 요건 충족 (상증령 §15㉕ 후단 「개별 기업별로」) */
  ofzExempt: boolean;
  /** 이 기업의 상속개시일 현재 가업용자산 가액 */
  totalBusinessAssetValue?: number;
  /** 이 기업에서 이미 상속세를 부과받은 처분 자산의 가액 합계 */
  priorAssessedDisposalValue?: number;
}

/** 사용자 명시 정당사유 (위반 인덱스 → 사유코드) */
export interface JustifiableReasonEvent {
  /** input.violations 인덱스 */
  violationRef: number;
  reasonCode: JustifiableReasonCode;
  /** 단서가 있는 사유(§15⑧)의 요건을 갖췄는지 — 아니면 추징 */
  provisoMet?: boolean;
}

/** 월별 정규직 데이터 (§15⑰⑱) */
export interface MonthlyEmploymentData {
  /** YYYY-MM (월 말일 기준) */
  monthEnd: string;
  regularEmployees: number;
  /** 분할·합병 승계 인원 (§15⑱) */
  spinoffMerged?: number;
}

/** 정규직·총급여 트래킹 (§15⑬⑰⑱ + §⑤4호 AND) */
export interface EmploymentTracking {
  /** 상속개시 후 5년 월별 데이터 */
  fiveYearData: MonthlyEmploymentData[];
  /** 직전 2개 과세기간 월별 데이터 (기준) */
  priorTwoYearData: MonthlyEmploymentData[];
  /** 5년간 총급여액의 전체 평균 (연평균, §18의2⑤4호나목) — 합계 아님 */
  fiveYearTotalSalary: number;
  /** 직전 2개 과세기간 총급여액의 평균 (연평균, 기준) */
  priorTwoYearTotalSalary: number;
}

/** 사후관리 추징 시뮬레이터 입력 (계획 §2-2) */
export interface FamilyBusinessPostMgmtInput {
  /** 가업상속공제 적용액 (추징 원금 = 과세가액 산입액의 상한) */
  appliedDeduction: number;
  /**
   * 당초 상속세 신고 내용 (§18의2⑤ 재계산). 산입액을 과세가액에 더하고 §24 한도를 다시 계산한다
   * (`recalcAfterAddback`). 추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준) —
   * 양쪽 모두 §25② 과세최저한(상속개시일 기준) 미만 과세표준이면 0.
   */
  originalReturn: OriginalReturnForRecapture;
  /** 상속개시일(사망일) — §⑤ "상속개시일부터 5년 이내" 가드 기준 (ISO date) */
  deathDate: string;
  /** 상속세 신고기한 (§67 · 국세기본법 §5① 연장 후, ISO date) — 이자상당액 기산 */
  filingDeadline: string;
  /** OFZ 특례 활성 — §15⑪1·2호 자동 면제 (2024.2.29. 이후 상속) */
  ofzExemptionActive: boolean;
  /**
   * 가업이 둘 이상일 때의 기업별 공제분. 둘 이상이면 산입·처분 비율·특구 면제를 위반한 기업 것으로 따지고,
   * `ofzExemptionActive`·`totalBusinessAssetValue`는 쓰지 않는다. `priorAssessedDisposalValue`는 합계(필수 확인용).
   */
  businesses?: PostMgmtBusinessInput[];
  /** 상속개시일 현재 가업용자산의 가액 — 처분 비율의 분모(§15⑩1호). 재차 처분에도 고정 */
  totalBusinessAssetValue?: number;
  /** 이미 상속세를 부과받은 처분 자산의 가액 합계(상속개시일 현재) */
  priorAssessedDisposalValue?: number;
  /** 상속개시일 2023.1.1. 전에만 필요 */
  pre2023AssessmentStatus?: Pre2023AssessmentStatus;
  /** 5년 추적 — 위반 사건 목록 */
  violations: ViolationEvent[];
  /** 사용자 명시 정당사유 */
  justifiableReasons?: JustifiableReasonEvent[];
  /** 정당한 사유로 직접 가업에 종사하지 못한 기간 — 5년에서 뺀다(기본통칙 18의2-15…1). 조세포탈·회계부정 행에는 안 쓴다 */
  excludedPeriods?: PostMgmtExcludedPeriod[];
  /** 정규직·총급여 트래킹 (§15⑬⑰⑱) */
  employmentTracking?: EmploymentTracking;
  /** 양도세 상당액 환원 공제 (§18의2⑩, transfer-tax 측 산정값 수동 입력) */
  cgtCreditAmount?: number;
  /** 국세기본법 **시행령** §43의3② 연 이자율 (현행 0.031 — 시행규칙 §19의3) */
  annualInterestRate: number;
}

/** 위반별 추징 상세 */
export interface PostMgmtViolationDetail {
  event: ViolationEvent;
  /** 이 행에 부과액을 두지 않는지 (정당사유·OFZ·5년외·40% 미만·합산·행위 기간 밖) */
  exempted: boolean;
  /** 면제 사유 (exempted=true 시) */
  exemptionReason?: JustifiableReasonCode;
  /** 추징세액 */
  recapture: number;
  /** 이자상당액 */
  interest: number;
  /** 과세가액 산입액 — 부과한 행만 (부표 6 ㉒) */
  addback?: number;
  /** 이자상당액 일수 — 부과한 행만 (부표 6 ㉙) */
  interestDays?: number;
  /** 2017.1.1. 전 사유 — 이자상당액 규정이 없다 */
  interestNotApplicable?: true;
  /** 행 안내 */
  note?: string;
}

/** 정규직·총급여 4호 판정 결과 */
export interface PostMgmtEmploymentResult {
  /** 5년 평균 정규직 수 */
  fiveYearAvg: number;
  /** 직전 2년 평균 정규직 수 */
  priorTwoYearAvg: number;
  /** 기준 = priorTwoYearAvg × 0.9 */
  threshold: number;
  /** 정규직 수 90% 미달 (§⑤4호 가) */
  employmentDrop: boolean;
  /** 총급여 90% 미달 (§⑤4호 나) */
  salaryDrop: boolean;
  /** 4호 위반 = 가 AND 나 (§⑤4호 "각 목에 모두") */
  bothViolated: boolean;
}

/** 사후관리 추징 시뮬레이터 결과 */
export interface FamilyBusinessPostMgmtResult {
  /** 추징세액 합계 = 상속세(Σ산입액으로 다시 계산한 과세표준) − 상속세(당초 과세표준) (§18의2⑤ 재계산 증가분) */
  totalRecapture: number;
  /** 과세가액 산입액 합계 (echo, 공제액 상한 cap 적용) */
  totalAddback: number;
  /** 이자상당액 합계 */
  totalInterest: number;
  /** 양도세 환원 공제 적용액 (§18의2⑩) */
  cgtCreditApplied: number;
  /** 순 추징세액 = max(0, totalRecapture − cgtCreditApplied) */
  netRecapture: number;
  /** 위반별 상세 */
  perViolationDetail: PostMgmtViolationDetail[];
  /** 당초 공제적용한도액 0원이라 면제 아닌 위반도 추징 0원 — 「공제받은 금액 없음」 */
  noDeductionBenefit?: true;
  /** 누적 산입액으로 §24 한도를 다시 계산한 값 — 산입한 금액이 있을 때만 */
  recalculation?: RecaptureRecalculation;
  /** 정규직·총급여 판정 (employmentTracking 제공 시) */
  employmentResult?: PostMgmtEmploymentResult;
  /** 종전 부과분의 과세가액 산입액 — `totalAddback`에는 들지 않는다 */
  priorAssessedAddback?: number;
  /** 5년에서 뺀 기간이 있을 때만 — 늘어난 만료일과 뺀 날수 */
  managementPeriod?: PostMgmtPeriod;
  /** 법령이 확정해 주지 않아 확인이 필요한 사항 */
  confirmationNeeded?: string[];
  /** 가업용 자산 처분 누계 (종전 부과분 포함) */
  disposalSummary?: PostMgmtDisposalSummary;
  /** 가업이 둘 이상일 때의 기업별 처분 누계 */
  disposalByBusiness?: Array<PostMgmtDisposalSummary & { key: number }>;
}

export interface PostMgmtDisposalSummary {
  total: number;
  priorAssessed: number;
  counted: number;
  thresholdReached: boolean;
}

/** 상속세 수정신고 데이터 (별지 제9호서식 매핑, 계획 §4-4 L13) */
export interface AmendmentReturnData {
  /** 추가 결정세액 */
  additionalDeterminedTax: number;
  /**
   * 🔴 G-41: **이자상당액** — 「가산세」가 아니다.
   *
   * 상증법 §18의2⑤ 후단은 「이자상당액을 그 부과하는 상속세에 **가산**한다」이고 §18의2⑨도
   * 「해당 상속세와 이자상당액을」이라 한다. 별지 제9호서식(2026.3.20. 개정)에서도 ㉖(이자상당액)과
   * ㊴(신고불성실가산세)는 **다른 칸**이다. 구분에 실익도 있다 — 국세기본법 §47의3① 괄호가
   * 이자상당가산액을 과소신고가산세 base 에서 제외한다.
   *
   * ⚠️ 필드명 `interestPenalty` 는 하위호환으로 유지한다(엔진·테스트 소비처 존재).
   *    표시 라벨은 「이자상당액」이어야 한다.
   */
  interestPenalty: number;
  /** 양도세 환원 공제(기납부세액) */
  cgtCreditReceived: number;
  /** 최종 납부세액 = netRecapture + 이자상당액 */
  netPayable: number;
  /** 수정신고 기한 — 사유발생일 속하는 달 말일 + 6개월 (§18의2⑨), YYYY-MM-DD */
  amendmentDeadline: string;
}
