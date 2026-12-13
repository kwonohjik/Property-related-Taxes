/**
 * 증여로 보는 경우 — **Phase 3 추정·의제** 폼 필드(§45 재산취득자금 · §45의2 명의신탁 ·
 * §41의2 초과배당 · §41의3 상장이익 · §42 재산사용 · §42의2 조직변경 · §42의3 가치증가 ·
 * §45의3 일감몰아주기 · §45의5 특정법인).
 *
 * deemed-form-state.ts에서 분리(800줄 정책 선제 대응) — 신규 필드는 이 파일에 추가한다.
 * 타입·초기값을 **한 파일에 짝으로** 두어 한쪽만 추가하는 누락을 막는다.
 */
import type { ValueIncreaseAcquisitionCause, ValueIncreaseReason } from "@/lib/tax-engine/gift-deemed/types";
import type { EdPriorGiftRow, EdShareholderRow, RcIntermediaryRow, RcSalesRow, RcShareholderRow, ScIntermediaryRow, ScPriorTxRow, ScShareholderRow } from "./deemed-form-rows";
import type { ScCounterparty, ScTransactionType } from "@/lib/tax-engine/gift-deemed/types";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { EMPTY_BO_IDENTITY } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";

export interface DeemedPhase3Fields {
  // ── Phase 3 추정·의제 ──
  // 재산취득자금 증여추정 §45
  afSubType: "acquisition" | "debt_repayment";
  afAcquisitionValue: string;
  afProvenAmount: string;
  afAgeBand: "" | "under30" | "age30to39" | "age40plus"; // 배제기준 판정 연령 ("" = 판정 안 함)
  afAssetClass: "" | "house" | "other"; // 이번 취득재산 구분
  afPriorHouse: string; // 직전 10년 합계(이번 건 제외) — "" = 미입력, "0" = 없음
  afPriorOther: string;
  afPriorDebt: string;
  // 명의신탁 증여의제 §45의2
  ntPropertyValue: string;
  ntTaxAvoidance: boolean; // §45의2③ 조세회피목적 (타인명의 등기 시 추정 true)
  ntExcluded: boolean; // §45의2①1·3·4 배제사유
  ntValuationMode: "total" | "per_share"; // total=재산가액 직접 / per_share=유상증자 신주(명의개서일 §63 평가×신주수)
  ntPerSharePrice: string; // per_share: 명의개서일 §63 평가 1주당 가액
  ntNewShares: string; // per_share: 명의신탁 신주 수
  ntSubscriptionPrice: string; // echo: 신주인수가액(발행가액)
  ntTheoreticalExRights: string; // echo: 이론적 권리락 증자후 1주당 가액
  ntPreIncreasePerShare: string; // echo: 증자 전 1주당 평가액
  ntActualOwner: string; // prefill: 실제소유자(증여자) 성명
  ntNominee: string; // prefill: 명의자(증여의제 수증자) 성명
  // 초과배당 §41의2 — 주주 배열 기반 자동산정 (edExcessDividend·edIncomeTax·edDividendDate 폐지)
  edShareholders: EdShareholderRow[] | undefined; // 3-state: undefined=미입력 / []=빈 / [...]
  /**
   * 계산 대상 수증자(특수관계인 행 id). "" = 자동(영리법인이 아닌 첫 수증자). 초과배당은 특수관계인
   * **1인 단위**이고 아래 소득세·정산·증여자 관계 입력은 이 1명의 값이다(법 §41의2① · 별지 제10호의5서식).
   */
  edTargetDoneeId: string;
  edIncomeTaxMode: "undetermined" | "separate" | "comprehensive" | "exempt";
  edSeparateTaxAmount: string; // 분리과세 세액 직접입력
  edComprehensiveTaxBase: string; // 종합과세 과세표준 (ⓐ기준)
  edSettlementMode: boolean; // 정산 활성화 ToggleCard
  edActualIncomeTax: string; // 정산 실제 소득세납부세액
  edDonorRelationship:
    | "spouse"
    | "lineal_ascendant_adult"
    | "lineal_ascendant_minor"
    | "lineal_descendant"
    | "other_relative"
    | undefined;
  edPriorDeductionApplied: string; // 10년 내 기적용 공제 누계
  edPriorGifts?: EdPriorGiftRow[]; // 구법 비교·현행 정산 증여세에 §47② 가산할 동일인 사전증여
  edIsGenerationSkip: boolean; // 세대생략 여부
  edIsMinorGenerationSkip: boolean; // 미성년 세대생략 할증 (§57①)
  edIsWithinFilingDeadline: boolean; // 기한내신고 예정 (신고세액공제 3%)
  edComprehensiveTaxBaseExcluding: string; // 종합과세 ⓑ기준(초과배당 제외) — 미입력 시 자동 추정
  edIncomeTaxYear: string; // 소득 귀속연도 override — 미입력 시 증여일 연도
  // 상장이익 §41의3 / 합병상장 §41의5
  lgEventType: "listing" | "merger";
  lgSettlementPrice: string;
  lgAcqValue: string;
  lgCorpGrowth: string;
  lgShares: string;
  /** 당초 납부 증여세액 — 평가손실 환급세액 추정용(선택, §41의3④ 단서) */
  lgOriginalGiftTax: string;
  // 령§31의3⑤ 기업가치 자동계산 (direct=직접입력 / auto=월수산식)
  lgCorpGrowthMode: "direct" | "auto";
  lgTotalNetIncome: string; // 사업연도별 1주당 순손익 합계
  lgMonthsBusinessStart: string; // 분모 월수 (사업연도개시일~상장전일)
  lgMonthsAcqToSettlement: string; // 곱수 월수 (증여·취득일~정산기준일)
  lgMajorShareholder: boolean; // §63③ 최대주주 할증(정산기준일별 가산율)
  /** §63③ 최대주주등 100분의 50 초과 보유 — 정산기준일 2019.12.31. 이전에만 필요. 3-state(""=미선택, 기본값 없음) */
  lgMajorShareholderOver50: "" | "over" | "within";
  lgSurchargeExempt: boolean; // §63③ 단서 배제(중소·중견·결손)
  lgSurchargeExemptKind: "" | "sme_or_loss" | "mid_sized"; // 배제 사유 구분 — 중견은 정산기준일 2023.1.1. 이후만(미선택은 ⑧이 막는다)
  lgStockCode: string; // 키움 §63①1 자동조회용 종목코드 (조회 보조 — 엔진 미전달)
  /** §41의3③ 괄호 — 보유자 사유일(사망·증여·양도). 사유가 없으면 쓰지 않는다(정산기준일은 엔진이 도출) */
  lgSettlementDate: string;
  // 요건 판정(S1) — 취득일은 공통 `giftDate`(D-5)
  /** 상장일(§41의3⑤ 첫 매매거래일 · 이전상장이면 이전상장일) 또는 합병등기일 */
  lgEventDate: string;
  /** 상장한 시장(listing만, 령 §31의3②) */
  lgListedMarket: "" | "kospi" | "kosdaq" | "konex";
  /** 정산기준일 사유 — three_months = 상장일부터 3개월 안에 사망·증여·양도 없음 */
  lgSettlementKind: "" | "three_months" | "death" | "gift" | "transfer";
  // 요건 판정(S2) — 관계·취득 경로. 어떤 칸을 묻는지는 엔진 `listingRequiredFacts`가 정한다
  /** 취득 경로 — §41의3②1·2호 · §41의5①3호(merger만) */
  lgAcqRoute: "" | "gift_from_major" | "purchase_from_major" | "fund_gift" | "fund_gift_other_corp";
  /** 자금(증여받은 재산)을 증여받은 날 — 2·3호 */
  lgFundGiftDate: string;
  lgRelatedToMajor: "" | "yes" | "no" | "unknown";
  lgSourceIsMajor: "" | "yes" | "no" | "unknown";
  lgSellerIsMajor: "" | "yes" | "no" | "unknown";
  lgOtherCorpHeld: "" | "yes" | "no" | "unknown";
  lgBecomesMajor: "" | "yes" | "no" | "unknown";
  lgMergerCounterpart: "" | "yes" | "no" | "unknown";
  /** 요건 판정(S3) — §41의3⑨ 거짓·부정 방법 인정 여부(「모름」 없음, ⑧ 필수) */
  lgUnfairMethod: "" | "recognized" | "none";
  // 재산사용·용역 §42
  psuSubType: "free_use" | "low_price" | "high_price";
  psuMarketValue: string;
  psuConsideration: string;
  /** 영 §32①1호 — 무상: "market"=나목(시가 상당액) / "collateral"=가목(무상담보 금전 차입). 그 밖의 값(옛 저장본 포함)은 나목 */
  psuFreeKind: "market" | "collateral";
  /** 영 §32①1호 가목 — 차입금 */
  psuLoanAmount: string;
  /** 영 §32①1호 가목 — 실제 지급하였거나 지급할 이자(없으면 0을 입력 — 빈칸은 ⑧이 막는다) */
  psuActualInterest: string;
  /** §43²·영 §32의4 10호 — 무상(1천만원 기준)에서만 쓰는 1년 이내 같은 호 선행 이익 표 */
  psuPriorSameClauseRows?: ScPriorTxRow[];
  /** §42③ — 특수관계인 간 거래(기본 true). 끄면 «거래관행상 정당한 사유» 칸 */
  psuRelated: boolean;
  psuJustifiable: boolean;
  // 조직변경 §42의2
  ocSubType: "share_change" | "value_change";
  ocBaseValue: string;
  ocPreShares: string;
  ocPostShares: string;
  ocPostPerShare: string;
  ocPreValue: string;
  ocPostValue: string;
  /** §42의2② — 특수관계인 간 거래(기본 true). 끄면 «거래관행상 정당한 사유» 칸 */
  ocRelated: boolean;
  ocJustifiable: boolean;
  // 재산가치증가 §42의3
  viCurrentValue: string;
  viAcqCost: string;
  viNormalIncrease: string;
  viContribution: string;
  viAcqCause: ValueIncreaseAcquisitionCause | ""; // 취득사유 ①1·2·3호·③ 비특수관계인 (미선택="")
  viReason: ValueIncreaseReason; // 가치증가사유 영①호 (기본 form_change=1호)
  viAcqDate: string; // 취득일 (5년 요건 — ⑧·⑫ 필수)
  viEventDate: string; // 사유발생일
  viFraud: boolean; // §42의3③ 거짓·부정한 방법 — 5년 기간 제한 없음·비특수관계인에도 과세
  // 특정법인 §45의5
  scTransactionBenefit: string;
  scCorporateTax: string;
  /** 법 §45의5① 거래상대방 — ""=미선택(⑧이 차단). 3의2호는 「지배주주 본인」이 빠진다(영 §34의5②) */
  scCounterparty: "" | ScCounterparty;
  /** 법 §45의5① 각 호 거래유형. 기본 1호(무상) — `scTransactionBenefit`가 곧 이익인 유일한 호다 */
  scTransactionType: ScTransactionType;
  /** 2·3호 — 영 §34의5⑧ 시가(「법인세법 시행령」 §89) */
  scMarketValue: string;
  /** 2·3호 — 대가 */
  scConsideration: string;
  /** 4호 — 영 §34의5⑥ 단서: 해산 중 + 잔여재산 없음 → 제외 */
  scIsDissolvingNoResidual: boolean;
  scRatioPct: string;
  /**
   * §45의5① ⓐ 특정법인 해당성 판정용 — 지배주주등(지배주주와 그 친족) **전원**의
   * 주식보유비율 합계(직접+간접, %). 승수 `scRatioPct`(ⓑ 인별)와 다른 축이다.
   * roster에서는 주주 명부의 직접지분 합계를 간접분만큼 보정하는 신고값으로 쓴다(미입력 = 간접 0%).
   */
  scGroupRatioPct: string;
  // §45의3 일감몰아주기
  rcEnterpriseSize: "small" | "medium" | "large" | "";
  rcTotalSalesStr: string;
  rcPreTaxAdjOperatingIncomeStr: string;
  rcTaxableIncomeStr: string;
  rcCorporateTaxNetStr: string;
  /**
   * 수혜법인이 외국법인이거나 외국인이 50% 이상 소유한 외국인투자기업이라는 **사실 선언**(영 §34의3① 본문 — 지배주주 정의 제외 괄호).
   * 기본 OFF. ON이면 ④가 `beneficiaryForeignExcluded: true`만 보낸다(OFF는 키 없음) — 엔진이 «수혜법인 제외» 결과를 돌려준다.
   */
  rcBeneficiaryForeign: boolean;
  /** §⑮ 배당소득공제 고급 토글 (기본 OFF) — ④·⑧의 렌더 게이트 원본 */
  rcShowDividendDeduction: boolean;
  /** §⑮1호·2호 분모 — 수혜법인의 사업연도 말일 배당가능이익 */
  rcDistributableProfitStr: string;
  rcShareholders: RcShareholderRow[];
  rcIntermediaryCorps: RcIntermediaryRow[];
  rcSalesPartners: RcSalesRow[];
  /**
   * 과세 수증자 선택 인덱스 (증여세 마법사 이관용).
   *
   * §45의3①은 지배주주와 그 친족이 이익을 「**각각** 증여받은 것으로 본다」고 하므로
   * 지배주주등은 각자 독립 납세의무자다. 마법사 세션 1개 = 신고 1건이라 선택된 1명만
   * 이관한다 — 현물출자 고가(`conSelectedDoneeIndex`)·감자 §39의2(`cdSelectedDoneeIndex`)·
   * 특정법인 §45의5(`scSelectedDoneeIndex`)와 같은 축.
   */
  rcSelectedDoneeIndex: number;
  /**
   * 별지 제10호의3 인적사항·번호·관계 라벨·특수관계유형·법인구분·부표5 ①②④⑤ — **표시 전용**(계산·API·Zod에 쓰지 않는다 — 14지점 ⑨~⑭ 해당 없음).
   * 빈 값은 서식 빈칸이며 어떤 값으로도 되메우지 않는다(fallback 없음). 옛 저장 폼에는 없다 → 읽을 때 `rcIdentityOf`로 보정. 키 규칙: `related-corp-identity.ts` 머리.
   */
  rcIdentity: RelatedCorpIdentity;
  // §45의5 확장 — 모드 토글 + 다주주 roster
  /** 입력 방식: "single"=지분율 직접 / "roster"=주주 명단 */
  scMode: "single" | "roster";
  /** 법인세 상당액 모드: "direct"=직접 입력 / "auto"=산출세액+소득금액 자동안분 */
  scCorporateTaxMode: "direct" | "auto";
  /** §43②·영 §32의4 11호 — 소급 1년 이내 같은 호 선행거래 (미사용 시 undefined) */
  scPriorTransactions?: ScPriorTxRow[];
  /** auto: 법인세 산출세액 */
  scCorpTaxAssessed: string;
  /** auto: 「법인세법」 §55의2 토지등 양도소득에 대한 법인세액 (영 §34의5④2호가목 — 산출세액에서 제외) */
  scCorpTaxLandTransfer: string;
  /** auto: 법인세 공제·감면 */
  scCorpTaxDeduction: string;
  /** auto: 각사업연도소득금액 (안분 분모) */
  scCorpIncome: string;
  /** roster: 발행주식 총수 (분모) */
  scTotalShares: string;
  /**
   * roster: 주주 명단 — 3-state (undefined=OFF / []=ON빈(validate 차단) / [...]=데이터).
   * feedback_three_state_optional_mode_toggle 준수.
   */
  scShareholders?: ScShareholderRow[];
  /** §45의5 간접출자관계 (개인 → 법인 → 특정법인). 「주식보유비율」은 직접+간접이다(법 §45의3①) */
  scIntermediaryCorps?: ScIntermediaryRow[];
  /**
   * 과세 수증자 선택 인덱스 — **한도표 표시 + 증여세 마법사 이관** 양쪽에 쓴다.
   * (종전 JSDoc은 「한도표 표시용」이라고만 적어 prefill이 이 값을 무시하는 상태와
   *  `gift-deemed-prefill.ts`가 이 필드를 선례로 인용하는 주석이 서로 모순됐다.)
   */
  scSelectedDoneeIndex: number;
  /** §45의5② 한도 ㉮㉠ 증여재산공제 */
  scGiftDeduction: string;
  /**
   * §68① 단서 — 특정법인의 **사업연도 종료일**. 증여일(거래한 날)과 다른 축이다.
   * §45의3은 증여시기 자체가 사업연도 종료일이라(§45의3③) `giftDate`가 그 역할을 하지만,
   * §45의5의 증여일은 「거래한 날」(§45의5①)이라 사업연도를 별도로 받아야 신고기한이 선다.
   */
  scCorpFiscalYearEndDate: string;
  /**
   * 법인세법 §60① 괄호 — 성실신고확인서를 제출하는 법인은 신고기한이 **4개월**이다.
   * §45의3·§45의5 공통(한 번에 한 유형만 활성이다).
   */
  corpHonestFilingConfirm: boolean;
  // ── §45의4 사업기회 제공 — 증여시기(개시사업연도 종료일)는 공통 `giftDate` ──
  boFiscalYearMonths: string; // 개시사업연도 월 수(1~12)
  boProfitMode: "division" | "sales_ratio"; // 영 §34의4③ 본문 / 단서(상증칙 §10의9②)
  boProfitInputMode: "direct" | "statement"; // 이익 직접 입력 / 손익 명세(부표4·부표3 ⑥⑦·⑬⑭)로 계산 — 정산 행에도 같은 방식
  boStatement: BoStatementForm; // 개시사업연도 손익 명세 — 총매출·부문 매출은 boTotalSales·boDivisionSales를 같이 쓴다
  boDivisionProfit: string; // 세무조정 후 사업부문 영업이익
  boTotalOperatingProfit: string; // 세무조정 후 전체 영업이익
  boDivisionSales: string; // 사업기회를 제공받은 부문 매출액
  boTotalSales: string; // 전체 매출액
  boCorpTaxComputed: string; // 산출세액(토지등 양도소득 법인세 제외)
  boCorpTaxCredits: string; // 공제·감면세액
  boCorpIncome: string; // 각 사업연도 소득금액
  boRatioInputMode: "direct" | "roster"; // 비율 직접 입력 / 주주 명부로 계산(부표1·2) — 명부면 아래 비율 3칸은 쓰지 않는다
  boRosterHolders: RcShareholderRow[]; // 수혜법인 직접 주주(§45의3 주주 행과 같은 모양 — 배당 칸은 안 쓴다)
  boRosterCorps: RcIntermediaryRow[]; // 간접출자법인·상위 법인(§45의3 노드 행과 같은 모양)
  boRosterDoneeId: string; // 수증자 = boRosterHolders[].id
  boIdentity: BusinessOpportunityIdentity; // 별지 제10호의4 인적사항(표시 전용 — 계산·API에 쓰지 않는다). 옛 저장 폼에는 없다(`boIdentityOf`)
  boDoneeRatioPct: string; // 수증자 직·간접 주식보유비율(%)
  boDoneeIndirectRatioPct: string; // 그중 간접보유비율(%) — 표시 전용(본표 ⑳·㉒ 직접·간접 행). 빈칸이면 합계 한 칸
  boGroupRatioPct: string; // 지배주주등 합계 주식보유비율(%) — 30% 요건
  boProviderRelated: boolean; // 제공법인이 지배주주와 영 §2의2①3~8호 관계 — 켜야 과세
  boProvisionMethodMet: boolean; // 임대차·입점·대리점·프랜차이즈 등 약정으로 제공 — 켜야 과세
  boProviderIsSme: boolean; // 제공법인이 중소기업 — 과세 제외
  boProviderOwnedByBeneficiary50: boolean; // 수혜법인이 제공법인 주식 50% 이상 — 과세 제외
  boShowDividend: boolean; // 영 §34의4⑤ 배당소득 공제 입력 펼침
  boDividendIncome: string;
  boDistributableProfit: string;
  // ── §45의4③ 정산 — 개시사업연도 값은 위 칸을 그대로 쓴다 ──
  boCalcMode: "initial" | "settlement"; // 당초 신고(법 ①) / 정산 신고(법 ③)
  boProvisionDate: string; // 사업기회제공일 — 정산사업연도 판정
  boSettleYears: BoSettleYearRow[]; // 개시 다음 사업연도 ~ 정산사업연도
  boSettleShowDividend: boolean; // 영 §34의4⑥ 배당소득 공제 입력 펼침
  boSettleDividendIncome: string; // 개시사업연도 말일 ~ 정산 신고기한 배당 합계
  boSettleShow453: boolean; // 동시적용연도 §45의3 이익 입력 펼침 — 재산세제과-882
  boSettle453Profit: string; // 동시적용연도 §45의3 증여의제이익 합계(사업기회 매출분)
  boInitialDeemedValue: string; // 당초 증여의제이익
  boInitialTaxPaid: string; // 당초 납부한 증여세액
  boSettleFiledOnTime: boolean; // 정산 신고기한(법 ⑤) 내 신고 — §69② 신고세액공제
}

/** §45의4 손익 명세 — 매출액(총·부문)은 같은 사실을 두 번 받지 않도록 기존 매출액 칸을 같이 쓴다 */
export interface BoStatementForm {
  totalCost: string; // 총매출원가
  totalSga: string; // 판매관리비
  divisionCost: string; // 부문 매출원가 — 사업부문 영업이익(나-1)에서만
  divisionSga: string; // 부문 판매관리비 — 사업부문 영업이익(나-1)에서만
  adjPlus: string; // 세무조정 가산(+)
  adjMinus: string; // 세무조정 차감(−)
}
export const EMPTY_BO_STATEMENT: BoStatementForm = { totalCost: "", totalSga: "", divisionCost: "", divisionSga: "", adjPlus: "", adjMinus: "" };

/** §45의4③ 정산 사업연도 1행 — 금액은 string(API 변환에서 parseAmount) */
export interface BoSettleYearRow {
  id: string;
  endDate: string;
  months: string;
  divisionProfit: string;
  totalOperatingProfit: string;
  divisionSales: string;
  totalSales: string;
  corpTaxComputed: string;
  corpTaxCredits: string;
  corpIncome: string;
  distributableProfit: string;
  statement?: BoStatementForm; // 손익 명세 — 옛 저장 행에는 없다(읽을 때 EMPTY_BO_STATEMENT)
}

let boRowSeq = 0;
export function makeBoSettleYearRow(): BoSettleYearRow {
  boRowSeq += 1;
  return {
    id: `bo-year-${boRowSeq}-${Math.floor(performance.now())}`,
    endDate: "",
    months: "12",
    divisionProfit: "",
    totalOperatingProfit: "",
    divisionSales: "",
    totalSales: "",
    corpTaxComputed: "",
    corpTaxCredits: "",
    corpIncome: "",
    distributableProfit: "",
    statement: { ...EMPTY_BO_STATEMENT },
  };
}

export const INITIAL_DEEMED_PHASE3: DeemedPhase3Fields = {
  afSubType: "acquisition",
  afAcquisitionValue: "",
  afProvenAmount: "",
  afAgeBand: "",
  afAssetClass: "",
  afPriorHouse: "",
  afPriorOther: "",
  afPriorDebt: "",
  ntPropertyValue: "",
  ntTaxAvoidance: true,
  ntExcluded: false,
  ntValuationMode: "total",
  ntPerSharePrice: "",
  ntNewShares: "",
  ntSubscriptionPrice: "",
  ntTheoreticalExRights: "",
  ntPreIncreasePerShare: "",
  ntActualOwner: "",
  ntNominee: "",
  edShareholders: undefined,
  edTargetDoneeId: "",
  edIncomeTaxMode: "undetermined",
  edSeparateTaxAmount: "",
  edComprehensiveTaxBase: "",
  edSettlementMode: false,
  edActualIncomeTax: "",
  edDonorRelationship: undefined,
  edPriorDeductionApplied: "",
  edPriorGifts: undefined,
  edIsGenerationSkip: false,
  edIsMinorGenerationSkip: false,
  edIsWithinFilingDeadline: true,
  edComprehensiveTaxBaseExcluding: "",
  edIncomeTaxYear: "",
  lgEventType: "listing",
  lgSettlementPrice: "",
  lgAcqValue: "",
  lgCorpGrowth: "",
  lgShares: "",
  lgOriginalGiftTax: "",
  lgCorpGrowthMode: "direct",
  lgTotalNetIncome: "",
  lgMonthsBusinessStart: "",
  lgMonthsAcqToSettlement: "",
  lgMajorShareholder: false,
  lgMajorShareholderOver50: "",
  lgSurchargeExempt: false,
  lgSurchargeExemptKind: "",
  lgStockCode: "",
  lgSettlementDate: "",
  lgEventDate: "",
  lgListedMarket: "",
  lgSettlementKind: "",
  lgAcqRoute: "",
  lgFundGiftDate: "",
  lgRelatedToMajor: "",
  lgSourceIsMajor: "",
  lgSellerIsMajor: "",
  lgOtherCorpHeld: "",
  lgBecomesMajor: "",
  lgMergerCounterpart: "",
  lgUnfairMethod: "",
  psuSubType: "free_use",
  psuMarketValue: "",
  psuConsideration: "",
  psuFreeKind: "market",
  psuLoanAmount: "",
  psuActualInterest: "",
  psuPriorSameClauseRows: undefined,
  psuRelated: true,
  psuJustifiable: false,
  ocSubType: "share_change",
  ocBaseValue: "",
  ocPreShares: "",
  ocPostShares: "",
  ocPostPerShare: "",
  ocPreValue: "",
  ocPostValue: "",
  ocRelated: true,
  ocJustifiable: false,
  viCurrentValue: "",
  viAcqCost: "",
  viNormalIncrease: "",
  viContribution: "",
  viAcqCause: "",
  viReason: "form_change",
  viAcqDate: "",
  viEventDate: "",
  viFraud: false,
  scTransactionBenefit: "",
  scCorporateTax: "",
  scCounterparty: "",
  scTransactionType: "gratuitous",
  scMarketValue: "",
  scConsideration: "",
  scIsDissolvingNoResidual: false,
  scRatioPct: "",
  scGroupRatioPct: "",
  // §45의3 일감몰아주기
  rcEnterpriseSize: "",
  rcTotalSalesStr: "",
  rcPreTaxAdjOperatingIncomeStr: "",
  rcTaxableIncomeStr: "",
  rcCorporateTaxNetStr: "",
  rcBeneficiaryForeign: false,
  rcShowDividendDeduction: false,
  rcDistributableProfitStr: "",
  rcShareholders: [],
  rcIntermediaryCorps: [],
  rcSalesPartners: [],
  rcSelectedDoneeIndex: 0,
  rcIdentity: rcIdentityOf(undefined),
  scMode: "single",
  scCorporateTaxMode: "direct",
  scPriorTransactions: undefined,
  scCorpTaxAssessed: "",
  scCorpTaxLandTransfer: "",
  scCorpTaxDeduction: "",
  scCorpIncome: "",
  scTotalShares: "",
  scShareholders: undefined,
  scIntermediaryCorps: undefined,
  scSelectedDoneeIndex: 0,
  scGiftDeduction: "",
  scCorpFiscalYearEndDate: "",
  corpHonestFilingConfirm: false,
  boFiscalYearMonths: "12",
  boProfitMode: "division",
  boProfitInputMode: "direct",
  boStatement: { ...EMPTY_BO_STATEMENT },
  boDivisionProfit: "",
  boTotalOperatingProfit: "",
  boDivisionSales: "",
  boTotalSales: "",
  boCorpTaxComputed: "",
  boCorpTaxCredits: "",
  boCorpIncome: "",
  boRatioInputMode: "direct",
  boRosterHolders: [],
  boRosterCorps: [],
  boRosterDoneeId: "",
  boIdentity: { ...EMPTY_BO_IDENTITY },
  boDoneeRatioPct: "",
  boDoneeIndirectRatioPct: "",
  boGroupRatioPct: "",
  boProviderRelated: false,
  boProvisionMethodMet: false,
  boProviderIsSme: false,
  boProviderOwnedByBeneficiary50: false,
  boShowDividend: false,
  boDividendIncome: "",
  boDistributableProfit: "",
  boCalcMode: "initial",
  boProvisionDate: "",
  boSettleYears: [],
  boSettleShowDividend: false,
  boSettleDividendIncome: "",
  boSettleShow453: false,
  boSettle453Profit: "",
  boInitialDeemedValue: "",
  boInitialTaxPaid: "",
  boSettleFiledOnTime: true,
};
