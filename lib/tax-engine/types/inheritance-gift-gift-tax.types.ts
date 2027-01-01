/**
 * 증여세 메인 엔진 Input / Output 타입.
 * 800줄 정책으로 `inheritance-gift.types.ts`(barrel)에서 분리 — 기존 import 경로는 barrel re-export로 유지.
 */
import type { NomineeAggregationDetail } from "../gift-nominee-trust-era";
import type { GiftDisasterLossItemDetail } from "../deductions/gift-disaster-loss-deduction";
import type {
  TaxResultMeta,
  DonorRelation,
  GiftDonorRelation,
  DonorGroup,
  EstateItem,
  ExemptionCheckedItem,
  PriorGift,
  GiftDeductionInput,
  GiftDeductionResult,
  GiftTaxCreditInput,
  TaxCreditResult,
  PropertyValuationResult,
  GenerationSkipSurchargeDetail,
  PriorGiftCreditDetail,
  FilingFormRow,
  AppraisalFeeInput,
  AppraisalFeeResult,
  FamilyBusinessAssetEquivalentDetail,
} from "./inheritance-gift.types";

/** 증여세 계산 입력 전체 */
export interface GiftTaxInput {
  giftDate: string; // ISO date
  donorRelation: DonorRelation;
  /**
   * 금번 증여자 (필수 — 동일인 §47 합산 그룹화 + §57 적용 판정).
   * Phase A 도입. 외부 호출자 일괄 갱신 필요.
   */
  donor: GiftDonorRelation;
  giftItems: EstateItem[];
  /** 비과세 체크리스트 항목 (§46·§46의2) — ExemptionChecklist 컴포넌트 출력 */
  exemptions?: ExemptionCheckedItem[];
  priorGiftsWithin10Years: PriorGift[];
  /**
   * 세대생략 증여 여부 — donor === "grandparent" 에서 자동 도출 가능.
   * 명시 입력 시 그 값 우선 (예외 케이스 대비).
   */
  isGenerationSkip: boolean;
  /** 수증자 미성년 여부 (세대생략 20억 초과 40% 기준) */
  isMinorDonee: boolean;
  /**
   * §57① 단서 — 증여자의 최근친(最근친)인 직계비속이 사망하여,
   * 그 사망자의 최근친인 직계비속이 증여받은 경우 → 세대생략 할증 미적용.
   *
   * 예: 조부(증여자) → 손자(수증자), 부(父)가 이미 사망한 경우.
   *
   * true 시 donorGroup=B이어도 §57① 할증 전액 배제.
   * 상속세 Heir.isSubstituteInheritance와 동일 개념의 증여세 버전.
   * 미입력(undefined/false) 시 기존 동작 100% 보존.
   */
  isSubstituteGift?: boolean;
  deductionInput: GiftDeductionInput;
  /**
   * 🔴 G-07 B1: 신고불성실가산세 축 — 「국세기본법」 §47의2·§47의3.
   *
   * 미입력이면 가산세를 산출하지 않는다(종전 동작 100% 보존). `creditInput.isFiledOnTime`은
   * §69 신고세액공제 축이라 **별개다** — 폼의 3-state 하나에서 ④가 둘을 파생한다.
   */
  filingPenalty?: import("../inheritance-gift-penalty").InheritanceGiftPenaltyInput;
  creditInput: GiftTaxCreditInput;
  /** 평가기준일 (기본: 증여일) */
  valuationBaseDate?: string;
  /** 감정평가수수료 입력 (§55①·시행령 §46의2 → §20의3 준용) */
  appraisalFee?: AppraisalFeeInput;
  /** 분납 신청 여부 (§70②) — 결정세액 1천만 초과 시 별지10호 (52) 연동 */
  applyInstallmentSplit?: boolean;
  /** 분납 희망액 (§70② "이하" 범위 — 미입력 시 최대 분납액) */
  requestedSplitAmount?: number;
  /**
   * 동시증여 추가 건 — 앞선 모든 같은 관계 그룹 건의 증여자와 «다른 사람».
   * true면 §47② 병합 대신 상증령 §46①2호 안분. 부·모와 배우자 그룹에서는 무시한다.
   */
  isDifferentDonorFromEarlier?: boolean;
  /** 증여자가 수증자의 증여세를 대신 납부하는지 (대납 — §36 채무면제 재차증여) */
  donorPaysGiftTax?: boolean;
  /**
   * 증여자가 §4의2⑥ 연대납세의무자로서 대납하는지.
   * true: 재차증여 아님(국세청 해석 [207328]) → gross-up 미적용.
   * false/undefined: 비연대 대납 → §36 재차증여 → gross-up 적용.
   */
  donorHasJointLiability?: boolean;
  /**
   * 수증자가 본인 부담으로 납부하는 증여세액(원). 증여자는 (총세액 − 이 금액)인 부족분만 대납.
   * 미입력/0 = 증여자 전액 대납(기존 동작). donorPaysGiftTax=true 일 때만 유효.
   * §36 재차증여는 증여자가 실제 변제한 부족분(D)뿐 → gross-up 가산분 = max(0, finalTax − doneePaidGiftTax).
   */
  doneePaidGiftTax?: number;
  /**
   * 내부 전용 — calcGiftTaxWithDonorPaidTax가 반복 회차에서 주입하는 대납 가산분.
   * Zod·UI·API 노출 금지. 외부 호출자 직접 세팅 금지.
   */
  _donorPaidTaxAddition?: number;
}

/** 가업승계 특례 연도 걸친 합산 — 회차 몫 하나의 세액(gift-family-business-cross-era-tax.ts) */
export interface GiftSpecialRatePortion {
  /** 그 회차 증여일 */
  giftDate: string;
  /** 이번 증여 회차인가 */
  isCurrent: boolean;
  /** 그 회차 몫 과세표준 */
  taxBase: number;
  /** 저율(10%) 몫 */
  lowBase: number;
  /** 고율(20%) 몫 */
  highBase: number;
  /** 그 회차 증여일 구간의 저율 문턱 — 없으면 undefined(2014년 이전 단일 10%) */
  threshold?: number;
  lowRate: number;
  highRate?: number;
  /** 몫 세액 = 저율 몫 × 저율 + 고율 몫 × 고율 */
  tax: number;
}

/** 증여세 계산 결과 전체 */
export interface GiftTaxResult extends TaxResultMeta {
  /** 증여재산가액 (평가 후) */
  grossGiftValue: number;
  /** 비과세 차감액 */
  exemptAmount: number;
  /** 동일인 10년 합산 증여가액 */
  aggregatedGiftValue: number;
  /** 증여재산공제 */
  totalDeduction: number;
  /** 과세표준 (§55② 과세최저한 미만이면 0 — 증여일 2004.1.1.부터 50만원, 그 전 20만원) */
  taxBase: number;
  /** 산출세액 ⑦ */
  computedTax: number;
  /**
   * 세대생략 할증액 (Phase A 의미 재정의):
   *   - 단독 신고 (priorGifts=0) 시: ⑧ surchargeBase 와 동일
   *   - 합산 신고 시: ⑫ additionalSurcharge (추가 할증세액)
   * filingFormRows·결과 카드에는 generationSkipSurchargeDetail 사용.
   */
  generationSkipSurcharge: number;
  /** 세액공제 합계 */
  totalTaxCredit: number;
  /** 결정세액 ⑫(사례1) 또는 ⑱(사례2) */
  finalTax: number;
  deductionDetail: GiftDeductionResult;
  creditDetail: TaxCreditResult;
  valuationResults: PropertyValuationResult[];
  // ===== Phase A 신규 detail =====
  /** 현재 증여자의 그룹 분기 추적용 (A~G) */
  donorGroup: DonorGroup;
  /** ⑫ 추가 할증세액 (단독 신고면 0, 합산 신고 시 §57 한도 차감 후 잔여) */
  additionalGenerationSkipSurcharge: number;
  /** §57 할증과세 세부 (donorGroup=B 일 때만 not null) */
  generationSkipSurchargeDetail: GenerationSkipSurchargeDetail | null;
  /**
   * §57① 단서 적용 여부 echo (표시 전용 — 산식 무변경).
   * isSubstituteGift=true 로 할증이 배제된 경우에만 true.
   * undefined/false = 단서 미적용 (일반 케이스).
   * Map 금지 — Record/원시값만 사용 (memory: feedback_engine_result_map_json_loss).
   */
  generationSkipProvisoApplied?: boolean;
  /** §58 안분 한도 세부 (priorGifts 그룹 일치 1건 이상일 때만 not null) */
  priorGiftCreditDetail: PriorGiftCreditDetail | null;
  /** 신고서 양식 표 행 (12행 사례1 / 18행 사례2) — 후속 PR에서 besshi10Rows 로 대체 예정 */
  filingFormRows: FilingFormRow[];

  // ===== 별지 제10호서식 <개정 2026. 3. 20.> 표시 전용 (default 0, 회귀 영향 없음) =====
  publicInterestExclusion?: number;  // ⑲ §48 공익법인 출연재산가액
  publicTrustExclusion?: number;     // ⑳ §52 공익신탁 재산가액
  disabledTrustExclusion?: number;   // ㉑ §52의2 장애인 신탁 재산가액
  debtAssumed?: number;              // ㉒ §47 채무액 (부담부증여 — 본 PR 범위 외)
  disasterLossDeduction?: number;    // ㉛ §54 재해손실공제 (일반 스트림 몫 — 과세표준에서 뺀 금액)
  appraisalFeeDeduction?: number;    // ㉝ 감정평가수수료 (500만원 한도)
  appraisalFeeDetail?: AppraisalFeeResult;  // 호별 내역·경고 (결과 ▼펼침)
  interestEquivalent?: number;       // ㊴ 이자상당액
  museumDeferredTax?: number;        // ㊵ §75 박물관자료 등 징수유예세액
  underreportPenalty?: number;       // ㊼ 국기법 §47의2·§47의3
  latePaymentPenalty?: number;       // ㊽ 국기법 §47의4 (🔴 B3 — 산출)
  /** 🔴 G-07 B3: 납부지연가산세 산출근거 — 미납세액·산정일수·이자율 구간·§47의4③ 적용제외 */
  latePaymentPenaltyDetail?: import("../inheritance-gift-penalty").InheritanceGiftLatePaymentResult;
  publicInterestPenalty?: number;    // ㊾ 상증법 §78③~⑮ 공익법인 등 관련 가산세 (범위 밖)
  /**
   * 🔴 G-07 B1: 신고불성실가산세 **산출근거** — 「국세기본법」 §47의2·§47의3.
   * 기준금액·세율·§48②2호 감면·§47의3④1호 적용제외를 담는다. 미입력이면 undefined.
   */
  filingPenaltyDetail?: import("../inheritance-gift-penalty").InheritanceGiftPenaltyResult;
  /**
   * 🔴 G-07 B1: **총 납부세액** = `finalTax`(결정세액) + 가산세. 가산세가 0이면 `undefined`
   * (= `finalTax`와 같다).
   *
   * 🔑 `finalTax`는 **결정세액 그대로 둔다** — 별지9호 ㉔·별지10호 ㊳ 축이고 연부연납·분납
   *    산정 base 이며 19,000건 넘는 anchor 가 그 의미에 걸려 있다. 별지10호 ㊿
   *    「자진납부할 세액(합계액)」이 `㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾`이므로 **그 칸이 이 값**이다.
   */
  totalPayableWithPenalty?: number;
  installmentPayment?: number;       // (51) §71 연부연납
  /**
   * (52) §70② 분납 합계 — 결정세액(가산세 제외) 합계 기준. 스트림이 둘 이상이면 별지10호는 일반분 몫만 담으므로
   * (52)를 「—」로 두고 이 값은 결과 화면 분납 카드가 쓴다. 2019+ 명의신탁 몫은 그 몫 결정세액 기준으로 따로 더한다.
   */
  cashDeferred?: number;
  /**
   * 일반분·특례분·합산배제분·명의신탁분(2019+)이 한 계산에 둘 이상 있을 때만 — 서식(신고)별 결정세액·가산세 몫.
   * 몫의 결정세액 합 = `finalTax`, 몫의 가산세 합 = `underreportPenalty + latePaymentPenalty`.
   * 한 스트림뿐이면 undefined(종전 동작). 명의신탁 몫에는 그 몫의 분납(`installment`)이 붙는다.
   */
  penaltyStreams?: import("../gift-penalty-streams").GiftPenaltyStreamShare[];
  /** 별지 제10호서식 좌·우 컬럼 행 배열 (총 38행) — UI는 본 배열만 읽음 */
  besshi10Rows: FilingFormRow[];

  /** 2004~2018 명의신탁 증여의제만의 신고 — §47② 합산 근거 echo (일반 스트림). 그 밖에는 undefined */
  nomineeAggregationDetail?: NomineeAggregationDetail;

  aggregationExcludedDetail?: { classes?: ("general" | "nominee_trust" | "deemed_profit")[]; grossValue: number; taxBase: number; computedTax: number; generationSkipSurcharge: number; totalCredit: number; finalTax: number; breakdown: { label: string; amount: number; lawRef?: string; note?: string }[]; /** 과소신고의 신고분 산식 echo */ filingCreditReported?: import("./inheritance-tax-credit.types").FilingCreditReportedDetail }; // §47① 합산배제 별도 스트림 echo

  // ===== 조특법 특례 2-스트림 분리과세 결과 (2026-06-11) =====
  /**
   * 특례 스트림 세액 (§30의5·§30의6 해당분).
   *
   * 법령 근거:
   *   §30의5: 창업자금 — 5억 공제, 10% 단일세율, §69 배제
   *   §30의6: 가업승계 — 10억 공제, 120억 이하 10%/초과 20%, §69 배제
   *   과거 특례 prior 합산(창업자금 §30의5①후단 · 가업승계 별지 제10호의2서식 부표 2 ⑦), 기납부 특례세액 차감(상증법 §58)
   *
   * specialTreatment 미선택 시 0.
   * Map 금지 — Record/원시값만 사용 (memory: feedback_engine_result_map_json_loss).
   */
  specialStreamTax?: number;

  /**
   * 적용 특례 유형 echo — "startup"(§30의5 창업자금) / "family_business"(§30의6 가업승계).
   * 연부연납 안내 §71②2호가 15년 구분(family_business)용 (M-3). 특례 미선택 시 undefined.
   */
  specialTreatmentType?: "startup" | "family_business";

  /**
   * 특례 요건 충족 echo — 연령(§30의5①·§30의6①)·창업자금 투자 완료·가업 영위 10년을 모두 갖춰 특례 스트림이 성립했는가.
   * false면 특례 자산 전액을 일반 증여세로 계산했다. 연부연납 §71②2호가 15년은 이 값이 true인 가업승계만. 특례 미선택 시 undefined.
   */
  specialTreatmentEligible?: boolean;

  /**
   * 일반 스트림 세액 (§47·§53·§56·§57·§58·§69 일반 과세).
   *
   * specialTreatment 미선택 시 computedTax와 동일(단일 스트림).
   * 혼합 증여(특례+일반) 시 일반 자산 분 세액만.
   */
  ordinaryStreamTax?: number;

  /**
   * 특례 스트림 기반 합산 과세가액 (별지 표시·결과뷰용).
   *
   * = 신규 특례 자산가액 + 과거 특례 prior 가액(기간무관 합산)
   * specialTreatment 미선택 시 undefined.
   */
  specialStreamAggregatedValue?: number;

  /**
   * 특례 스트림 한도 안 과세가액 = min(합산 과세가액, 증여일 구간 한도) (조특법 §30의5①·§30의6①).
   * 결과 ⑦ 특례 세액 산식 줄이 이 값으로 손계산되게 echo한다. 이 필드가 없는 이전 저장 결과는 산식을 풀어 쓰지 않는다.
   * specialTreatment 미선택 시 undefined.
   */
  specialStreamEligibleValue?: number;

  /**
   * 합산한 종전 특례 회차가 낸 증여세액 합계(상증법 §58② 한도 적용 전). 실제로 뺀 금액은 `specialStreamPriorTaxCreditLimit`가
   * 있으면 min(이 값, 한도), 없으면(한도 echo 전 저장 결과) 이 값 그대로다 — 새 소비처(신고서·PDF)는 이 값을 공제액으로 쓰지 말 것.
   * 0이면 undefined.
   */
  specialStreamPriorTaxPaid?: number;

  /**
   * 종전 특례 기납부세액 공제의 상증법 §58② 한도 = floor(특례 산출세액 × 종전 특례분 과세표준 ÷ 특례 과세표준)
   * (gift-special-prior-credit.ts — 사용자 결정 2026-12-21). 뺀 금액 = min(specialStreamPriorTaxPaid, 이 한도).
   * 아래 세 echo와 함께 낸 세액이 있을 때만 싣는다.
   */
  specialStreamPriorTaxCreditLimit?: number;
  /** §58② 분자 — 종전 특례분 과세표준(종전 특례 증여가액 합계 − 가장 최근 종전 회차 증여일 구간 공제) */
  specialStreamPriorAddedTaxBase?: number;
  /** §58② 한도 산식의 특례 산출세액(기납부 공제 전) */
  specialStreamComputedTax?: number;
  /** §58② 분모 — 특례 과세표준 */
  specialStreamTaxBase?: number;

  /**
   * 가업승계 특례 — 세율 구간이 다른 종전 특례분을 합산해 회차마다 그 증여일 구간 세율을 쓴 회차 몫(증여일 순, 마지막이 이번 증여분 —
   * 조특법 법률 제19199호 부칙 §35①·제19936호 부칙 §38① · 사전-2024-법규재산-0526). 결과 ⑦ 회차별 산식 줄. 아니면 undefined.
   */
  specialStreamRatePortions?: GiftSpecialRatePortion[];

  /**
   * 특례 과세표준에서 뺀 감정평가수수료(상증법 §55① — 조특법 §30의5⑬·§30의6⑤, 별지 제10호의2서식 ㉔).
   * 수수료를 쓸 수 있는 쪽이 특례분뿐일 때만 특례가 맡는다(사용자 결정 2026-12-18). 0이면 undefined.
   * `appraisalFeeDeduction`(별지 제10호 ㉝ — 일반분)에는 들어가지 않는다.
   */
  specialStreamAppraisalFee?: number;

  /**
   * 특례 과세표준에서 뺀 §54 재해손실공제(별지 제10호의2서식 ㉓ — ㉕ = ㉑ − ㉒ − ㉓ − ㉔). 특례 자산 손실이 특례분으로 간 경우만,
   * 0이면 undefined. 일반분 §54는 `disasterLossDeduction`(별지 제10호 ㉛)이다.
   */
  specialStreamDisasterLoss?: number;

  /**
   * 재산별 §54 재해손실공제 내역(공제를 입력한 재산만). `netDeduction`은 재산 평가액 상한·기한 판정 뒤 값이고,
   * `stream`은 어느 신고서에서 뺐는지(합계가 스트림 잔액을 넘으면 스트림 합계 `disasterLossDeduction`·`specialStreamDisasterLoss`가 잘린다 — 재산별 `netDeduction`은 잘리지 않고, 스트림 합계가 정본).
   */
  disasterLossDetail?: GiftDisasterLossItemDetail[];

  /**
   * 특례 스트림 §47① 인수 채무 (한도 차감 적용분 = min(특례 자산 채무, 특례 자산가액)).
   *
   * 별지 ㉒ debtAssumed는 일반 스트림 채무만 담으므로(besshi10·결과뷰 요약 = 일반 스트림 컨텍스트),
   * 특례 자산 부담부증여 채무는 본 필드로 분리하여 2-스트림 카드에 표시한다.
   * 채무 0 또는 특례 미선택 시 undefined.
   */
  specialStreamDebt?: number;

  /**
   * 특례 자산 인수 채무 중 특례 자산가액(가업승계는 가업자산상당액)을 넘어 일반 스트림에서 뺀 금액.
   * §47①은 인수 채무 전액을 빼므로 초과분을 버리지 않는다(debtAssumed에 포함). 특례 적격일 때만, 0이면 undefined.
   */
  specialStreamDebtExcessToOrdinary?: number;

  /**
   * 특례 스트림에 귀속돼 과세된 자산 id echo (RO2612 B2-04) — 특례 적격일 때만, 미적격·특례 미선택은 undefined.
   * 이 자산들은 별지 제10호의2서식 부표로 신고하므로 기본세율 신고용 부표1(별지 제10호서식 부표 1) 본문에 싣지 않는다
   * (별지 제10호서식 작성방법 5: ⑰ = 부표1 ⑨ + 특례 한도 초과분). valuationResults에는 그대로 남는다(평가 산출근거 표시용).
   */
  specialStreamItemIds?: string[];

  /**
   * U-17 가업자산상당액 echo (조특법 §30의6① · 조특령 §27의6⑩ → 상증령 §15⑤2호 준용, 기준일=증여일).
   * 가업승계 특례 적격 + 법인 총자산 입력 특례 주식이 있을 때만 채운다(그 밖에는 undefined).
   *   familyBusinessAssetEquivalent    — 특례 스트림에 넣은 주식가액 합계(가업자산상당액)
   *   familyBusinessNonBusinessPortion — 사업무관자산 비율분 합계(일반 스트림 이관분)
   *   familyBusinessAssetEquivalentDetail — 주식별 산식(법인마다 비율이 달라 스칼라 비율은 두지 않는다)
   */
  familyBusinessAssetEquivalent?: number;
  familyBusinessNonBusinessPortion?: number;
  familyBusinessAssetEquivalentDetail?: FamilyBusinessAssetEquivalentDetail[];

  /**
   * @deprecated 조특법 특례 2-스트림 분리과세(2026-06-11) 이후 의미 없음.
   *
   * 이전 구조: "절감액 공제" 방식 — 일반 산출세액에서 특례세액을 공제.
   * 신규 구조: 특례 자산은 처음부터 특례 스트림(10%/20%)으로만 계산되므로
   *            "일반 산출세액"이 존재하지 않음. 본 필드는 0으로 고정됨.
   *
   * creditDetail.specialTreatmentCredit은 항상 0.
   * 특례 세액은 specialStreamTax 필드로 접근할 것.
   */
  _deprecatedSpecialTreatmentCredit_alwaysZero?: never;

  /**
   * 금번 증여 순 과세가액 (echo — 2-pass 동시증여 안분 분모 산출용).
   * = max(0, grossGiftValue − exemptAmount − assumedDebtTotal)
   * gift-tax.ts STEP 3 계산값을 노출. 산식·계산 영향 0 (echo-field-pattern).
   * calcSimultaneousGifts PASS1에서 정확한 안분 분모를 얻기 위해 사용.
   */
  netCurrentGiftValue?: number;
  /** 합산 사전증여 중 그때 공제받지 못한 금액 (echo — 동시증여 2-pass 입력) */
  priorUndeductedAmount?: number;
  /** 이번 증여에 앞 증여와 합산할 재산이 없어 앞 증여를 가산하지 않음(gift-prior-current-stream.ts) — 결과 표시용. 옛 이력은 undefined */
  priorGiftsNotAggregated?: boolean;

  /**
   * 대납 gross-up 상세 (echo — UI 표시 전용, 미적용 시 applied=false).
   * Map 금지 — Record/원시값만 사용 (memory: feedback_engine_result_map_json_loss).
   */
  donorPaidTaxGrossUp?: {
    /** gross-up 적용 여부 */
    applied: boolean;
    /** 미적용 사유 (applied=false 시에만) */
    reasonNotApplied?: "joint_liability" | "toggle_off";
    /** 수렴 반복 횟수 (applied=true 시만 의미 있음) */
    iterations: number;
    /**
     * gross-up 전 순증여가액 A = netCurrentGiftValue
     * = max(0, grossGiftValue − exemptAmount − assumedDebtTotal)
     * 공제(§53)는 STEP4에서 차감되므로 여기 미포함.
     */
    originalNetGift: number;
    /**
     * 수렴 후 aggregatedGiftValue V* = A + donorPaidTax(증여자 대납분 D).
     * (사전증여 없으면 = A + D)
     * 과세표준(taxBase)이 아님 — 공제 차감 전 합산 과세가액.
     */
    grossedUpNetGift: number;
    /**
     * 증여자 대납분 D = max(0, 총세액 T* − 수증자 납부 P) (§36 재차증여가액).
     * 부분대납: 수증자가 P를 본인 부담하면 증여자는 부족분만 대납.
     * 전액대납(P=0): D == totalGiftTax.
     * ※ besshi10 ㉓ 역산이 이 값을 차감 — 항상 주입 가산분(addition)과 동일 유지(T* 환원 금지).
     */
    donorPaidTax: number;
    /** 총 결정세액 T* = 수렴 finalTax (= 증여자 대납분 D + 수증자 부담 doneePaidTax). applied=true 시 세팅. */
    totalGiftTax?: number;
    /** 수증자 본인 납부액 = 총세액 T* − 대납분 D (= min(입력 P, T*), roundingGap이 있으면 그만큼 더). applied=true 시 세팅. */
    doneePaidTax?: number;
    /** 반복 계산이 한 금액으로 모이지 않고 두 금액을 오갈 때 수증자가 낸 것으로 본 금액(원 미만 절사 · 보통 1원) */
    roundingGap?: number;
    /** 비대납 결정세액 (비교용 echo) */
    baselineTax: number;
  };

  /**
   * 조특법 §71 농지 감면 상세 (gift-farmland-reduction-71). 미신청 시 null.
   * reductionAmount만 finalTax·§69 base 반영, 나머지 echo. Map 금지(feedback_engine_result_map_json_loss).
   */
  farmlandReductionDetail?: {
    farmlandValue: number; // 금번 감면농지 평가액 합계
    farmlandComputedTax: number; // ㉣ 농지분 산출세액=합산−직전(한도없음,≥0) — 안분 분모
    reductionLimitRemaining: number; // 5년 한도 잔여=max(0,1억−5년기감면)
    reductionAmount: number; // ㉤ 감면세액=min(㉣,잔여)
    reducedFarmlandValue: number; // ㉮ 감면범위=농지 순액×㉤/㉣
    excessFarmlandValue: number; // ㉯ 초과분=농지 순액−㉮
    /** 감면농지에서 인수 채무를 뺀 값(㉣ 안분 분자·㉮ 기준) — `farmlandValue`와 다를 때만 */
    farmlandNetValue?: number;
    /** 5년 1억 한도 조문(증여일 시행본 조특법 §133 ②·③·④). 이 필드 도입 전 저장된 결과엔 없음 → 화면은 「조특법 §133」 */
    limitLawRef?: string;
    cumulative5yrReduction: number; // 5년 누적 감면 echo(1억 도달)
    /**
     * ㉡·㉠·㉣ 안분 분모 echo (RO2612 view-gift-01) — 결과 카드는 이 값을 그대로 쓴다(역산 금지).
     * 손자 영농자녀면 ㉡ = ⑬(⑦ + 할증)·㉠ = 가산재산 ⑦(drop-out·사망 보정 뒤) + Σ 직전 할증, 농지 + 비농지 혼합이면 ㉣ = (㉡ − ㉠) × 농지 순액 / currentTotalGiftValue(증여세 과세가액 — 2027-01-01 전 저장분은 평가액 합계).
     * 이 필드 도입 전 저장된 결과엔 없다 → 화면은 ㉡·㉠·차감세액 행을 그리지 않는다.
     */
    aggregatedComputedTax?: number;
    priorComputedTax?: number;
    currentTotalGiftValue?: number;
    /** 대납 회차만 — 객체: ㉣을 대신 낸 증여세 없는 ㉡·㉠로 정했다 · null: 한도 미달이라 대납액 포함. 이 필드 도입 전 저장분엔 없음 */
    donorPaidExcludedBase?: { aggregatedComputedTax: number; priorComputedTax: number } | null;
  } | null;
}
