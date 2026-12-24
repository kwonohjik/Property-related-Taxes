/**
 * 비상장주식 V2 평가 — 별지 부표3 완전 재현 (Phase 2~4)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation.engine.design.md
 * Legal Verification: docs/02-design/features/inheritance-unlisted-stock-valuation.legal-verification.md
 *
 * 분리 사유: inheritance-gift.types.ts 800줄 정책 준수 (2026-05-22)
 * Barrel re-export로 inheritance-gift.types.ts 호환 보존.
 */

/**
 * §54④ 순자산가치만 적용 사유 (V2 — 4호 삭제 반영, 5종)
 *   KoreanLaw 검증 2026-05-22: 4호 삭제 / 5호 = 자산 중 주식 80% 이상
 */
export type UnlistedNetAssetOnlyReason =
  | "liquidation"        // 1호: 청산·해산·합병 (무조건)
  | "lt3y"               // 2호: 사업개시 3년 미만·휴·폐업 (무조건)
  | "real_estate_80"     // 3호: 부동산 80% 이상 (단서: 가중평균 < 순자산일 때만)
  | "stock_holding_80"   // 5호: 주식등 80% 이상 (단서: 가중평균 < 순자산일 때만)
  | "remaining_3y";      // 6호: 잔여 존속기한 3년 이내 (무조건)

/**
 * §53⑧ 최대주주 할증평가 배제 사유 — 공용 StockPremiumExclusionReason alias (상장·비상장 단일 타입).
 * 라벨 단일 출처: lib/tax-engine/data/stock-premium-exclusion-labels.ts
 */
export type { StockPremiumExclusionReason } from "./stock-premium-exclusion.types";
import type { NetAssetAdjustmentRow } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type {
  StockPremiumExclusionReason,
  Section53_8_2Input,
} from "./stock-premium-exclusion.types";
export type UnlistedPremiumExclusionReason = StockPremiumExclusionReason;

/** 자본금 변동 (환산주식수 산정) — 상증규 §17의3⑤ */
export interface UnlistedCapitalChange {
  /**
   * paid_in 유상증자 / free_issue 무상증자 / capital_reduction 유상감자 / free_reduction 무상감자.
   * 감자(capital_reduction·free_reduction)는 §17의3⑤ 2호 환산식에서 −주식수.
   * 순손익액 조정(§56⑤)은 유상(paid_in·capital_reduction)에만 적용 — 무상(free_*)은 미적용.
   */
  changeType: "paid_in" | "free_issue" | "capital_reduction" | "free_reduction";
  /** 변동일. 새 행 추가 시 빈값(undefined)으로 시작 — 사용자가 직접 입력해야 함. validate가 미입력 차단. */
  changeDate: Date | undefined;
  sharesIssued: number;
  /** 유상증자 1주당 납입금액 (액면가가 아닐 수 있음 — §56⑤1호) */
  pricePerShare?: number;
}

/** 사업연도별 가산·차감 항목 (별지 부표3 6쪽 ①~㉒) — §56④ 매핑 */
export interface FiscalYearAdjustment {
  /** 사업연도 표기 (예: "2023.1.1.~12.31.") */
  fiscalYearLabel: string;
  /** 사업연도 종료일 */
  fiscalYearEndDate: Date;
  /**
   * 사업연도 개시일 (§17의3② 1년 미만 사업연도 연환산용).
   * 미입력 시 12개월 가정(종료일−1년+1일) — 회귀 0.
   * 신설법인 첫 사업연도·결산기 변경 등 1년 미만 시 입력하면 순손익액 1년 환산.
   */
  fiscalYearStartDate?: Date;
  /** ① 각 사업연도 소득금액 (법인세법 §14) */
  taxableIncome: number;

  // 가산 항목 (②~⑦) — §56④ 1호 가~마
  addRefundInterest?: number;          // ② 국세·지방세 환급금 이자 (§18 4호)
  addLossFromDividend?: number;        // ③ 수입배당금 익금불산입 (§18의2·§18의4)
  addCarriedDonation?: number;         // ④ 이월 기부금 손금산입 (§24⑤)
  addCarriedCarPayment?: number;       // ⑤ 이월 업무용승용차 손금산입 (§27의2 ③·④)
  addForexValuationGain?: number;      // ⑥ 외화환산이익 (§56④1라)
  addOtherByOrdinance?: number;        // ⑦ 기타 (§56④1마)

  // 차감 항목 (⑧~㉒) — §56④ 2호 가~마
  subCorporateTax?: number;            // ⑧ 당해 사업연도 법인세 (§56④2가)
  subAdditionalTaxes?: number;         // ⑨ 법인세 감면액·농특세·지방소득세 (§56④2가)
  subFines?: number;                   // ⑩ 벌금·과료·과태료·가산금·체납처분비 (§21 3호·4호)
  subCompulsoryPublicCharges?: number; // ⑪ 법령상 의무 아닌 공과금 손금불산입 (§21의2)
  subPunitiveDamages?: number;         // ⑫ 징벌적 손해배상금 (§21의2·§27)
  subWithholdingPenalty?: number;      // ⑬ 징수불이행 세액 (§56④2나)
  subExcessiveExpenses?: number;       // ⑭ 과다경비 손금불산입 (§24~§28)
  subDonationExcess?: number;          // ⑮ 기부금 한도초과 (§24)
  subEntertainmentExcess?: number;     // ⑯ 기업업무추진비 한도초과 (§25 — 구 「접대비」)
  subNonBusinessExpenses?: number;     // ⑰ 업무무관 비용 (§27)
  subNonBusinessCarExpenses?: number;  // ⑱ 업무용승용차 비용 손금불산입 (§27의2)
  subInterestPayment?: number;         // ⑲ 지급이자 손금불산입 (§28)
  subDepreciationShortage?: number;    // ⑳ 감가상각 시인부족액 (§56④2라)
  subForexValuationLoss?: number;      // ㉑ 외화환산손실 (§56④2마)
  subOtherByOrdinance?: number;        // ㉒ 기타 (§56④2다·§136)
}

/** 순자산가액 계산 입력 (별지 부표3 2~3쪽) — §55① + §17의2 1~4호 매핑 */
export interface UnlistedNetAssetCalculation {
  // 자산총액 (가) — §17의2 1·2호
  bsTotalAssets: number;            // ① 재무상태표상 자산가액
  assetValuationDelta: number;      // ② 평가차액 (§60·§66 평가가액 − 장부)
  corpTaxReservedAmount: number;    // ③ 법인세법상 유보금액
  paidInCapitalIncrease: number;    // ④ 유상증자 등 (유상감자는 음수)
  otherEarnedRights: number;        // ⑤ 평가기준일 현재 지급받을 권리 확정 가액 (§17의2 1호)
  prepaidExpenses: number;          // ⑥ 선급비용 + 법인세령 §24①2호바목 무형자산 (§17의2 2호 — 자산 차감)
  preGiftRetainedEarnings: number;  // ⑦ 증자일 전의 잉여금 유보액 (차감)

  // 부채총액 (나) — §17의2 3·4호
  bsTotalLiabilities: number;       // ⑨ 재무상태표상 부채액
  corporateTaxPayable: number;      // ⑩ 법인세 (§17의2 3호 가)
  farmingSurtax: number;            // ⑪ 농어촌특별세 (§17의2 3호 가)
  localIncomeTax: number;           // ⑫ 지방소득세 (§17의2 3호 가)
  dividendPayable: number;          // ⑬ 평가기준일 현재 확정 배당금·상여금 (§17의2 3호 나)
  retirementProvision: number;      // ⑭ 임원·사용인 전원 퇴직 시 퇴직급여 추계액 (§17의2 3호 다)
  otherProvision: number;           // ⑮ 기타 — 재무상태표 부채에 없는 지급의무 확정액 등 (§17의2 3호 나 · 4호 단서 가)
  reserveExcluded: number;          // ⑯ 제준비금 부채 차감 (§17의2 4호 본문)
  allowanceExcluded: number;        // ⑰ 제충당금 부채 차감 (§17의2 4호 본문)
  deferredTaxAdjustment: number;    // ⑱ 기타 (이연법인세대 등)

  // 보험사업 단서 — §17의2 4호 나·다 (⑨에 들어 있지 않은 금액만, optional)
  insuranceReservePolicy?: number;
  insuranceExtraordinaryReserve?: number;
  insuranceSurrenderReserve?: number;

  // ===== PR-N: 3쪽 평가차액 행 단위 입력 (UI 통합 v3) =====
  /**
   * 평가차액 자산·부채 행 단위 입력 (3쪽 5.평가차액).
   * 자산·부채는 `category` 필드로 단일 배열에 통합 저장.
   * 미입력 시 `assetValuationDelta` 총액 사용 (3중 패턴 fallback).
   *
   * 엔진 진입점(`unlisted-orchestrator.ts`)이 `resolveEvaluationDelta()`를 호출하여
   * 자산·부채 행의 **차액(자산 합 − 부채 합)**을 `assetValuationDelta`에 주입.
   * 별지 양식 2쪽 4.가.② "평가차액" 항목과 1:1 매핑.
   *
   * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-ui-integration.plan.md §2-1
   */
  evaluationDeltaRows?: import("@/lib/tax-engine/property-valuation/evaluation-delta").EvaluationDeltaRow[];

  /**
   * ③ 유보금액 행 단위 입력 (PR-0c · D-8) — 제50호(을) 과목별 기말잔액 + 처리(㉠/㉡/㉢/포함).
   * 행이 있으면 ③ = 「포함」 행 합(`resolveCorpTaxReserved`), 없으면 `corpTaxReservedAmount` 총액.
   */
  corpTaxReservedRows?: import("@/lib/tax-engine/property-valuation/corp-tax-reserved").CorpTaxReservedRow[];
  /** ⑤·⑥·⑩~⑰ 칸별 행 단위 입력 — 행이 있는 칸은 총액 대신 행 합(`withResolvedNetAssetAdjustments`) */
  adjustmentRows?: NetAssetAdjustmentRow[];
}

/** 비상장주식 V2 평가 입력 (별지 부표3 양식 1:1 매핑) */
export interface UnlistedStockValuationInput {
  // === 1쪽: 평가대상 비상장법인 ===
  corpName: string;
  representative?: string;
  /** 사업자등록번호 (제1쪽 1번 — 표시 전용, 계산 무관) */
  businessRegistrationNumber?: string;
  /** 자본금 (제1쪽 1번 — 표시 전용, 계산 무관) */
  capital?: number;
  /**
   * 사업개시일 — 처음으로 재화·용역을 공급한 날(§54④2호 자동 판정 입력 · U-10).
   * 화면 초기값은 비어 있다(⑧ 필수 · ⑫ z.coerce.date() 필수). 미입력이면 엔진은 자동 판정하지 않는다.
   */
  businessStartDate?: Date;
  evaluationDate: Date;                  // 평가기준일 (상속개시일 or 증여일)
  faceValuePerShare: number;             // 1주당 액면가액
  totalShares: number;                   // 발행주식총수 (평가기준일 현재)
  ownedShares: number;                   // 피상속인·수증인 소유 주식수

  /** §54① 본문 괄호 부동산과다보유법인 여부 — 소법 §94①4호다목 (자산 50% 이상). 사용자 ON/OFF 직접 지정. */
  isRealEstateHeavy: boolean;

  /**
   * §22② 최대주주 해당 여부 (금융재산 상속공제 배제 토글).
   * true  = 최대주주 해당 → 이 비상장주식을 §22 금융재산 상속공제 대상금액에서 제외 (법 §22②).
   * false/undefined = 미해당 → §22 포함 (비상장 default).
   * resolveFinancialEligibility가 본 값을 최우선 가드로 참조한다.
   * ※ §22②(금융재산공제 배제)는 §63③(할증평가 ×120%, isMaxShareholder)와 다른 개념.
   */
  isSection22MajorShareholder?: boolean;

  /** §54④ 순자산 단독 평가 사유 — 해당하는 사유 전부(정본). 빈 배열 = 켰지만 미선택(⑧·⑫ 차단). 읽기는 `netAssetOnlyReasonsOf` */
  netAssetOnlyReasons?: UnlistedNetAssetOnlyReason[];
  /** §54④ 단일 사유 — 저장분·이력·PDF 자동 입력 호환용. 직접 읽지 말고 `netAssetOnlyReasonsOf`를 쓴다 */
  netAssetOnlyReason?: UnlistedNetAssetOnlyReason;

  /** 3개년 사업연도 가산·차감 (인덱스 0=1년전 ×3, 1=2년전 ×2, 2=3년전 ×1) */
  fiscalYears: [FiscalYearAdjustment, FiscalYearAdjustment, FiscalYearAdjustment];

  /** 자본금 변동 (유상증자·무상증자·감자) — §56③·⑤ */
  capitalChanges: UnlistedCapitalChange[];

  /** 순자산가액 계산 입력 */
  netAssetValueRaw: UnlistedNetAssetCalculation;

  /** §55③ 3호 결손법인 — 평가기준일 직전 3년 계속 결손 → 영업권 자동 0 */
  isContinuousLossLastThreeYears: boolean;

  /** 비상장주식 §54① 환원율 (기본 0.10 — 상증규 §17) */
  capitalizationRate: number;

  /** 영업권 §59② 이자율 (기본 0.10 — 상증규 §19①). 통상 환원율과 동일 */
  goodwillRate?: number;

  /**
   * PR-0d 영업권 보완 입력(D-13) — 미입력이면 종전과 같다(「아」 0 · 2호면 영업권 배제 · 법인 사업연도 금액만).
   * 판정·연혁 게이트: lib/tax-engine/property-valuation/goodwill-section-55-3-2.ts
   */
  goodwillInputs?: UnlistedGoodwillInputs;

  /**
   * PR-P (§54③): 평가법인이 다른 비상장주식 10% 이하 보유 시 이동평균법 취득가액 갈음 옵션.
   * 미입력·빈 배열 → 옵션 미적용.
   * Plan: docs/00-pm/inheritance-unlisted-stock-other-holdings-section-54-3.plan.md
   */
  otherUnlistedHoldings?: import("@/lib/tax-engine/property-valuation/other-unlisted-holdings").OtherUnlistedHolding[];

  /**
   * PR-K (§54⑥): 평가심의위원회 신청 옵션 (70~130% 4방법).
   * 미입력 → 옵션 미적용. 참고용 메타로만 동작 — 본 결과 무변경.
   * Plan: docs/00-pm/inheritance-unlisted-stock-evaluation-committee-section-54-6.plan.md
   */
  evaluationCommittee?: import("@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6").EvaluationCommitteeInput;

  /**
   * PR-G (§56②): 추정이익 갈음 옵션 — 둘 이상 평가기관의 1주당 추정이익 평균가액으로
   * 순손익가치(⑤) 갈음. 미입력 → 옵션 OFF(현행 가중평균 경로).
   * Plan: docs/00-pm/inheritance-unlisted-stock-estimated-profit-section-56-2.plan.md
   */
  estimatedProfit?: import("@/lib/tax-engine/property-valuation/estimated-profit-section-56-2").EstimatedProfitInput;

  /**
   * PR-L (§63②1호): 기업공개 준비 중 법인 평가 옵션.
   * 평가기준일이 [유가증권신고일 − 6개월(상속)/3개월(증여), 거래소 상장 전) 윈도우에 있으면
   * 최종 1주당 평가액(§54)을 MAX(공모가격, §54 보충적평가)로 교체. 미입력 → 옵션 OFF(현행 §54).
   * Plan: docs/00-pm/inheritance-unlisted-stock-pre-ipo-listing-section-63-2.plan.md
   */
  preIpoListing?: import("@/lib/tax-engine/property-valuation/pre-ipo-listing-section-63-2").PreIpoListingInput;

  /**
   * 자기주식 보유 시 평가방법 (상증령 §54②·§55① + 재재산-1494·재산-240).
   * undefined = 자기주식 없음(현행 동작 100% 보존).
   *   - temporary_holding(일시보유): 자기주식을 1주당 평가액(X)으로 재평가해 자산 가산 → 자기참조 평가.
   *   - cancellation(소각·감자): 발행주식총수에서 차감(N−t), 자산 미포함.
   * Plan/Design: docs/02-design/features/inheritance-unlisted-stock-treasury-stock.*
   */
  treasuryStock?: {
    shares: number; // 자기주식수 (0 < shares < totalShares)
    purpose: "temporary_holding" | "cancellation";
  };

  /**
   * 합병 후 3년 미경과 합병법인 순손익액 합산 (상증통 63-56…12 제2호·서면4팀-1071·재재산-181).
   * undefined = 합병 없음(현행 fiscalYears 기반 순손익 경로 100% 보존).
   * 설정 시 1주당 순손익액(사)을 합병법인+피합병법인 합산값으로 대체 → 연환산(§17의3②) skip.
   * Design: docs/02-design/features/unlisted-net-income-fiscal-year-change.engine.design.md
   */
  mergerContext?: import("@/lib/tax-engine/types/merger-net-income.types").MergerNetIncomeContext;

  // === 할증평가 §63③ ===
  isMaxShareholder: boolean;
  /**
   * 회사 규모. §63③ + §53⑥⑦⑧ 9호:
   *   - small: 중소기업 → 할증 배제 ×100%
   *   - medium: 중견기업(매출 5천억 미만) → 할증 배제 ×100% — 평가기준일 2023.1.1. 이후만
   *     (상증법 법률 제19195호 부칙 §2). 그 전은 ×120% (U-04)
   *   - large: 일반기업 → ×120% (할증 적용)
   */
  companySize: "small" | "medium" | "large";
  /**
   * 최대주주등이 발행주식총수등의 100분의 50을 초과 보유하는가 — 평가기준일 2000.1.1.~2019.12.31.에만 가산율이 갈린다
   * (`isOver50InputRequired`). 3-state(미선택=undefined, 기본값 없음). 그 밖의 평가기준일에는 쓰이지 않는다.
   */
  isMaxShareholderOver50?: boolean;
  /** §53⑧ 배제 사유 (수동 선택 — 1·9호 자동 외). undefined=none */
  premiumExclusionReason?: StockPremiumExclusionReason;
  /** §53⑧2호 전부매각 보조입력 — premiumExclusionReason==="all_sold_within_6m" 시에만 */
  section53_8_2?: Section53_8_2Input;
}

/** 사업연도별 산출 결과 (별지 6쪽 다·라·마·바·사) */
export interface FiscalYearBreakdown {
  label: string;
  taxableIncome: number;
  addTotal: number;                  // 가산 합계 (②~⑦)
  subTotal: number;                  // 차감 합계 (⑧~㉒)
  adjustedNetIncome: number;         // 다. 순손익액 (= ① + 가산 − 차감)
  capitalIncreaseAdjustment: number; // 라. 유상증자·감자 반영액 (§56⑤)
  finalNetIncome: number;            // 마. 최종 순손익액 (다 ± 라)
  convertedShares: number;           // 바. 환산주식수 (§17의3⑤)
  perShareNetIncome: number;         // 사. 1주당 순손익액 = 마 / 바

  // ── 별지 6쪽 ②~㉒ echo (optional — 2025.07.10 양식 21행 표시용, 산식 무관) ──
  addRefundInterest?: number;          // ②
  addLossFromDividend?: number;        // ③
  addCarriedDonation?: number;         // ④
  addCarriedCarPayment?: number;       // ⑤
  addForexValuationGain?: number;      // ⑥
  addOtherByOrdinance?: number;        // ⑦
  subCorporateTax?: number;            // ⑧
  subAdditionalTaxes?: number;         // ⑨
  subFines?: number;                   // ⑩
  subCompulsoryPublicCharges?: number; // ⑪
  subPunitiveDamages?: number;         // ⑫
  subWithholdingPenalty?: number;      // ⑬
  subExcessiveExpenses?: number;       // ⑭
  subDonationExcess?: number;          // ⑮
  subEntertainmentExcess?: number;     // ⑯ 기업업무추진비
  subNonBusinessExpenses?: number;     // ⑰
  subNonBusinessCarExpenses?: number;  // ⑱
  subInterestPayment?: number;         // ⑲
  subDepreciationShortage?: number;    // ⑳
  subForexValuationLoss?: number;      // ㉑
  subOtherByOrdinance?: number;        // ㉒
}

/**
 * 영업권 개인사업 기간 칸 하나(상증령 §59② 괄호 · D-16) — 법인 사업연도 금액 대신 직접 넣는 순손익액.
 * amount 미입력은 ⑧·⑫가 막는다(엔진은 방어적으로 법인 금액을 쓴다).
 */
export interface UnlistedPersonalPeriodSlot {
  /** 개인사업 기간 순손익액 — 법인전환 연도는 개인 부분 + 법인 부분 합계 */
  amount?: number;
}

/** PR-0d 영업권 보완 입력 (D-13 · D-16) */
export interface UnlistedGoodwillInputs {
  /**
   * 아. 매입한 무체재산권으로서 영업권에 포함해 평가하는 것의 평가기준일까지 감가상각비를 뺀 금액
   * (상증령 §59② 단서 · 부표3 제5쪽 「아」). 재무상태표 장부가액이 순자산에 남아 있어 「사」에서 뺀다.
   */
  purchasedIntangibleNet?: number;
  /**
   * 상증령 §55③2호 단서 가·나목 모두 해당 — 개인사업자의 무체재산권 현물출자 또는 조특령 §29② 사업 양도·양수로
   * 법인전환 + 그 법인이 사업용 무형자산을 계속 사용 + 개인·법인 사업기간 합계 3년 이상.
   * 2호(§54④2호)일 때만 읽는다 · 상속개시일·증여일 2015.2.3. 전이면 무시(단서 신설 전).
   */
  section55_3_2Proviso?: boolean;
  /**
   * §59② 괄호 — 개인사업 기간 순손익액(인덱스 0=1년전 ×3 · 1=2년전 ×2 · 2=3년전 ×1).
   * null = 그 연도는 법인 사업연도 금액 그대로. 단서가 적용되고 상속개시일·증여일이 2020.2.11. 이후일 때만 읽는다.
   */
  personalPeriodSlots?: [
    UnlistedPersonalPeriodSlot | null,
    UnlistedPersonalPeriodSlot | null,
    UnlistedPersonalPeriodSlot | null,
  ];
}

/** 영업권 평가 결과 (별지 5쪽) */
export interface UnlistedGoodwillResult {
  weightedAvg3y: number;          // 가. 3년 순손익액 가중평균 (§59③ 준용 §56①)
  weightedAvgHalf: number;        // 나. 가 × 50%
  selfCapital: number;            // 다. 평가기준일 현재 자기자본 (§55① 영업권 포함 전 순자산가액)
  rate: number;                   // 라. 상증규 §19① 이자율 (10%)
  selfCapitalRate: number;        // 마. 다 × 라
  annualExcessProfit: number;     // 나 − 마 (음수 시 0)
  durationYears: number;          // 바. 영업권 지속연수 = 5년
  goodwillCalc: number;           // 사. ∑(나−마)/(1+r)^n for n=1..5
  intangibleDeduction: number;    // 아. 매입 무체재산권 감가상각비 차감
  goodwillFinal: number;          // 자. max(사 − 아, 0)
  excludedByLaw?: "liquidation" | "real_estate_80" | "lt3y" | "continuous_loss_3y"; // §55③ 자동 배제
  /** §55③2호 단서 가·나목 적용 — 2호여도 영업권 합산 (PR-0d) */
  section55_3_2ProvisoApplied?: true;
  /** §59② 괄호 — 가. 가중평균에 개인사업 기간 금액을 쓴 연도(인덱스 0=1년전) (PR-0d · D-16) */
  personalPeriodSlotsUsed?: [boolean, boolean, boolean];
}

/** 비상장주식 V2 평가 결과 (별지 부표3 1쪽 ③~⑨ 매핑) */
export interface UnlistedStockValuationResult {
  // === 1쪽 3.1주당 가액의 평가 (③~⑨) ===
  netAssetTotal: number;               // ③ 순자산가액 (영업권 포함 후) = max(0, 다 + 라) — §55① 전단·§55③
  /** 다. 영업권 포함 전 순자산가액 사실값(가 − 나, 음수 가능) — ③ 산출근거 표시용 echo */
  netAssetBeforeGoodwillRaw?: number;
  /** §55① 전단 — 영업권 합산 후 순자산가액이 0 이하라 0으로 처리했는지 (echo) */
  netAssetZeroFloorApplied?: boolean;
  netAssetPerShare: number;            // ④ 1주당 순자산가액
  netIncomePerShare: number;           // ⑤ 1주당 최근 3년 순손익가치
  weightedAvgPerShare: number;         // ⑥-㉠ 가중평균 = (⑤×3 + ④×2)/5 (or 부동산 (⑤×2+④×3)/5)
  netAssetFloor80: number;             // ⑥-㉡ ④ × 하한율 (현행 80%)
  /** §54① 단서 하한율 echo — 평가기준일 연혁 0(2017.4.1. 전 하한 없음)·0.7(2017.4.1.~2018.3.31.)·0.8 (U-19) */
  netAssetFloorRate?: 0 | 0.7 | 0.8;
  finalPerShareValue: number;          // ⑥ max(㉠, ㉡)
  perShareValueNonMaxShareholder: number; // ⑦ 비최대주주 1주당 평가액 = ⑥
  premiumPerShare: number;             // ⑧ 최대주주 1주당 평가액 = ⑥ × (1+할증률)
  finalPerShareForReporting: number;   // ⑨ 보충적 평가가액 (⑦ or ⑧)
  netAssetFloorApplied: boolean;
  /**
   * U-29: 상증령 §54④로 ⑥ = ④(1주당 순자산가치)가 된 분기 echo (산식 무변경 — 표시용).
   *   unconditional — 1·2·6호(사업개시일로 성립한 2호 포함) · pre_proviso — 3·5호, 평가기준일 2026.2.27. 전(단서 신설 전)
   *   · proviso_triggered — 3·5호 단서 발동(가중평균 < ④). 본칙·단서 미발동·자기주식 일시보유는 undefined.
   */
  netAssetOnlyBasis?: "unconditional" | "pre_proviso" | "proviso_triggered";

  // === 6쪽 순손익가치 명세 ===
  fiscalYearBreakdowns: [FiscalYearBreakdown, FiscalYearBreakdown, FiscalYearBreakdown];
  weightedNetIncomePerShare: number;   // 아. 1주당 가중평균순손익액
  capitalizationRate: number;          // 자. 환원율 (상증규 §17 = 10%)

  /**
   * §17의3② 1년 미만 사업연도 연환산 echo (산식 무변경 — 표시·검증용).
   * annualizationApplied[i] = 해당 사업연도 개월수 < 12 여부.
   * annualizedPerShareNetIncome[i] = 환산 후 1주당 순손익액 (가중평균 입력값).
   */
  annualizationApplied?: [boolean, boolean, boolean];
  annualizedPerShareNetIncome?: [number, number, number];
  /** 환산 후 회사 전체 순손익액 — 영업권 가.(§59③ 준용 §56①) 가중평균 입력값. 별지 제5쪽 ①②③ 표시용 */
  annualizedCompanyNetIncome?: [number, number, number];

  /**
   * 합병 후 3년 미경과 순손익 합산 echo (mergerContext 입력 시에만 채움).
   * mergerApplied=true 시 1주당 순손익액(사)이 합병법인+피합병 합산값으로 대체되고 연환산은 skip.
   */
  mergerApplied?: boolean;
  mergerResult?: import("@/lib/tax-engine/types/merger-net-income.types").MergerNetIncomeResult;

  // === 5쪽 영업권 ===
  goodwillCalculation: UnlistedGoodwillResult;

  // === 할증평가 ===
  premiumRate: number;                 // 0 (배제) | 0.10 | 0.15 | 0.20 | 0.30 (평가기준일별 §63③ 가산율)
  premiumPercent: 0 | 10 | 15 | 20 | 30; // 정수 퍼센트 echo — 라벨은 이 값에서 파생
  premiumExclusionReason?: UnlistedPremiumExclusionReason;
  /** 9호(중소·중견) 배제 근거 — "tax_special"=평가기준일 2005~2019 구 조특법 §100의2·§101 */
  premiumSmeExcludedBy?: "decree_53_8_9" | "tax_special";

  /**
   * 자기주식 처리 내역 (treasuryStock 입력 시에만 채움).
   * 일시보유=자기참조 평가 / 소각·감자=발행주식총수 차감(N−t).
   */
  treasuryStockApplied?: {
    purpose: "temporary_holding" | "cancellation";
    shares: number;
    effectiveTotalShares: number;      // 일시보유=N, 소각·감자=N−t
    selfReferentialValue?: number;     // 일시보유 X(=⑥). 소각은 undefined
    revaluationPerShare?: number;      // 일시보유 ④에 넣은 자기주식 1주당 재평가액 — ④=floor((③+t·이 값)/N)
    floor80SelfReferentialApplied?: boolean;
    floor80NetAssetValue?: number;     // NA80 = floor(A/(N−0.8t))
  };

  // === 최종 ===
  totalValuation: number;              // ⑨ × ownedShares
  warnings: string[];
  appliedRules: string[];

  /**
   * PR-P (§54③): 다른 비상장주식 옵션 평가 결과 (참고용 메타).
   * 자산총액(bsTotalAssets) 자동 가산 없음 — 사용자가 별도 입력 책임.
   * 미입력·빈 배열 시 undefined.
   */
  otherUnlistedHoldingsEvaluated?: import("@/lib/tax-engine/property-valuation/other-unlisted-holdings").OtherUnlistedHoldingResult[];

  /**
   * PR-K (§54⑥): 평가심의위원회 신청 옵션 평가 결과 (참고용 메타).
   * 본 결과 (finalPerShareForReporting·totalValuation) 무변경.
   * 미입력 시 undefined.
   */
  evaluationCommitteeApplied?: import("@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6").EvaluationCommitteeResult;

  /**
   * PR-G (§56②): 추정이익 갈음 결과 echo (내부 .applied boolean 보유).
   * applied=true 시 netIncomePerShare(⑤)가 추정이익 평균가액 ÷ 환원율로 갈음됨.
   * 미입력 시 undefined.
   */
  estimatedProfitResult?: import("@/lib/tax-engine/property-valuation/estimated-profit-section-56-2").EstimatedProfitResult;

  /**
   * PR-L (§63②1호): 기업공개 준비 중 평가 결과 echo (내부 .applied boolean 보유).
   * applied=true 시 finalPerShareValue가 MAX(공모가, 보충적평가)로 override됨.
   * 미입력 시 undefined.
   */
  preIpoListingResult?: import("@/lib/tax-engine/property-valuation/pre-ipo-listing-section-63-2").PreIpoListingResult;

  /**
   * PR-Q: 10% 초과 다른 비상장주식(상호출자 포함) 평가 결과 echo.
   * appliedHoldings의 적용액(Max(장부,보충적)) − 장부 차액이 ②평가차액에 자동 주입됨(C2 자산반영).
   * 미입력(counterparty 없는 holding만) 시 undefined.
   */
  crossHoldingReflection?: import("@/lib/tax-engine/property-valuation/cross-holding-equations").CrossHoldingReflectionResult;

  /**
   * U-10: 사업개시일 기준 §54④2호(사업개시 전·3년 미만) 자동 적용 echo — 자동 적용됐을 때만 채운다.
   * 휴업·폐업(날짜로 판정 불가)으로 사용자가 고른 2호는 여기에 나오지 않는다.
   */
  section54_4_2ByBusinessStart?: {
    status: "pre_start" | "under_3y";
    businessStartDate: Date;
    threeYearsEndDate: Date;
  };
}
