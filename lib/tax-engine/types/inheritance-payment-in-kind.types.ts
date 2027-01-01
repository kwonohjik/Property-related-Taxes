/**
 * 상속세 물납(§73) 타입 — 상증법 §73 / 상증령 §73·§74
 * 설계: docs/02-design/features/inheritance-payment-in-kind.engine.design.md §3
 *
 * 결정세액 미영향 납부방법 투영. inheritance-gift.types.ts에서 re-export(800줄 정책).
 * 분모(조심2016서3563·2024중4490): estateBase = grossEstateValue − exemptAmount + 상속인·수유자 사전증여(`gifts.total`).
 */

/** 물납 충당재산 가액 — estate 자동도출 + 관리처분 보정 후. 엔진은 계산만. */
export interface PaymentInKindAssets {
  /** §74①1호 국내소재 부동산 (상속인 거주주택 heirResidenceValue 포함 — 요건1 분자) */
  realEstateValue: number;
  /**
   * §74①2호 충당가능 유가증권 = 내국법인 채권·증권 + 처분제한 상장.
   * **국채·공채는 `governmentBondValue`로 분리**(§74②1호가 별도 1순위) — 여기서 제외.
   * 요건1/한도1 분자에는 둘을 합산해 사용(§74①2호 본문은 국채·공채도 포함).
   */
  eligibleSecuritiesValue: number;
  /**
   * §74①2호 본문 국채·공채 — §74②**1호** 충당 1순위.
   * `EstateItem.isGovernmentBond` flag로 자동도출. §73⑤ 금융재산 열거(예금·어음 등)에
   * 채권이 없으므로 `grossFinancialValue`와 이중계상되지 않는다(KoreanLaw MST 283637 검증).
   */
  governmentBondValue: number;
  /**
   * §74①2호나목 비상장주식 (§73④ 캡·§74②5호 최후순위).
   * 요건1/한도1 분자(충당가능 유가증권)에는 §74①2호나목 단서에 따라 부동산+충당유가증권으로
   * 납부세액 충당이 부족할 때만 조건부 산입 (엔진 computeEligibleRealSec에서 판정).
   */
  unlistedStockValue: number;
  /** §73①2호 차감 — 처분제한 없는 거래소 상장 유가증권 (§74①2호가목 **본문** 충당 제외) */
  tradableListedValue: number;
  /**
   * §74①2호가목 **단서** — 최초 상장 + 자본시장법 처분제한 유가증권.
   *
   * 상장이지만 단서로 **충당 대상에 되살아난 것**이라 `tradableListedValue`와 정반대로 움직인다:
   *   · 요건1/한도1 분자에 **산입**
   *   · §73①2호 한도2에서 **차감하지 않는다**(「법령에 따라 처분이 제한된 것은 제외한다」)
   *   · 충당순서 **§74②2호(2순위)**
   */
  restrictedListedValue: number;
  /** §73⑤ 금융재산 (금전·예금·특정금전신탁·보험금·어음 등) — 요건3 기준, 금융회사 채무 차감 前 gross */
  grossFinancialValue: number;
  /**
   * §10①1호 입증 금융회사등에 대한 채무 — 한도2(§73①2호)에서 금융재산 차감분.
   * §22 순금융재산공제의 금융채무(DerivedCollateralDebt.financialDebtAmount)와 동일 근거.
   */
  financialInstitutionDebt: number;
  /**
   * 상속개시일 현재 상속인 거주 주택·부수토지 평가액 **총액** — 충당순서(§74②3호 제외·6호)용.
   * §73④ 캡은 아래 `heirResidenceNetOfSecured`(담보채무 차감)를 쓴다.
   */
  heirResidenceValue: number;
  /**
   * U-48 — §73④ 전용 순액: 비상장주식 가액에서 그 자산에 연결된 §14 자동공제 채무(collateralDebtDetail.amount
   * = 저당 채무 + 임대보증금, 공제를 켠 항목만)를 자산별로 max(0, 평가액 − 채무) 해 합한 값.
   * 「비상장주식등과 … 주택 및 그 부수토지의 가액(해당 자산에 담보된 채무액을 차감한 가액을 말한다)」.
   */
  unlistedStockNetOfSecured: number;
  /** U-48 — §73④ 전용 순액: 상속인 거주 주택·부수토지 (자산별 max(0, 평가액 − 연결 §14 자동공제 채무)) */
  heirResidenceNetOfSecured: number;
  /** U-48 — §73④ 순액에서 뺀 채무에 임대보증금이 들어 있음(결과 「확인 필요」 안내). 없으면 생략 */
  section73_4LeaseDepositDeducted?: true;
  /** §73③·§71 관리처분 부적당으로 청구액에서 제외할 부동산·유가증권 가액 (보정 입력) */
  ineligibleManagementValue: number;
  /** 상속 뒤에 부적당해진 재산(§73③) — 절반 판정에는 넣고 한도에서만 뺀다. 위 값은 처음부터 부적당한 재산(§71) */
  laterIneligibleValue: number;
}

export interface PaymentInKindInput {
  /** 상속세 납부세액 = 산출세액 − 세액공제 − §74 징수유예 (inheritancePayableBaseTax(result)) — 조심2016서3563 · 상증법 §70①1호 */
  finalTax: number;
  /** 본래+간주 상속재산 평가액 (result.grossEstateValue, 비과세 차감 前) */
  grossEstateValue: number;
  /** 비과세재산 (result.exemptAmount) — 분모 차감 */
  exemptAmount: number;
  /** 상속인 사전증여 §13 (result.priorGiftToHeirTotal echo) — `gifts.total`이 없는 옛 이력에서만 분모에 쓴다 */
  priorGiftToHeirTotal: number;
  /** 상속세 과세가액 (result.taxableEstateValue) — §73④ 비상장 캡 기준 (채무 차감 後) */
  taxableEstateValue: number;
  assets: PaymentInKindAssets;
  /** 사용자 희망 물납액 (미입력 시 허용한도로 안내) */
  requestedAmount?: number;
  /** 상속인·수유자 사전증여 종류별 금액 (result.paymentInKindGifts) — 옛 이력은 undefined */
  gifts?: PaymentInKindGiftTotals;
  /** 받은 사람과 관계없이 §13에 가산한 사전증여 전부 (result.paymentInKindGiftsAllDonees) — 2016.1.1.~2017.12.31. 신청분. 상속인·수유자분과 같으면 undefined */
  giftsAllDonees?: PaymentInKindGiftTotals;
  /** 추정상속재산 §15 (result.presumedInheritanceDetail.total) — 상속재산가액에 넣지 않았다고 알리는 데만 쓴다(재재산46014-66) */
  presumedTotal?: number;
  /** 물납 신청일 "YYYY-MM-DD" — 요건·한도의 적용 시기(`payment-in-kind-rules.ts`). 없으면 현행 */
  applicationDate?: string;
  /** 상속개시일 "YYYY-MM-DD" — 비상장주식 물납 제한(2008.1.1. 이후 개시분). 없으면 현행 */
  deathDate?: string;
}

/**
 * 상속인·수유자가 받아 과세가액에 가산한 사전증여(§13)를 물납 한도에서 쓰는 종류로 나눈 금액(증여 당시 가액).
 * 엔진이 결과에 echo한다 — 화면·별지9호·⑧이 같은 값을 쓴다.
 */
export interface PaymentInKindGiftTotals {
  /** 종류와 관계없는 합계 — 해당 상속재산가액(분모)에 넣는다. 2026-12-25 전 이력에는 없다 */
  total?: number;
  /** 비상장주식 — 부족할 때 물납 재산. §73④ 과세가액에서 뺀다(사전-2019-법령해석재산-0284) */
  unlistedStock: number;
  /** 국내 부동산(토지·주택·건물 — 취득할 수 있는 권리 제외) — 물납할 수 있는 상속재산(기획재정부 재산세제과-772 · 상증령 §75②) */
  realEstate: number;
  /** 재산종류를 넣지 않은 것 — 어느 쪽인지 알 수 없어 반영하지 않고 알린다 */
  unknownType: number;
  /** 합계 가운데 유증받은 영리법인이 받은 것 — 「확인 필요」 고지용. 없으면 생략 */
  forProfitCorporate?: number;
}

/** §73④ 비상장주식 한도를 허용한도에 반영한 값 — 비상장주식이 있고 2018.4.1. 이후 신청일 때만 */
export interface UnlistedStockLimit {
  /** 비상장주식이 아닌 충당 재산(국채·부동산·그 밖의 유가증권 — 거주주택·사전증여 부동산 포함) 가액 */
  otherValue: number;
  /** §73④ 비상장주식으로 물납할 수 있는 납부세액 */
  unlistedCap: number;
  /** otherValue + unlistedCap */
  total: number;
  /** unlistedCap 산식의 항 — 납부세액 − (과세가액 − 비상장주식 − 사전증여 비상장주식 − 거주주택) − 제외액. 화면이 이 값으로 산식을 적는다 */
  capParts: {
    finalTax: number;
    taxableEstateValue: number;
    unlistedStock: number;
    giftUnlistedStock: number;
    heirResidence: number;
    excludedUnlisted: number;
  };
  /** total이 허용한도를 정했는지 */
  binding: boolean;
}

export interface PaymentInKindRequirement {
  /** 요건1의 부동산·유가증권 합 — 처음부터 부적당한 재산(§71)은 빼고 상속 뒤 부적당(§73③)은 빼기 前 */
  realEstateSecuritiesValue: number;
  /** estateBase × 1/2 */
  halfThreshold: number;
  /** 요건1 — §73①1호 */
  meetsOverHalf: boolean;
  /** 20,000,000 (2014.1.1. 전 신청분은 10,000,000) */
  taxThreshold: number;
  /** 요건2 — §73①2호. 납부세액 > taxThreshold */
  meetsMinTax: boolean;
  /** 금융재산 gross (§73⑤, 요건3 기준 — 금융회사 채무 차감 前) */
  financialValue: number;
  /** 요건3이 있는 시기인가(2016.1.1. 이후 신청분) */
  financialApplies: boolean;
  /** 요건3 — §73①3호. 요건이 없는 시기면 true */
  meetsTaxOverFinancial: boolean;
}

export interface FillOrderStep {
  /** 1..6 (§74②) */
  order: number;
  label: string;
  /** 해당 단계 가용 충당재산 가액 */
  availableValue: number;
  note?: string;
}

export interface PaymentInKindResult {
  /** 3요건 모두 충족 */
  eligible: boolean;
  requirement: PaymentInKindRequirement;
  /** 해당 상속재산가액(분모) = gross − 비과세 + 사전증여(giftTotal) — echo, §1.3 */
  estateBase: number;
  /** 분모에 넣은 사전증여 합계 */
  giftTotal: number;
  /** 1호: floor(finalTax × 충당가능부동산유가증권 / estateBase) */
  limit1: number;
  /** 2호: max(0, finalTax − 순금융 − 처분제한제외상장). 2018.4.1. 전 신청분은 이 한도가 없어 null */
  limit2: number | null;
  /** min(limit1, limit2, unlistedLimit.total, 물납할 수 있는 재산 가액) ≥ 0 */
  allowedLimit: number;
  /** 물납할 수 있는 재산의 가액이 다른 한도보다 작아 허용한도를 정했으면 true */
  cappedByPropertyValue: boolean;
  /** 한도②가 없는 시기에 한도①이 납부세액을 넘어(비과세·출연 재산은 분모에서만 빠진다) 납부세액으로 낮췄으면 true */
  cappedByTax: boolean;
  /** 비상장주식이 물납 재산에 들었는가 — 아니면 비상장주식으로는 물납할 수 없다(§74①2호나목). 비상장주식이 없으면 뜻이 없다 */
  unlistedIncluded: boolean;
  /** §73④ 비상장 별도 캡 (기준=taxableEstateValue, 사전증여 비상장주식도 뺀다) */
  unlistedStockCap: number;
  /** §73④를 허용한도에 반영한 값 — 비상장주식이 없거나 물납 재산에 들지 않거나 2018.4.1. 전 신청이면 undefined */
  unlistedLimit?: UnlistedStockLimit;
  /** §74② 충당순서 6단계 */
  fillOrder: FillOrderStep[];
  requestedAmount?: number;
  /** min(requestedAmount, allowedLimit) — 별지9호 ㊸ 표시값 */
  acceptedRequest?: number;
  /** 허용한도를 정한 가정 — 요건을 갖췄을 때만. 별지9호 ㊸ 주석이 이어서 싣는다(카드에는 warnings로 나온다) */
  limitNotices: string[];
  /** 카드 고지 전부(limitNotices 포함) */
  warnings: string[];
}

// ── 유가증권 수납가액 (상증령 §75①3호) ─────────────────────────────────
/**
 * 하락 재평가 규정의 시기 구분 — 물납 **신청일** 기준.
 *   · pre2003: 2002.12.31. 이전 신청 — 3호 없음(영 제17828호 부칙 §8: 2003.1.1. 이후 최초 신청분부터)
 *   · rate50 : 2003.1.1.~2020.2.10. 신청 — 100분의 50 이상 하락 + 「주요 재산 처분 등 상속인의 부실 경영」
 *   · rate30 : 2020.2.11. 이후 신청 — 100분의 30 이상 하락 + 「정당한 사유 없이」 합병·분할 등 가~라목
 *             (영 제30391호 부칙 §13: 시행일 이후 물납을 신청하는 분부터)
 */
export type PaymentInKindAcceptanceEra = "pre2003" | "rate50" | "rate30";

/**
 * 상속개시 후 수납 전 증자·감자 1건 (상증령 §75①1호 · 상증칙 §20의2①)
 *   free_issue 무상증자 · paid_issue 유상증자 · free_reduction 무상감자 · paid_reduction 유상감자
 */
export type CapitalChangeKind = "free_issue" | "paid_issue" | "free_reduction" | "paid_reduction";

export interface CapitalChangeEvent {
  kind: CapitalChangeKind;
  /** 구주식 1주당 신주배정수(증자) 또는 구주식 1주당 감자주식수(감자) — 소수 6자리까지 */
  ratio: number;
  /** 신주 1주당 주금납입액(유상증자) 또는 1주당 지급금액(유상감자). 무상은 0 */
  perShareAmount: number;
  /** 공모증자(자본시장법 §119)·특별법 증자의 신주 발행 — 상증칙 §20의2② → 산식을 적용하지 않는다 */
  excluded: boolean;
}

export interface CapitalChangeStep extends CapitalChangeEvent {
  /** 이 건 직전 1주당 가액(첫 건은 평가기준일 가액 ÷ 상속 주식 수의 원 미만 버림 — 계산은 버림 전 값) */
  unitBefore: number;
  /** 이 건 반영 후 1주당 수납가액(원 미만 버림) — 제외 건은 unitBefore 그대로 */
  unitAfter: number;
}

export interface SecuritiesAcceptanceInput {
  /** 물납 신청일 (YYYY-MM-DD) — 시기 구분 기준 */
  applicationDate: string;
  /** 물납신청세액 */
  requestedTax: number;
  /** 이 종목으로 낼 수 있는 상한 — 비상장주식이면 §73④ 한도. 미달 판정(3호 후단)은 물납신청세액 전체로 한다 */
  payableByStock?: number;
  /** 물납 신청 종목(동일 종목) 상속 주식 수 */
  shares: number;
  /** 평가기준일 현재 그 종목 전체의 상속재산 가액 (엔진 평가액) */
  baseTotalValue: number;
  /** 물납허가통지서 발송일 전일 현재 1주당 평가액 (§75①2호 각 목) */
  noticeUnitValue: number;
  /** 하락이 3호의 사유(현행: 정당한 사유 없는 가~라목 / 2020.2.10. 이전: 부실 경영)로 생겼는지 — 사용자 판단 */
  declineReasonApplies: boolean;
  /** 물납신청한 유가증권 외 상속받은 다른 재산의 가액 (3호 후단 합산용) */
  otherEstateValue: number;
  /** 상속개시일부터 수납 전까지 증자·감자 (§75①1호) — 일어난 순서대로. 없으면 빈 배열·생략 */
  capitalChanges?: CapitalChangeEvent[];
  /** 증자·감자 후 물납 신청 시점 그 종목 보유 주식 수 — capitalChanges가 있으면 필수 */
  currentShares?: number;
}

export interface SecuritiesAcceptanceResult {
  era: PaymentInKindAcceptanceEra;
  /** 하락 기준 비율(%) — pre2003은 null */
  thresholdPercent: 50 | 30 | null;
  /** 발송일 전일 전체평가액 = 1주당 평가액 × 주식 수 */
  noticeTotalValue: number;
  /** 하락액 = 평가기준일 가액 − 발송일 전일 전체평가액 (0 이상) */
  declineAmount: number;
  /** 하락액이 기준 비율 이상인지 */
  meetsDeclineRate: boolean;
  /** 3호 적용(발송일 전일 가액으로 수납) 여부 */
  revalued: boolean;
  /** 3호 후단 — 미달 세액 가산액 (적용 안 되면 0) */
  shortfallAddition: number;
  /** 수납가액(그 종목 전체) */
  acceptanceTotalValue: number;
  /** 물납할 주식 수 — 1주 미만 버림, 보유 주식 수 상한 */
  sharesToPay: number;
  /** 물납할 주식의 수납가액 */
  paidValue: number;
  /** 물납신청세액 − 물납할 주식의 수납가액 (0 이상) */
  remainingTax: number;
  /** §75①1호 증자·감자 환산 — capitalChanges가 있을 때만 */
  capitalChange?: {
    steps: CapitalChangeStep[];
    /** 최종 1주당 수납가액(1호) — 적용된 건이 없으면 평가기준일 가액 ÷ 상속 주식 수(원 미만 버림, 표시용) */
    acceptanceUnitValue: number;
    /** 물납 신청 시점 보유 주식 수 — 하락 판정·물납할 주식 수의 주식 수 */
    currentShares: number;
    /** 1호 환산 가액(종목 전체) = 1주당 수납가액 × 보유 주식 수 — 3호 하락 판정의 기준 가액 */
    adjustedTotalValue: number;
  };
  warnings: string[];
}
