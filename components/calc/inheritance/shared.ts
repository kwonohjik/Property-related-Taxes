/**
 * InheritanceTaxForm shared types — 800줄 정책 분리용.
 */

import type { InstallmentCollateralForm } from "@/lib/calc/collateral-form-data";
import type { ShortTermReinheritPriorForm } from "@/lib/calc/short-term-reinherit-input";
import type { CasualtyLossFormRow } from "@/lib/calc/casualty-loss-form";
import type { ForeignAddressHeirAnswer } from "@/lib/calc/inheritance-gift-filing-deadline";
import { pruneFamilyBusinessHeirs } from "@/lib/calc/family-business-heir-fields";
import type {
  AncillaryLandRegion,
  EstateItem,
  Heir,
  PriorGift,
  PresumedInheritanceItem,
  DebtItem,
  CohabitantDependent,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/exemption-evaluator";
import type { AppraisalFeeFormFields } from "@/lib/calc/appraisal-fee-form";
import { INITIAL_APPRAISAL_FEE_FIELDS } from "@/lib/calc/appraisal-fee-form";
import { priorGiftTaxSourceBeforeDoneeClear } from "@/lib/calc/prior-gift-auto-tax";
import { refreshCorporateHistoryGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { syncPriorGiftsToHeirs } from "@/lib/calc/prior-gift-heir-sync";
import { withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import { parseAmount } from "@/lib/calc/number-parse";
import type { AddressValue } from "@/components/ui/address-search";
import type {
  InheritanceGiftFilingStatus,
  UnderReportExclusion,
} from "@/lib/tax-engine/inheritance-gift-penalty";
import { inheritanceGeneralMaxYears } from "@/lib/tax-engine/credits/installment-payment";
import {
  INITIAL_INSTALLMENT_FB_REQUIREMENTS,
  type InstallmentFbBasis,
  type InstallmentFbRequirementsForm,
} from "@/lib/calc/inheritance-installment-family-business";
import type { CapitalChangeKind } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";
import { isRealIsoDate, localTodayAsUtc, parseISO } from "@/lib/tax-engine/utc-date";

/**
 * 상속개시일 기준 연부연납 일반분 기간 상한(§71②) — 입력 선택지·validate가 같은 엔진 헬퍼를 쓴다.
 * 상속개시일 미입력이면 오늘(결과 카드의 신고기한 산정과 같은 기준).
 */
export function installmentMaxYearsFor(deathDate: string): number {
  return inheritanceGeneralMaxYears(isRealIsoDate(deathDate) ? parseISO(deathDate) : localTodayAsUtc());
}

/** 물납 수납가액 증자·감자 1건 (상증령 §75①1호 · 상증칙 §20의2) — 폼 입력 그대로(문자열) */
export interface PaymentInKindCapitalChangeForm {
  id: string;
  kind: CapitalChangeKind;
  /** 구주식 1주당 신주배정수 / 감자주식수 (소수) */
  ratio: string;
  /** 신주 1주당 주금납입액 / 1주당 지급금액 (원, 유상만) */
  amount: string;
  /** 공모증자·특별법 증자 신주 (증자만) */
  excluded: boolean;
}

export interface FormState extends AppraisalFeeFormFields {
  // Step 0
  decedentName: string;
  decedentResidentNumber: string;
  decedentType: "resident" | "non_resident";
  /**
   * 외국에 주소를 둔 상속인 답 — "some" 한 명이라도 있음 · "all" 상속인 전원 · "" 없음(신고기한 9개월 §67④·별지9호 ⑦).
   * 상속개시일이 2024.3.15. 전이면 「전원」을 묻는다. 물은 뜻을 함께 저장해, 날짜를 바꿔 질문이 달라지면 「한 명이라도」 답을 「전원」으로 쓰지 않는다.
   * 계산에는 `inheritanceFilingAddressOf(form)`로 읽는다.
   */
  foreignAddressHeir: ForeignAddressHeirAnswer;
  deathDate: string;
  /** 피상속인 주소 (Vworld 검색). 선택 입력 — 미입력 시 undefined. 별지9호 ⑪칸에 표시. */
  decedentAddress?: AddressValue;
  // Step 1 — 상속재산 + 추정상속재산
  estateItems: EstateItem[];
  stockItems: EstateItem[];
  presumedItems: PresumedInheritanceItem[];
  // Step 2 — 비과세·장례·채무 (legacy + 신규 debtItems)
  exemptionItems: ExemptionCheckedItem[];
  /** 일반 장례비(식대·제수 등, 봉안 제외) — 상증령 §9②1호. clamp [500만, 1천만] */
  funeralExpense: string;
  /** 봉안시설·자연장지 비용 — 상증령 §9②2호. min(실제, 500만). 미입력이면 "" */
  funeralBonganExpense: string;
  /**
   * @deprecated funeralBonganExpense 사용. legacy 이력 복원 하위호환용.
   * funeralBonganExpense === "" 이고 true이면 구 로직 fallback.
   */
  funeralIncludesBongan: boolean;
  debts: string;
  /**
   * 채무·공과·장례비 협의분할 입력 (방안 C — 3-state).
   * - undefined: OFF 모드 (legacy debts·funeralExpense 사용)
   * - []: ON 모드 진입, 빈 상태
   * - [{...}]: ON 모드 데이터 있음
   */
  debtItems: DebtItem[] | undefined;
  // Step 3
  priorGifts: PriorGift[];
  // Step 4
  heirs: Heir[];
  /**
   * 동거가족 인적공제 (§20 P1 — 시령 §18①). 비상속인 부양 직계존비속·형제자매. 3-state.
   * - undefined: OFF (미입력)
   * - []: ON 진입, 빈 상태
   * - [{...}]: ON 데이터 있음
   */
  cohabitantDependents: CohabitantDependent[] | undefined;
  spouseActualAmount: string;
  netFinancialAssets: string;
  cohabitHouseStdPrice: string;
  farmingAssetValue: string;
  /** 2016.2.5. 전 + 영농 분류 자산 없음 — 「전부를 영농 상속인이 받았다」 확인 칸. 옛 이력에는 없다(= 꺼짐) */
  farmingWholeReceiptConfirmed: boolean;
  familyBusinessValue: string;
  familyBusinessYears: string;
  // Phase D·E
  familyBusinessDirectAmount: string;
  cohabitDirectAmount: string;
  legateeAmountNonHeir: string;
  heirWaiverAmount: string;
  priorGiftDeductionTotal: string;
  /** 재해손실공제 (§24 종합한도 분자 보정) — §54 재해로 멸실·훼손된 상속재산 손실액 */
  disasterLossDeduction: string;

  /**
   * Step4 공제 체크리스트 노출 override (3-state per key).
   * - undefined(키 없음): 기본 동작(hasValue 또는 autoDetected로 결정)
   * - true: 강제 노출 (미감지 자동항목의 "직접 입력" 켜기, 수동항목 체크)
   * - false: 강제 숨김 (수동항목 체크 해제 — 값 보존, 계산에서 제외)
   *
   * 자동 항목(spouse/financial/cohabit/farming)은 autoDetected=true이면
   * false 설정이 무효(법정 강행 공제 누락 방지).
   * feedback_three_state_optional_mode_toggle
   */
  deductionChecklistOverrides: Partial<Record<import("@/lib/calc/inheritance-deduction-checklist").DeductionChecklistKey, boolean>>;

  // §23 재해손실공제 (신규, 2026-06-07) — 상속세 과세가액 직접 공제
  /** §23 재해손실공제 신청 여부 (토글 ON/OFF) */
  casualtyLossEnabled: boolean;
  /** §23 손실된 재산별 손실가액·보전가능금액 (별지 제6호서식 3.) */
  casualtyLossItems: CasualtyLossFormRow[];
  /** 옛 이력의 손실가액 — 재산을 고르지 않고 한 금액으로 저장했다. 재산을 고르면 그 행으로 옮기고 비운다 */
  casualtyLossValue: string;
  /** 옛 이력의 보전가능금액 */
  casualtyLossCompensated: string;
  /** §23 재난 종류 (상증령 §20①) */
  casualtyLossType: "fire" | "collapse" | "explosion" | "environmental" | "natural" | "other";
  /** §23 재난 발생일 (YYYY-MM-DD) */
  casualtyLossDate: string;
  // 영농상속공제 정밀화 (2026-05-21, §18의3 + 시행령 §16)
  // 3-state: undefined (legacy 모드) / 객체 (활성화) — feedback_three_state_optional_mode_toggle
  farming?: FarmingInheritanceInput;
  /**
   * 가업상속공제 요건 입력 (2026-05-21, §18의2 + 상증령 §15 정밀화).
   * 3-state: undefined (legacy — familyBusinessValue·familyBusinessYears 사용) / 객체 (요건 판정 활성화)
   * familyBusinessDirectAmount 제공 시 본 객체 무시 (Phase E escape hatch).
   * feedback_three_state_optional_mode_toggle
   */
  familyBusiness?: FamilyBusinessInheritanceInput;
  // Step 5
  isGenerationSkip: boolean;
  isMinorHeir: boolean;
  generationSkipAssetAmount: string;
  isFiledOnTime: boolean;
  /** §21① 단서 — 완전 무신고 여부 (true면 일괄공제 5억 고정). 신고상태 라디오 "무신고" 선택 시 set. */
  isUnfiled: boolean;
  /**
   * 🔴 G-07 B1 — 신고불성실가산세(「국세기본법」 §47의2·§47의3) 하위 입력.
   *
   * ⚠️ 3-state 는 여기서 **새 필드로 승격하지 않는다** — `isFiledOnTime`+`isUnfiled` 조합에
   *    이미 §21① 단서(일괄공제 5억 고정) 축이 걸려 있어, 이름을 바꾸면 공제 축까지 흔든다.
   *    아래 4칸은 그 조합에서 파생되는 **하위** 입력이다.
   */
  /** 기한후신고일 — §48②2호 감면 구간 판정 (기한후신고에서만 의미) */
  lateFilingDate: string;
  /** 「결정할 것을 미리 알고」 기한후신고서 제출 — §48②2호 괄호 배제 */
  priorAssessmentNotified: boolean;
  /** 과소신고 여부 — 정기신고에서만 의미 (§47의3) */
  isUnderReported: boolean;
  /** 신고기한 안에 신고한 과세표준 — §69 신고세액공제의 신고분(상증령 §65의2). 과소신고에서만 의미 */
  reportedTaxBase: string;
  /** 당초 신고세액 — §47의3① 「과소신고한 납부세액」 산정 base */
  originalFiledTax: string;
  /** §47의3④1호 적용제외 사유 — 있으면 과소신고가산세 0 */
  underReportExclusion: UnderReportExclusion | "";
  /** §47의3④ 적용제외 사유에 해당하는 과소신고 납부세액 — 빈 칸이면 전부 */
  underReportExclusionAmount: string;
  /** 수정신고일 — §48②1호 과소신고가산세 감면. 빈 칸이면 감면 없음 */
  amendedFilingDate: string;
  /** 「경정할 것을 미리 알고」 수정신고 — §48②1호 괄호 배제 */
  amendmentNotified: boolean;
  /**
   * 부정행위 유형 — 「국세기본법」 §47의2①1호(무신고 **40%**·역외거래 **60%**) ·
   * §47의3①1호 가목(과소신고 부정분). 🔴 G-07 B2.
   */
  penaltyReason: "normal" | "fraudulent" | "offshore_fraud";
  /** 부정행위로 인한 과소신고분 — §47의3①1호 **가목** base. 빈 칸이면 전액 부정 (B2) */
  fraudulentPortion: string;
  /**
   * §47의3④1호 **라목 단서** — 법인세 경정이 부정행위에 기인했는가 (B2).
   * ⚠️ `penaltyReason`(이 신고의 부정행위)과 **다른 축**이다 — 라목 단서는 법인세 쪽 사실이다.
   */
  corporateAdjustmentByFraud: boolean;
  /**
   * 납부지연가산세를 계산할 것인가 — 「국세기본법」 §47의4. 🔴 G-07 B3.
   *
   * 🔑 **신고 상태와 독립이다** — §47의4①1호는 「법정납부기한까지 납부하지 아니한」 사실만
   *    요건으로 하므로 정기·정확 신고를 했어도 납부가 늦으면 붙는다.
   */
  applyLatePaymentPenalty: boolean;
  /** 미납·과소납부세액 — §47의4①1호 base (B3) */
  unpaidTax: string;
  /**
   * 법정납부기한 `YYYY-MM-DD` — 상증법 §70①에 따라 **신고기한과 같다**.
   * ⚠️ 파생하지 않고 입력받는다 — 연부연납(§71)·납부유예(§72의2)·물납(§73) 신청분은
   *    자진납부 대상에서 빠지고 §70② 분납은 기한이 2개월 뒤다.
   */
  paymentDeadline: string;
  /** 실제 납부일 `YYYY-MM-DD` — 미입력이면 오늘까지로 본다 (B3) */
  actualPaymentDate: string;
  /** §47의4③6호 — 기한 내 신고·납부 후 평가 경정 (B3) */
  paidOnTimeThenRevalued: boolean;
  foreignTaxPaid: string;
  /** 국외 상속재산 과세표준 (§29/상증령 §21① 한도식 분자) */
  foreignInheritanceTaxBase: string;
  /**
   * §30 1차(전의) 상속개시일 — banding 자동 도출 (2차 = deathDate).
   * 입력 시 경과 구간·공제율 자동 계산. 현 수동 연수 입력(shortTermReinheritYears) 대체.
   */
  shortTermReinheritPriorDeathDate: string;
  /**
   * §30 재상속분 재산 배열 (재산별 구분 — 집행 30-22-1②).
   * value = 1차 상속 당시 가액(문자열, 2차 평가액 아님).
   */
  shortTermReinheritAssets: { name: string; value: string }[];
  /** @deprecated shortTermReinheritPriorDeathDate 자동 banding 대체 — 수동 구간 fallback */
  shortTermReinheritYears: string;
  /** §30 전의 상속세 산출세액 (1차 전체, 결정세액 아님) */
  shortTermReinheritTaxPaid: string;
  /**
   * §30②1호 legacy 단일 분자 — 재상속분의 재산가액. 화면에 칸이 없다 — 이력을 불러올 때 재산 목록으로 옮긴다
   * (`migrateLegacyReinheritAssetValue`).
   */
  shortTermReinheritAssetValue: string;
  /**
   * §30②1호 분모 — 전의 상속재산가액 = 1차 총상속재산(채무공제 전, 과세가액 아님) + 1차에 가산한 상속인·수유자의 사전증여재산(§30① 괄호).
   * 미입력 시 엔진이 전부재상속(분수=1) fallback 처리.
   */
  shortTermReinheritPriorEstateValue: string;
  /**
   * 구 §30③ 전의 상속세 상당액 — 상속개시일 2003.1.1.~2019.12.31.일 때만 입력·전송.
   * 0 허용(빈 문자열=미입력 → validate 차단).
   */
  shortTermReinheritPriorTaxEquivalent: string;
  /** 전의 상속세 과세가액 — 결과 산식 표시용(선택) */
  shortTermReinheritPriorTaxableValue: string;
  /** §30 두 번째부터의 1차 상속(서로 다른 상속에서 받은 재산) — 첫 건은 위 평면 필드 */
  shortTermReinheritExtraPriors: ShortTermReinheritPriorForm[];

  // 연부연납 (Step4 끝, 상증법 §71·§72) — 결정세액 미영향 투영 입력
  /** 연부연납 신청 여부 */
  installmentEnabled: boolean;
  /** 희망 연부연납 기간(년) — 일반분 상한 ≤10 (§71②1나) */
  installmentYears: string;
  /** 가업상속재산 포함 여부 (§71②1가·§68②) */
  installmentFamilyBusiness: boolean;
  /** 가업상속 납부방식: straight20(20년 균등) / grace10(10년 거치+10년) */
  installmentFbMode: "straight20" | "grace10";
  /** 가업분 20년의 근거 — 가업상속공제를 받음 / 공제 없이 상증령 §68③ 요건 충족 */
  installmentFbBasis: InstallmentFbBasis;
  /** 기업상속재산가액(§68②·④) — 공제액 직접 입력·§68③ 근거일 때. 빈칸 = 가업상속재산가액 칸 → 표시 자산 합 */
  installmentFbBusinessValue: string;
  /** 상증령 §68③ 요건 입력 (근거가 요건일 때만 쓴다) */
  installmentFbRequirements: InstallmentFbRequirementsForm;
  /** 미래 회차 가산율(연 %, 기본 3.1) — 과거 회차는 고시 연혁율 자동 (§69) */
  installmentFutureRate: string;
  /** 연부연납 담보 — 납세담보제공서 표시 전용 (옛 저장본에는 없다) */
  installmentCollateral?: InstallmentCollateralForm;
  /** 연부연납 허가일(YYYY-MM-DD, 선택) — 회차 1.. 납부기한 = 허가일부터 매년(§71②). 빈 값이면 신고기한 */
  installmentPermitDate: string;
  /** 2020.2.11. 전 신청분 — 개정 §69(납부일 현재) 적용 선택 (영 제30391호 부칙 제12조 단서) */
  installmentElect2020: boolean;
  /** 2023.2.28. 전 허가분 — §69② 적용 안 함 선택 (영 제33278호 부칙 제9조②) */
  installmentOptOut2023: boolean;

  // 분납 (Step4 끝, 상증법 §70②) — 연부연납과 배타. 결정세액 미영향 투영 입력.
  /** 분납 신청 여부 */
  splitPaymentEnabled: boolean;
  /** 분납 희망액 (원, 빈 문자열 허용 — 미입력 시 최대 분납액) */
  splitPaymentAmount: string;

  // 물납 (Step4 끝, 상증법 §73) — 연부연납과 병행 가능. 결정세액 미영향 투영 입력.
  /** 물납 신청 여부 */
  paymentInKindEnabled: boolean;
  /** 처음부터 관리·처분이 부적당한 재산 (원, §71) */
  paymentInKindIneligibleAmount: string;
  /** 상속 뒤에 부적당해진 재산 (원, §73③) */
  paymentInKindLaterIneligibleAmount: string;
  /** 희망 물납액 (원, 빈 문자열 허용 — 미입력 시 허용한도 안내) */
  paymentInKindRequestedAmount: string;
  /** 유가증권 수납가액 계산(상증령 §75①3호) 여부 — 결과 카드에 하락 판정·물납할 주식 수 표시 */
  paymentInKindSecEnabled: boolean;
  /** 물납 신청 종목 — 상속재산 항목 id (충당 가능 주식 중 주식 수가 있는 항목) */
  paymentInKindSecItemId: string;
  /** 물납 신청일 (YYYY-MM-DD) — 하락 기준 시기 구분(2003.1.1.·2020.2.11. 신청분) */
  paymentInKindApplicationDate: string;
  /** 물납허가통지서 발송일 전일 현재 1주당 평가액 (원) */
  paymentInKindSecNoticeUnitValue: string;
  /** 하락이 §75①3호 사유(정당한 사유 없는 합병·분할 등 / 2020.2.10. 이전 부실 경영)로 생겼는지 */
  paymentInKindSecDeclineReason: boolean;
  /** 물납신청한 유가증권 외 상속받은 다른 재산 가액 (원, 빈 문자열=0) */
  paymentInKindSecOtherEstateValue: string;
  /** 상속개시 후 수납 전 증자·감자 있음(상증령 §75①1호) */
  paymentInKindSecCapitalChangeEnabled: boolean;
  /** 증자·감자 — 일어난 순서대로 */
  paymentInKindSecCapitalChanges: PaymentInKindCapitalChangeForm[];
  /** 증자·감자 후 물납 신청 시점 그 종목 보유 주식 수 */
  paymentInKindSecCurrentShares: string;

  // §23의2① 주택부수토지 면적한도 차감 (Phase 3, G4) — DecimalInput
  /**
   * 부수토지 실제 면적 (㎡). 단독주택 대형토지 전용.
   * 아파트·공동주택가격에는 부수토지 포함 → 입력 생략(차감 없음).
   * buildingFootprintArea·ancillaryLandRegion과 함께 전부 또는 전무 입력.
   */
  ancillaryLandArea: string;
  /**
   * 건물 정착 면적 (㎡). 소득세 시행령 §154⑦ 한도 산식의 기준 면적.
   * ancillaryLandArea·ancillaryLandRegion과 함께 전부 또는 전무 입력.
   */
  buildingFootprintArea: string;
  /**
   * 주택부수토지 지역 구분 (소득세 시행령 §154⑦ 배율 선택).
   * ancillaryLandArea·buildingFootprintArea와 함께 전부 또는 전무 입력.
   */
  ancillaryLandRegion: AncillaryLandRegion | "";
  /** 부수토지·건물 기준시가 (원) — 주택 평가액 중 토지 몫을 정하는 비율. 위 세 칸과 함께 전부 또는 전무 입력 */
  ancillaryLandStdPrice: string;
  ancillaryBuildingStdPrice: string;
  /** §23의2① 담보된 피상속인의 채무액 — 빈칸 = 동거주택 카드의 담보채권액, 0 = 빼지 않음(타인 채무) */
  cohabitSecuredDebt: string;
  /** 담보된 채무로 보아 뺄 동거주택 임대보증금·전세금 — 빈칸 = 빼지 않음(카드 값 자동 반영 없음), 0 = 확인했고 뺄 것 없음 */
  cohabitLeaseDeposit: string;
}

export type FormSet = (p: Partial<FormState>) => void;

export const INITIAL_FORM: FormState = {
  decedentName: "",
  decedentResidentNumber: "",
  decedentType: "resident",
  foreignAddressHeir: "",
  deathDate: "",
  decedentAddress: undefined,
  estateItems: [],
  stockItems: [],
  presumedItems: [],
  exemptionItems: [],
  funeralExpense: "",
  funeralBonganExpense: "",
  funeralIncludesBongan: false,
  debts: "",
  debtItems: undefined,
  priorGifts: [],
  heirs: [],
  cohabitantDependents: undefined,
  spouseActualAmount: "",
  netFinancialAssets: "",
  cohabitHouseStdPrice: "",
  farmingAssetValue: "",
  farmingWholeReceiptConfirmed: false,
  familyBusinessValue: "",
  familyBusinessYears: "",
  familyBusinessDirectAmount: "",
  cohabitDirectAmount: "",
  legateeAmountNonHeir: "",
  heirWaiverAmount: "",
  priorGiftDeductionTotal: "",
  disasterLossDeduction: "",
  deductionChecklistOverrides: {},
  // §23 재해손실공제 초기값
  casualtyLossEnabled: false,
  casualtyLossItems: [],
  casualtyLossValue: "",
  casualtyLossCompensated: "",
  casualtyLossType: "fire",
  casualtyLossDate: "",
  farming: undefined,
  familyBusiness: undefined,
  isGenerationSkip: false,
  isMinorHeir: false,
  generationSkipAssetAmount: "",
  isFiledOnTime: true,
  isUnfiled: false,
  lateFilingDate: "",
  priorAssessmentNotified: false,
  isUnderReported: false,
  reportedTaxBase: "",
  originalFiledTax: "",
  underReportExclusion: "",
  underReportExclusionAmount: "",
  amendedFilingDate: "",
  amendmentNotified: false,
  penaltyReason: "normal",
  fraudulentPortion: "",
  corporateAdjustmentByFraud: false,
  applyLatePaymentPenalty: false,
  unpaidTax: "",
  paymentDeadline: "",
  actualPaymentDate: "",
  paidOnTimeThenRevalued: false,
  foreignTaxPaid: "",
  foreignInheritanceTaxBase: "",
  shortTermReinheritPriorDeathDate: "",
  shortTermReinheritAssets: [],
  shortTermReinheritYears: "",
  shortTermReinheritTaxPaid: "",
  shortTermReinheritAssetValue: "",
  shortTermReinheritPriorEstateValue: "",
  shortTermReinheritPriorTaxEquivalent: "",
  shortTermReinheritPriorTaxableValue: "",
  shortTermReinheritExtraPriors: [],

  // 연부연납 기본값 (§71·§72)
  installmentEnabled: false,
  installmentYears: "5",
  installmentFamilyBusiness: false,
  installmentFbMode: "straight20",
  installmentFbBasis: "deduction",
  installmentFbBusinessValue: "",
  installmentFbRequirements: INITIAL_INSTALLMENT_FB_REQUIREMENTS,
  installmentFutureRate: "3.1",
  installmentPermitDate: "",
  installmentElect2020: false,
  installmentOptOut2023: false,
  // 분납 기본값 (§70②)
  splitPaymentEnabled: false,
  splitPaymentAmount: "",
  // 물납 기본값 (§73)
  paymentInKindEnabled: false,
  paymentInKindIneligibleAmount: "",
  paymentInKindLaterIneligibleAmount: "",
  paymentInKindRequestedAmount: "",
  paymentInKindSecEnabled: false,
  paymentInKindSecItemId: "",
  paymentInKindApplicationDate: "",
  paymentInKindSecNoticeUnitValue: "",
  paymentInKindSecDeclineReason: false,
  paymentInKindSecOtherEstateValue: "",
  paymentInKindSecCapitalChangeEnabled: false,
  paymentInKindSecCapitalChanges: [],
  paymentInKindSecCurrentShares: "",
  // §23의2① 주택부수토지 면적한도 차감 (Phase 3, G4)
  ancillaryLandArea: "",
  buildingFootprintArea: "",
  ancillaryLandRegion: "",
  ancillaryLandStdPrice: "",
  ancillaryBuildingStdPrice: "",
  cohabitSecuredDebt: "",
  cohabitLeaseDeposit: "",
  ...INITIAL_APPRAISAL_FEE_FIELDS,
};

export const STEPS = [
  "피상속인·상속인",
  "상속재산",
  "비과세·장례비",
  "사전증여",
  "공제·세액공제",
] as const;

/**
 * 존재하지 않는 상속인(Heir)을 참조하는 고아(orphan) 참조를 일괄 제거한다.
 *
 * 상속인 삭제(HeirComposition) 또는 이력 "수정" 복원 시, 삭제된 상속인에게
 * 분배돼 있던 협의분할(heirAllocations)·사전증여 doneeId·영농 자격자 참조가 남으면
 * validateHeirReferences가 계산을 차단한다(예: `자산 "..." heirId "..."가 Heir에 없음`).
 * 본 함수로 heirs 배열에 실존하는 id만 남기도록 정리한다.
 *
 * - heirAllocations: 고아 항목만 제거. 전부 제거되면 undefined로 되돌려
 *   협의분할 OFF(법정상속분 안분) 상태로 복귀. 일부만 남으면 그대로 두어
 *   합계 검증/법정상속분 fallback이 후속 처리하도록 위임.
 * - priorGifts.doneeId: 고아면 undefined.
 * - farming.qualifiedHeirIds·heirAssessments: 고아 id 제거.
 *
 * 참조 변경이 없으면 원본 객체 참조를 그대로 반환(불필요한 리렌더 방지).
 */
/**
 * migrateLegacyOtherHeirs — sessionStorage/이력 복원 시 기존 "기타(other)" Heir 정규화.
 *
 * "기타(other)"가 과거에는 isHeir 미설정으로 저장되어 relation 추론상 상속인(§13①1호 10년)으로
 * 처리되던 것을, 신규 추가 기본값(isHeir=false, 비상속인 §13①2호 5년)과 일치시킨다.
 *
 * 보존 규칙 (덮어쓰지 않음):
 *   - 대습상속인(substituteGroupId 보유) → 상속인 유지 (isHeir 미설정 = 추론 상속인).
 *   - 명시값(isHeir === true 4촌 방계 / === false) → 사용자 선택 보존.
 *   - relation !== "other" → 무관.
 *
 * 복원 직후 1회 적용(InheritanceTaxForm). 참조 변경 없으면 원본 반환(불필요 리렌더 방지).
 */
export function migrateLegacyOtherHeirs<T extends { heirs?: Heir[] }>(
  form: T,
): T {
  if (!form.heirs) return form;
  let changed = false;
  const heirs = form.heirs.map((h) => {
    if (
      h.relation === "other" &&
      h.isHeir === undefined &&
      !h.substituteGroupId
    ) {
      changed = true;
      return { ...h, isHeir: false };
    }
    return h;
  });
  return changed ? { ...form, heirs } : form;
}

/**
 * 저장된 이력 복원 — 주민번호가 해석되는 자연인 상속인의 생년월일·성별을 주민번호 값으로 맞춘다(사용자 결정 2026-12-16).
 * 관계를 배우자·기타로 바꿨다 되돌려 생년월일이 지워진 채 저장된 레코드, 2026-06-08 전 따로 입력해 주민번호와 어긋난 레코드
 * healing(`withResidentNumberIdentity`). 참조 변경 없으면 원본 반환.
 */
export function healHeirBirthDatesFromResidentNumber<T extends { heirs?: Heir[] }>(form: T): T {
  if (!form.heirs) return form;
  const heirs = form.heirs.map(withResidentNumberIdentity);
  return heirs.some((h, i) => h !== form.heirs![i]) ? { ...form, heirs } : form;
}

/**
 * 재산 목록이 생기기 전(2026-06-04 전) 이력의 단기재상속 「재상속분 재산가액」 한 칸을 재산 목록으로 옮긴다 — 화면에 칸이 없어 보이지
 * 않은 채 계산에 쓰였다(세액공제 리뷰 N-23). 엔진은 이 값을 목록 1건과 같게 계산하므로 세액은 같다. 목록에 가액이 있으면 엔진이 목록만
 * 쓰므로 옛 값은 지운다.
 */
function migrateLegacyReinheritAssetValue(form: Partial<FormState>): Partial<FormState> {
  const legacy = form.shortTermReinheritAssetValue;
  if (!legacy || parseAmount(legacy) <= 0) return form;
  const rows = form.shortTermReinheritAssets ?? [];
  const listed = rows.some((a) => parseAmount(a.value) > 0);
  return {
    ...form,
    shortTermReinheritAssets: listed ? rows : [...rows, { name: "", value: legacy }],
    shortTermReinheritAssetValue: "",
  };
}

/**
 * 이력 「수정」 복원의 마지막 단계 — 생년월일 healing 뒤 고아 참조 정리. healing으로 생년월일이 채워진 상속인은 사전증여 자동
 * 기납부를 다시 계산한다(prevHeirs = healing 전 상속인).
 */
export function applyRestoredInheritanceForm(prev: FormState, restored: Partial<FormState>): FormState {
  const healed = migrateLegacyReinheritAssetValue(healHeirBirthDatesFromResidentNumber(restored));
  const form = pruneOrphanHeirReferences({ ...prev, ...healed }, restored.heirs);
  // 같은 영리법인 이력 행을 단건값으로 저장한 이력 — ⑩a를 합산값으로(세액공제 리뷰 N-36). 다른 행은 복원한 값 그대로 둔다
  return { ...form, priorGifts: refreshCorporateHistoryGiftTaxes(form.priorGifts) };
}

/** @param prevHeirs 바뀌기 전 상속인(상속인 편집 경로) — 생년월일만 바뀌어도 사전증여 자동 기납부를 다시 계산한다(`syncPriorGiftsToHeirs`) */
export function pruneOrphanHeirReferences(form: FormState, prevHeirs?: FormState["heirs"]): FormState {
  const heirIds = new Set(form.heirs.map((h) => h.id));

  const pruneAllocs = <T extends { heirAllocations?: { heirId: string }[] }>(
    item: T,
  ): T => {
    if (!item.heirAllocations) return item;
    const kept = item.heirAllocations.filter((a) => heirIds.has(a.heirId));
    if (kept.length === item.heirAllocations.length) return item;
    return { ...item, heirAllocations: kept.length > 0 ? kept : undefined };
  };

  const estateItems = form.estateItems.map(pruneAllocs);
  const stockItems = form.stockItems.map(pruneAllocs);
  const presumedItems = form.presumedItems.map(pruneAllocs);
  const debtItems = form.debtItems?.map(pruneAllocs);
  const exemptionItems = form.exemptionItems.map(pruneAllocs);
  const familyBusiness = pruneFamilyBusinessHeirs(form.familyBusiness, form.heirs, prevHeirs);

  // 지우는 순간(지우기 전 목록 기준) 표지 없는 옛 저장분 자동값에 auto 표지 — 값은 그대로 둔다(사용자 결정 M-1·M-2, RO2612 별건 M).
  const prunedGifts = form.priorGifts.map((g, i) =>
    g.doneeId && !heirIds.has(g.doneeId)
      ? { ...g, doneeId: undefined, ...priorGiftTaxSourceBeforeDoneeClear(form.priorGifts, i, form.heirs) }
      : g,
  );
  // 남은 수증자 행은 지금 상속인으로 다시 파생 — 관계·상속인 여부를 바꿔도 §13 가산 기간·§53 관계가 따라가게(이력 복원 포함)
  const priorGifts = syncPriorGiftsToHeirs(prunedGifts, form.heirs, prevHeirs);

  let farming = form.farming;
  if (farming) {
    const nextQualified = farming.qualifiedHeirIds?.filter((id) => heirIds.has(id));
    const nextAssessments = farming.heirAssessments?.filter((a) => heirIds.has(a.heirId));
    const qualifiedChanged =
      nextQualified !== undefined &&
      nextQualified.length !== (farming.qualifiedHeirIds?.length ?? 0);
    const assessmentsChanged =
      nextAssessments !== undefined &&
      nextAssessments.length !== (farming.heirAssessments?.length ?? 0);
    if (qualifiedChanged || assessmentsChanged) {
      farming = {
        ...farming,
        ...(qualifiedChanged ? { qualifiedHeirIds: nextQualified } : {}),
        ...(assessmentsChanged ? { heirAssessments: nextAssessments } : {}),
      };
    }
  }

  return {
    ...form,
    estateItems,
    stockItems,
    presumedItems,
    debtItems,
    exemptionItems,
    familyBusiness,
    priorGifts,
    farming,
  };
}

/**
 * 🔴 G-07 B1: 신고 상태 3-state 파생 — **단일 소스**.
 *
 * 상속 폼은 `filingStatus` 단일 필드를 갖지 않는다. `isUnfiled`에 §21① 단서(일괄공제
 * 5억 고정) 축이, `isFiledOnTime`에 §69 신고세액공제 축이 이미 걸려 있어 이름을 바꾸면
 * 공제 축까지 흔들리기 때문이다.
 *
 * ⚠️ 이 파생을 **라디오(⑤)와 ④가 각자 하면** 조용히 어긋난다 — 한쪽만 고치면 화면과
 *    payload 가 다른 상태를 말하게 된다. 양쪽 모두 이 함수를 부른다.
 */
export function resolveInheritanceFilingStatus(
  form: Pick<FormState, "isFiledOnTime" | "isUnfiled">,
): InheritanceGiftFilingStatus {
  if (form.isUnfiled) return "none";
  return form.isFiledOnTime ? "on_time" : "late";
}
