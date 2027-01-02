/**
 * 해외주식 양도소득세 — 입력·결과 타입 (PR-4A + FS-09)
 *
 * 법령: 소득세법 §94①3다목 + **§118②이 준용하는 §118의2~§118의4·§118의6**
 *       + 세율 §104①12호나목 · 기본공제 §103①2호 · 통산 §102①2호
 *       ⚠️ §118의5·§118의7·§118의8은 §118②의 준용 목록에 **없다**(PR #1212).
 * 시행령: §157의3, §178의3, §178의5, §178의7
 *
 * FS-09 분할 수령 (2026-05-19 · 2026-11-29 정정 — 사용자 결정 Q-3):
 *   장기할부조건(소칙 §78③)이면 영 §178의5② — 수령액 합계 × **양도일 환율 1회**.
 *   아니면 영 §178의5① — 각 수령일의 기준환율로 환산해 합산. 판정은 `foreign-stock-installment.ts`.
 *   (종전에는 §178의5②를 인용하면서 ①의 결과(수령일별)를 냈다 — 인용 조문과 결과가 반대였다.)
 */

import type { StockLateFilingEcho } from "../stock-late-filing";
import type { StockManualPenaltyEcho } from "../stock-filing-unit";
import type { CarryoverComparisonFigures } from "./stock-transfer.types";

// ============================================================
// FS-09 분할 수령 항목 — 장기할부조건이면 영 §178의5②(양도일 환율 1회), 아니면 ①(수령일별)
// ============================================================

/**
 * 분할 수령 항목 1회분
 *
 * route handler에서 receiptDate는 toDate() 개별 변환 필수 (배열 내 Date 침묵 stripping 방지).
 */
export type InstallmentReceipt = {
  /** 수령일 = 그 회차의 지급기일 (장기할부 판정 2호의 «최종 할부금의 지급기일»도 이 날짜에서 읽는다) */
  receiptDate: Date;
  /** 수령액 (외화) */
  amountForeign: number;
  /**
   * 수령일 기준환율 (원/외화) — 장기할부조건이 **아닐 때만** 쓴다(영 §178의5①). 장기할부조건이면 양도일 환율 1회라
   * 이 칸은 쓰지 않는다(⑧⑫도 요구하지 않는다).
   */
  exchangeRate?: number;
  /** 계약금 회차 — 소칙 §78③1호 «계약금을 제외한» 분할 횟수에서 뺀다. 미선언 = 계약금 아님 */
  isDownPayment?: boolean;
};

/**
 * 분할 수령 결과 detail (결과 카드 표시용)
 */
export type InstallmentReceiptDetail = {
  /** 수령 모드 */
  mode: "installments";
  /**
   * 장기할부조건 판정 echo (소칙 §78③) — 결과 카드가 판정 근거를 밝힌다.
   * optional — 이 필드 전(2026-11-29 Q-3 정정 전) 저장된 이력에는 없다(그때는 항상 수령일별이었다).
   */
  longTermInstallment?: {
    isLongTerm: boolean;
    installmentCount: number;
    countMet: boolean;
    finalDueDate?: Date;
    oneYearPeriodEnd: Date;
    periodMet: boolean;
  };
  /** 장기할부조건일 때만 — 수령액 외화 합계(정확 십진 합)와 적용한 양도일 환율 (합계 × 환율 = totalKrw) */
  totalForeign?: number;
  appliedExchangeRate?: number;
  /** 회차별 내역 — 수령일별 환산(장기할부 아님)이면 환율·원화가 있고, 장기할부면 없다(합계 1회 환산) */
  receipts: Array<{
    receiptDate: Date;
    amountForeign: number;
    exchangeRate?: number;
    /** 원화 환산액 = floor(amountForeign × exchangeRate) — 수령일별 환산일 때만 */
    amountKrw?: number;
    isDownPayment?: boolean;
  }>;
  /** 원화 합계 */
  totalKrw: number;
};

// ============================================================
// 해외주식 Input (PR-4A + FS-09)
// ============================================================

export type ForeignStockInput = {
  /** 도메인 식별자 */
  marketType: "foreign_stock";

  // ── 납세의무 요건 §118의2 ──
  /** 국내 주소·거소 거주 연수 (만 년 수) — 5년 이상 시 납세의무 충족 */
  yearsResidentInKorea: number;

  // ── 자산 분류 §157의3 ──
  /**
   * §157의3 자산 분류 (분류 라벨 — 계산 무영향: 1·2호 모두 §94①3다목 국외주식 동일 과세).
   *   true  = 1호 외국법인 발행 주식등
   *   false = 2호 내국법인 발행 주식등(국외 예탁기관 DR §152의2 증권예탁증권 포함)으로서 해외 증권시장 상장
   */
  isListedForeignCorp: boolean;
  /**
   * 중소기업 해당 여부 — §104①12호**가목**(중소기업의 주식등 10%) / 나목(그 밖 20%) 분기.
   *
   * 🔑 종전에는 「외국법인에는 「중소기업기본법」을 적용하지 않으므로 가목은 도달 불가」라고
   *    보고 20%로 고정했는데, 시행령 **§157의3 2호**가 「**내국법인**이 발행한 주식등으로서
   *    **해외 증권시장에 상장**된 것」을 국외주식에 포함시킨다. 내국 중소기업의 해외상장 주식은
   *    §157의2①의 「중소기업기본법 §2에 따른 중소기업」에 해당할 수 있어 **가목 10%**다.
   *
   * 판정 시점은 §157의2③ — 「양도일이 속하는 사업연도의 **직전 사업연도 종료일** 현재」
   * (양도일이 속하는 사업연도에 새로 설립된 법인은 양도일 현재).
   *
   * 미입력(undefined)이면 나목 20%다 — 중소기업 여부는 납세자만 아는 사실이라 자동 추정하지 않는다.
   */
  isSmallMediumEnterprise?: boolean;
  /** 종목명 (표시용) */
  stockName: string;
  /** ISO 2자리 국가코드 */
  countryCode: string;

  // ── 양도 정보 ──
  /** 주식 수 (정수) */
  shareCount: number;
  transferDate: Date;
  /** 양도가액 입력 방식: 1주당 단가, 총액, 또는 분할 수령 */
  transferPriceMode: "per_share" | "total";
  /** 1주당 외화 양도단가 (transferPriceMode="per_share" 시) */
  perShareTransferPriceForeign?: number;
  /** 총 외화 양도가액 (transferPriceMode="total" 시) */
  totalTransferPriceForeign?: number;
  /** 양도 통화코드: "USD" | "JPY" | "EUR" | "HKD" | "CNY" | "GBP" | "OTHER" */
  transferCurrencyCode: string;
  /**
   * 양도일 기준환율 (원/외화). §178의5① — single 모드 양도가액에만 쓴다(⑧⑫ 필수).
   * installments 모드는 화면이 이 칸을 숨겨 없을 수 있다. 필요경비·외국납부세액의 환율로 대신 쓰지 않는다(Q-2).
   */
  transferExchangeRate?: number;

  // ── FS-09 분할 수령 ──
  /**
   * 양도가액 수령 방식
   * "single": 단일 수령 — transferExchangeRate 적용
   * "installments": 분할 수령 — 장기할부조건(소칙 §78③)이면 합계 × 양도일 환율(영 §178의5② · transferExchangeRate 필수),
   *                 아니면 각 수령일 환율(영 §178의5① · 행별 exchangeRate 필수)
   */
  transferReceiptMode?: "single" | "installments";
  /**
   * 분할 수령 배열 (transferReceiptMode="installments" 시)
   * route handler에서 receiptDate를 배열 map으로 개별 toDate() 변환 필수 · isDownPayment도 ⑭에서 빠뜨리면 침묵 stripping.
   */
  transferInstallmentReceipts?: InstallmentReceipt[];

  // ── 취득 정보 ──
  acquisitionDate: Date;
  /** "actual": 실지거래가액, "market_price": §178의3 시가 산정 */
  acquisitionMode: "actual" | "market_price";
  /** 1주당 외화 취득단가 (acquisitionMode="actual" 시) */
  perShareAcquisitionPriceForeign?: number;
  acquisitionCurrencyCode: string;
  /** 취득일 기준환율. §178의5 */
  acquisitionExchangeRate: number;

  // ── 필요경비 (외화) §118의4 ──
  /** 자본적지출액 (외화) */
  capitalExpenditureForeign: number;
  /**
   * 자본적지출 **지출일** 기준환율 (영 §178의5① 「필요경비를 … 지출한 날 현재」).
   *
   * 금액 > 0이면 **필수**다(⑧⑫ 차단 · 엔진 leaf throw). 양도일 환율로 대신하지 않는다(사용자 결정 Q-2, 2026-11-28 —
   * 종전에는 양도일 환율로 떨어졌다). 자본적지출은 **보유 중** 지출이라 양도일과 시점이 멀 수 있어, 양도비와 **별도 축**으로 받는다.
   */
  capitalExpenditureExchangeRate?: number;
  /** 양도비 (외화, 수수료 포함) */
  transferCostForeign: number;
  /** 양도비 **지출일** 기준환율 (영 §178의5①). 금액 > 0이면 필수 — 양도일 환율로 대신하지 않는다(Q-2). */
  transferCostExchangeRate?: number;

  // ── 외국납부세액 §118의6 ──
  hasForeignTax: boolean;
  /** 외국에서 납부한 세액 (외화) */
  foreignTaxPaidForeign?: number;
  foreignTaxCurrencyCode?: string;
  /** 납세일 기준환율 */
  foreignTaxExchangeRate?: number;
  /**
   * §118의6 선택: 세액공제 또는 필요경비 산입
   * "credit": 세액공제 — 한도 = A × B / C (§118의6①1호).
   *           A = §104①12호 산출세액 · B = 해당 종목 양도소득금액(통산 후)
   *           C = 그 과세기간 국외주식 전체 양도소득금액. 단건은 B = C라 한도 = A.
   * "expense": 필요경비 산입
   */
  foreignTaxMethod: "credit" | "expense";

  // ── §97의2① 배우자·직계존비속 증여 이월과세 (소득세법 §97의2① · §94①3호 자산 1년) ──
  //
  // 🔑 이월과세의 효과는 **필요경비(취득가액·자본적지출·증여세 상당액)뿐**이다 — §104②는 12호(국외주식)를
  //    열거하지 않아 세율·보유기간은 바꾸지 않는다(계획서 foreign-stock-carryover-97-2 §1.3).
  // 🔑 필요경비 틀은 §97가 아니라 §118②→§118의4다 — 개산공제·환산·매매사례가 없다(실가 / 영 §178의3 시가).
  // 🔑 증여자 취득가액의 원화 환산은 **증여자 취득일 기준환율**(영 §178의5① 「지출한 날」)이다 —
  //    수증일 환율(`acquisitionExchangeRate`)이 아니다.
  //
  // ⚠️ 전부 optional — 미선언(`undefined`)은 `"purchase"`로 읽어 종전 동작이 한 톨도 바뀌지 않는다.
  /** 취득원인 선언 — `"carryover_gift"`가 §97의2① 해당 선언이다. 국외에는 상속·합병 값이 없다. */
  acquisitionCause?: "purchase" | "carryover_gift";
  /** 증여자와의 관계 (§97의2① 본문) — 국내와 같은 enum */
  donorRelation?: "spouse" | "lineal" | "other";
  /** 관계별 사망 사실 (spouse=사망으로 혼인관계 소멸 / lineal=양도 당시 사망) */
  donorDeceased?: boolean;
  /** 증여자 취득일 — 환율 기준일의 근거·날짜 순서 검증·표시용 (계산에는 환율만 들어간다) */
  donorAcquisitionDate?: Date;
  /** 증여자 취득가액 산정 — `actual` 실지거래가액 / `market_price` 영 §178의3 시가 */
  donorAcquisitionMode?: "actual" | "market_price";
  /** 증여자 1주당 외화 취득단가 (§97의2①1호) */
  donorPerShareAcquisitionPriceForeign?: number;
  /** 증여자 취득 통화 — **표시용 echo**. 계산은 환율만 쓴다. */
  donorAcquisitionCurrencyCode?: string;
  /** 증여자 취득일 기준환율 (영 §178의5①) */
  donorAcquisitionExchangeRate?: number;
  /** 증여자 자본적지출 총액 (외화 — 양도비 제외, §97의2①2호) */
  donorCapitalExpenditureForeign?: number;
  /** 증여자 자본적지출 **지출일** 기준환율 — 지출액이 있으면 필수(양도일 환율로 대신하지 않는다) */
  donorCapitalExpenditureExchangeRate?: number;
  /** 증여세 산출세액 (원 — §97의2①3호 · 영 §163의2②) */
  giftTaxAmount?: number;
  /** 양도한 해당 자산가액 (증여세 안분 분자, 원) */
  transferredAssetValue?: number;
  /** 증여세 과세가액 (안분 분모, 원) */
  giftTaxableValue?: number;

  // ── 🔒 엔진 내부 전용 (`foreign-stock-carryover.ts`가 채운다 — Zod·UI에 노출하지 않는다) ──
  /** §97의2① 채택 결과 마커 — `"applied"` 시나리오 A / `"excluded"` 시나리오 B */
  carryoverOutcome?: "applied" | "excluded";
  /** ②3호가 견준 **두 세액**(그 종목만 토글한 전체 결정세액) */
  carryoverComparison?: { appliedTotalTax: number; excludedTotalTax: number };
  /** 위 두 세액을 만든 필요경비·세율 */
  carryoverComparisonFigures?: CarryoverComparisonFigures;
  /** 신고 전체의 비교 단위 수 (결정 Q-9) */
  carryoverFilingUnitCount?: number;
  /** ①2호 — 시나리오 A가 산입한 증여자 자본적지출 원화액 */
  carryoverDonorCapexKrw?: number;
  /** ①3호 — 시나리오 A가 산입한 증여세 상당액 (안분·한도 반영 후, 필요경비 확정 후 가산) */
  carryoverGiftTaxExpense?: number;
  /** A/B 표시용 — 증여자 취득 당시 취득가액 원화 (두 시나리오 모두 채운다) */
  carryoverDonorAcquisitionKrw?: number;
  /** A/B 표시용 — 수증일 기준 취득가액 원화 (두 시나리오 모두 채운다) */
  carryoverGiftDateAcquisitionKrw?: number;

  // ── 기타 ──
  isElectronicFiling: boolean;

  // ── 신고축 (가산세) — 국내와 같은 이름·같은 의미 ──
  //
  // 🔑 **국외주식 양도도 같은 양도소득세 신고다.** 다만 근거는 **§118의8이 아니다** —
  //    §118의2의 「국외자산」에서 **3호·4호가 삭제**돼 국외주식(§94①3호다목)은 그 조문의
  //    적용대상이 아니다(이 파일 머리말과 같은 이유다). 국외주식 양도소득은 그냥 §94① 양도소득이라
  //    **§110①(확정신고)이 직접** 걸리고, 국세기본법 §47조의2·§47조의3 은 「국세의 과세표준
  //    **신고**」 단위로 걸린다. 해외주식만 거래한 납세자라고 가산세를 면할 근거는 없다.
  //    ⚠️ §105①은 본문 괄호에서 **다목을 제외**한다 ⇒ 국외주식에 **예정신고 의무는 없다**.
  //
  // 종전에는 이 축이 **타입 자체에 없어** ① 국외 단건은 가산세가 계산되지 않았고
  // ② 전부 국외인 다종목 신고는 대표 축을 고를 수 없어 가산세가 0이었다.
  //
  // ⚠️ 전부 optional 이다 — 미선언은 **정상신고**(가산세 0)로 읽는다. 국내 경로는 Zod 가
  //    `filingViolation` 을 필수로 강제하므로 그쪽 의미는 달라지지 않는다.
  filingViolation?: "none" | "under_report" | "non_report";
  /** 실제 신고일 — 무신고(기한 후 신고)의 국세기본법 §48②2호 감면 판정 */
  filingDate?: Date;
  /** 「결정할 것을 미리 알고 신고」 — 감면 배제 */
  lateFilingNotified?: boolean;
  isFraudulent?: boolean;
  isInternationalTransaction?: boolean;
  /** 당초 신고한 납부세액 — 「과소신고납부세액등」에서 차감 (국세기본법 §47조의3①) */
  originalFiledTax?: number;
  /** 기납부세액(예정신고 납부분) */
  priorPaidTax?: number;
  /** 이자상당가산액 — §47조의3① 괄호로 base 에서 제외 */
  interestSurcharge?: number;
  /** 부정행위로 인한 과소신고납부세액등 — §47조의3①1호 가목 base (미입력 = 전액 부정) */
  fraudulentPortion?: number;
  /** 미납·과소납부세액 — 납부지연가산세 base (§47조의4①1호) */
  unpaidTax?: number;
  /** 법정납부기한 */
  paymentDeadline?: Date;
  /** 실제 납부일 */
  actualPaymentDate?: Date;
  /** 신고불성실가산세 직접 입력(Q-12) — 값이 있으면 자동 금액 대신 쓴다(0도 값). 위반 선언이 있어야 적용 */
  manualFilingPenalty?: number;
  /** 납부지연가산세 직접 입력 — 미납세액·기한이 없어도 적용 */
  manualLatePaymentPenalty?: number;
};

/**
 * §97의2① 이월과세 — 국외 전용 echo (원화 총액·환율·통화·증여자 취득일).
 * 공용 `StockTransferResult.carryoverDetail`은 1주당 값을 담는데 국외는 단가가 외화라,
 * 국외 값은 `foreignDetail.carryover`로 따로 싣는다(어댑터가 매핑).
 */
export type ForeignCarryoverDetail = {
  /** 적용(A) 열 — 증여자 취득 당시 취득가액 (원화 환산) */
  donorAcquisitionPriceKrw?: number;
  /** 미적용(B) 열 — 수증일 기준 취득가액 (원화 환산) */
  giftDateAcquisitionPriceKrw?: number;
  /** 증여자 취득일 기준환율 (영 §178의5①) */
  donorExchangeRate?: number;
  /** 증여자 취득 통화 (표시용) */
  donorAcquisitionCurrencyCode?: string;
  donorAcquisitionDate?: Date;
};

// ============================================================
// 해외주식 Result (PR-4A)
// ============================================================

export type ForeignStockResult = StockLateFilingEcho & StockManualPenaltyEcho & {
  /**
   * 과세 분류
   * "foreign_stock": 납세의무 충족 정상 과세
   * "not_liable": §118의2 요건 미충족 (5년 미만 거주)
   */
  taxCategory: "foreign_stock" | "not_liable";
  isLiable: boolean;
  /** 비해당 사유 설명 (not_liable 시 */
  ineligibleReason?: string;

  // ── 양도가액 (원화 환산) §178의5 ──
  /** 양도가액 원화 */
  transferPriceKrw: number;
  /** 취득가액 원화 */
  acquisitionPriceKrw: number;
  /** 자본적지출 + 양도비 원화 (외국납부세액 필요경비 산입 선택 시 포함) */
  necessaryExpensesKrw: number;
  /** 양도차익 (음수 가능) */
  transferGain: number;

  /**
   * §103①2호 기본공제 250만원.
   * ⚠️ §118의7(별도 그룹)이 **아니다** — 국내주식(§94①3호 가·나목)과 **같은 그룹**에서 연 1회다.
   *    (§118의10④ 국외전출세 그룹과는 여전히 별도.)
   */
  basicDeduction: number;
  /**
   * 과세표준. LTHD 미적용 — 근거는 §118의8 단서가 아니라 **§95②**(LTHD는 토지·건물 전용)다.
   */
  taxBase: number;

  // ── §104①12호나목 20% 단일세율 ──
  // ⚠️ §118의5(§55① 누진)는 §118②의 준용 목록에 **없다**. 보유기간 구분도 없다.
  /** 적용 세율 (국외주식은 항상 0.2) */
  appliedRate: number;
  /** 누진공제액 (§104①12호에 누진공제 없음 — 항상 0) */
  progressiveDeduction: number;
  /** 산출세액 */
  incomeTax: number;
  /** 지방소득세 (10원 미만 절사) */
  localIncomeTax: number;

  // ── §118의6 외국납부세액공제 ──
  /**
   * 공제한도 = A × B / C (§118의6①1호). 단건은 B = C라 **산출세액 전액**과 같다.
   * 다종목 안분은 aggregate 레벨에서 계산한다(C를 단건에서는 알 수 없다).
   */
  foreignTaxCreditLimit?: number;
  /** 실제 공제액 */
  foreignTaxCreditApplied?: number;
  /** 외국납부세액 원화 환산액 */
  foreignTaxPaidKrw?: number;
  /** 필요경비 산입액 (expense 선택 시) */
  foreignTaxExpenseApplied?: number;

  // ── 가산세 (국세기본법 §47조의2·§47조의3·§47조의4) ──
  /** 신고불성실가산세 — 신고축 미선언이면 0 */
  underReportPenalty?: number;
  /** 납부지연가산세 — 미납세액·법정납부기한이 둘 다 있어야 계산된다 */
  latePaymentPenalty?: number;
  /** 가산세 기준금액 「과소신고납부세액등」 — 결과 화면 산식 표시용 echo */
  penaltyBase?: number;

  // ── 최종 ──
  /** 최종 납부세액 = 산출세액 − 외국납부세액공제 + 가산세 */
  finalTax: number;
  finalLocalTax: number;
  /** 총 납부액 = finalTax + finalLocalTax */
  totalTax: number;

  // ── 산식 echo (결과 카드 표시용) ──
  /** 입력 echo — 분할 수령은 없을 수 있다 */
  transferExchangeRate?: number;
  acquisitionExchangeRate: number;
  /**
   * 필요경비에 **실제로 적용된** 환율 echo (영 §178의5①).
   *
   * 그 항목을 **실제로 환산한 환율**이다. 결과 화면이 「무슨 환율로 환산됐는가」를 그대로 보여줄 수 있어야 한다
   * (양도가액·취득가액·외국납부세액은 이미 그렇게 하고 있고 필요경비만 빠져 있었다).
   * 금액 0이면 환산하지 않았으므로 `undefined`다(남아 있는 칸 값을 싣지 않는다).
   * 종전(Q-2 전)에는 지출일 환율을 비우면 양도일 환율이 실렸다 — 그때 저장된 이력에는 그 값이 남아 있다.
   */
  capitalExpenditureExchangeRateApplied?: number;
  transferCostExchangeRateApplied?: number;
  foreignTaxExchangeRate?: number;
  shareCount: number;
  /**
   * 환산 전 외화 금액 echo — 결과 화면 「외화 × 환율 = 원화」 검산 표시용 (산식 무영향).
   * 양도가액은 단일 수령(single)일 때만 싣는다 — 분할 수령은 `transferReceiptDetail`이 회차별로 보여 준다.
   * 이월과세 적용(A)이면 취득가액 외화는 증여자 취득단가 × 주식 수다.
   * optional — 이 필드가 생기기 전에 저장된 이력에는 없다.
   */
  transferPriceForeign?: number;
  acquisitionPriceForeign?: number;
  transferCurrencyCode?: string;
  acquisitionCurrencyCode?: string;

  // ── FS-09 분할 수령 detail ──
  /**
   * 분할 수령 모드(installments) 시 판정·환산 내역.
   * single 모드에서는 undefined.
   */
  transferReceiptDetail?: InstallmentReceiptDetail;

  // ── §97의2① 이월과세 echo — 선언한 종목에서만 채워진다 ──
  /** `"applied"` = ① 적용 / `"excluded"` = ②3호 등으로 배제 */
  carryoverOutcome?: "applied" | "excluded";
  /** ②3호가 견준 두 세액 — 이 종목만 토글한 **전체 결정세액**(단건은 산출세액 − 외국납부세액공제) */
  carryoverComparison?: { appliedTotalTax: number; excludedTotalTax: number };
  /** 위 두 세액을 만든 필요경비·세율 */
  carryoverComparisonFigures?: CarryoverComparisonFigures;
  /** 신고 전체의 비교 단위 수 (결정 Q-9) */
  carryoverFilingUnitCount?: number;
  /** 적용(A) 열 — 증여자 취득 당시 취득가액 (원화 환산) */
  carryoverDonorAcquisitionPriceKrw?: number;
  /** 미적용(B) 열 — 수증일 기준 취득가액 (원화 환산) */
  carryoverGiftDateAcquisitionPriceKrw?: number;
  /** ①2호 — 실제 산입된 증여자 자본적지출 (A 채택 시에만 > 0) */
  carryoverDonorCapexKrw?: number;
  /** ①3호 — 실제 산입된 증여세 상당액 (안분·한도 반영 후. A 채택 시에만 > 0) */
  carryoverGiftTaxIncluded?: number;
  /** 증여자 취득일 환율 echo (영 §178의5①) */
  carryoverDonorExchangeRate?: number;
  /** 증여자 취득 통화 echo (표시용) */
  carryoverDonorAcquisitionCurrencyCode?: string;
  /** 증여자 취득일 echo */
  carryoverDonorAcquisitionDate?: Date;

  // ── 디버그·경고 ──
  warnings: string[];
  appliedRules: string[];

  /** 2027년 개정 고지(세액 불변) — 해당 항목이 없으면 키를 만들지 않는다 */
  lawChangeNotices?: import("../../data/amendment-2027-notice").Amendment2027Notice[];
};
