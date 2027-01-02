/**
 * 재산평가·자산 입력 타입 — inheritance-gift.types.ts에서 분리 (800줄 정책, 2026-06-19).
 *
 * EstateItem(재산평가 입력)·PropertyValuationResult·UnlistedStockData + 추정상속재산 §15·채무 §14.
 * 의존: common(CalculationStep)·heir(HeirAllocation) + 기존 sibling 평가 타입.
 */

import type { CalculationStep } from "./inheritance-gift-common.types";
import type { HeirAllocation } from "./inheritance-gift-heir.types";
import type { GiftDisasterLossInput } from "./inheritance-gift-deduction.types";
import type {
  ListedStockClass,
  ListedCompanySize,
  ListedPremiumExclusionReason,
  ListedStockMonthGroups,
  ListedStockBesshiData,
} from "./listed-stock-valuation.types";
import type { UnlistedStockValuationInput } from "./unlisted-stock-valuation.types";
import type { Section53_8_2Input } from "./stock-premium-exclusion.types";
import type { ListedStockTradingRestrictionKind } from "./stock-premium-exclusion.types";
import type { FamilyBusinessCategory } from "./inheritance-family-business.types";
import type { CorporateNonBusinessAssets } from "./inheritance-corporate-non-business.types";
import type { EstateLocationFields } from "./inheritance-asset-location.types";
import type { EstateItemSavingsFields } from "./inheritance-gift-deposit.types";
import type { EstateItemCryptoFields } from "./inheritance-gift-crypto.types";
import type { EstateItemFundFields } from "./inheritance-gift-fund.types";
import type { RateFraction } from "../data/gift-deemed-rates";
// §155⑳ 거주주택 특례 입력은 양도세 계산기 자산과 같은 모양이다(E-1 잔여 C) — 타입만 가져온다.
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

// ============================================================
// 재산평가 (property-valuation.ts)
// ============================================================

/** 평가 방법 우선순위 (상증법 §60 원칙) */
export type ValuationMethod =
  | "market_value"           // 시가 (매매·감정·수용·경매)
  | "similar_sales"          // 유사매매사례가액 (시행령 §49①5호)
  | "standard_price"         // 보충적 평가 — 개별공시지가·기준시가
  | "appraisal"              // 감정평가액
  | "acquisition_cost"       // 취득가액 (예외적 보충)
  | "book_value"             // 장부가액 (비상장주식 보충)
  | "deposit_statutory"      // 예금·저금·적금 §63④ 법정평가 (원금+미수이자−원천징수세액)
  | "crypto_statutory"       // 가상자산 §60②1호 법정평가 (전·후 각 1개월 일평균가액의 평균액)
  | "collective_investment_statutory"; // 집합투자증권 상증령 §58③ (기준가격 × 좌수)

/** 평가 대상 자산 종류 */
export type AssetCategory =
  | "real_estate_land"       // 토지
  | "real_estate_building"   // 건물
  | "real_estate_apartment"  // 아파트 (시세 조회 가능)
  | "listed_stock"           // 상장주식
  | "unlisted_stock"         // 비상장주식
  | "cash"                   // 현금 (지폐·동전 — §22 금융재산공제 대상 아님)
  | "financial"              // 예금·펀드·채권 (§22 금융재산공제 대상)
  | "deposit"                // 전세보증금 반환채권 (임차인인 경우 — 상속세 전용)
  | "superficies"            // 지상권 (상증법 §61③) — 권리 평가
  | "intangible_ip"          // 무체재산권 (특허·실용신안·상표·디자인·저작권, 상증법 §64) — 권리 평가
  | "receivable"             // 금전채권 (대여금·외상매출금·받을어음·정리채권 §58②)
  | "convertible_bond"       // 전환사채등 (상증법 §63①2호·상증령 §58의2) — CB·BW·신주인수권증권·증서
  | "trust_benefit"          // 신탁의 이익을 받을 권리 (상증법 §65①·상증령 §61) — 권리 평가
  | "periodic_payment"       // 정기금을 받을 권리 (상증법 §65①·상증령 §62) — 유기·무기·종신
  | "crypto_asset"           // 가상화폐(가상자산) (상증법 §65②·상증령 §60②) — 전·후 각 1개월 일평균가액 평균
  | "other";                 // 기타재산

/** 신탁수익권 수익자 구성 (상증령 §61① 1호/2호가목/2호나목) */
export type TrustBeneficiaryType =
  | "same"           // 1호 원본·수익 동일수익자 → 신탁재산 가액 그 자체
  | "diff_principal" // 2호가목 원본권(수익자 다름) → 신탁재산 − 수익권 현가합
  | "diff_income";   // 2호나목 수익권(수익자 다름) → 수익 현가합

/** 신탁재산 구성 항목 (결정 B 경량 — 종류 라벨 + 평가액 직접) */
export interface TrustAssetComponent {
  kind: AssetCategory | "simple";
  label?: string;
  value: number;
}

/** 정기금·신탁 수익시기 종류 (상증령 §62 1·2·3호 / §61② 준용) */
export type AnnuityKindType = "finite" | "perpetual" | "lifetime";

/** 지상권 건물·공작물 종류 (민법 §280·§281 최단존속기간 결정) */
export type SuperficiesStructureType =
  | "solid_building"   // ㉠ 석조·석회조·연와조 등 견고건물·수목 → 최단 30년
  | "other_building"   // ㉡ 그 외 건물 → 최단 15년
  | "non_building"     // ㉢ 건물 이외 공작물 → 최단 5년
  | "unspecified";     // 공작물 종류·구조 미정 (§281②) → 15년 간주

/** 무체재산권 종류 (상증령 §59⑤ — 존속기간·기산점 분기, 현행법) */
export type IntangibleIpType =
  | "patent"         // 특허권 — 출원일+20년 (특허법 §88①)
  | "utility_model"  // 실용신안권 — 출원일+10년 (실용신안법 §22①)
  | "trademark"      // 상표권 — 설정등록일+10년 (상표법 §42①)
  | "design"         // 디자인권 — 출원일+20년 (디자인보호법 §91①, 구법 15년 SCOPE_OUT)
  | "copyright";     // 저작권 — 사망일+70년 (저작권법 §39①, 구 50년 경과조치 SCOPE_OUT)

/** 무체재산권 각 연도 수입금액 산정 방식 (상증령 §59⑤·상증규 §19) */
export type IntangibleIncomeMode =
  | "fixed"       // 미래 각 연도 수입금액 확정 — 매년 같은 금액 (§59⑤ 전단·규 §19②)
  | "fixed_yearly" // 미래 각 연도 수입금액 확정 — 연도마다 다른 금액 (§59⑤ 전단·규 §19②, 집행기준 64-59-4)
  | "avg3y"       // 미확정 → 직전 3년 평균 (§59⑤ 후단·규 §19④ 전단)
  | "appraisal";  // 수입 없음/저작권 하락 명백 → 감정가액 (규 §19④ 후단)

/** 채권 종류 (상증령 §58② 대부금·외상매출금·받을어음 등) */
export type ReceivableKind =
  | "loan"    // 대여금·대부금
  | "trade"   // 외상매출금
  | "note"    // 받을어음
  | "reorg"   // 정리채권 (회사정리·화의 등 변경)
  | "other";  // 기타 금전채권

/** 전환사채등 증권 종류 (상증령 §58의2② 가~라목) */
export type CbSecurityType =
  | "convertible_bond"     // 가. 전환사채
  | "bond_with_warrant"    // 나. 신주인수권부사채
  | "warrant_certificate"  // 다. 신주인수권증권
  | "preemptive_right";    // 라. 신주인수권증서

/** 채권 연도별 회수 스케줄 1행 (discounted 현가할인용) */
export interface ReceivableInstallment {
  /** 회수일 — 평가기준일과 차분해 연수(n) 산정 (⚠️ 중첩 Date: Route map 변환) */
  recoverDate: Date | string;
  /** 그 해 회수금액 = 원본분 + 이자상당액 (사용자 직접 입력, 자동 안분 fallback 금지) */
  amount: number;
}

/** 재산 평가 입력 (단일 자산). 위치 필드 5종(좌표·주소·시·군·구 코드)은 EstateLocationFields mixin. 예금 §63④ 필드는 EstateItemSavingsFields mixin. */
export interface EstateItem extends EstateLocationFields, EstateItemSavingsFields, EstateItemCryptoFields, EstateItemFundFields {
  id: string;
  category: AssetCategory;
  name: string;
  /** 시가 (직접 입력 or 조회) — null이면 보충적 평가 */
  marketValue?: number;
  /** 개별공시지가 (토지) or 기준시가 (건물·아파트) */
  standardPrice?: number;
  /**
   * 부수토지 개별공시지가 총액(원) — 상업용 건물(real_estate_building) 보충평가에서
   * §61①3호 일괄고시 대상이 아닌 일반 상업용 건물의 경로 B(건물 기준시가 §61①2호 +
   * 부수토지 개별공시지가 §61①1호) 합산용. method==="standard_price"일 때만 standardPrice(건물분)에
   * 가산. 시가·감정·매매사례 평가 시 무시(통합액에 포함). UI: 부수토지용 StandardPriceInput(land)
   * onTotalPriceChange로 단가×면적 총액 저장(면적 별도 필드 불요).
   */
  appurtenantLandStandardPrice?: number;
  /** 감정평가액 */
  appraisedValue?: number;
  /** 유사매매사례가액 (상증법 시행령 §49①·④ — "시가로 본다"). market·appraised 존재 시 §49② 단서로 배제(if-chain 자연 후순위). */
  similarSalesValue?: number;
  /**
   * 유사매매사례가액 출처 메타 — §9 D8 (1필드만, similarSalesCandidates 금지).
   * "manual": 사용자 수동 입력 (기존 동작)
   * "rtms_auto": RTMS 자동조회 후 사용자가 선택하여 채움
   * 엔진(resolveValuationMethod)은 이 필드를 소비하지 않음 — UI 표시·출처 추적 전용.
   */
  similarSalesSource?: "manual" | "rtms_auto";
  /** 상장주식: 전후 2개월 일평균 종가 */
  listedStockAvgPrice?: number;
  listedStockShares?: number;
  /** 상장주식 종목코드 (F-01 키움 자동조회 트리거 — 선택) */
  listedStockCode?: string;
  /**
   * §63②3호 (PR-L3): 상장된 법인의 증자로 취득한 새 주식으로서 평가기준일 현재 미상장.
   * true 시 평가 = (상장 가목 평가액: listedStockAvgPrice) − 배당차액. 이때 listedStockShares는
   * "증자 신주(미상장) 보유 수"로 의미 전환.
   */
  isCapitalIncreaseUnlistedShare?: boolean;
  /**
   * §63②3호 미상장 신주 모드 — UI 선택 상태 단일 진실 필드 (H-2 데드락 수정).
   *
   * 라디오 value·패널 가시성 게이트·엔진 플래그(`isCapitalIncreaseUnlistedShare`)의
   * 단일 출처. 날짜 존재 여부에서 파생하지 않음(데드락 원인 제거).
   *
   * - "none": 해당없음 (기본, 일반 상장주식)
   * - "capital_increase": 증자 신주(미상장) — capitalIncreaseDate 별도 입력
   * - "merger": 합병 신주(미상장) — mergerDate 별도 입력
   * - undefined: 레거시 호환 — 로드 시 capitalIncreaseDate/mergerDate 존재로 1회 유도
   *
   * onChange: 'none' 선택 시 관련 플래그·날짜 초기화.
   *           'capital_increase'/'merger' 선택 시 isCapitalIncreaseUnlistedShare=true + 반대측 날짜 초기화.
   * 엔진은 isCapitalIncreaseUnlistedShare 플래그만 소비 — 본 필드는 UI 메타.
   */
  unlistedShareMode?: "none" | "capital_increase" | "merger";
  /** §18② 단서: 정관상 신주의 배당기산일을 기존 상장주식과 동일하게 정함 → 배당차액 0 */
  dividendBaseDateSameAsListed?: boolean;

  // ============================================================
  // 상장주식 평가조서(갑·을) 재현용 필드 (PR-LS-01 ~ LS-10)
  // 계획: docs/00-pm/listed-stock-besshi-form-replica.plan.md
  // 디자인: docs/02-design/features/listed-stock-besshi-form-replica.engine.design.md
  // ============================================================
  /** 갑지 ① 법인명 */
  companyName?: string;
  /** 갑지 ② 대표자 */
  representative?: string;
  /** 갑지 ③ 법인 소재지 */
  companyAddress?: string;
  /** 갑지 ⑤ 평가대상 주식 종류 (보통주/우선주) */
  stockClass?: ListedStockClass;
  /** 갑지 ⑥ 상장일자 */
  listingDate?: Date | string;
  /** 갑지 ⑦ 증자일자 — §63②3호·시행령 §52의2② 평가구간 단축 트리거 */
  capitalIncreaseDate?: Date | string;
  /** 갑지 ⑧ 합병일자 — §63②3호·시행령 §52의2② */
  mergerDate?: Date | string;

  /** §63③ 최대주주 등 할증평가 적용 토글 */
  isMaxShareholder?: boolean;
  /** 기업 규모 — §53⑧9호 할증 배제: 중소 / 중견은 평가기준일 2023.1.1. 이후만(상증법 법률 제19195호 부칙 §2, U-04) */
  companySize?: ListedCompanySize;
  /**
   * 최대주주등이 발행주식총수등의 100분의 50을 초과 보유하는가 — 평가기준일 2000.1.1.~2019.12.31.에만 가산율이 갈린다
   * (100분의 20 ↔ 30, 2003~2004 중소기업 10 ↔ 15). 3-state(미선택=undefined, 기본값 없음).
   * 필수 여부는 `isOver50InputRequired`(max-shareholder-premium-era.ts) 단일 술어.
   */
  isMaxShareholderOver50?: boolean;
  /** §53⑧ 1~9호 + 중소·중견 배제 사유 */
  premiumExclusionReason?: ListedPremiumExclusionReason;
  /** §53⑧2호 전부매각 보조입력 — premiumExclusionReason==="all_sold_within_6m" 시에만 (optional 3-state) */
  section53_8_2?: Section53_8_2Input;

  /** 갑지 ⑪ 직전기 배당률 (decimal 0~1, store 단위) */
  priorDividendRate?: number;
  /** 1주당 액면가 — §63②3호 분기 시 명시 입력 필수 (자동 fallback 금지) */
  faceValuePerShare?: number;
  /** 갑지 ⑬ 배당기산일 (주금납입 다음날) */
  dividendBaseDate?: Date | string;
  /**
   * 시행규칙 §18② 배당차액 일수의 기산점 — 신주발행일이 속하는 사업연도개시일.
   * 배당차액 = 액면 × ⑪ × (이 날부터 배당기산일 전일까지 일수 ÷ 365). 사업연도는 법인마다 달라 도출하지 않고 입력받는다.
   */
  dividendFiscalYearStartDate?: Date | string;

  /**
   * 을지 일자별 종가 4그룹 캐시 — 자동조회 채널-fill 전용.
   * UI 입력 폼은 보유하지 않음. lib/calc/listed-stock-besshi.ts 어댑터가 채움.
   * [[mirror-pattern]] 예외: 사용자 입력 mirror가 아닌 외부 시세 응답의 1회 캐시.
   */
  listedStockDailyGroupsInput?: ListedStockMonthGroups;

  // ============================================================
  // 평가기준일 anchor shift (상증령 §52의2 — 이미지 13)
  // 자동조회 응답 channel-fill 전용. 갑지 ④·평가구간 표시.
  // ============================================================
  /** anchor 보정 결과 ISO YYYY-MM-DD (사용자 입력 valuationDate이 거래일이면 동일) */
  resolvedValuationAnchor?: string;
  /** anchor가 사용자 입력과 다른지 여부 */
  valuationAnchorShifted?: boolean;
  /** shift 사유 라벨 ("토요일" / "일요일" / "휴장일" 등 — 2027-01-02 전 저장분에는 "납회기간") */
  valuationAnchorShiftReason?: string;
  /** 평가구간 시작 (anchor − 2개월 + 1일) */
  valuationPeriodStart?: string;
  /** 평가구간 종료 (anchor + 2개월 − 1일) */
  valuationPeriodEnd?: string;

  /**
   * 상증령 §52의2③ — 평가기준일 전후 2개월 이내에 매매거래정지·관리종목 지정 기간이 일부라도 포함되는지(사용자 선언).
   * 키움 자동조회는 「현재 상태」만 알아 과거 시점을 판정하지 못한다. 미설정 = 해당 없음.
   * 판정·메시지는 `listedStockTradingRestrictionIssue`(listed-stock-trading-restriction.ts) 단일 술어.
   */
  listedStockTradingRestriction?: boolean;
  /** 위 토글 ON일 때만 읽는다(OFF면 무시). 기본값 없음 — 미선택은 검증 오류 */
  listedStockTradingRestrictionKind?: ListedStockTradingRestrictionKind;

  /** 비상장주식 평가 데이터 (legacy 입력 모드) */
  unlistedStockData?: UnlistedStockData;
  /** 비상장주식 V2 평가 입력 (별지 부표3 완전 재현 — Phase 2~4) */
  unlistedStockValuationV2?: UnlistedStockValuationInput;
  /**
   * 비상장주식 간편/정식 평가 모드 선택 (PR-K: 모드 선택기 재설계).
   * - "simple": 간편평가 — 순손익·순자산 회사 전체값 2개 수치 입력 (calcUnlistedStockPerShareValue)
   * - "formal": 정식평가 — 별지 부표3 완전 재현 (evaluateUnlistedStockV2)
   * - undefined: 레거시 호환 (unlistedStockValuationV2 존재 시 formal, 없으면 simple로 동작)
   * 모드 전환 시 반대 모드 데이터는 폼 state에 보존 (데이터 손실 0).
   * 엔진 전달 전 resolveActiveUnlistedValuation 헬퍼가 비활성 데이터를 strip.
   */
  unlistedValuationMode?: "simple" | "formal";
  /** 임대차 정보 (임대보증금 차감) */
  leaseDeposit?: number;
  /** 저당권 설정 여부 */
  mortgageAmount?: number;
  /** 월 임대료 (원) — §61⑤·시행규칙 §15의2 임대료환산가액=(월세×12÷율)+임대보증금 — 율 12%(2009.4.22. 이전 상속·증여 18%, `valuation/rental-conversion-rate.ts`). 보충평가(standard_price) 시만 비교. */
  monthlyRent?: number;
  /**
   * 전체 건물 연면적 (㎡) — §61⑤ 미임대(공실) 부분 토지 안분 분모. EstateItem 보충평가 전용
   * (NBL area-proportioning.ts의 동명 함수 파라미터와 무관 — 스코프 다름).
   * 1동 건물 일부만 임대 시 미임대분 토지 기준시가 = appurtenantLandStandardPrice × (vacantBuildingArea / totalBuildingArea).
   *
   * 입력 위치는 §61 경로 B 공통이다(공실 토글 안이 아니다) — 건물 기준시가 계산기 prefill로도 쓰기 때문.
   * 공실 안분은 `vacantBuildingArea > 0`일 때만 일어나므로(property-valuation.ts:143),
   * 이 값만 채워도 세액에는 영향이 없다.
   */
  totalBuildingArea?: number;
  /**
   * 부수토지 대지면적 (㎡) — §61①1호 부수토지 기준시가는 총액(`appurtenantLandStandardPrice`)으로
   * 저장하지만, 단가×면적으로 산출하므로 면적 자체를 보존해야 재진입 시 재입력을 피하고
   * 건물 기준시가 계산기에 prefill할 수 있다. **엔진 계산에는 쓰이지 않는다**(총액이 단일 진실).
   */
  appurtenantLandArea?: number;
  /** 미임대(공실) 건물 연면적 (㎡) — §61⑤ 미임대분 토지 안분 분자. */
  vacantBuildingArea?: number;
  /**
   * 미임대(공실)분 건물 기준시가 (원, 직접입력) — §61⑤ 미임대분 평가. 층별 기준시가가 위치지수·구조로
   * 비균등하여 면적 단순 안분이 부정확 → 「건물기준시가 계산서」의 미임대 층 합계를 직접 입력.
   */
  vacantBuildingStandardPrice?: number;
  /** 신용보증기관 보증액 (원) — 시행령 §63② 저당 담보채권액에서 차감(§66 1호 한정, 음수 가드). */
  creditGuaranteeAmount?: number;

  // ===== 지상권 평가 (상증법 §61③·상증령 §51·상증칙 §16) =====
  /** 지상권 설정 토지 개별공시지가 (원/㎡) — §61① 토지가액 산정 */
  superficiesLandStandardPrice?: number;
  /** 지상권 설정 토지 면적 (㎡) — UI에서 `round2()` 후 전달 */
  superficiesLandArea?: number;
  /** 존속기간 약정 여부 (민법 §280 약정 / §281 미약정) */
  superficiesAgreed?: boolean;
  /** 건물·공작물 종류 (최단존속기간 결정) */
  superficiesStructureType?: SuperficiesStructureType;
  /** 약정 존속기간(연) — superficiesAgreed=true 시 필수 */
  superficiesAgreedYears?: number;
  /** 지상권 설정일 — 평가기준일(상속개시일/증여일)과 차분해 잔존연수 도출 */
  superficiesSetDate?: Date | string;
  /** 잔존연수 사용자 오버라이드(정수) — 있으면 자동도출 대신 사용 (mirror-pattern: store엔 override만) */
  superficiesRemainingYearsOverride?: number;
  /**
   * 엔진 소비용 최종 잔존연수 — lib/calc 입력빌드(buildInput/buildGiftTaxInput)에서
   * resolveSuperficiesTenureYears로 합성 주입. evaluateAllEstateItems가 평가기준일 미수신하므로
   * 엔진 내 도출 불가 → 변환 레이어 합성. evaluateSuperficies는 이 값만 소비.
   */
  superficiesRemainingYears?: number;

  // ===== 무체재산권 평가 (상증법 §64·상증령 §59⑤·상증규 §19②③④) =====
  /** 권리 종류 — 존속기간·기산점 분기 */
  intangibleIpType?: IntangibleIpType;
  /** 각 연도 수입금액 산정 방식 (fixed/avg3y/appraisal) */
  intangibleIncomeMode?: IntangibleIncomeMode;
  /** fixed: 미래 각 연도 수입금액(원, 균등 가정) */
  intangibleAnnualIncome?: number;
  /**
   * fixed_yearly: 연도별 수입금액(원). 인덱스 i = 평가기준일부터 (i+1)번째 1년간(n=i+1).
   * `null` = 미입력(차단), `0` = 확정 0원. 길이는 잔존연수와 정확히 같아야 한다 — 보정·자동 채움 없음.
   */
  intangibleYearlyIncomes?: (number | null)[];
  /** avg3y: 직전 3년 수입금액 합계(원) */
  intangiblePrior3yIncomeTotal?: number;
  /** avg3y: 실제 연수(1~3, 3 미달 시 미달 연수) — validate 필수, 자동 ÷3 금지 */
  intangiblePrior3yYears?: number;
  /** appraisal: 감정가액(원, 규 §19④ 후단) */
  intangibleAppraisedValue?: number;
  /** 출원일(특허·실용·디자인)/설정등록일(상표) — 존속기간 기산점 */
  intangibleOriginDate?: Date | string;
  /** copyright: 저작자 사망일(공동저작물=최후 사망자, §39②) */
  intangibleAuthorDeathDate?: Date | string;
  /** §64 1호 — 취득가액 − 법인세법상 감가상각비(원, 선택) — ②환산액과 MAX 비교 */
  intangibleAcquisitionCost?: number;
  /** 잔존연수 사용자 오버라이드(정수) — 있으면 자동도출 무시(clamp 0~20) */
  intangibleRemainingYearsOverride?: number;
  /**
   * 엔진 소비용 최종 잔존연수 — lib/calc 입력빌드에서 resolveIntangibleRemainingYears로 합성 주입.
   * evaluateIntangibleIp는 이 값만 소비(evaluateAllEstateItems가 평가기준일 미수신).
   */
  intangibleRemainingYears?: number;

  // ===== 채권 평가 (상증령 §58②·상증칙 §18의2②) =====
  /** 채권 종류 (UI 안내·별지 표기용) */
  receivableKind?: ReceivableKind;
  /** 평가방식 — 회수기간 5년 이내(simple) / 5년 초과·회사정리 등 변경(discounted) */
  receivableMode?: "simple" | "discounted";
  /** [simple] 원본(원금) 가액 */
  receivablePrincipal?: number;
  /** [simple] 평가기준일까지 발생한 미수이자상당액 (피상속인 미수령분) */
  receivableAccruedInterest?: number;
  /** [simple] 회수불가능 차감액 (§58② 단서, 원본 한도). discounted은 스케줄에 사전반영 */
  receivableUncollectible?: number;
  /** 회수불가능 사유 메모 (별지·근거) */
  receivableUncollectibleReason?: string;
  /** [discounted] 연도별 회수 스케줄 (원본+이자상당액 합산액, 회수일) */
  receivableSchedule?: ReceivableInstallment[];
  /**
   * [discounted] 시설물이용권 입회금·보증금으로 원본 회수기간이 정해지지 않음 → 회수기간 5년 간주
   * (상증칙 §18의2②1호 후단, 2004.1.1. 이후 상속·증여분). true면 스케줄 대신 receivablePrincipal을
   * 평가기준일 + 5년에 회수하는 것으로 할인.
   */
  receivableTermUndetermined?: boolean;
  /** [discounted] 적정할인율 override — 미입력 시 평가기준일 기준 시대표 lookup */
  receivableDiscountRateOverride?: RateFraction;
  /**
   * 엔진 소비용 평가기준일 — lib/calc 입력빌드에서 주입(상속개시일/증여일).
   * evaluateEstateItem이 평가기준일 미수신하므로 변환 레이어가 주입. evaluateReceivable이
   * 회수일 연수(n)·적정할인율 lookup에 사용 (지상권 superficiesRemainingYears 주입과 동일 패턴).
   */
  receivableValuationDate?: Date | string;

  // ===== 전환사채등 평가 (상증법 §63①2호·상증령 §58의2) =====
  /** 증권 종류 (가~라목, 기본 convertible_bond) */
  cbSecurityType?: CbSecurityType;
  /** 거래소 거래 여부 (true=A §58①1호 준용 / false=B §58의2②) */
  cbTradedOnExchange?: boolean;
  /** [A] 평가기준일 이전 2개월 종가평균 (라목 거래소는 전체거래일 평균) */
  cbExchange2mAvg?: number;
  /** [A] 평가기준일 이전 최근일 최종시세 */
  cbExchangeLatestPrice?: number;
  /** [A] 2개월 거래실적 유무 */
  cbHasTradeRecord?: boolean;
  /** [A 실적無] 평가방법 — 매입분(§58①2호가) / 처분예상(2호나) */
  cbExchangeSubMode?: "purchase" | "disposal";
  /** [A 실적無 purchase] 매입가액 */
  cbPurchasePrice?: number;
  /** [A 실적無 purchase] 평가기준일까지 미수이자상당액 */
  cbAccruedInterestToBase?: number;
  /** [A 실적無 disposal] 처분예상금액 */
  cbDisposalExpected?: number;
  /**
   * [B·신주인수권증서] 둘 이상의 자가 평가한 금액의 평균액으로 평가 (상증령 §58의2② 단서 → §58①2호나목 단서
   * → 상증칙 §18의2①). 「할 수 있다」 — 켜면 산식 대신 `cbExpertAppraisals` 평균액(원 미만 절사).
   * 거래소 거래 전환사채등(§58의2①)에는 적용되지 않는다.
   */
  cbExpertAppraisalUsed?: boolean;
  /** [단서 ON] 평가한 자별 평가액 — 둘 이상 필수 */
  cbExpertAppraisals?: number[];
  /** [B] 평가기준일 현재 주식전환 가능 여부 */
  cbConvertible?: boolean;
  /** [B] 원금(액면총액) = 발행가액(par 발행 가정, PV(R)=발행가액) */
  cbPrincipal?: number;
  /** [B] 상환할증조건 여부 */
  cbHasRedemptionPremium?: boolean;
  /** [B 할증有] 상환할증금 (만기상환금액 = 원금 + 상환할증금) */
  cbRedemptionPremium?: number;
  /** [B] 표시 액면이자율 (%) */
  cbCouponRate?: number;
  /** [B 할증有] 유효이자율 R (%) — min(R,r) 판정용. 무할증=cbCouponRate 자동 */
  cbIssueRate?: number;
  /** [B] 만기년수 n */
  cbMaturityYears?: number;
  /** [B] 직전 이자지급일 — 평가기준일까지 발생이자 일수 산정 */
  cbInterestBaseDate?: Date | string;
  /** [B] 발생이자상당액 직접입력 override (미입력 시 일수 auto-derive) */
  cbAccruedInterestOverride?: number;
  /** [B 전환가능 가·나·다목] 전환·인수가능 주식가액 (시가 × 주식수) */
  cbConvertibleShareValue?: number;
  /** [B 전환가능] 배당차액 직접입력 override (§57③, 미입력 시 auto-derive) */
  cbDividendDifferenceOverride?: number;
  /** [B 전환가능] 배당차액 auto-derive — 1주당 액면가액 */
  cbFaceValuePerShare?: number;
  /** [B 전환가능] 배당차액 auto-derive — 직전기 배당률 (%) */
  cbPriorDividendRate?: number;
  /** [B 전환가능] 배당차액 auto-derive — 주식수 */
  cbShareCount?: number;
  /** [B 전환가능] 배당차액 auto-derive — 배당기산일 (사업연도개시~전일 일수) */
  cbDividendBaseDate?: Date | string;
  /** [B 나·다·라목] 신주인수가액 */
  cbSubscriptionPrice?: number;
  /** [B 라목] 권리락 전 주식가액 */
  cbExRightsPriorPrice?: number;
  /** [B 라목 상장단서] 권리락 후 주식가액 */
  cbExRightsPostPrice?: number;
  /**
   * 엔진 소비용 평가기준일 — lib/calc 입력빌드에서 주입(상속개시일/증여일).
   * evaluateConvertibleBond이 적정할인율 lookup·발생이자/배당차액 일수 산정에 사용
   * (receivableValuationDate 주입과 동일 패턴).
   */
  cbValuationDate?: Date | string;

  // ===== 신탁수익권 평가 (상증법 §65①·상증령 §61) =====
  /** 수익자 구성 — 1호 동일/2호가 원본권/2호나 수익권 */
  trustBeneficiaryType?: TrustBeneficiaryType;
  /** 신탁재산 구성 (결정 B 경량 — Σ value = 평가기준일 현재 신탁재산 가액) */
  trustAssets?: TrustAssetComponent[];
  /** 확정 연수익률 분자/분모 (미입력=미확정 → 원본×3%, 상증칙 §19의2②) */
  trustYieldRateNumer?: number;
  trustYieldRateDenom?: number;
  /** 수익 원천징수세율 분자/분모 (예: 15.4% = 154/1000) */
  trustWithholdingRateNumer?: number;
  trustWithholdingRateDenom?: number;
  /** 수익만기일 — 평가기준일과 차분해 수익권 현가 회차수(연수) 산정 */
  trustIncomeMaturityDate?: Date | string;
  /**
   * 평가기준일 이후 첫 수익 지급일 — 상증령 §61①2호나 n(평가기준일부터 수익시기까지의 연수)의 기점.
   * 첫 지급일부터 수익만기일까지 매년 1회(만기일 포함)로 회차를 센다. 수익시기 미정(§61②)이면 쓰지 않는다.
   */
  trustFirstIncomeDate?: Date | string;
  /** 수익시기 미정 시 §62 준용 — perpetual=20년 / lifetime=기대여명 */
  trustAnnuityType?: AnnuityKindType;
  /** [lifetime] 종신 기대여명용 수익자 성별·나이 */
  trustBeneficiaryGender?: "male" | "female";
  trustBeneficiaryAge?: number;
  /** 수익 회차수(연수) 직접 override */
  trustRemainingYearsOverride?: number;
  /** 해지·철회·취소 일시금 (§61① 단서 Max) */
  trustSurrenderValue?: number;
  /** 엔진 소비용 — lib/calc 입력빌드에서 합성 주입(평가기준일~수익시기 연수). store 미저장 */
  trustRemainingYears?: number;
  /** 엔진 소비용 — lib/calc 합성 주입(평가기준일~첫 수익 지급일 연수, 1년 미만 버림). 미주입=0. store 미저장 */
  trustFirstIncomeYears?: number;
  /** 엔진 소비용 — lib/calc 합성 주입(평가기준일 = 상속개시일·증여일). §61① 단서 시기 판정. store 미저장 */
  trustValuationDate?: Date | string;

  // ===== 정기금받을권리 평가 (상증법 §65①·상증령 §62) =====
  /** 유기(finite)·무기(perpetual)·종신(lifetime) */
  periodicAnnuityType?: AnnuityKindType;
  /** 1년분 정기금액 */
  periodicAnnualAmount?: number;
  /** [유기] 만기일 — 평가기준일과 차분해 잔존연수 산정 */
  periodicMaturityDate?: Date | string;
  /** [종신] 기대여명용 수급자 성별·나이 */
  periodicBeneficiaryGender?: "male" | "female";
  periodicBeneficiaryAge?: number;
  /** 잔존연수 직접 override */
  periodicRemainingYearsOverride?: number;
  /** 해지·철회·취소 일시금 (§62 본문 단서 Max) */
  periodicSurrenderValue?: number;
  /** 엔진 소비용 — 합성 주입(잔존연수). store 미저장 */
  periodicRemainingYears?: number;
  /**
   * [종신·2011.1.1. 이후분] 지급 주기 — monthly면 첫 1년분 단순합 + 1년 이후분 n=1..(기대여명−1) 현가합(재산세과-313, 2011.6.29.).
   * 미입력=annual(각 연도분 n=1..기대여명 현가합).
   */
  periodicPaymentFrequency?: "annual" | "monthly";
  /**
   * 엔진 소비용 — lib/calc 입력빌드에서 평가기준일(상속개시일·증여일) 주입(receivableValuationDate와 같은 패턴).
   * 이자율(상증칙 §19의2)·일시금 단서(2019.2.12.~)·종신 연수(2011.1.1.~ 기대여명) 시기 판정에 사용. store 미저장
   */
  periodicValuationDate?: Date | string;

  // ===== 담보채무 §14 자동 반영 (collateral-debt-auto-deduction) =====
  /**
   * 명시 opt-in — ON 시 담보채권액(`mortgageAmount + leaseDeposit`)을 §14①3호 부채로 자동 공제.
   * undefined/false=미반영 (자동 침묵 금지). 물상보증(타인 채무 담보)은 §14 공제 대상 아니므로 OFF 유지.
   */
  deductSecuredClaimAsDebt?: boolean;
  /**
   * `mortgageAmount`(저당)가 §10①1호 입증 금융회사 채무인지 — §22 순금융재산 차감 여부.
   * `leaseDeposit`(임대보증금)은 §19④ 금융회사 채무가 아니므로 §22 차감에서 항상 제외.
   */
  securedClaimIsFinancialDebt?: boolean;
  /** 담보채무 자동노출 카드 표시명 (미입력 시 "{name} 담보채무") */
  securedClaimCreditorName?: string;

  // ===== 종합사례 PDF 확장 (Design §2-1) =====
  /** 협의분할 — 상속인별 분배 (합 = valuatedAmount) */
  heirAllocations?: HeirAllocation[];
  /** 간주상속재산 표시 분류 (본법 §8 보험금 / §9 신탁 / §10 퇴직금). 결과 카드 분리 노출용. */
  deemedCategory?: "retirement" | "insurance" | "trust";

  // ===== 물납 충당순위 분류 (상증령 §74②, 갭4) — 물납 안내 카드 전용(결정세액 미영향) =====
  /**
   * 상속인 거주 주택·부수토지 (§74②6호) — 충당 최후순위.
   * 부동산 자산 한정. true 시 충당순서 표시상 일반 국내부동산(3호)에서 분리되어 6순위로,
   * §73④ 비상장 캡 기준에서 차감. 요건1(§73①1호 부동산·유가증권 분자)에는 포함(국내 부동산).
   */
  isHeirResidenceProperty?: boolean;
  /**
   * 국채·공채 (상증령 §74①2호 본문·§74②**1호** 충당 1순위).
   *
   * **§73⑤ 금융재산에서 제외되는 근거**(KoreanLaw 실측 MST 283637, 시행일 2026-02-27):
   *   §73⑤ = "금전과 금융회사등이 취급하는 예금·적금·부금·계금·출자금·특정금전신탁·
   *   보험금·공제금 및 어음" — **열거주의이며 채권은 없다**(어음만 포함).
   *   따라서 국채·공채를 §74① 충당 유가증권으로 분류해도 §73⑤과 이중계상되지 않는다.
   *
   * **왜 flag인가**: §22 금융재산상속공제의 "금융재산"(금융실명법 기준 — 채권 포함)과
   *   §73⑤ 물납 요건의 "금융재산"(열거 — 채권 제외)은 **정의가 다르다**. `AssetCategory`
   *   `"financial"`("예금·펀드·채권")은 §22 기준이므로 그대로 두고, 물납 계산에서만
   *   이 flag로 §73⑤ 대상에서 빼낸다. 카테고리를 쪼개면 §22 공제 경로가 회귀한다.
   *
   * true 시 물납에서: `grossFinancialValue` 제외(요건3·한도2). 충당 분류는
   *   `isGovernmentBondListed`가 가른다(§74①2호**가목** — 아래 참조).
   *   **결정세액·§22 공제에는 영향 없다.**
   */
  isGovernmentBond?: boolean;
  /**
   * 국채·공채가 **거래소에 상장**된 것인지 (상증령 §74①2호**가목** 본문).
   * `isGovernmentBond === true`일 때만 의미가 있다.
   *
   * **가목 원문**(법제처 XML 실측 MST 283637, 시행 2026-02-27 — MCP `get_law_text`는 목
   * 단위 본문을 반환하지 않아 `target=law&JO=007400` XML의 `<목내용>`으로 확보):
   *   "가. **거래소에 상장된 것.** 다만, 최초로 거래소에 상장되어 물납허가통지서 발송일
   *    전일 현재 「자본시장과 금융투자업에 관한 법률」에 따라 처분이 제한된 경우에는
   *    그러하지 아니하다."
   *
   * 이 단서는 §74①2호 **전체**(국채·공채·주권·내국법인 채권/증권)에 걸린다 → **상장 국채는
   * 물납 충당 대상이 아니다**. §74②1호의 "국채 및 공채"는 그 관문을 통과한 것(비상장, 또는
   * 최초상장+자본시장법상 처분제한)을 뜻한다 — §74②2호가 "가목 단서에 해당하는 유가증권
   * (**제1호의 재산을 제외한다**)으로서 거래소에 상장된 것"이라며 1호를 빼는 것이 그 방증이다.
   *
   * 국고채는 통상 KRX 상장이므로 **묻지 않고 미상장으로 가정하면 납세자 유리 방향으로
   * 과대**해진다(충당 분자 과대 + §73①2호 한도2 미차감). 자동 fallback 금지 원칙에 따라
   * 사용자에게 명시적으로 받는다.
   *
   * true  → `tradableListedValue`(충당 제외 + §73①2호 한도2 차감)
   * false → `governmentBondValue`(§74②1호 충당 1순위 + 한도2 미차감)
   *
   * ※ 가목 **단서**(최초상장 + 자본시장법 처분제한)는 국채에서 사실상 성립하지 않아
   *   국채 전용 입력을 두지 않았다. 주권·증권 쪽은 `isNewlyListedDisposalRestricted`가 받는다.
   */
  isGovernmentBondListed?: boolean;
  /**
   * **최초 상장 + 자본시장법 처분제한** 유가증권인가 (상증령 §74①2호**가목 단서**).
   *
   * ## 가목 원문 (법제처 XML `<목내용>` 실측 MST 283637)
   *
   * > "가. 거래소에 상장된 것. **다만, 최초로 거래소에 상장되어 물납허가통지서 발송일 전일
   * >  현재 「자본시장과 금융투자업에 관한 법률」에 따라 처분이 제한된 경우에는 그러하지
   * >  아니하다.**"
   *
   * 상장 유가증권은 본문에서 충당 대상에서 빠지지만, 이 단서에 걸리면 **되살아난다**
   * (IPO 보호예수 주식이 전형).
   *
   * ## true일 때 물납에서 달라지는 것 — 셋 다 **납세자 유리** 방향이다
   *
   * | 축 | false(일반 상장) | true(처분제한) |
   * |---|---|---|
   * | 요건1 분자(§73①1호) | 미산입 | **산입** |
   * | 한도2 차감(§73①2호) | 차감 | **차감 안 함**(「법령에 따라 처분이 제한된 것은 제외한다」) |
   * | 충당 순서(§74②) | 대상 아님 | **2순위** |
   *
   * ⚠️ **결정세액에는 영향이 없다** — 물납 안내 카드 전용이다.
   * ⚠️ 국채·공채는 `isGovernmentBond`+`isGovernmentBondListed`가 먼저 가르므로 이 flag를
   *    함께 켜도 국채 분기가 우선한다(가목 단서가 국채에 성립하면 그때 이 flag가 쓰인다).
   */
  isNewlyListedDisposalRestricted?: boolean;
  /** 가업상속재산 여부 — 직접 입력 모드 표시용 */
  isFamilyBusinessAsset?: boolean;
  /**
   * §23의2 동거주택 상속공제 — 자산 카드에서 명시 지정한 동거주택(단일).
   * true 시 deriveCohabitHouseStdPrice가 본 자산의 standardPrice(gross)와 mortgageAmount(담보채무)를
   * cohabitHouseStdPrice·cohabitSecuredDebt로 도출. 복수 지정은 자동도출 포기(isApplicable=false).
   */
  isCohabitantHouse?: boolean;
  /**
   * §23의2 동거주택 자산 유형 구분 (폼·UI용).
   * isCohabitantHouse=true 시 함께 지정.
   *
   * - "house":              일반 주택 (기본값, undefined=house 동일 취급)
   * - "single_redev_right": 1세대1주택 멸실 취득 단일 조합원입주권 → 적용
   *                         (재산세제과-230·237, NTS[113036] V-1 확정)
   * - "one_plus_one_right":  1주택→2입주권 재개발 → 미적용 (조심 2021중6665)
   * - "sale_right":          주택분양권 → 미적용 (§23의2① "주택" 문언)
   */
  cohabitHouseRightType?: "house" | "single_redev_right" | "one_plus_one_right" | "sale_right";

  // ===== 상속개시자료 요약 4표 — Table A 비고/수량 열 (2026-05-28) =====
  /**
   * 평가방식 enum — 결과뷰 Table A 비고 열 단일 도출. 기존 `ValuationMethod` 타입 재사용.
   * 2026-06-08: UI 라디오 삭제. 잔존=하위호환·수동 override 여지(D-5).
   * 소비처는 `item.valuationMethod ?? resolveValuationMethod(item)` 패턴(명시 우선, 없으면 입력 금액에서 도출).
   * 도출 우선순위(§49②④): marketValue→"시가" / appraisedValue→"감정가액" / similarSalesValue→"매매사례가액" / standardPrice→"기준시가".
   */
  valuationMethod?: ValuationMethod;
  /** 부동산 면적 (㎡) — Table A "수량(면적)" 열 표시용. 미입력 시 Σ(heirAllocations.areaM2) fallback. */
  areaSqm?: number;
  /** 기타자산 수량 (점 등) — category==="other"일 때 Table A 수량 열 표시. */
  quantityCount?: number;

  // ===== §22 금융재산상속공제 자동화 (2026-05-21) =====
  /**
   * §22 금융재산공제 대상 여부 (사용자 명시 체크).
   * 법령: 상증령 §19① — 금융회사등 취급 예금·적금·신탁(금전)·보험금·주식·채권·수익증권 등.
   * 우선순위: 명시값 > deemedCategory override > 카테고리 default.
   * - undefined: 자동 추론 (resolveFinancialEligibility 헬퍼)
   * - true: 명시 포함
   * - false: 명시 제외 (§22② 차명·미신고 등)
   * 안전 default 정책: 모호한 경우(특히 신탁) false 채택 — 사용자가 명시적으로 포함 체크 필요.
   */
  isFinancialAssetForDeduction?: boolean;
  /**
   * §22② 최대주주 보유주식 법정 강제 배제 (상장·비상장 V1·V2 공용 직속 필드).
   *
   * 법령: 상속세 및 증여세법 §22② — 최대주주 및 최대출자자와 그 특수관계인이 보유하는 주식등은
   *       §22 금융재산공제 금융재산에 포함되지 아니한다.
   *
   * - true : §22② 적용 → resolveFinancialEligibility 우선순위 0 가드에 의해 eligible=false (강제 배제)
   * - false : §22② 미적용 → §19① 기본 eligible(true) 보존
   * - undefined : 미설정 → 하위 경로(V2 nested 포함) 또는 카테고리 default 추론
   *
   * OR 호환: 비상장 V2의 기존 필드 `unlistedStockValuationV2.isSection22MajorShareholder`와
   *          OR 체크 — 어느 쪽이든 true이면 배제. V2 nested 경로는 변경 없이 유지.
   *
   * 우선순위: 직속·V2 nested(우선순위 0) > isFinancialAssetForDeduction(우선순위 1)
   */
  isSection22MajorShareholder?: boolean;
  /**
   * 할증평가·가업·영농에서 최대주주로 답한 주식인데 §22② 최대주주에는 「해당 안 함」이라고 고른 답.
   * 두 답이 어긋나면 답을 고를 때까지 계산을 막는다(`section22-major-shareholder-conflict.ts`). 계산값에는 쓰지 않는다.
   */
  isSection22NotMajorConfirmed?: boolean;
  /**
   * 신탁 유형 — deemedCategory==="trust"일 때만 의미.
   * §19① "금전신탁만" §22 적용 — trustType==="cash_trust"만 default true, 그 외 false.
   * 미입력 시 보수적으로 §22 미적용.
   */
  trustType?: "cash_trust" | "real_estate" | "security" | "other";

  // ===== 영농상속공제 자동화 (2026-05-21, §18의3 + 시행령 §16⑤) =====
  /**
   * 영농상속 자산 분류 (시행령 §16⑤ 1호 가~사 + 2호).
   * undefined: 영농 자산 아님.
   * suggestFarmingAssetValue가 본 필드로 자동 필터링.
   * 카테고리 호환:
   *   - real_estate_* · other: farmland/pasture/forest_land/fishing_vessel/fishing_right/agricultural_building/salt_field
   *   - listed_stock · unlisted_stock: corporate_stock만 가능
   *   - financial · cash · deposit: 영농 자산 불가 (UI에서 미노출)
   */
  farmingCategory?:
    | "farmland"              // 가. 농지법 §2 1호가목 농지
    | "pasture"               // 나. 초지법 §5 초지조성허가 초지
    | "forest_land"           // 다. 보전산지 산림지 (5년 이상 조림)
    | "fishing_vessel"        // 라. 어선법 §2 1호 어선
    | "fishing_right"         // 마. 어업권·양식업권
    | "agricultural_building" // 바. 농업용 건축물 + 부속토지
    | "salt_field"            // 사. 염전
    | "corporate_stock";      // §16⑤2호 법인 영농 주식

  /**
   * 어업권·양식업권 면허 제외 (PR-RE-1, 시행령 §16⑤1호마목 단서).
   * 마을어업 면허·협동양식업 면허는 영농상속재산가액에서 제외.
   * farmingCategory==="fishing_right"일 때만 의미. true 시 suggestFarmingAssetValue에서 본 자산 제외.
   * 현행(2023.1.12.~): 「수산업법」 제7조제1항제2호 마을어업 면허 ·
   *   「양식산업발전법」 제10조제1항제5호 협동양식업 면허. 그 전 시행본은 「수산업법」 제8조를 인용했다.
   */
  fishingLicenseExcluded?: boolean;

  // ===== §74 지정문화유산 등 징수유예 (상증법 §74 / 상증령 §76①) =====
  /**
   * §74①각호 지정문화유산 분류. undefined=해당 없음.
   * 담보 면제(§74⑤): "designated"·"natural_monument"만 가능.
   * 2호 박물관자료: 사립은 공익법인등만(UI 안내, 엔진은 type 신뢰).
   * 징수유예세액 = 산출세액 × (해당 재산가액 ÷ 상속재산[§13 가산증여 포함]) — 비례 방식(조심 940708).
   */
  culturalHeritageType?:
    | "heritage_data"      // 1호 문화유산자료등
    | "museum"             // 2호 박물관자료등
    | "designated"         // 3호 국가지정문화유산등 (담보 면제)
    | "natural_monument";  // 4호 천연기념물등       (담보 면제)

  /** 가업상속 자산 분류 (상증령 §15⑤). farmingCategory 동시 선택 시 validate 차단 (asset_dual_category_conflict). 타입: inheritance-family-business.types.ts */
  familyBusinessCategory?: FamilyBusinessCategory;
  /** [개인가업] 임대 중인 부분의 가액 — 가업상속 재산에서 뺀다. 임대료·보증금이 있으면 ⑧·⑫가 입력을 요구한다(없으면 0) */
  familyBusinessLeasedValue?: number;
  /** 법인 영농·가업상속 주식 사업무관자산 (시행령 §15⑤2호 + §16⑤2호). corporate_stock일 때만 의미. 타입: inheritance-corporate-non-business.types.ts */
  corporateNonBusinessAssets?: CorporateNonBusinessAssets;
  /**
   * 서화·골동품 등(재산종류코드 14) 작품 정보 — 별지 제9호서식 부표 8 표시 전용. 있으면(빈 객체 포함) 서화·골동품으로 본다.
   * category "other"일 때만 의미. 세액 계산에 쓰지 않는다.
   */
  artworkInfo?: { workCode?: string; artist?: string; title?: string; year?: string; material?: string; size?: string };
  /**
   * 법인의 사업용 고정자산 목록 — 별지 제1호서식 부표 2(가업용 자산 명세) 표시 전용. 세액 계산에 쓰지 않는다.
   * corporate_stock일 때만 의미.
   */
  corporateBusinessAssets?: { kind: "land" | "building" | "equipment"; name: string; value?: number }[];
  /**
   * 법인 총자산 (사업무관자산 비율 분모). 상속: 미입력 시 차감 미적용 (legacy).
   * 증여: 조특법 §30의6 특례 귀속 주식의 가업자산상당액(조특령 §27의6⑩) 산정에 쓴다 — corporateNonBusinessAssets와 함께
   * 카테고리 무관하게 읽으며, 미입력이면 ⑧·⑩에서 차단한다(U-17).
   */
  corporateTotalAssets?: number;
  /**
   * 영농상속재산 — 피상속인이 상속개시일 2년 전부터 영농에 사용 (§16⑤1호 본문).
   * undefined=충족 가정(legacy 호환), false=미충족 → suggestFarmingAssetValue에서 제외.
   *
   * farmingUseStartDate 입력 시 자동판정 우선, 미입력 시 본 필드 수동 fallback.
   */
  farmingUsedTwoYears?: boolean;
  /**
   * 영농 사용 개시일 (YYYY-MM-DD, §16⑤1호 — "상속개시일 2년 전부터 영농에 사용한 자산").
   *
   * 판정 기준일은 취득일(`farmingAcquisitionDate`)과 이 날 중 늦은 날이다 (`farming-asset-eligibility.ts`).
   * 조심2014중4319: 상속받아 2년이 안 된 농지는 그 전부터 경작했어도 §16⑤1호 미충족.
   *
   * 우선순위: farmingUseStartDate(자동) > farmingUsedTwoYears(수동 boolean fallback).
   * string 비교 YYYY-MM-DD — Date 변환 금지 ([[feedback_api_date_serialize]]).
   * 2/29 edge는 드물어 무시 (주석).
   */
  farmingUseStartDate?: string;
  /**
   * 피상속인이 영농 자산을 취득한 날 (YYYY-MM-DD, §16⑤1호). 법인 영농 주식에는 쓰지 않는다.
   * 비우면 사용 개시일·수동 설정만으로 판정하고 확인 안내를 낸다.
   */
  farmingAcquisitionDate?: string;

  // ===== 조특법 특례 2-스트림 분리과세 (2026-06-11, §30의5⑪·§30의6⑤) =====
  /**
   * 해당 자산이 조특법 특례(창업자금·가업승계) 귀속 자산인지 여부.
   *
   * 법령 근거:
   *   §30의5⑪: 창업자금 외의 일반 증여재산은 특례 과세가액에 §47② 합산 금지.
   *             → 자산별로 특례 스트림 vs 일반 스트림을 명시 구분해야 함.
   *
   * 귀속 규칙:
   *   - giftItems 1개 + specialTreatment 선택: 자동 특례 귀속 (본 필드 불필요)
   *   - giftItems N개 + specialTreatment 선택: 자산-수준 명시 필수.
   *     true  → 특례 스트림 (창업자금·가업승계 자산)
   *     false → 일반 스트림
   *     undefined + N개 혼합: validation 차단 ("특례 귀속 자산을 선택해 주세요")
   *   - specialTreatment 미선택: 본 필드 무시
   */
  isSpecialTreatmentAsset?: boolean;

  /** 조특법 §71① 영농자녀 농지 증여세 감면 대상 자산 (gift-farmland-reduction-71). UI 노출은 농지만. undefined=일반. 엔진(deriveFarmlandReduction)도 real_estate_land만 감면 대상으로 본다 — 다른 카테고리의 true는 무시. */
  isFarmlandGiftReduction?: boolean;
  /** §47① 합산배제증여재산(§41의3·§41의5 등). true→§47② 10년합산 격리 + §55①3호 과세표준(증여이익−3천만, §53·§54 미적용) + §56 일반세율. false/undef→일반(현행 보존). */
  isAggregationExcludedGift?: boolean;
  /**
   * 「상증령」의 **법정 산식**으로 산정된 증여의제 이익임을 나타내는 표지.
   *
   * 별지 제10호서식 부표 1 ⑧ 평가기준코드에서 **01(매매거래가액 §60)을 배제**하기 위한
   * 필드다. 이관 payload가 산정액을 `marketValue`에 싣는 탓에 `resolveValuationMethod`가
   * `market_value`로 판정하는데, 신주 인수·감자 등은 자본거래이지 매매거래가 아니다.
   *
   * ⚠️ `id`가 `deemed-`로 시작한다는 사실로 대신하지 말 것 — 그 문자열은 표시용이다.
   * 기타재산 평가 분기(`property-valuation.ts`)는 이 표지가 있으면 「유형에 맞는 평가 방법 확인」
   * 경고를 싣지 않는다 — 금액이 이미 법정 산식으로 정해진 재산이다.
   * ⚠️ 평가액 자체는 바꾸지 않는다(표시 전용). 보충평가 경로 필드로 옮겨 싣는 대안은
   * `property-valuation.ts`의 `standard_price` 분기가 켜져 §66 하한·§61⑤ 임대료환산이
   * 발동하므로 **평가액이 달라질 위험**이 있어 채택하지 않았다.
   */
  isStatutoryFormulaValue?: boolean;
  /**
   * 증여이익 계산기에서 이관된 항목의 **출처**(#100 · 계획서 R12) — 계산에 쓰지 않는다. 표시 소비자는 `type`만 본다:
   * 결과 화면 상장이익 정산 고지(`hasListingGainTransferredItem`, `type === "listing_gain"`).
   *
   * 「상증령」§29②1호처럼 (가 − 나) × 다의 **곱**인 산식은 인자가 달라도 금액이 같을 수 있다.
   * 금액만 실으면 사실관계가 다른 두 건의 증여세 이력이 contentHash로 1건에 합쳐졌다.
   * 엔진 입력(`input`)을 실어 두면 해시가 사실관계로 갈리고, 나중에 산정을 재현할 수 있다.
   *
   * ⚠️ `sourceCalculationId`만으로는 해시가 갈리지 않는다 — `content-hash.ts` `VOLATILE_ID_KEY`가 `…Id` 값을 토큰화한다.
   * ⚠️ 이관 후 사용자가 금액을 고치면 `input`과 금액이 어긋난다. 소비자를 만들 때는 이 금액을
   *    재산정해 대조할 것(`input` 소비자는 현재 없음). Zod는 이 키를 모르므로 서버 엔진에는 닿지 않는다.
   */
  deemedSource?: {
    type: string;
    input: Record<string, unknown>;
    /** 출처 증여이익 이력 record id — 자동저장 전이면 없다 */
    sourceCalculationId?: string;
  };
  /**
   * 「상증법」§4의2⑥ 단서 — 이 증여재산이 **증여자 연대납부의무 면제** 대상 유형임을 나타낸다.
   *
   * 엔진 결과의 `donorJointLiabilityExempt`가 prefill을 거쳐 **행별**로 내려온 값이다.
   * `GiftCreditChecklist`가 이 표지를 읽어 「증여자가 연대납세의무자였습니까?」 토글을 잠근다 —
   * §4의2⑥ 단서 열거 유형에서는 「예」가 **법적으로 선택될 수 없는 답**이기 때문이다.
   *
   * ⚠️ **행별인 이유** — `donorHasJointLiability`는 계산 단위 단일 boolean인데 `giftItems`는
   *    배열이고 프리필 후 일반 증여를 더할 수 있다. 혼합 계산에서는 그 일반 증여분에 대해
   *    「예」가 성립 가능하므로 **전 항목이 표지를 가질 때만** 잠근다.
   */
  isJointLiabilityExemptGift?: boolean;
  /**
   * §55① 합산배제증여재산 과세표준 호분기 — isAggregationExcludedGift===true일 때만 유효.
   *   "nominee_trust"  → §55①1호 명의신탁(§45의2): 명의신탁재산금액 − 감정평가수수료 (3천만 공제 없음)
   *   "deemed_profit"  → §55①2호 일감몰아주기·사업기회(§45의3·§45의4): 증여의제이익 − 감정평가수수료 (3천만 공제 없음)
   *   "general"/undef  → §55①3호 그 밖의 합산배제(§41의3·§41의5·§40①2·3호·§42의3·§45): 증여재산가액 − 3천만 (현행 보존)
   */
  aggregationExcludedClass?: "nominee_trust" | "deemed_profit" | "general";
  /**
   * 표시 전용 — §45의4 사업기회 결과 echo(별지 제10호의4서식 본표·부표3). 증여이익 화면 → 증여세 마법사 이관(`gift-deemed-prefill.ts`)이 싣고
   * 증여세 결과 화면이 폼 상태의 항목에서 읽는다. 계산에 쓰지 않으므로 Zod 스키마에 두지 않는다(API로 가면 strip — 의도).
   */
  businessOpportunityDetail?: import("../gift-deemed/types").DeemedGiftResult["businessOpportunityDetail"];
  /**
   * 표시 전용 — 별지 제10호의4서식 인적사항(성명·주민등록번호·법인명 등). 사업기회 입력 폼에서 이관하며 계산에 쓰지 않는다.
   * 증여세 계산 API로 가기 전 `withoutBoIdentity`(lib/calc/gift-deemed-bo-identity.ts)가 뗀다 — 주민등록번호가 서버로 가지 않게.
   */
  businessOpportunityIdentity?: import("../gift-deemed/business-opportunity-identity").BusinessOpportunityIdentity;
  /**
   * 표시 전용 — §45의3 일감몰아주기 결과 echo의 «선택 수증자 1명» 슬림 사본(별지 제10호의3서식 본표·부표5).
   * 증여이익 화면 → 증여세 마법사 이관(`gift-deemed-prefill.ts`)이 싣고 증여세 결과 화면이 폼 상태의 항목에서 읽는다.
   * 계산에 쓰지 않으므로 Zod 스키마에 두지 않는다(API로 가면 strip — 의도). 그래도 관계별 배열이 커서
   * 증여세 계산 API로 가기 전 `withoutRcForm`(lib/calc/gift-deemed-rc-form.ts)이 요청 본문에서 뗀다.
   */
  relatedCorpForm?: import("../gift-deemed/related-corp-form-types").RcFormSlim;
  /**
   * 표시 전용 — 별지 제10호의3서식 인적사항·번호·관계 라벨·특수관계유형·법인구분·부표5 ①②④⑤(`relatedCorpForm`과 함께 증여의제 입력 폼에서 이관).
   * 계산에 쓰지 않으므로 Zod 스키마에 두지 않는다(API로 가면 strip — 의도). 증여세 계산 API로 가기 전
   * `withoutRcIdentity`(lib/calc/gift-deemed-rc-form.ts)가 뗀다 — 주민등록번호가 서버로 가지 않게.
   */
  relatedCorpIdentity?: import("../gift-deemed/related-corp-identity").RelatedCorpIdentity;
  /**
   * 상증법 §45의5② 증여세 한도 — 특정법인과의 거래 이익 증여의제 화면이 이관한다.
   * 「그 초과액은 없는 것으로 본다」는 세액 상한이므로 산출세액(§56+§57) 단계에서 잘린다.
   * 적용 조건·staleness 가드는 `lib/tax-engine/deemed-gift-tax-cap.ts` 참조.
   */
  deemedGiftTaxCap?: import("../deemed-gift-tax-cap").DeemedGiftTaxCap;

  /**
   * 구 상증법 §41의2② (2020.12.31. 이전 초과배당) — 산출세액에서 공제할 소득세 상당액.
   * 증여의제 화면이 이관한다. 적용 판정은 `lib/tax-engine/excess-dividend-gift-tax-credit.ts`.
   */
  excessDividendIncomeTaxCredit?: import("../excess-dividend-gift-tax-credit").ExcessDividendIncomeTaxCarry;

  // ===== §47① 부담부증여 채무인수 (gift-burdened-debt-47-1) =====
  /**
   * §47① 부담부증여 수증자 인수 채무액 (원).
   *
   * 법령: 상증법 §47① — "증여세 과세가액은 증여재산가액을 합친 금액에서
   *       그 증여재산에 담보된 채무(그 증여재산에 관련된 채무 등 대통령령으로 정하는
   *       채무를 포함한다)로서 수증자가 인수한 금액을 뺀 금액으로 한다."
   *
   * 성질 구분:
   *   - 이 필드: §47① **과세가액 차감** (증여 전용)
   *   - mortgageAmount: §66 MAX 평가 상향 + 선택적으로 §14 상속채무 공제 (상속 전용)
   *   두 필드는 동일 자산에 공존 가능 — §66 MAX 교차 케이스 허용.
   *
   * undefined/0: 부담부증여 아님 (기본).
   * 양수: 수증자가 인수하기로 한 채무액.
   * 음수 가드: Math.max(0, ...) 엔진에서 처리.
   * §47③ 배우자·직계존비속: UI에서 안내 문구 표시, 차단 안 함.
   */
  assumedDebtForGift?: number;

  /**
   * §54 재해손실공제 (증여 전용) — 이 재산이 증여 후 신고기한 안에 재난으로 멸실·훼손된 경우.
   * 과세표준 단계에서 §53·§53의2 공제 뒤·감정평가수수료 앞에 뺀다(별지 제10호 ㉛ · 제10호의2 ㉓).
   * 합산배제증여재산(`isAggregationExcludedGift`)·이관 법정산식 자산(`isStatutoryFormulaValue`)에는 적용하지 않는다
   * — 입력돼도 엔진이 무시하고 경고한다(`giftDisasterLossApplicable`).
   */
  giftDisasterLoss?: GiftDisasterLossInput;

  /**
   * §47③ 부담부증여 채무 인수 객관적 입증 여부 토글 (배우자·직계존비속 한정).
   *
   * 법령: 상증법 §47③ — "배우자·직계존비속 간 부담부증여는 채무 인수를 추정하지 아니한다.
   *       다만, 객관적으로 인정되는 것인 경우에는 그러하지 아니하다."
   *
   * - undefined/false: 미입증 (기본 — §47③ 추정 배제).
   * - true: 입증됨 (금융기관 채무 확인서 등 객관적 증빙 첨부).
   *
   * 엔진은 assumedDebtForGift > 0이면 관계 불문 차감 처리.
   * UI에서 donorRelation이 배우자/직계존비속인 경우 이 토글 ON 시 안내 문구 표시.
   * 자동 차단(validation 오류) 금지 — §47③ 단서 "객관적으로 인정되는 것"에 해당 시 인정.
   */
  burdenedGiftDebtConfirmed?: boolean;

  /**
   * 부담부증여 양도소득세 함께 계산 — 토글 ON 시 존재, OFF 시 undefined (3-state).
   *
   * 법령 근거: 소득세법 §88 — 채무인수분은 유상양도로 보아 증여자에게 양도소득세 과세.
   *           소득세법 시행령 §159 — 상증법 기준시가 안분으로 취득가액·양도가액 산정.
   *
   * 적용 대상: mode==="gift" && category∈{real_estate_land·real_estate_building·real_estate_apartment}
   *            && assumedDebtForGift > 0
   *
   * - undefined: 토글 OFF (기본)
   * - 객체: 토글 ON — 양도세 API 호출에 필요한 추가 입력값
   *
   * 증여세 엔진(gift-tax.ts)은 이 필드를 읽지 않는다(양도세 전용).
   * 계산 결과는 EstateItem에 저장하지 않음(휘발) — 계산 액션 시점 API 호출 후 결과뷰 props로 주입.
   */
  burdenedGiftTransferTax?: BurdenedGiftTransferTaxInput;

  /**
   * 주식 부담부증여 양도소득세 추가 입력 (listed_stock·unlisted_stock 전용).
   *
   * - undefined: 토글 OFF (§47① 채무 차감만)
   * - 객체: 토글 ON — 주식 양도세 API(/api/calc/stock-transfer) 호출 대상
   *
   * 부동산 burdenedGiftTransferTax와 별도 필드 — 양도세 엔진 분리(stock-transfer vs transfer).
   * 증여세 엔진(gift-tax.ts)은 이 필드를 읽지 않음 — 양도세 API 전용.
   */
  burdenedGiftStockTransferTax?: BurdenedGiftStockTransferTaxInput;

  // 위치 필드(좌표·주소·시·군·구 코드)는 EstateLocationFields mixin — 본 인터페이스에 직접 정의 안 함
}

/**
 * 시행령 §54④ 순자산가치만 적용 사유.
 *   - liquidation: 1호 청산절차 진행·사업계속 곤란
 *   - lt3y: 2호 사업개시 전·3년 미만·휴업·폐업
 *   - real_estate_80: 3호 부동산 비율 80% 이상 (단서: 가중평균 < 1주당 순자산가치인 경우만)
 *   - stock_80: 5호 주식 등 가액 80% 이상 (단서: 가중평균 < 1주당 순자산가치인 경우만)
 *   - remaining_3y: 6호 잔여 존속기한 3년 이내
 */
export type UnlistedAssetValueOnlyReason =
  | "liquidation"
  | "lt3y"
  | "real_estate_80"
  | "stock_80"
  | "remaining_3y";

/** 비상장주식 평가 데이터 (시행령 §54) */
export interface UnlistedStockData {
  totalShares: number;
  ownedShares: number;
  /**
   * @deprecated 직접 입력 폐지 — netIncomeY1~Y3 가중평균으로 대체.
   * legacy 저장 데이터 fallback용으로 유지. resolveWeightedNetIncome() 경유 사용.
   */
  weightedNetIncome: number;
  /**
   * 평가기준일 직전 1사업연도 순손익액 (회사 전체, 가중치 ×3) — 상증령 §56①
   * 결손 연도는 음수 입력 허용.
   */
  netIncomeY1?: number;
  /** 직전 2사업연도 순손익액 (가중치 ×2) — 상증령 §56① */
  netIncomeY2?: number;
  /** 직전 3사업연도 순손익액 (가중치 ×1) — 상증령 §56① */
  netIncomeY3?: number;
  /** 순자산가치 */
  netAssetValue: number;
  /** 자본환원율 (기본 10%) */
  capitalizationRate: number;
  /**
   * §54④ 순자산가치만 적용 사유 (선택).
   * 1·2·6호는 무조건 순자산가치 / 3·5호는 단서(가중평균 < 1주당 순자산가치인 경우만) 적용.
   */
  assetValueOnlyReason?: UnlistedAssetValueOnlyReason;
  /**
   * 부동산과다보유법인 여부 (소법 §94①4호다목) — 가중치 반전(순손익가치×2 + 순자산가치×3 ÷ 5).
   * 상증령 §54① 본문 괄호. 미지정 시 false(일반 법인, 순손익×3 + 순자산×2 ÷ 5).
   */
  isRealEstateHeavy?: boolean;
}

/** 재산 평가 결과 (단일 자산) */
export interface PropertyValuationResult {
  estateItemId: string;
  method: ValuationMethod;
  valuatedAmount: number;
  breakdown: CalculationStep[];
  warnings: string[];
  /**
   * 상장주식 평가조서(갑·을) 100% 재현용 echo 데이터.
   * `evaluateListedStock` 만 채움 (다른 평가 함수는 undefined).
   * UI/PDF가 본 echo를 single source로 사용 — UI 재계산 금지.
   */
  besshiData?: ListedStockBesshiData;
  /**
   * 상장주식 보충평가(§63①1호가목)에서 엔진이 실제로 쓴 1주당 종가평균 echo(할증 전 — 상장주식 평가조서 ⑨).
   * 일별 그룹 입력이 있으면 그 평균이다(입력칸 `listedStockAvgPrice`와 다를 수 있다).
   * 증여 부표1 ⑥ 단가 표시 전용 — 시가·감정가 경로와 그 밖 자산은 undefined. 세액 경로는 읽지 않는다.
   */
  listedStockClosingAvg?: number;
  /**
   * 무체재산권(§64·령 §59⑤·규 §19②) 연도별 현재가치 echo — `evaluateIntangibleIp`의 fixed·fixed_yearly·avg3y 경로만 채움.
   * 결과 화면은 이 값만 읽는다(UI 재계산 금지). Σrows.presentValue = presentValueTotal = §64 2호 환산액(취득가액 MAX 비교 전).
   */
  intangibleSchedule?: IntangibleSchedule;
}

/** 무체재산권 연도별 현재가치 표 (규 §19② — 각 연도 수입금액 ÷ (1+10/100)ⁿ) */
export interface IntangibleSchedule {
  mode: IntangibleIncomeMode;
  /** 할인율(%) — 규 §19① */
  discountRatePercent: 10;
  /** 환산 연수 N (20년 한도 반영) */
  years: number;
  rows: {
    /** 평가기준일부터의 경과연수 n (1부터) */
    n: number;
    income: number;
    /** (1+10/100)ⁿ 정확한 소수 문자열 (예: n=3 → "1.331") */
    discountFactor: string;
    /** floor(income ÷ 1.1ⁿ) — 항별 절사 */
    presentValue: number;
  }[];
  incomeTotal: number;
  presentValueTotal: number;
}

// ============================================================
// 추정상속재산 §15 (Design §2-3)
// ============================================================

export type PresumedCategory =
  | "real_estate"      // 부동산 및 부동산권리
  | "deposit"          // 현금·예금·유가증권 인출·처분
  | "other_asset"      // 기타재산
  | "financial_debt";  // 채무 부담 §15①2호 (금융기관 차입금·임대보증금 등 전체 — 키 이름과 달리 금융기관에 한정되지 않음)

/** 통장 거래내역으로 계산한 한 기간의 합계 (상증령 §11①2호) */
export interface PassbookPeriodTotals {
  /** 출금액 합계 */
  withdrawal: number;
  /** 입금액 합계 */
  deposit: number;
  /** 입금액 중 별도 조성된 금전 (인출한 돈의 재입금이 아닌 것) */
  separateDeposit: number;
  /** 소명대상 = 출금 − (입금 − 별도 조성), 음수면 0 */
  netWithdrawal: number;
}

/** 통장 거래내역 계산 결과 echo — 거래내역 원본은 저장하지 않는다 */
export interface PassbookBreakdown {
  /** 기간을 센 기준 상속개시일 (YYYY-MM-DD) — 지금 상속개시일과 다르면 다시 계산해야 한다 */
  deathDate: string;
  within1Y: PassbookPeriodTotals;
  within2Y: PassbookPeriodTotals;
}

/** 채무의 채권자 구분 — institution 국가·지자체·금융기관(부담채무Ⅰ) · other 그 밖의 채권자(부담채무Ⅱ). 별지 제9호서식 부표 4 기입용이고 세액에 쓰지 않는다 */
export type PresumedLender = "institution" | "other";

/** 사용처 1건 — 별지 제9호서식 부표 4(을) ⑤~⑨(채무는 ⑰~㉑). 금액 합계가 그 줄의 사용처 확인 금액이다 */
export interface PresumedUse {
  id: string;
  /** 사용용도 */
  purpose: string;
  /** 사용일자 (YYYY-MM-DD) */
  date: string;
  /** 사용처 소명금액 */
  amount: number;
  /** 소명증빙 */
  evidence: string;
  /** 거래상대방 주민등록번호(사업자번호) */
  payeeId?: string;
  /** 거래상대방 성명(상호) */
  payeeName: string;
  /** 거래상대방과 피상속인의 관계 */
  payeeRelation: string;
}

/** 부표 4(을) 기입용 상세 — 세액은 uses 금액 합계(= 확인 금액)만 영향이 있다 */
export interface PresumedFilingDetail {
  uses?: PresumedUse[];
  /** 채무만 — 채권자 주민등록번호(사업자번호)·상환(예정)일·약정 이자율 */
  creditorId?: string;
  repayDate?: string;
  interestRate?: string;
}

/** 합계 칸 금액의 (을) 기입용 상세 — 재산 소재지(계좌번호)·처분일(인출일)은 표시용이고 기간 판정에 쓰지 않는다 */
export interface PresumedLumpDetail extends PresumedFilingDetail {
  name?: string;
  date?: string;
}

/** 재산별 명세 1행 = 받은 돈 1건 (계약금·중도금·잔금은 각각 1행) */
export interface PresumedDisposalRow extends PresumedFilingDetail {
  id: string;
  /** 재산명 — 채무는 채권자·종류 */
  name: string;
  /** 받은 날 (YYYY-MM-DD) — 채무는 부담한 날 */
  receivedDate: string;
  amount: number;
  verifiedUseAmount: number;
  /** 채권자 구분 — 채무만. 고르지 않아도 계산한다 */
  lender?: PresumedLender;
}

/** 명세 행의 기간 — within_1y·within_2y(1년 초과~2년)만 합산한다. unknown = 날짜 미입력 */
export type PresumedRowPeriod = "within_1y" | "within_2y" | "before_2y" | "on_or_after_death" | "unknown";

export interface PresumedInheritanceItem {
  id: string;
  category: PresumedCategory;
  /** 1년 이내 처분·인출·차입 금액 (원) */
  amountWithin1Y: number;
  /** 1년 초과 ~ 2년 이내 처분·인출·차입 금액 (원) */
  amountWithin2Y: number;
  /** 사용처가 객관적으로 확인된 금액 (1년 이내분 + 1년 초과~2년 이내분) */
  verifiedUseAmount: number;
  /**
   * 그중 1년 이내분의 확인 금액 — 1년 2억만 발동해 소명대상이 1년 이내분뿐인데 1년 초과~2년분에도 금액이 있을 때만 묻는다
   * (`needsVerifiedSplit`). 0도 입력값이고, 묻지 않는 조건에서는 남은 값을 쓰지 않는다.
   */
  verifiedUseAmountWithin1Y?: number;
  /** 재산별 명세 — 위 합계 칸 금액에 더한다. 기간은 상속개시일과 받은 날로 매번 다시 나눈다 */
  rows?: PresumedDisposalRow[];
  /** 합계 칸에 넣은 채무의 채권자 구분 — 채무만 */
  lumpLender?: PresumedLender;
  lumpDetail?: PresumedLumpDetail;
  /** 통장 거래내역으로 계산했을 때의 산출 근거 (현금·예금·유가증권만). 금액 칸 = 이 금액 + 사용자가 더한 유가증권 처분액 */
  passbook?: PassbookBreakdown;
  /** 상속인별 분배 (선택) */
  heirAllocations?: HeirAllocation[];
}

/**
 * 추정 판정 결과 — below_threshold 1년 2억·2년 5억 미만 · needs_split 1년 이내분 확인액 미입력(화면 입력 중에만, 계산은 ⑧·⑫가 막는다)
 * · fully_verified 전액 확인 · below_base 미소명이 기준금액 이하(2002.12.31. 이전은 미만) · added 산입
 */
export type PresumedOutcome = "below_threshold" | "needs_split" | "fully_verified" | "below_base" | "added";

export interface PresumedInheritanceItemResult {
  id: string;
  category: PresumedCategory;
  outcome: PresumedOutcome;
  /** 임계 발동 여부 (1년 2억 OR 2년 5억) */
  thresholdTriggered: boolean;
  /** 1년 이내 금액 (합계 칸 + 명세) */
  amountWithin1Y: number;
  /** 1년 초과~2년 이내 금액 (합계 칸 + 명세) */
  amountWithin2Y: number;
  /** 2년 이내분의 사용처 확인 금액 (합계 칸 + 명세) — 실제로 뺀 금액은 verifiedApplied */
  verifiedUseAmount: number;
  /** 명세 행별 기간 판정 — 명세가 있을 때만 */
  rows?: (PresumedDisposalRow & { period: PresumedRowPeriod })[];
  /** 합계 칸 채무의 채권자 구분 (입력 그대로) */
  lumpLender?: PresumedLender;
  /** 합계 칸의 (을) 기입용 상세 (입력 그대로) */
  lumpDetail?: PresumedLumpDetail;
  /** 소명대상 — 2년 5억 발동 시 1Y + 2Y, 1년 2억만 발동 시 1Y, 임계 미만 시 0 */
  scrutinyAmount: number;
  /** 소명대상에서 실제로 뺀 확인 금액 — 1년 2억만 발동하면 1년 이내분만 */
  verifiedApplied: number;
  /** 미소명 = 소명대상 − verifiedApplied */
  unverifiedAmount: number;
  /** 기준금액 Min(처분금액 × 20%, 2억) — 2003.1.1. 이후 상속개시는 이 금액을 차감한다 */
  baseDeduction: number;
  /** 기준금액 차감 여부 — false면 2002.12.31. 이전 상속개시(상증령 §11④ 종전 문언, 기준 이상이면 미소명 전액) */
  baseDeductionApplied: boolean;
  /** 추정상속재산 가산액 = max(0, 미소명 − baseDeduction) · 2002.12.31. 이전 상속개시는 미소명 < 기준 ? 0 : 미소명 */
  addedAmount: number;
  breakdown: CalculationStep[];
}

// ============================================================
// 채무·공과금·장례비 협의분할 (Design §2-3-1)
// ============================================================

export type DebtCategory =
  | "financial"      // 금융기관 채무
  | "tax"            // 공과금
  | "personal"       // 사적 채무
  | "funeral";       // 장례비

/**
 * 별지 제9호서식 부표 3 ⑧ 공과금종류코드 (뒤쪽 작성방법 3) —
 * 01 국세 · 02 지방세 · 03 공공요금 · 04 과태료/범칙금 · 05 회비 · 06 기타
 */
export type PublicChargeCode = "01" | "02" | "03" | "04" | "05" | "06";

/**
 * 별지 제9호서식 부표 3 ① 채무종류 — 직접 입력한 사적채무의 종류 (뒤쪽 작성방법 2:
 * 「금융채무, 개인사채, 상가 임대보증금 등 채무의 종류」). "other"는 debtKindText를 적는다.
 */
export type PersonalDebtKind = "private_loan" | "shop_lease" | "house_lease" | "other";

export interface DebtItem {
  id: string;
  category: DebtCategory;
  name: string;
  /** 금액 (원). 장례비는 한도 적용 전 금액. */
  amount: number;
  /** 장례비 봉안시설 사용료 여부 (true 시 한도 500만, false 시 한도 1,000만) */
  isBongan?: boolean;
  /** 공과금 종류 — 부표 3 ⑧ 표시 전용(세액과 무관). 고르지 않으면 칸을 비운다 */
  publicChargeCode?: PublicChargeCode;
  /** 사적채무의 종류 — 부표 3 ① 표시 전용(세액과 무관). 고르지 않으면 칸을 비운다 */
  debtKind?: PersonalDebtKind;
  /** debtKind가 "other"일 때 직접 적은 종류 */
  debtKindText?: string;
  /** 협의분할 — 상속인별 변제 분배 */
  heirAllocations?: HeirAllocation[];

  // ===== 상속개시자료 요약 4표 — Table C 채권자/비고 열 (2026-05-28) =====
  /** 채권자 주소 — Table C "채권자 주소 등" 열. */
  creditorAddress?: string;
  /** 채무 발생일 (ISO date) — Table C "비고" 열 "YYYY.M.D. 발생" 형식. */
  incurredDate?: string;
  /**
   * §22 순금융재산 산식의 차감 채무 여부 (사용자 명시 체크).
   * 법령: 상증령 §19④ — §10① 1호로 입증된 금융회사등에 대한 채무만 차감 가능.
   * UI: category !== "financial"이면 체크박스 disabled (resolveFinancialDebt에서 강제 false).
   * - undefined: financial 카테고리 default true / 그 외 default false
   * - true: 명시 — §10① 1호 입증 완료
   * - false: 명시 제외 — 입증 미비 등
   * 본 플래그는 §22 순금융 계산과 물납 한도②(상증령 §73①2호)에만 영향. 채무 본래의 과세가액 차감(§14)은 그대로 작동.
   */
  isFinancialDebtForDeduction?: boolean;
  /**
   * 비거주자 §14②3호 — 사망 당시 국내에 있던 사업장의 장부에 의하여 확인되는 사업상 채무(금융·사적 채무 항목).
   * 켠 것만 비거주자의 과세가액에서 뺀다(`isNonResidentExcludedDebt`). 거주자에게는 영향이 없다.
   */
  isDomesticBusinessDebt?: boolean;
}

// ============================================================
// ============================================================
// 주식 부담부증여 양도소득세 추가 입력 (EstateItem.burdenedGiftStockTransferTax)
// 설계: docs/02-design/features/gift-stock-burdened-transfer-tax.engine.design.md
// ============================================================

/**
 * 주식 부담부증여 양도소득세 함께 계산 — 토글 ON 시 EstateItem(listed_stock/unlisted_stock)에 포함.
 *
 * 납세의무자: 증여자 (소법 §88①1호 — 채무인수분은 유상양도 의제).
 * 자산 종류: listed_stock·unlisted_stock.
 * 양도일=증여일, 취득일=증여자 당초 취득일.
 *
 * §159①1호 주석: 주식 평가는 §63, 취득가액은 §97①1호(실지/환산). 기준시가 안분 경로(K-1~K-3) 미적용.
 * → actual: 클라이언트가 취득가 × B/C 안분 → perShareAcquisitionPrice 주입.
 * → estimated: 환산취득가는 transferPrice(=채무 B) 기반이라 **자동 안분**되지만,
 *   §163⑥4 개산공제 base(취득 당시 기준시가 총액)에는 전체 주식수가 들어가므로
 *   증여재산 평가액 C(`burdenedGiftValuationAmount`)를 별도로 넘겨 B/C를 적용한다 — **상장·비상장 공통**이다.
 *   (종전에는 비상장에만 넘겨 상장 개산공제가 C/B배 과대였다.)
 *
 * - undefined: 토글 OFF (§47① 채무 차감만, 기존 동작)
 * - 객체: 토글 ON
 */
export interface BurdenedGiftStockTransferTaxInput {
  /** 시장구분 — §94①3가목(상장) 또는 §94①3나목(비상장) */
  marketType: "kospi" | "kosdaq" | "konex" | "unlisted";
  /** 증여자 당초 취득일 (§95 보유기간·§104② 기산점·§157 대주주 판정) */
  acquisitionDate: Date | string;
  /**
   * 취득가액 산정 방식.
   * - "actual": 증여자 당초취득가 입력 → 클라이언트가 B/C 안분 후 perShare 주입.
   * - "estimated": §165④ 보충평가(비상장) 또는 §176의2 환산(상장) — 엔진 자동 산출.
   */
  acquisitionMode: "actual" | "estimated";
  /**
   * 실지 모드(actual) 전용: 증여자 당초취득가 합계 (안분 전, 원).
   * acquisitionMode==="actual" 시 validation 필수.
   */
  actualAcquisitionPrice?: number;
  /**
   * 환산 모드(estimated) × 상장 전용: 양도일(=증여일) 직전 1개월 종가평균 (1주당, 원).
   * 시행령 §176의2②1호 환산비율의 **분모** — 미입력이면 환산취득가·개산공제가 둘 다 0이 된다.
   */
  transferDatePriceAvg1Month?: number;
  /**
   * 환산 모드(estimated) × 상장 전용: 증여자 취득일 직전 1개월 종가평균 (1주당, 원).
   * 시행령 §176의2②1호 환산비율의 **분자**.
   */
  acquisitionDatePriceAvg1Month?: number;

  /**
   * 대주주 판정 기준일 — 시행령 §157①(상장)·§167의8①2호(비상장).
   *
   * 조문은 「주식등의 **양도일**이 속하는 사업연도의 직전 사업연도 종료일」이고,
   * 부담부증여의 양도일은 증여일이다. 미입력이면 ④가 **증여일 전년 12/31**을 파생한다.
   * 법인의 사업연도가 역년이 아니면 여기에 직접 입력한다.
   */
  majorJudgmentDate?: string;
  /**
   * 본인 단독 소유주식의 비율 — **% 단위**(예: 1.5 = 1.5%). §157①1호·§167의8①2호 가목.
   * ④가 0.01을 곱해 엔진 decimal(0.015)로 변환한다.
   */
  selfShareRatioPercent?: number;
  /** 본인 단독 시가총액 (원) — §157①2호·§157④1호(직전 사업연도 종료일 최종시세가액). */
  selfMarketCap?: number;
  /** 본인+특수관계인 소유주식 비율 합계가 최대인 경우 (§157①1호 단서) */
  isLargestShareholderGroup?: boolean;
  /** 합산 소유주식의 비율 — **% 단위**. `isLargestShareholderGroup`이 true일 때만 판정에 들어간다. */
  combinedShareRatioPercent?: number;
  /** 합산 시가총액 (원) — `isLargestShareholderGroup`이 true일 때만 판정에 들어간다. */
  combinedMarketCap?: number;
  /**
   * 대주주 여부 — 위 실입력에서 ⑤가 자동 산출해 넣는 **echo 필드**다(직접 토글 없음).
   *
   * 세액을 실제로 가르는 것은 엔진의 §157 자동 판정이고, 이 값은 결과 카드 표시와
   * 자동 판정 불일치 경고에만 쓰인다. 종전에는 이것이 **유일한 대주주 입력**이었으나
   * 판정 근거가 전부 0으로 하드코딩돼 있어 세액에 닿지 못하는 dead input이었다.
   */
  isMajorShareholder?: boolean;
  /**
   * 중소기업 해당 여부 (§104①11나목 10%/20% 분기).
   * 비상장 비대주주: 중소=10%, 비중소=20%.
   */
  isSmallMediumEnterprise?: boolean;

  // ─── 환산 모드(estimated) × 비상장 전용: §165④ 보충적 평가 입력 (B23, 2026-09-30) ───
  //
  // 비상장 환산취득가 = 양도가액(채무인수액) × 취득기준시가 ÷ 양도기준시가이고, 두 기준시가는
  // 소득세법 시행령 §165④의 평가액(1주당 순손익가치·순자산가치 가중평균 + 80% 하한)이다.
  // 종전에는 이 입력 칸이 없어 엔진이 양도기준시가 0으로 읽고 **취득가액 0**으로 계산했다
  // (토글 기본값이 비상장·환산이라 기본 경로가 곧 결함 경로였다).
  // 값 규약은 주식 마법사와 같다 — 1주당 순손익가치(= 1주당 순손익액 ÷ 10%)·1주당 순자산가치(원).
  // 결손·자본잠식은 음수, 0도 적법한 값이다 — 「미입력」은 undefined로만 표현한다.

  /** 양도일(=증여일) 직전 사업연도 1주당 순손익가치 */
  transferYearNetIncomePerShare?: number;
  /** 양도일(=증여일) 직전 사업연도 1주당 순자산가치 */
  transferYearNetAssetPerShare?: number;
  /** 증여자 취득일 직전 사업연도 1주당 순손익가치 */
  acquisitionYearNetIncomePerShare?: number;
  /** 증여자 취득일 직전 사업연도 1주당 순자산가치 */
  acquisitionYearNetAssetPerShare?: number;
  /** **양도(증여) 당시** 평가의 §165④3 순자산가치 단독 평가 사유 — 설정 시 그 시점의 순손익가치를 쓰지 않는다 */
  netAssetOnlyReason?:
    | "liquidation_or_owner_death"
    | "no_business_or_short_or_closed"
    | "consecutive_loss_3y"
    | "stock_holding_company"
    | "remaining_term_under_3y";
  /**
   * **취득 당시** 평가의 §165④3 사유(계획서 `stock-165-4-valuation-followups.plan.md` §14).
   * `null` = 사용자가 고른 «없음». 키 없음(`undefined`) = 종전 레코드 — 사유 칸이 하나였고 양측에 걸렸으므로
   * `netAssetOnlyReason`을 따른다(`burdenedAcquisitionReason`). 저장(JSON)에서 `undefined`는 사라지므로 «없음»은 `null`이다.
   */
  acquisitionNetAssetOnlyReason?: BurdenedGiftStockTransferTaxInput["netAssetOnlyReason"] | null;
  /**
   * 영 §165④1호 괄호 — 부동산등 비율 50% 이상 법인(법 §94①4 다목 법인 요건)이라 순손익가치 2/5 + 순자산가치 3/5.
   * 키 없음(`undefined`)은 «아니오»다 — 이 입력 칸이 생기기 전 레코드도 같은 뜻이라 이관이 필요 없다.
   * 양도·취득 두 평가 시점에 같은 법인이므로 하나다.
   */
  isHeavyRealEstateForValuation?: boolean;
  /** 소득세법 시행규칙 §81④1호 — 같은 사업연도 취득·양도(양도·취득 평가액 동일 시에만 노출) */
  unlistedSameBizYearToggle?: boolean;
  /** §81④1호 전전사업연도 1주당 순손익가치 */
  prePriorYearNetIncomePerShare?: number;
  /** §81④1호 전전사업연도 1주당 순자산가치 */
  prePriorYearNetAssetPerShare?: number;
  /** §81④1호 직전 사업연도 월수 (1~12, 미입력이면 엔진 기본 12) */
  priorBizYearMonths?: number;
}

// ============================================================
// 부담부증여 양도소득세 추가 입력 (EstateItem.burdenedGiftTransferTax)
// 설계: docs/02-design/features/gift-burdened-transfer-tax.design.md §5
// ============================================================

/**
 * 부담부증여 양도소득세 함께 계산 — 토글 ON 시 EstateItem에 포함되는 추가 입력.
 *
 * MVP: 단일 자산 · 상증법 기준시가 모드(valuationMode: "sangjeungbeop_standard" 고정).
 * 취득가액 = 취득시 기준시가 안분(소득세법 시행령 §159①1호).
 *
 * 납세의무자: 증여자 (소득세법 §88 — 채무인수분은 유상양도).
 * 양도일=증여일, 취득일=증여자 당초 취득일.
 *
 * 증여세 엔진(gift-tax.ts)은 이 필드를 읽지 않음 — 양도세 API(/api/calc/transfer) 전용.
 */
export interface BurdenedGiftTransferTaxInput {
  // ===== 전 category 필수 =====
  /** 증여자 당초 취득일 (보유기간·LTHD·단기세율 기준) */
  acquisitionDate: Date;
  /**
   * 취득시 기준시가 — §159①1호 안분 분자.
   * - real_estate_land: 개별공시지가 총액 (원). UI: LandPriceLookupField 필수.
   * - real_estate_building / real_estate_apartment: 건물기준시가 / 공동주택공시가격 (원).
   */
  standardPriceAtAcquisition: number;

  // ===== real_estate_building 전용 =====
  /**
   * 건물의 주택 여부 (real_estate_building만 적용).
   * - true → propertyType:"housing" (비과세·LTHD·중과 활성)
   * - false → propertyType:"building"
   * real_estate_apartment는 항상 housing → 이 필드 불필요.
   * real_estate_land는 항상 land → 이 필드 불필요.
   */
  isHousing?: boolean;

  // ===== housing(isHousing=true or apartment) 전용 =====
  /**
   * 물건의 **일부 지분만** 증여(나머지 지분은 타인 소유) — 1h-G1-6.
   * 이 경로는 지분율·물건 전체 가액 입력이 없어 12억 고가주택 판정이 지분 가액으로 이뤄진다(「소득세법 시행령」 §156①·§160①은
   * 물건 전체 가액 기준). 그래서 ON이면 ⑧이 막고 양도소득세 계산기로 안내한다 — 엔진·API에는 싣지 않는다(④ 비전송).
   */
  isPartialOwnershipGift?: boolean;
  /** 세대 보유 주택 수 (비과세·중과 판정용, 기본 1). 증여자 기준. */
  householdHousingCount?: number;
  /**
   * SR1225-36 — 세대(증여자 기준)의 조합원입주권 · 분양권 수. 비우면 없음. 취득일을 받지 않아 ④가 `undatedRightCount`로 보낸다
   * (권리 목록 행을 만들지 않는다 — 날짜를 지어내지 않는다).
   */
  householdRightCount?: number;
  /** 1세대1주택 여부 (기본 false — 안전 방향, 미입력 시 비과세 미적용). 증여자 기준. */
  isOneHousehold?: boolean;
  /**
   * 양도시(=증여일) 조정대상지역 여부. `undefined` = 사용자가 토글을 만지지 않음 — 증여 주택 주소가 있으면
   * 주소 판정을 따른다(E-1 잔여 A · `giftBurdenedEffectiveIsRegulatedArea`). 만지면 `true`/`false`를 저장한다.
   */
  isRegulatedArea?: boolean;
  /**
   * 증여 주택 소재 법정동이 「동 안 일부 지구만 조정대상지역」일 때 — 지정 지구 안인가(사용자 선언, #2055 후속).
   * 엔진 `regionInDesignatedDistrict`와 같은 값. 미선언 = 지정(모름=불리) + 확인 필요. 주소의 법정동이 바뀌면 지운다
   * (`giftBurdenedDistrictResetPatch`).
   */
  regionInDesignatedDistrict?: boolean;
  /** 중과 가산율 완화 대상 주택인가(「소득세법」 §104⑧ · 2027~2028년 증여) — 없으면 모름. 양도세 계산기 `surchargeReliefHouse`와 같다. */
  surchargeReliefHouse?: "yes" | "no" | "unknown";
  /** 부담부증여 양도소득세를 2027.1.1. 이후 예정신고 · 확정신고하는가(부칙 §14② — 2026.5.10.~12.31. 증여) — 없으면 모름 */
  filedFrom2027?: "yes" | "no" | "unknown";
  /** 취득시 조정대상지역 여부 (거주요건 경과규정 판단) */
  wasRegulatedAtAcquisition?: boolean;
  /**
   * 거주기간 (개월, 정수). 1세대1주택 LTHD 표2 적용 기준.
   * isOneHousehold=true 시 필수(⑧ validation 차단).
   */
  residencePeriodMonths?: number;
  /**
   * 일시적 2주택 비과세 특례.
   * householdHousingCount===2 일 때만 UI 노출.
   * - previousAcquisitionDate: 종전 주택 취득일
   * - newAcquisitionDate: 신규 주택 취득일
   *
   * ⚠️ 엔진(§155①)은 **양도하는 주택(= 이번 증여 주택)을 종전 주택**으로 본다(E-1 정정 — 종전 주석은
   *    신규 주택을 「이번 증여 주택」이라 적어 엔진 판정과 반대였다).
   */
  temporaryTwoHouse?: {
    previousAcquisitionDate: Date;
    newAcquisitionDate: Date;
    /*
     * §155①2호 조정대상지역 일시적 2주택 새 입력 (OH-01 A2b · E-1) — 양도세 폼과 **같은 이름·모양**이다
     * (`lib/calc/temporary-two-house-era-facts.ts` `TemporaryTwoHouseEraFormFields`). ④가 같은 leaf
     * (`toTemporaryTwoHouseEraFacts`)로 펴서 싣는다. 선언은 3-상태("yes"·"no"·""), 날짜는 YYYY-MM-DD 문자열.
     */
    /** 신규 주택 취득일 현재 신규 주택이 조정대상지역 */
    newHouseRegulatedAtAcquisition?: string;
    /** 신규 주택 취득일 현재 종전 주택(증여 주택)이 조정대상지역 */
    prevHouseRegulatedAtNewAcquisition?: string;
    /** 신규 주택 매매계약 체결·계약금 지급일 */
    newHouseContractDate?: string;
    /** 신규 주택으로 세대전원 이사·전입신고한 날 (2호 가목) */
    newHouseMoveInDate?: string;
    /** 신규 주택 취득일 현재 기존 임차인 거주 (2호 단서) */
    newHouseExistingTenant?: boolean;
    /** 전 소유자와 임차인 간 임대차계약 종료일 (2호 단서) */
    newHouseTenantLeaseEndDate?: string;
    /*
     * 신규 주택 소재지 (E-1 잔여 B) — 양도세 계산기는 보유 주택 명부 행 주소에서 법정동코드를 얻는다
     * (`resolveTemporaryTwoHouse` → `newHouseRegionCode`). 이 경로에는 명부가 없어 한 칸을 같은 주소 위젯으로
     * 받는다. 코드가 있으면 엔진이 신규 주택 취득일(계약일) 현재 조정 여부를 선언 대신 코드로 판정한다.
     */
    /** 신규 주택 소재지 지번 주소 — 화면 표시용 */
    newHouseJibun?: string;
    /** 신규 주택 법정동코드 — 소재지 PNU 앞 10자리 */
    newHouseRegionCode?: string;
    /** 신규 주택이 지정 지구 안인가(사용자 선언 — 「동 안 일부 지구만 조정대상지역」 동일 때만 의미). 소재지가 바뀌면 지운다 */
    newHouseInDesignatedDistrict?: boolean;
    /*
     * 신규 주택 **취득 경위** (결정 #43-4) — 이 경로에는 보유 주택 목록이 없어 행의 경위 질문을 받지 못한다. 같은 공용 블록으로 한 번만 받는다.
     * 세 필드는 양도세 폼(`TransferFormData`)과 **같은 이름·모양**이다(`lib/calc/declared-new-house-origin.ts`). 미답(빈 값) = 종전과 같이
     * 취득일 그대로 판정 + 확인 필요(`not_collected`).
     */
    /** 신규 주택 취득 경위 — ""(미답) | 일반·분양권·승계 입주권·원조합원(상가·토지)·원조합원(기존주택)·자가 재건축·모름 */
    newHouseOriginKind?: "" | "general" | "successor_right" | "original_member_house" | "original_member_non_house" | "presale" | "self_rebuild" | "unknown";
    /** 권리 취득일(YYYY-MM-DD) — 의미는 경위마다 다르다 */
    newHouseRightAcquisitionDate?: string;
    /** 승계 입주권 관리처분계획 인가일(YYYY-MM-DD) — 선택 */
    newHouseRightApprovalDate?: string;
    /*
     * §155① 처분기한 예외 (E-1 한계 G3) — 양도세 폼과 **같은 이름**이다. ⑤는 판정 메뉴와 같은 위젯
     * (`TempTwoHouseDeadlineExceptionInputs`), ④는 같은 leaf(`buildTempTwoHouseDeadlineExceptionFacts`).
     * 신규 주택 시·군 코드는 따로 두지 않는다 — 위 `newHouseRegionCode`에서 파생한다(같은 사실 한 칸).
     */
    /** §155⑯ 공공기관·법인 지방이전 특례 선언 */
    publicInstitutionRelocation?: boolean;
    /** §155⑯ 이전한 기관·법인 소재지 지번 — 화면 표시용 */
    relocatedInstitutionJibun?: string;
    /** §155⑯ 이전한 시·군 코드(행안부 표준 10자리 — PNU 앞 5자리 + 0) */
    relocatedSigunguCode?: string;
    /** §155⑱ 처분기한 예외 사유("" = 해당 없음) — 양도세 폼 `disposalDelayReason`과 같은 값 */
    disposalDelayReason?: string;
    /** §155⑱ 「해당 각 호의 매각 등의 방법으로 양도」 — 2022-02-15 전 양도분의 요건. 양도세 폼 `disposalDelayDisposedByThatMethod`와 같은 값 */
    disposalDelayDisposedByThatMethod?: boolean;
  };
  /*
   * ── housing 전용 — 1세대1주택 후속 입력 (E-1 후속) ──
   * 양도세 폼(`TransferFormData`)과 **같은 이름·모양**이다 — ⑤는 같은 위젯(`ExemptionProvisoSection`·
   * `FinalHouseRestartSection`)을, ④⑧은 같은 leaf를 쓴다(`lib/calc/gift-burdened-one-house.ts`).
   * 3-상태 선언은 "yes"·"no"·""(미답), 날짜는 YYYY-MM-DD 문자열. 옛 record에는 없다(미입력으로 읽는다).
   */
  /** §154① 단서 사유 — "" = 해당 없음. 삭제 전 4호(`rental_registration_4ho`)는 OH-38 경과조치 */
  provisoReason?:
    | ""
    | "rental_5yr_residence"
    | "expropriation"
    | "overseas_migration"
    | "overseas_residence"
    | "unavoidable"
    | "pre_designation_contract"
    | "rental_registration_4ho";
  provisoDepartureDate?: string;
  /** 나·다목 「출국일 현재 1주택」("yes"/"no") — 양도세 폼 `provisoDepartureOnlyHouse`와 같은 의미 */
  provisoDepartureOnlyHouse?: "" | "yes" | "no";
  provisoExpropriationDate?: string;
  provisoBusinessApprovalDate?: string;
  provisoRentalLeaseResidenceMonths?: string;
  provisoRentalLeaseStartDate?: string;
  provisoPreContractNoHouse?: boolean;
  proviso4hoBusinessRegDate?: string;
  proviso4hoRentalRegDate?: string;
  proviso4hoRegulatedOneHouse?: "" | "yes" | "no";
  proviso4hoStatus?: "" | "maintained" | "auto_cancelled" | "voluntary_cancelled" | "demolition_cancelled" | "other";
  proviso4hoDuringMandatory?: "" | "yes" | "no";
  proviso4hoRentOver5?: "" | "yes" | "no";
  proviso4hoRentOver5ContractDate?: string;
  proviso4hoGiftSeparated?: boolean;
  /** §154⑤ 단서 최종 1주택 재기산(OH-22) — 보유 중 다른 주택을 처분했는가 */
  finalHouseRestartHistory?: "" | "yes" | "no";
  /** `finalHouseRestartHistory === "yes"`일 때의 처분 목록 */
  finalHouseRestartDisposals?: {
    id: string;
    kind: "" | "transfer" | "gift" | "conversion" | "other";
    date: string;
    temporaryTwoHouse: "" | "yes" | "no";
  }[];
  /*
   * ── 상속받은 자산 (E-1 잔여 D · 「소득세법 시행령」 §154⑧3호 · 「소득세법」 §104②1호) ──
   * 원인·피상속인 취득일(§104②1호)은 토지·비주택 건물에도 쓴다(E-1 한계 G1). 동일세대 통산 3필드는 주택 전용.
   * 양도세 폼(`AssetForm`)과 **같은 이름·모양**이다 — ⑤는 판정 메뉴와 같은 위젯
   * (`InheritedSameHouseholdField`)을, ④는 같은 leaf(`buildSameHouseholdInheritancePayload`)를 쓴다.
   * 「상속받은 주택」이면 위 `acquisitionDate`가 상속개시일이다. 옛 record에는 없다(매매로 읽는다).
   */
  /** 증여자의 당초 취득 원인 — "inheritance"일 때만 ④가 싣는다 */
  acquisitionCause?: "purchase" | "inheritance";
  /** 증여자가 이 자산을 증여받아 취득했는가 — 이월과세(§97의2) 대상이면 ⑧이 막는다(`gift-burdened-received-by-gift.ts`). ④는 싣지 않는다. */
  receivedByGift?: boolean;
  /** 위 증여를 한 사람 — 배우자 · 직계존비속 · 그 밖. */
  receivedGiftFrom?: "spouse" | "lineal" | "other";
  /** 받는 사람(수증자)이 증여자와 같은 세대인가 — 미선택 = 모름. 배우자면 묻지 않는다(`gift-burdened-donee-household.ts`). */
  doneeSameHousehold?: boolean;
  /** 피상속인 취득일 (YYYY-MM-DD) — 「소득세법」 §104②1호 세율 보유기간 기산 */
  decedentAcquisitionDate?: string;
  /*
   * ── 의제취득일(1985.1.1.) 전 상속 자산 (PR-7b-3 · `lib/calc/gift-burdened-pre-deemed.ts`) ──
   * 시가 평가면 취득가액 = max(① 상증법 평가액, ② §164④ 가액, ③ 환산취득가액) × 채무비율, 기준시가 평가면 의제취득일 기준시가 × 채무비율.
   * 의제취득일 기준시가는 위 `standardPriceAtAcquisition` 칸(범위 안이면 라벨이 「의제취득일」)이나 토지 등급 환산이다. 옛 record에는 없다.
   */
  /** ① 상속개시일 현재 상증법 평가액(상속세 신고·결정가액) — 시가 평가(3자 max)에서만 쓴다 */
  reportedValueAtInheritance?: number;
  /** ①·② 모두 확인할 수 없음 선언 — 시가 평가에서 ③만으로 계산하려면 필수(계산기 E-1과 같다) */
  preDeemedClauseAUnconfirmed?: boolean;
  /** 토지 §164④ 등급 환산 — 양도세 계산기 `Pre1990FormSlice`와 같은 이름(같은 위젯 `Pre1990LandValuationInput`) */
  pre1990Enabled?: boolean;
  pre1990PricePerSqm_1990?: string;
  pre1990PricePerSqm_atTransfer?: string;
  pre1990Grade_current?: string;
  pre1990Grade_prev?: string;
  pre1990Grade_atAcq?: string;
  pre1990GradeMode?: "number" | "value";
  /*
   * 비주택 건물(상가) §164⑥ 취득당시 기준시가(PR-7b-3b · 사용자 결정 Q-38) — 양도세 계산기 `cb*` 8칸과 같은 물리량.
   * 8칸이 다 차면 그 값이 시가 평가의 ②, 기준시가 평가의 의제취득일 기준시가다(Q-27). `cb` 접두어는 위 전환사채 필드가 쓴다.
   */
  c164ExclusiveArea?: string;
  c164SharedArea?: string;
  c164LandArea?: string;
  /**
   * 이 상가의 기준시가 최초 고시일(YYYY-MM-DD, 선택 · 리뷰 2026-11 G-12 (b)) — **화면 전용**이다. 엔진·④ payload·⑧에 싣지 않는다:
   * 취득시가 늘 의제취득일(1985.1.1.)이라 어떤 최초 고시보다 앞서 구간 판정에 무관하고, P_A 산식(`computeCommercial164_6StdPrice`)은 날짜를 쓰지 않는다.
   * 최초고시 시점 조회 기준일·라벨만 따른다. 비면 종전 의미 2005-01-01로 표시한다(`giftBgCommercial164FirstDateOf`) — 세액에 영향이 없는 표시 fallback.
   */
  c164FirstDisclosureDate?: string;
  /** 최초고시 ㎡당 호별고시가 */
  c164UnitPriceAtFirst?: string;
  /** 취득시(의제취득일 1985.1.1.) 개별공시지가(원/㎡) */
  c164LandPricePerSqmAtAcq?: string;
  /** 최초고시시 개별공시지가(원/㎡) */
  c164LandPricePerSqmAtFirst?: string;
  /** 취득시(의제취득일) 건물 기준시가 총액 — §164⑥ 단서 · §164⑤ 준용 */
  c164BuildingStdPriceAtAcq?: string;
  c164BuildingStdPriceAtFirst?: string;
  /** 취득시 건물 기준시가를 §164⑤ 준용으로 산정했음 — 8칸을 채웠으면 필수(양도세 계산기 `cbAcqBuildingStdBy164_5`) */
  c164AcqBuildingStdBy164_5?: boolean;
  /** 「소득세법 시행령」 §154⑧3호 — 상속개시 당시 피상속인과 동일세대 */
  decedentSameHouseholdBeforeInheritance?: boolean;
  /** §154⑧3호 — 상속개시 전 동일세대 거주·보유 개시일 (YYYY-MM-DD) */
  decedentCohabitationHoldingStartDate?: string;
  /** §154⑧3호 — 상속개시 전 동일세대 거주 개월 (정수 문자열) */
  decedentCohabitationResidenceMonths?: string;
  /**
   * 「소득세법 시행령」 §155⑳ 장기임대주택 보유자 거주주택 특례 (E-1 잔여 C · I-4 §155㉓ 말소일 포함).
   * 양도세 계산기 자산(`AssetForm.rentalHousingException`)과 **같은 모양**이다 — ⑤는 같은 카드
   * (`RentalHousingExceptionSection`), ④⑧은 같은 leaf(`toRentalHousingExceptionApi`·`validateRentalHousingException`)를
   * `lib/calc/gift-burdened-rental-exception.ts`의 어댑터로 부른다. 옛 record에는 없다(특례 미적용).
   */
  rentalHousingException?: AssetForm["rentalHousingException"];
  /*
   * ── housing 전용 — 「소득세법 시행령」 §155의3 상생임대주택 (E-1 한계 G2) ──
   * 판정 메뉴 운반 상자(`OneHouseJudgmentExtraFields`)와 **같은 이름·모양**이다 — ⑤는 같은 위젯
   * (`WinWinRentalSpecialField`), ④⑧은 같은 leaf(`buildWinWinRentalPayload`·`winWinRentalFieldErrors`)를 쓴다.
   * 옛 record에는 없다(특례 미적용).
   */
  /** 특례 적용 선언 */
  winWinRentalSpecial?: boolean;
  /** ①1호 상생임대차계약 체결일 (YYYY-MM-DD) */
  winWinRentalContractDate?: string;
  /** ①1호 직전임대차 대비 증가율(%) — 문자열 */
  winWinRentalIncreaseRatePct?: string;
  /** ①2호 직전임대차 임대기간(개월) — 정수 문자열 */
  winWinRentalPriorLeaseMonths?: string;
  /** ①3호 상생임대차 임대기간(개월) — 정수 문자열 */
  winWinRentalLeaseMonths?: string;
  /** ①3호 임대기간이 종료된 날 (YYYY-MM-DD) — 2026 개정 양도기한 산정용 */
  winWinRentalLeaseEndDate?: string;
  /*
   * ── housing 전용 — 「소득세법 시행령」 §155④⑤ 합가 (E-1 한계 G4) ──
   * 양도세 폼과 **같은 이름**이다 — ⑤는 같은 위젯(`MergeDateSection`), ④는 같은 leaf(`buildMergeFacts`).
   * 세대 주택 수 2 이상일 때만 쓴다. 옛 record에는 없다(특례 미적용).
   */
  /** §155⑤ 혼인합가일 (YYYY-MM-DD) */
  marriageDate?: string;
  /** §155④ 동거봉양 합가일 (YYYY-MM-DD) */
  parentalCareMergeDate?: string;
  /** 동거봉양 합가일 현재 직계존속 연령 요건(결정 #9) — 양도세 폼 `parentalCareParentAge`와 같은 값. 미선택(`""`·`undefined`) = 모름 */
  parentalCareParentAge?: "" | "over_60" | "care_benefit" | "none";
  /** §155④⑤ 합가 후 세대 내 먼저 양도하는 주택 */
  isFirstTransferredInMerge?: boolean;

  // ===== real_estate_land 전용 =====
  /** 비사업용 토지 여부 (중과 +10%p 적용) */
  isNonBusinessLand?: boolean;
  /** 양도 당시 지정지역(§104의2②) 선언 — 비사업용 토지 8호 유예(양도 2009.3.16.~2015.12.31.) 판정용. 미선언 = 모름(중과 유지 + 확인 필요) */
  isDesignatedArea?: boolean;

  // ===== 공통 선택 =====
  /**
   * 미등기 양도 여부 (기본 false).
   * true 시 LTHD 배제 + 중과세율 70% 적용.
   */
  isUnregistered?: boolean;

  // ===== K-4/K-5 취득가액 실지·환산 모드 (§159①1호 게이트) =====
  /**
   * @deprecated 평가 방식은 **증여세 평가에서 파생**한다(1h-G1-2 · 결정 #23) — `lib/calc/gift-burdened-valuation-basis.ts`
   * `giftBurdenedValuationBasis`가 ⑤·④·⑧ 단일 소스다. 시가·감정가·매매사례가로 평가 → 시가 평가(K-4/K-5), 보충적 평가 → 기준시가 안분
   * (K-1~K-3). **새 기록에는 쓰지 않으며, 옛 기록의 값은 읽지 않는다**(⑤가 옛 값과 지금 파생 방식이 다르면 고지만 한다).
   * - "sangjeungbeop_standard": 상증법 기준시가 안분 (K-1~K-3)
   * - "sangjeungbeop_market":   시가 평가 → 실지 또는 환산 (K-4/K-5)
   */
  valuationMode?: "sangjeungbeop_standard" | "sangjeungbeop_market";

  /**
   * @deprecated 시가 평가 시 분모 C의 시가항은 증여재산 평가의 시가·감정가·매매사례가에서 파생한다(1h-G1-2 · 결정 #23). 옛 독립 입력 —
   * 읽지 않는다(⑤가 보충적 평가로 파생되는 옛 기록에서 «쓰지 않는다» 고지만 한다).
   */
  marketValueAtTransfer?: number;

  /**
   * 취득가액 산정 방식 (sangjeungbeop_market 선택 시 필수).
   * - "actual":    실지취득가액 안분 (K-4)
   * - "salesCase": 매매사례가액 (K-6 — 소령 §176의2③1호, 취득일 전후 3개월)
   * - "appraisal": 감정가액 (K-7 — 소령 §176의2③2호, 취득일 전후 3개월 · 신축·증축 5년 이내면 §114조의2 가산세)
   * - "converted": 환산취득가액 §176의2②2호 (K-5)
   * 소법 §97①1호나목 「매매사례가액, 감정가액 또는 환산취득가액을 순차적으로 적용」 — 양도세 화면과 같은 enum이다.
   */
  acquisitionMethod?: "actual" | "salesCase" | "appraisal" | "converted";

  /**
   * 매매사례가액·감정가액 (원) — K-6/K-7 전용, 건물+토지 통합 **한 칸**(증여 category에 general_building 없음).
   * 토지는 ④가 `presumedLandAcquisitionPrice`로, 그 밖은 `presumedAcquisitionTotal`로 싣는다(엔진이 건물 몫을
   * 취득시 기준시가 비율로 나눈다). acquisitionMethod가 "salesCase"·"appraisal"일 때 필수.
   */
  presumedAcquisitionTotal?: number;

  /**
   * 증축한 부분의 감정가액 (원) — K-7 × **증축**(85㎡ 초과·5년 이내) 전용. 「소득세법」 §114조의2① 가산세 base(증축한 부분에 한정).
   * 위 `presumedAcquisitionTotal`과 같은 기준(물건 전체·채무 안분 전)으로 입력하고 엔진이 채무비율을 곱한다. 건물 전체로 대신하지 않는다.
   * ④가 `presumedExtensionAppraisalValue`로 싣는다. 계획서 docs/00-pm/burdened-gift-appraisal-extension-penalty.plan.md §2
   */
  presumedExtensionAppraisal?: number;

  /**
   * 실지 취득가액 합계 (원) — K-4 전용, 건물+토지 통합 입력.
   * 증여 category에는 general_building 없음 → 분리입력 불요, 합계 단일 필드.
   * acquisitionMethod==="actual" 시 필수.
   */
  actualAcquisitionTotal?: number;

  /**
   * 타입 호환용: 양도세 엔진 actualLandAcquisitionPrice (증여세 탭에서는 미사용).
   * buildGiftBurdenedTransferBody에서 건물분과 통합하여 전송.
   */
  actualLandAcquisitionPrice?: number;

  /**
   * 타입 호환용: 양도세 엔진 actualBuildingAcquisitionPrice (증여세 탭에서는 미사용).
   * buildGiftBurdenedTransferBody에서 actualAcquisitionTotal로 통합 전송.
   */
  actualBuildingAcquisitionPrice?: number;

  /**
   * 자본적 지출 (원) — K-4 실지 모드 시 선택입력. body 최상위 capitalExpenditure.
   * K-5 환산 모드에서는 §176의2②2호 적용 → 무시됨.
   */
  capitalExpenditure?: number;

  /**
   * 양도비용 (원) — K-4 실지 모드 시 선택입력. body 최상위 transferExpense.
   * K-5에서는 개산공제 §163⑥(3%)가 대신 적용되므로 무시됨.
   */
  transferExpense?: number;

  /**
   * @deprecated 토지 양도시 기준시가는 증여재산 평가의 «보충적 평가(개별공시지가 총액)» `item.standardPrice` 한 칸이다(1h-G1-2).
   * 옛 칸은 ㎡당 공시지가를 받아 ④가 총액처럼 엔진에 실었다(취득가액이 단가×수만큼 부풀어 세액 0 — 단위 결함). 읽지 않는다.
   */
  landStdPriceAtTransfer?: number;

  // ===== §114조의2 신축·증축 환산 5% 가산세 (K-5 환산 + 건물 전용) =====
  /**
   * 증여자가 신축·증축한 건물 여부. true + K-5 환산 + 취득(증축)일~양도 5년 이내 시
   * 건물 환산취득가액 × 5% 가산세(소득세법 §114조의2). land·K-4 실지·표준 모드는 미발동.
   * real_estate_building(isHousing 무관)·real_estate_apartment 전용 — real_estate_land 미적용.
   */
  isSelfBuilt?: boolean;
  /**
   * 신축/증축 구분. "new"(신축) | "extension"(증축).
   * Phase 1은 신축("new")만 지원 — 증축(85㎡ 초과·증축부분 한정 base)은 Phase 2 SCOPE OUT.
   */
  buildingType?: "new" | "extension";
  /**
   * 신축일(=취득일) 또는 증축일. §114조의2 5년 기산점. isSelfBuilt=true 시 필수(⑧ validation).
   */
  constructionDate?: Date;
  /**
   * 증축 바닥면적 합계(㎡) — buildingType="extension" 시 85㎡ 초과 판정용. Phase 2.
   */
  extensionFloorArea?: number;
  /**
   * 증축부분 취득시(증축완공시) 기준시가 총액(원) — buildingType="extension" 시 필수.
   * §114조의2① "증축한 부분에 한정" 환산취득가 산출 분자. 소령 §176의2②2호.
   * Phase 2 신규. land·K-4 실지·신축·표준 모드에서는 미사용.
   */
  extensionStdPriceAtAcquisition?: number;
  /**
   * 일체 주택(아파트·주택) **신축** × 환산·감정가액 — §114조의2 가산세 base 를 「해당 건물」분으로 구하는 입력(V-7 · `bg-housing-114-2-building-base.plan.md`).
   * 양도세 계산기 `selfBuiltHousing`과 같은 규칙(⑤·④·⑧ 공용 leaf `lib/calc/gift-burdened-self-built-housing.ts`). 양도 당시 토지 기준시가 = 양도 당시 ㎡당 공시지가 × 같은 토지 면적.
   */
  selfBuiltHousing?: {
    landPricePerSqmAtAcquisition?: number;
    landArea?: number;
    buildingStdPriceAtAcquisition?: number;
    landPricePerSqmAtTransfer?: number;
    buildingStdPriceAtTransfer?: number;
    /** 감정평가서에 구분 표시된 건물 감정가액(물건 전체) — 감정가액(K-7)이고 `appraisalNoSplit`이 아닐 때 */
    buildingAppraisalValue?: number;
    /** 감정평가서에 건물 가액이 구분 표시되어 있지 않다 — 취득 당시 토지·건물 기준시가 비율로 나눈다 */
    appraisalNoSplit?: boolean;
  };
}
