/**
 * 증여로 보는 경우 — 폼 상태 타입 + 초기값.
 * shared.tsx에서 분리(800줄 정책). shared.tsx가 re-export하여 하위호환 유지.
 *
 * 800줄 선제 대응으로 다시 3분할했다 — 이 파일은 **Phase 1·2 필드 + 조립 + re-export**만 갖는다.
 *   · roster 행 타입·팩토리 → deemed-form-rows.ts
 *   · Phase 3 추정·의제 필드 → deemed-form-phase3.ts  ← **신규 필드는 여기에 추가**
 * 기존 import 경로(`from ".../deemed-form-state"`)는 아래 re-export로 그대로 동작한다.
 */
import type { ConvertibleBondClause, DeemedGiftType, ShareAllocationMethod } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CapTableRow, CdShareholderRow, LoanLoanItem, ScPriorTxRow } from "./deemed-form-rows";
import type { DeemedPhase3Fields } from "./deemed-form-phase3";
import { INITIAL_DEEMED_PHASE3 } from "./deemed-form-phase3";
import { makeCapTableRow } from "./deemed-form-rows";

export * from "./deemed-form-rows";
export type { DeemedPhase3Fields } from "./deemed-form-phase3";
export { INITIAL_DEEMED_PHASE3 } from "./deemed-form-phase3";

export interface DeemedFormState extends DeemedPhase3Fields {
  giftDate: string;
  type: DeemedGiftType | "";
  // 신탁이익 §33
  tbBeneficiaryType: "same" | "diff_principal" | "diff_income";
  tbPropertyValue: string;
  tbYieldDetermined: boolean;
  tbYieldRatePct: string;
  tbWithholdingPct: string;
  tbInstallments: string;
  tbSurrenderValue: string;
  tbGiftTiming: "actual" | "decedent_death" | "agreed" | "first_installment";
  // 증여시기 분리 (§33①1·2호 별개 증여)
  tbIncomeGiftDate: string; // 수익권 증여시기
  tbPrincipalGiftDate: string; // 원본권 증여시기
  // 정기금 유형 (§61②→§62)
  tbAnnuityType: "finite" | "perpetual" | "lifetime";
  tbIntervalYears: string; // 회차 간 연수
  tbBeneficiaryGender: "male" | "female" | ""; // 종신 기대여명 조회용
  tbBeneficiaryAge: string;
  tbExpectedRemainingYears: string; // 종신 기대여명 직접 입력
  // 보험금 §34
  insCaseType: "non_payer" | "gifted_premium";
  insProceeds: string;
  insTotalPremium: string;
  insRelevantPremium: string;
  insIsInheritance: boolean;
  // 저가양수·고가양도 §35
  bargMarketValue: string;
  bargPrice: string;
  bargRelated: boolean;
  bargType: "purchase" | "sale";
  bargJustifiable: boolean;
  bargExcluded: boolean;
  // 채무면제 §36
  debtForgiven: string;
  debtCompensation: string;
  debtOccurType: "creditor_waiver" | "third_party_assumption";
  // 부동산 무상사용 §37
  freeSubType: "free_use" | "collateral";
  freePropertyValue: string;
  freeLoanAmount: string;
  freeInterest: string;
  freeRelated: boolean;
  freeJustifiable: boolean;
  /** §37① 괄호 — 소유자와 함께 거주하는 주택·딸린 토지(②에도 미침) */
  freeCohabit: boolean;
  /** 영 §27② 여러 명이 함께 무상사용(free_use · 2019.2.12. 이후 개시분) */
  freeJointOn: boolean;
  freeJointBasis: "area" | "equal";
  freeJointOwnArea: string;
  freeJointTotalArea: string;
  freeJointOwnCount: string;
  freeJointUserCount: string;
  // §37 다기간(G2/G3) — 3-state: undefined=단일 / []=다기간ON빈 / [...]=다기간
  freePeriods?: { startDate: string; value: string; interest: string }[];
  /** §43²·영 §32의4 2호·2의2호 — 1년 이내 같은 유형 선행 이익 표(단일·다기간 공통). 활성 조건은 `lib/calc/gift-deemed-43-2.ts` */
  freePriorSameClauseRows?: ScPriorTxRow[];
  // §37 경정청구(G1, free_use 한정)
  freeRectOn: boolean;
  freeRectTax: string;
  freeRectGiftDate: string;
  freeRectTermDate: string;
  // 금전 무상대출 §41의4
  loanAmount: string;
  loanInterest: string;
  loanRelated: boolean;
  loanJustifiable: boolean;
  // §41의4② 다년 분할 — 대출 기간(빈 문자열=단건). §43² 다건 합산 — loanLoans 3-state
  loanStartDate: string;
  loanEndDate: string;
  loanLoans?: LoanLoanItem[]; // undefined=단건 OFF / []=다건 ON빈(validate 차단) / [...]=데이터
  // ── Phase 2 자본거래 (평가가액·주식수 직접 입력) ──
  // 합병 §38
  mrgCaseType: "stock" | "non_stock"; // 주식교부(§28③1) / 주식 외 재산교부(§28③2)
  mrgMergedPrice: string;
  mrgOvervaluedPrice: string;
  mrgPreShares: string;
  mrgExchangedShares: string;
  mrgMajorShares: string;
  mrgFaceValue: string; // non_stock 액면가액
  mrgConsideration: string; // non_stock 합병대가
  // 합병후 1주평가 산정 §28⑤ (기본 direct — 회귀 보존)
  mrgMergedPriceMode: "direct" | "auto"; // auto = 단순평균액 자동
  mrgUnderSharePrice: string; // 과소평가(반대)법인 1주평가
  mrgUnderPreShares: string; // 과소평가법인 합병전 주식수
  mrgPostMergerTotalShares: string; // 합병후 존속법인 주식수(합병비율 반영)
  mrgIsListed: boolean; // 상장 여부 (Min 분기)
  mrgListedPostAvgPrice: string; // 상장 합병등기일후 2월 종가평균
  mrgIsRelatedCompany: boolean; // §28① 과세요건 (기본 true) — false면 과세대상 아님
  mrgDeemedDividend: string; // 단일 모드 — 합병 의제배당 과세금액(§4의2③ 차감). 빈 칸 = 차감 없음
  // Phase B 주주 매트릭스 (다수 대주주·동일인 자기증여). id=name.trim() 매칭
  mrgUseShareholders: boolean; // ON 시 주주 테이블 모드 (majorShares 무시·auto 강제)
  // isForProfitCorp — 수증자가 영리법인(「상증법」§2 9호·§4의2①·③). 미지정 = 개인. 증여자측 행에는 없다
  // relatedShares — 같은 법인 특수관계인 보유 주식수(「상증령」§28② 대주주등 판정에만 쓴다)
  // newCompanyRelatedShares — 신설합병일 때 신설법인의 합병 후 특수관계인 보유 주식수(§28② 신설법인 판정)
  mrgOverShareholders: { name: string; shares: string; isForProfitCorp?: boolean; priorSameClauseGain?: string; relatedShares?: string; newCompanyRelatedShares?: string; deemedDividend?: string }[]; // 과대평가(이익측) 법인 주주 · priorSameClauseGain = §43² 1년 이내 합병 이익 합계(매트릭스)
  mrgUnderShareholders: { name: string; shares: string; relatedShares?: string }[]; // 과소평가(증여자측) 법인 주주
  mrgExchangeNumer: string; // 교부 환산비 분자
  mrgExchangeDenom: string; // 교부 환산비 분모
  mrgOverFaceValuePerShare: string; // 과대평가법인 1주당 액면가액(§28② 3억 판정)
  mrgUnderFaceValuePerShare: string; // 과소평가법인 1주당 액면가액(§28② 3억 판정 — 동일인 수증자)
  mrgIsNewCompanyMerger: boolean; // 신설합병 — 신설법인 합병 후 보유 기준 §28② 판정을 더한다
  mrgUnderExchangeNumer: string; // 신설합병 — 과소평가법인 교부 환산비 분자
  mrgUnderExchangeDenom: string; // 신설합병 — 과소평가법인 교부 환산비 분모
  mrgNewCompanyFaceValuePerShare: string; // 신설합병 — 신설법인 1주당 액면가액
  /** 매트릭스 과세 수증자 선택 (prefill 이관용) — 수증자별 독립 납세의무. 선례는 `ciAllocSelectedDoneeIndex` 주석 */
  mrgSelectedDoneeIndex: number;
  // Phase C 분할합병 §28⑦
  mrgIsSplitMerger: boolean;
  mrgSplitMode: "supplementary" | "net_asset_ratio"; // 보충평가(2016.2.5~) / 순자산비율(2016.2.4 이전)
  mrgSplitPrePrice: string; // 분할법인 분할직전 1주평가
  mrgSplitBusinessNetAsset: string; // 분할사업부문 순자산가액
  mrgSplitCompanyNetAsset: string; // 분할법인 순자산가액
  // 증자 §39
  ciDirection: "low" | "high"; // 저가발행(①1호) / 고가발행(①2호)
  ciSubType: "forfeited_realloc" | "third_party" | "excess" | "no_realloc";
  ciPrePrice: string;
  ciPreShares: string;
  ciNewPrice: string;
  ciIssuedShares: string;
  ciForfeitedShares: string;
  ciRelatedAcquiredShares: string; // 고가 나·다라 특수관계인 인수신주수
  ciRatioDenomShares: string; // 고가 분모 신주수 (가목=실권주총수 / 나목=균등증자 증자주식총수 / 다·라목=주주아닌자배정+초과인수)
  ciEqualIssueShares: string; // 저가 나목 §29②2호 가목 — 균등증자 가정 증가주식수(㉯ 기준 수량)
  ciUnderwriterPrice: string; // 저가 다목 §29④ — 인수인에게 지급한 1주당 가액(차감항 전용 · 공란 = 발행가)
  /** §43②·영 §32의4 4호 — 소급 1년 이내 같은 호 선행 증자(나목 3억 금액기준 합산용, #19). 행 형태는 §45의5와 같다 */
  ciPriorSameClauseRows?: ScPriorTxRow[];
  /** §43²·영 §32의4 3·5·6·7호 — 합병·감자·현물출자·전환사채 단일 경로의 선행 이익 표. 활성 조건은 `lib/calc/gift-deemed-43-2.ts` */
  mrgPriorSameClauseRows?: ScPriorTxRow[];
  cdPriorSameClauseRows?: ScPriorTxRow[];
  conPriorSameClauseRows?: ScPriorTxRow[];
  cbPriorSameClauseRows?: ScPriorTxRow[];
  ciPostHeldShares: string; // 저가 나목 §29②2호 다목 — 증자후 신주인수자 보유주식수(분자)
  ciPostTotalShares: string; // 저가 나목 §29②2호 다목 — 증자후 발행주식총수(분모)
  ciSmallImputation: boolean; // 저가 §39② 소액주주 1인 의제
  ciIsListed: boolean; // 주권상장법인등 — §29②1가 단서(저가 Min)·§29②3나 단서(고가 Max)
  ciListedMarketAvg: string; // 평가기준일(§29① — 상장 주주배정은 권리락일) 전후 2개월 종가평균
  ciStockCode: string; // 키움 자동조회용 종목코드 (UI 전용)
  ciValuationEventDate: string; // 「상증령」§52의2② 증자·합병 등 사유발생일 — 자동조회 기간 단축용 (UI 전용·선택)
  ciAllocationMethod: ShareAllocationMethod; // §39① 공모 모집 배정 제외
  /** 수증자가 영리법인인가 — 「상증법」§2 9호·§4의2①·③ 납세의무자 범위 밖(단건·전환주식 공용) */
  ciDoneeIsForProfitCorp: boolean;
  /**
   * 수증자가 영리법인인가 — §39 **밖** 단일 수증자 13종 공통(7-12).
   * §39는 위 `ciDoneeIsForProfitCorp`를 쓴다 — 결과 라벨(「법인세법 시행령」§89⑥ 준용 익금)이
   * §39 전용이라 축을 합치지 않았다. 노출 유형은 `commonForProfitDoneeGateApplies`가 정한다.
   */
  doneeIsForProfitCorp: boolean;
  /** 「상증법」§4의2③ — 수증자에게 소득세·법인세 부과(비과세·감면 포함). 수증자 1명 입력만(7-16) */
  doneeIncomeTaxed: boolean;
  /** 「상증법」§4의2④ 요건 ㉠ — 발행법인 수증이익에 법인세가 부과됐는가(비과세·감면 포함) */
  ciIssuerGainCorporateTaxed: boolean;
  /**
   * 「상증법」§4의2④ 요건 ㉡ — 수증자가 발행법인의 주주등인가.
   * **목이 조문으로 확정하는 경우 엔진이 이 값을 무시한다**(`taxpayer-gate.ts`) —
   * 폼도 그때는 이 토글을 띄우지 않는다.
   */
  ciDoneeIsShareholderOfIssuer: boolean;
  // 증자 §39 cap-table (다수증자·다증여자)
  ciAllocIsListed: boolean; // §39① 괄호 「주권상장법인이」 — 공모 배정 제외 AND 조건 (㉯ 미접촉)
  ciAllocDirection: "low" | "high";
  ciAllocPrePrice: string; // ㉮ 증자 전 1주당 평가가액
  ciAllocNewPrice: string; // ㉰ 신주 1주당 인수가액
  /**
   * 「상증법」§4의2④ 요건 ㉠ — 발행법인 수증이익에 법인세가 부과됐는가. **건 단위 축**이다.
   * 요건 ㉡(주주등 여부)에는 대응 필드가 **없다** — 행의 「증자 전 보유」(`preShares`)로 판정한다.
   * cap-table에는 명부가 있어 단건처럼 목(目) 표에 의존할 필요가 없고, 행별 토글을 두면
   * 명부와 모순되는 답이 가능해진다.
   */
  ciAllocIssuerGainCorporateTaxed: boolean;
  ciAllocRows: CapTableRow[];
  /**
   * cap-table 과세 수증자 선택 (prefill 이관용) — 「상증법」§4의2①·§68①상 증여세는
   * **수증자별**로 납세의무가 성립하고 신고도 수증자별이다. 마법사 세션 1개 = 신고 1건.
   * 선례: 감자 §39의2 `cdSelectedDoneeIndex` · 현물출자 고가 `conSelectedDoneeIndex` ·
   *       일감몰아주기 §45의3 `rcSelectedDoneeIndex` · 특정법인 §45의5 `scSelectedDoneeIndex`.
   */
  ciAllocSelectedDoneeIndex: number;
  // 감자 §39의2
  cdCaseType: "low" | "high"; // 저가소각(①1호) / 고가소각(①2호)
  cdSharePrice: string;
  cdRedemptionPrice: string;
  cdTotalShares: string;
  cdMajorRatioPct: string; // 대주주등 감자후 지분비율 (%)
  cdRelatedShares: string;
  cdOwnRedeemedShares: string; // high 해당 주주등 감자 주식수
  cdAcquisitionPrice: string; // high 1주당 취득가액 — 의제배당(소득세법 §17②1호) 차감 기준(§4의2③). 빈 칸 = 차감 없음
  // 감자 멀티(불균등 N:N) 모드
  cdMode: "single" | "multi";
  cdFaceValue: string; // 액면가액 (고가 게이트 §29의2①2호 + 대주주 액면 3억 §28②)
  cdPreTotalShares: string; // 감자 전 발행주식총수
  cdShareholders: CdShareholderRow[];
  cdSelectedDoneeIndex: number; // 과세 수증자 선택 (prefill 이관용)
  // 현물출자 §39의3
  conCaseType: "low" | "high"; // 저가인수(①1호) / 고가인수(①2호)
  conPrePrice: string;
  conPreShares: string;
  conNewPrice: string;
  conContributedShares: string;
  conAllocatedShares: string;
  conRelatedRatioPct: string; // high 현물출자자 특수관계인 지분비율 (%)
  conSmallImputation: boolean; // 저가 §39의3② 소액주주 1인 의제
  /**
   * 현물출자 §39의3 당사자 명부 — 3-state (undefined OFF / [] ON빈(validate 차단) / [{...}] 데이터).
   * low: 증여자(현물출자자 外 주주) / high: 수증자(특수관계 기존주주). 분모=conPreShares.
   */
  // isForProfitCorp — 고가(수증자 명부)에서만 의미가 있다. 저가로 바꿔도 값은 남으므로 ④가 거른다
  conParties?: Array<{ name: string; shares: string; relation: GiftDonorRelation | ""; isForProfitCorp?: boolean; priorSameClauseGain?: string }>;
  conSelectedDoneeIndex: number; // 고가 과세 수증자 선택 (prefill 이관용 — 각자 독립 납세의무자)
  conIsListed: boolean; // 주권상장법인등 — §29의3①이 준용하는 §29②1가·3나 단서
  conListedMarketAvg: string; // 현물출자 이후 2개월 종가평균 (집행기준 39의3-29의3-3)
  conPublicOfferingShares: string; // 일반공모(자본시장법 §165의6①3) 배정 신주수 — 상장 시 곱셈 인자에서 제외
  conStockCode: string; // 키움 자동조회용 종목코드 (UI 전용 — 엔진 미전달)
  conValuationEventDate: string; // 「상증령」§52의2② 사유발생일 — 자동조회 기간 단축용 (UI 전용·선택)
  // 전환사채 §40
  cbCaseType: "acquisition" | "conversion" | "conversion_reverse" | "transfer";
  cbClause: ConvertibleBondClause; // §40①1호·2호 각 목 — 세액 불변, 공모 발행 제외 대상 판정
  cbIssuanceMethod: ShareAllocationMethod; // 전환사채등 **발행** 방법 (§39 배정과 별개 개념)
  cbMarketValue: string;
  cbAcquisitionPrice: string;
  cbTransferPrice: string; // transfer 양도가액
  cbPreConvPrice: string; // conversion 전환등 전 1주평가
  cbPreConvShares: string; // conversion 전환등 전 주식총수
  cbConversionPrice: string; // conversion 1주당 전환가액등
  cbIncreasedShares: string; // conversion 전환등 증가주식수(㉡ 가중평균 분모)
  cbInterestLoss: string; // conversion 이자손실분(직접입력)
  cbAcqGainPrior: string; // conversion 인수 시 기과세 이익(§30①1)
  cbRelatedPreRatioPct: string; // conversion_reverse 특수관계인 전환 전 지분비율 (%)
  // §40 보완 — 교부주식수 분리·상장 Min/Max·양도 cap·자동계산 모드
  cbCreditedShares: string; // 교부받은 주식수(초과분; 미입력=증가주식수)
  cbIsListed: boolean; // 주권상장법인 (§30⑤1 Min/Max 단서)
  cbListedMarketAvg: string; // 전환일 이후 2개월 종가평균(㉠)
  cbTransferGainForCap: string; // 전환가능기간 전환사채 양도차익(양도 cap §30①2 단서)
  cbAutoInterestLoss: boolean; // 이자손실분 자동계산(PV §10의2) 모드
  cbBondMaturity: string; // 만기상환금액(원금)
  cbCouponRatePct: string; // 사채발행이율 (%)
  cbPvFactorAppr: string; // 적정할인율 현가계수 (예 0.73502)
  cbAnnuityFactorAppr: string; // 적정할인율 연금현가계수 (예 3.31212)
  cbAutoExcess: boolean; // 균등초과분 자동산정 모드 (⑤)
  cbOwnPreRatioPct: string; // 본인 전환전 지분율 (%)
  cbSubscribedShares: string; // 인수(전환) 주식수
  cbTotalSubscribable: string; // 총인수가능주식수
  // 전환주식 §39①3호 — 전환 시점 / 발행 시점 2구간 (direction·subType 공유)
  csDirection: "low" | "high";
  csSubType: "forfeited_realloc" | "third_party" | "excess" | "no_realloc";
  csConvPrePrice: string;
  csConvPreShares: string;
  csConvNewPrice: string;
  csConvIssuedShares: string;
  csConvForfeitedShares: string;
  csConvRelatedAcquiredShares: string;
  csConvRatioDenomShares: string;
  csConvEqualIssueShares: string;
  csConvPostHeldShares: string; // 전환 시점 저가 나목 §29②2호 다목 분자
  csConvPostTotalShares: string; // 전환 시점 저가 나목 §29②2호 다목 분모
  csConvIsListed: boolean; // 전환 시점 주권상장법인등 (§29②6 → §29②1~5 상속)
  csConvHasRelated: boolean; // 전환 시점 특수관계 있음 — 저가 나목·고가 전부에서만 의미(capitalBranchNeedsRelatedParty)
  csConvListedMarketAvg: string;
  csIssuePrePrice: string;
  csIssuePreShares: string;
  csIssueNewPrice: string;
  csIssueIssuedShares: string;
  csIssueForfeitedShares: string;
  csIssueRelatedAcquiredShares: string;
  csIssueRatioDenomShares: string;
  csIssueEqualIssueShares: string;
  csIssueUnderwriterPrice: string; // 저가 다목 §29④ — 발행 시점 인수인 매입가(차감항 전용 · 공란 = 발행가)
  csIssuePostHeldShares: string; // 발행 시점 저가 나목 §29②2호 다목 분자
  csIssuePostTotalShares: string; // 발행 시점 저가 나목 §29②2호 다목 분모
  csIssueIsListed: boolean; // 발행 시점 주권상장법인등
  csIssueHasRelated: boolean; // 발행 시점 특수관계 있음 — 위와 같다
  csIssueListedMarketAvg: string;
  csStockCode: string; // 키움 자동조회용 종목코드 (양 시점 공용 — 같은 법인)
  // 「상증령」§52의2② 사유발생일은 **시점별**이다 — 평가기준일이 다르므로 전후 2개월 창도 다르다 (UI 전용·선택)
  csConvValuationEventDate: string;
  csIssueValuationEventDate: string;
  csConvAllocationMethod: ShareAllocationMethod; // 전환 시점 §39① 공모 제외
  csIssueAllocationMethod: ShareAllocationMethod; // 발행 시점 §39① 공모 제외
  csIssuanceDate: string; // 발행 시점 평가기준일 — 전환주식 **발행 당시**(§29②6나). 전환 시점은 증여일(§29①2호)
}

export const INITIAL_DEEMED: DeemedFormState = {
  giftDate: "",
  type: "",
  tbBeneficiaryType: "same",
  tbPropertyValue: "",
  tbYieldDetermined: true,
  tbYieldRatePct: "",
  tbWithholdingPct: "",
  tbInstallments: "",
  tbSurrenderValue: "",
  tbGiftTiming: "first_installment",
  tbIncomeGiftDate: "",
  tbPrincipalGiftDate: "",
  tbAnnuityType: "finite",
  tbIntervalYears: "1",
  tbBeneficiaryGender: "",
  tbBeneficiaryAge: "",
  tbExpectedRemainingYears: "",
  insCaseType: "non_payer",
  insProceeds: "",
  insTotalPremium: "",
  insRelevantPremium: "",
  insIsInheritance: false,
  bargMarketValue: "",
  bargPrice: "",
  bargRelated: true,
  bargType: "purchase",
  bargJustifiable: false,
  bargExcluded: false,
  debtForgiven: "",
  debtCompensation: "",
  debtOccurType: "creditor_waiver",
  freeSubType: "free_use",
  freePropertyValue: "",
  freeLoanAmount: "",
  freeInterest: "",
  freeRelated: true,
  freeJustifiable: false,
  freeCohabit: false,
  freeJointOn: false,
  freeJointBasis: "equal",
  freeJointOwnArea: "",
  freeJointTotalArea: "",
  freeJointOwnCount: "",
  freeJointUserCount: "",
  freePeriods: undefined,
  freePriorSameClauseRows: undefined,
  freeRectOn: false,
  freeRectTax: "",
  freeRectGiftDate: "",
  freeRectTermDate: "",
  loanAmount: "",
  loanInterest: "",
  loanRelated: true,
  loanJustifiable: false,
  loanStartDate: "",
  loanEndDate: "",
  loanLoans: undefined,
  mrgCaseType: "stock",
  mrgMergedPrice: "",
  mrgOvervaluedPrice: "",
  mrgPreShares: "",
  mrgExchangedShares: "",
  mrgMajorShares: "",
  mrgFaceValue: "",
  mrgConsideration: "",
  mrgMergedPriceMode: "direct",
  mrgUnderSharePrice: "",
  mrgUnderPreShares: "",
  mrgPostMergerTotalShares: "",
  mrgIsListed: false,
  mrgListedPostAvgPrice: "",
  mrgIsRelatedCompany: true,
  mrgDeemedDividend: "",
  mrgUseShareholders: false,
  mrgOverShareholders: [],
  mrgUnderShareholders: [],
  mrgExchangeNumer: "1",
  mrgExchangeDenom: "1",
  mrgOverFaceValuePerShare: "",
  mrgUnderFaceValuePerShare: "",
  mrgIsNewCompanyMerger: false,
  mrgUnderExchangeNumer: "",
  mrgUnderExchangeDenom: "",
  mrgNewCompanyFaceValuePerShare: "",
  mrgSelectedDoneeIndex: 0,
  mrgIsSplitMerger: false,
  mrgSplitMode: "supplementary",
  mrgSplitPrePrice: "",
  mrgSplitBusinessNetAsset: "",
  mrgSplitCompanyNetAsset: "",
  ciDirection: "low",
  ciSubType: "forfeited_realloc",
  ciPrePrice: "",
  ciPreShares: "",
  ciNewPrice: "",
  ciIssuedShares: "",
  ciForfeitedShares: "",
  ciRelatedAcquiredShares: "",
  ciRatioDenomShares: "",
  ciEqualIssueShares: "",
  ciUnderwriterPrice: "",
  ciPriorSameClauseRows: undefined,
  mrgPriorSameClauseRows: undefined,
  cdPriorSameClauseRows: undefined,
  conPriorSameClauseRows: undefined,
  cbPriorSameClauseRows: undefined,
  ciPostHeldShares: "",
  ciPostTotalShares: "",
  ciSmallImputation: false,
  ciIsListed: false,
  ciListedMarketAvg: "",
  ciStockCode: "",
  ciValuationEventDate: "",
  ciAllocationMethod: "normal",
  ciDoneeIsForProfitCorp: false,
  doneeIsForProfitCorp: false,
  doneeIncomeTaxed: false,
  ciIssuerGainCorporateTaxed: false,
  ciDoneeIsShareholderOfIssuer: false,
  ciAllocIsListed: false,
  ciAllocDirection: "low",
  ciAllocPrePrice: "",
  ciAllocNewPrice: "",
  ciAllocIssuerGainCorporateTaxed: false,
  ciAllocRows: [makeCapTableRow("sh-1"), makeCapTableRow("sh-2")],
  ciAllocSelectedDoneeIndex: 0,
  cdCaseType: "low",
  cdSharePrice: "",
  cdRedemptionPrice: "",
  cdTotalShares: "",
  cdMajorRatioPct: "",
  cdRelatedShares: "",
  cdOwnRedeemedShares: "",
  cdAcquisitionPrice: "",
  cdMode: "single",
  cdFaceValue: "",
  cdPreTotalShares: "",
  cdShareholders: [],
  cdSelectedDoneeIndex: 0,
  conCaseType: "low",
  conPrePrice: "",
  conPreShares: "",
  conNewPrice: "",
  conContributedShares: "",
  conAllocatedShares: "",
  conRelatedRatioPct: "",
  conSmallImputation: false,
  conParties: undefined,
  conSelectedDoneeIndex: 0,
  conIsListed: false,
  conListedMarketAvg: "",
  conPublicOfferingShares: "",
  conStockCode: "",
  conValuationEventDate: "",
  cbCaseType: "acquisition",
  cbClause: "from_related",
  cbIssuanceMethod: "normal",
  cbMarketValue: "",
  cbAcquisitionPrice: "",
  cbTransferPrice: "",
  cbPreConvPrice: "",
  cbPreConvShares: "",
  cbConversionPrice: "",
  cbIncreasedShares: "",
  cbInterestLoss: "",
  cbAcqGainPrior: "",
  cbRelatedPreRatioPct: "",
  cbCreditedShares: "",
  cbIsListed: false,
  cbListedMarketAvg: "",
  cbTransferGainForCap: "",
  cbAutoInterestLoss: false,
  cbBondMaturity: "",
  cbCouponRatePct: "",
  cbPvFactorAppr: "",
  cbAnnuityFactorAppr: "",
  cbAutoExcess: false,
  cbOwnPreRatioPct: "",
  cbSubscribedShares: "",
  cbTotalSubscribable: "",
  csDirection: "low",
  csSubType: "forfeited_realloc",
  csConvPrePrice: "",
  csConvPreShares: "",
  csConvNewPrice: "",
  csConvIssuedShares: "",
  csConvForfeitedShares: "",
  csConvRelatedAcquiredShares: "",
  csConvRatioDenomShares: "",
  csConvEqualIssueShares: "",
  csConvPostHeldShares: "",
  csConvPostTotalShares: "",
  csConvIsListed: false,
  csConvHasRelated: true,
  csConvListedMarketAvg: "",
  csIssuePrePrice: "",
  csIssuePreShares: "",
  csIssueNewPrice: "",
  csIssueIssuedShares: "",
  csIssueForfeitedShares: "",
  csIssueRelatedAcquiredShares: "",
  csIssueRatioDenomShares: "",
  csIssueEqualIssueShares: "",
  csIssueUnderwriterPrice: "",
  csIssuePostHeldShares: "",
  csIssuePostTotalShares: "",
  csIssueIsListed: false,
  csIssueHasRelated: true,
  csIssueListedMarketAvg: "",
  csStockCode: "",
  csConvValuationEventDate: "",
  csIssueValuationEventDate: "",
  csConvAllocationMethod: "normal",
  csIssueAllocationMethod: "normal",
  csIssuanceDate: "",
  ...INITIAL_DEEMED_PHASE3,
};
