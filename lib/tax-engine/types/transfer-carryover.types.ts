/**
 * 배우자등 이월과세 + 비교과세 타입 — 소득세법 §97조의2
 *
 * TransferTaxInput.carryoverTaxation 입력 타입과
 * TransferTaxResult.carryoverTaxationDetail 결과 타입을 분리 정의.
 *
 * acquisitionCause === "carryover_gift" 일 때만 유효.
 */

import type { SpouseResidenceEcho } from "../one-house/spouse-carryover-residence";
import type { RateBasisFacts } from "../transfer-rate-holding-basis";
import type { SelfBuiltHousingPenaltyEcho } from "./transfer-self-built-housing.types";

// ============================================================
// 입력 타입
// ============================================================

/**
 * 일체 주택(토지+건물을 결합 공시한 개별주택가격·공동주택가격) 증여자 신축·증축의 **건물분 환산 입력** (Q-2).
 *
 * 건물분 = 주택공시가격 × 건물 기준시가 ÷ (토지 기준시가 + 건물 기준시가) — 증여자 취득 당시·양도 당시 각각.
 * 주택공시가격 H(취득 당시)·H_T(양도 당시)는 여기 없다 — 기존 환산 입력(`standardPriceAtAcquisition`·`standardPriceAtTransfer`,
 * 이월과세 환산 모드에서는 증여자 값)을 그대로 쓴다(두 벌 금지).
 */
export interface DonorBuiltHousingInput {
  /** 증여자 취득 당시 ㎡당 개별공시지가 (원) — 토지 기준시가 L = 단가 × 면적 */
  landPricePerSqmAtAcquisition: number;
  /** 토지 면적 (㎡) */
  landArea: number;
  /** 증여자 취득 당시 건물 기준시가 N (원, 국세청 고시 산식) */
  buildingStdPriceAtAcquisition: number;
  /** 양도 당시 토지 기준시가 L_T (원) — 건물분 양도 당시 안분과 양도가액 기준시가 안분에 둘 다 쓰인다 */
  landStdPriceAtTransfer: number;
  /** 양도 당시 건물 기준시가 N_T (원) */
  buildingStdPriceAtTransfer: number;
  /** 양도가액 토지·건물 구분 — 소득세법 §100②·③, 시행령 §166⑥·⑧ (Q-6 b: 법정 서열 그대로) */
  sale?: {
    /** 계약서 토지·건물 구분 기재 (둘 중 하나만 있어도 나머지는 총액 − 입력값) */
    landTransferPrice?: number;
    buildingTransferPrice?: number;
    /** 공유지분 계약서(100%) 구분 기재 — §100③ 판정 전용(`resolveTransferPriceSplit`가 지분율 < 1일 때 쓴다). 위 두 칸은 지분 몫 */
    contractLandTransferPrice?: number;
    contractBuildingTransferPrice?: number;
    /** 양도 당시 감정평가가액 — 양쪽이 모두 있어야 채택, 기준시가보다 우선 */
    landAppraisalAtTransfer?: number;
    buildingAppraisalAtTransfer?: number;
    /** 시행령 §166⑧ 예외 */
    saleSplitExemption?: "other_law" | "demolished_land_only";
  };
}

/**
 * 이월과세 **증여자가 신축·증축한 건물** (소득세법 §114조의2 — 증여자 기준 환산취득가액의 5% 가산세).
 *
 * 증여자의 신축일(증축이면 증축 완공일)부터 5년 이내 양도 + **이월과세가 적용(A 채택)** 되어 증여자 기준 환산취득가액이 취득가액이 될 때만 가산세가 붙는다.
 * 수증자 취득가액을 증여 당시 평가액(실지거래가액, 시행령 §163⑨)으로 계산하는 경우(②3호 B 채택·②1호·②2호·③ 배제)는 가산세가 없다.
 * 최상위 `isSelfBuilt`/`constructionDate`(양도자 본인 신축)와 **다른 축**이다.
 */
export interface DonorBuiltInput {
  buildingType: "new" | "extension";
  /** 증여자의 신축 취득일(시행령 §162①4호 사용승인서 교부일 등) 또는 증축 완공일 — 5년 기산점 */
  constructionDate: Date;
  /** 증축 바닥면적 합계 (㎡) — 85㎡ 초과만 대상 */
  extensionFloorArea?: number;
  /** 증축 부분의 증여자 취득(완공) 당시 기준시가 총액 — 증축 부분 환산취득가의 분자 */
  extensionStdPriceAtAcquisition?: number;
  /** 일체 주택(`propertyType: housing`)일 때 필수 — 건물분 산정 입력 */
  housing?: DonorBuiltHousingInput;
}

/**
 * 배우자등 이월과세 입력 (소득세법 §97조의2).
 * acquisitionCause === "carryover_gift" 일 때만 유효.
 */
export interface CarryoverTaxationInput {
  /**
   * 증여 등기접수일 — §97조의2 ③ 등기부 소유기간 기산점.
   * UI 라벨: "증여 등기접수일" ("잔금일"·"사실상 취득일" 사용 금지).
   */
  giftRegistryDate: Date;
  /**
   * 증여자의 취득일 — 보유기간·장기보유특별공제 기산점 (§95 ④).
   * Scenario A에서 acquisitionDate를 이 값으로 교체.
   */
  donorAcquisitionDate: Date;
  /**
   * 증여자의 취득가액 — 직접 입력 시.
   * useEstimatedAcquisition === false 이면 필수. true이면 PHD/APD 환산으로 대체.
   */
  donorAcquisitionPrice?: number;
  /**
   * 환산취득가액 사용 여부.
   * true이면 rawInput.preHousingDisclosure 또는 rawInput.apartmentPreDisclosure 경로로 환산.
   */
  useEstimatedAcquisition: boolean;
  /**
   * 증여세 상당액 (사용자 직접 입력).
   * §163의2 산식: 증여세산출세액 × (해당 자산가액 / 증여재산총액) — UI에서 산식 안내.
   * 0 허용 (실제 증여세 0원 케이스). 한도(잔액한도)는 엔진이 자동 적용.
   */
  giftTaxAmount: number;
  /**
   * 증여자가 보유 중 지출한 자본적지출액 (§97조의2 ① 2호, 2023.12.31. 개정).
   * 리모델링·증축·발코니확장 등. 0 허용.
   * 시행시기 가드: 양도일 < 2024-01-01이면 엔진에서 0 처리, 결과에 경고 표시.
   */
  donorCapitalExpenditure?: number;
  /**
   * 증여 당시 평가액 (보충적평가액·시가 등) — 비교과세 Scenario B의 취득가액.
   * 환산취득가액 사용 여부와 무관하게 필수 입력.
   */
  giftDateValuation: number;
  /**
   * 당초 증여 때 그 자산에 담보된 채무로서 수증자가 인수한 금액 — 쓰임이 서브객체마다 다르다(뜻은 같다).
   * - **자산 전체 서브객체(`TransferTaxInput.carryoverTaxation`)**: 시나리오 A에서 자산을 증여분·매입분으로 나누는 **조각 규칙의 입력**이다
   *   (`carryover-gift-debt-purchased-part.plan.md`). 집계 엔진(`transfer-tax-aggregate-debt-units.ts`)만 읽고 단건 엔진에는 벗겨서 보낸다 —
   *   단건 엔진이 이 값을 받으면 `calcCarryoverScenarios`가 던진다(조각 없이 조용히 계산하는 우회 차단 · G1).
   * - **파트 서브객체(`landCarryoverTaxation`·`buildingCarryoverTaxation`)**: [echo] 합성기(⑭)가 영 §163의2②2호 분자(평가액 − 이 값)로
   *   `giftTaxAmount`를 이미 만들었다. 계산에는 다시 쓰지 않고 결과 산식 표시에만 쓴다(`carryover-gift-tax-numerator-net.plan.md`). 없으면 0.
   */
  giftAssumedDebt?: number;
  /**
   * §97조의2 ① — 증여자와의 관계.
   * 배제 문언·시행시기 게이트가 **이 축으로 갈린다**(`carryover-donor-death.ts`).
   * 증여재산공제용 5분류(`bgDonorRelation`)와 **다른 축**이므로 재사용하지 않는다.
   */
  donorRelation?: "spouse" | "lineal" | "other";
  /**
   * §97조의2 ① 괄호 — 관계별로 **묻는 사실이 다르다**.
   * · spouse : 「**사망으로** 혼인관계가 소멸」 (이혼 소멸은 false — 이월과세가 **적용**된다)
   * · lineal : 「**양도 당시** 사망」
   */
  donorDeceased?: boolean;
  /**
   * **배우자 예외 사실** (D45) — 「증여일 현재 §89①3호의 1세대1주택이던 주택을 배우자로부터
   * 증여받았다」. 참이면 §97의2②2호를 적용하지 않는다(자동 판정 D-8이 걸릴 조합이라도).
   * 근거: 서면-2022-부동산-0068(질의1) · 서면-2016-법령해석재산-3313 · 서면-2016-부동산-4434 ·
   * 서면-2016-부동산-3753. `donorRelation === "spouse"`일 때만 의미가 있다(엔진도 함께 본다).
   */
  spouseGiftOneHouseAtGiftDate?: boolean;
  /**
   * **증여일부터 양도일까지 증여자와 계속 같은 세대였는가** (결정 #33 G4-1 · #34 G4-2).
   * 배우자는 「소득세법」 §88 6호 기준 혼인 유지(법률상 이혼했어도 사실상 이혼이 아니면 같은 세대),
   * 직계존비속은 같은 주소·생계 계속. 관계가 배우자·직계존비속이고 증여자가 사망하지 않았으면 화면이 필수로 묻는다.
   * **undefined = 미확인**(API 직접 호출·옛 이력) — 어느 방향으로도 유리하게 읽지 않는다.
   * 쓰임: B 시나리오의 §154① 보유 통산, 「취득 당시」 기준일(조정대상지역·2017.8.3. 경과규정), D4-05 취득일.
   * 장기보유특별공제·§104② 세율 보유기간에는 쓰지 않는다.
   */
  donorSameHouseholdContinuous?: boolean;
  /** 세대가 이 주택 보유를 시작한 날 — `donorSameHouseholdContinuous === true`일 때 필수(증여자 취득일 ≤ 이 날 < 증여일). */
  donorHouseholdHoldingStartDate?: Date;
  /**
   * 증여 전 증여자와 같은 세대로 이 주택에 **거주한 기간(개월)** (결정 #38-7) — `donorSameHouseholdContinuous === true`(통산 성립)일 때만 의미가 있다.
   * §154① 비과세 거주요건과 표2 대상 판정(거주 2년)에 더한다. 표2 거주기간별 공제율에는 배우자 증여의 시나리오 A에서만 더한다(사전-2022-법규재산-0523 · `spouse-carryover-residence.ts`). **undefined = 미답**(통산 없이 판정, 채우면 결론이 달라질 때만 확인 필요) · 0 = 거주한 적 없음.
   * 세대 보유 시작일부터 증여 등기접수일까지의 개월 수를 넘을 수 없다(⑫·⑧).
   */
  donorPriorHouseholdResidenceMonths?: number;
  /** 지분 분할 — 위 개월이 첫 카드의 거주 구간에서 센 일부이고 칸은 비어 있는가. 계산에는 그 개월을 쓰되 고지는 미답으로 본다(`giftPriorResidenceUnanswered`). */
  donorPriorHouseholdResidencePartial?: boolean;
  /**
   * 증여 뒤 이혼했다가 **같은 배우자와 재결합**했는가 (결정 #34 조건 · #38-6) — `donorRelation === "spouse"`일 때만 의미가 있다.
   * 「아니오」(통산 안 함)로 계산하고, 통산하면 결론이 달라질 때만 확인 필요를 고지한다(정면 해석이 갈린다 — gift-household-basis.ts).
   * `donorSameHouseholdContinuous`를 함께 보내면 무시된다(재결합이면 통산하지 않는다).
   */
  donorRejoinedAfterDivorce?: boolean;
  /**
   * 환산 모드 분자 — **증여자 취득 당시** 그 자산(파트)의 기준시가.
   * `useEstimatedAcquisition === true`일 때만 의미가 있다.
   * 분모(양도 당시 기준시가)는 받지 않는다 — 엔진이 아는 값을 쓴다(설계 D9-8).
   * 소비자는 `general-building-valuation.ts`의 `applyCarryoverEstimationBasis` 하나다.
   */
  donorStandardPriceAtAcquisition?: number;
  /**
   * 증여자가 신축·증축한 건물 — §114조의2 가산세 입력. **`useEstimatedAcquisition === true`일 때만** 의미가 있다(실가 승계는 대상이 아니다).
   * 엔진은 A(이월과세 적용) 채택일 때만 가산세를 싣는다(`transfer-tax-carryover-donor-penalty.ts`).
   */
  donorBuilt?: DonorBuiltInput;
  /**
   * 양도원인이 협의매수·수용일 때만 있다(키가 없으면 수용이 아니다) — ② 1호 자동 판정의 사실(`carryover-expropriation-exclusion.ts`).
   * 자산-수준 양도원인·고시일을 이 객체에 함께 싣는 이유: 일반건물 카드·파트·지분·비교용 재계산이 모두 이 객체를 통째로 옮긴다.
   */
  expropriation?: {
    /** 사업인정고시일 — 없으면 판정하지 않고 확인 필요를 고지한다 */
    noticeDate?: Date;
  };
  /**
   * 적용배제 — 사용자 선언 (§97조의2 ④항 · 옛 이력의 ② 1호·2호).
   * ② 1호·2호·3호는 자동 판정이므로 선언 불필요.
   * ⚠️ ① 관계요건(위 2필드)은 조문 계층이 달라 여기 넣지 않는다.
   */
  exclusionDeclared?: {
    /**
     * **레거시 — 저장 당시 사용자가 직접 선택한 ② 1호.** 선택 칸은 없앴다. 양도원인이 수용(`expropriation`)이고 고시일이 없어
     * 판정할 수 없을 때만 쓴다 — 고시일이 있으면 날짜가 이기고, 수용이 아니면 읽지 않는다.
     */
    expropriationWithin2Years?: boolean;
    /**
     * **레거시 — 저장 당시 사용자가 직접 선언한 ② 2호** (D45 · Q-3).
     *
     * ② 2호는 자동 판정(Step 5.5 D-8)으로 옮겼고 선언 토글은 없앴다. 이 플래그는 **옛 이력**
     * (`oneHouseExemptionApplies: true`로 저장된 record)을 ③ normalize가 옮겨 싣는 것뿐이다 —
     * 새 폼에는 이 값을 세우는 UI가 없다. 참이면 종전처럼 Step 2에서 ② 2호로 배제해 저장 당시
     * 세액을 재현하고, 화면의 「자동 판정으로 전환」이 이 값을 지운다.
     * ⚠️ API 스키마에는 남으므로 API 직접 호출로는 종전 경로가 열린다(화면에서는 새로 만들 수 없다).
     */
    legacyOneHouseExemptionDeclared?: boolean;
    /**
     * ④항 — 가업상속공제 적용 자산 (v1 미지원, validation에서 진행 차단).
     * true 입력 시 엔진 진입 전 validation 오류로 차단됨.
     */
    isFamilyBusinessInheritedAsset?: boolean;
  };
}

// ============================================================
// 결과 타입
// ============================================================

/** 소유자 분리 본인 파트 합(엔진 leaf `summarizeSplitGain`) — 시나리오 카드 표시 전용 echo. */
export interface CarryoverOwnerSplitPart {
  /** 본인 파트 양도가액 */
  transferPrice: number;
  /** 본인 파트 취득가액 — 실제로 차감된 값(§97②2호 단서 swap 파트는 0) */
  acquisitionPrice: number;
}

/** 조각 하나의 요약 — `CarryoverPurchasedPartSplit`의 증여분·매입분. 날짜는 `YYYY-MM-DD` 문자열(JSON 경유 Date 함정 회피). */
export interface CarryoverPieceEcho {
  /** 조각 카드 id — 증여분 = 원 카드 id · 매입분 = `purchasedPartIdOf(id)`(`primary__purchased` · 일반건물 지분 `land__purchased#0`; r = 1이면 원 id) */
  propertyId: string;
  transferPrice: number;
  acquisitionPrice: number;
  /** 증여분 = 당초 증여자 취득일 · 매입분 = 증여 등기접수일 */
  acquisitionDate: string;
  /** 위 취득일 기산 보유연수 */
  holdingPeriodYears: number;
  transferGain: number;
  /** 그 조각 카드 단독 세율(0.42 · 0.7) — 단기 매입분의 근거 표시 */
  appliedRate: number;
}

/**
 * 이월과세 × 당초 증여 채무 부분(매입분) — 시나리오 A′ 조각 요약.
 * 불변식: `gift.transferPrice + purchased.transferPrice = transferPrice` · `purchased.acquisitionPrice = debtAmount` ·
 * `purchased.acquisitionDate = 증여 등기접수일` · `gift.acquisitionDate = 증여자 취득일`.
 */
export interface CarryoverPurchasedPartSplit {
  /** 엔진이 쓴 정수(지분 스케일 후) */
  debtAmount: number;
  /** 같은 기준의 증여 당시 평가액 */
  giftValuation: number;
  /** 조각 전 양도가액 = 증여분 + 매입분 */
  transferPrice: number;
  /** 조각 전 당초 증여자 취득가액(환산이면 환산취득가액) */
  donorAcquisitionPrice: number;
  /** 채무 = 평가액(r = 1)이면 없다 */
  gift?: CarryoverPieceEcho;
  purchased: CarryoverPieceEcho;
  /** 신고 전체 결정세액 — A′(이 자산에 ①을 적용 · 조각 적용) */
  determinedTaxA: number;
  /** 신고 전체 결정세액 — B(미적용) */
  determinedTaxB: number;
}

/**
 * Scenario A (이월과세 적용) 상세 결과
 */
export interface CarryoverScenarioADetail {
  /** 증여자 취득가액 (직접 입력 또는 PHD/APD 환산) */
  acquisitionPrice: number;
  /** `acquisitionPrice`가 부담부증여 × 재개발(§166)의 **신고서 취득가액**(인가 전·후·청산금 분 합 역산)인가 — 카드 라벨 분기 전용. */
  acquisitionIsRedevelopmentFiling?: boolean;
  /**
   * `acquisitionPrice`가 부담부증여 §159①1호 안분값(당초 증여자 취득가 × 채무액 / 증여가액 — §159 명세 슬롯 합)인가 — 카드 라벨 분기 전용
   * (`CarryoverScenarioBDetail.acquisitionIsBurdenedGiftShare`와 같은 정의 · `acquisitionIsRedevelopmentFiling`과 배타).
   */
  acquisitionIsBurdenedGiftShare?: boolean;
  /** 증여자 취득일 기산 보유연수 (§95 ④) */
  holdingPeriodYears: number;
  /** 배우자 증여 — 표2 거주기간별 공제율에 증여 전 거주를 더했을 때만(사전-2022-법규재산-0523). 토지만 본인 소유면 토지 값이다. */
  spouseResidence?: SpouseResidenceEcho;
  /**
   * 필요경비 가산 — 증여세 상당액 (한도 적용 후 실제 가산 금액).
   * §97조의2 ① 3호, 시행령 §163의2 ②
   */
  giftTaxAddedToExpense: number;
  /** 증여세 상당액 한도 발동 여부 (잔액 한도 = 증여세 가산 전 양도차익) */
  giftTaxLimitApplied: boolean;
  /** 증여세 상당액 한도 캡 = 증여세 가산 직전 양도차익 */
  giftTaxLimitCap: number;
  /**
   * **부담부증여 전용** — 증여세 상당액이 채무비율로 안분된 내역 (「소득세법 시행령」 §163의2② 2호).
   *
   * ## 왜 시나리오 A에 싣는가 — 결과 카드가 **채택과 무관하게** 설명해야 한다
   *
   * 최종 `TransferTaxResult.transferBurdenedGiftBreakdown`은 **채택된 시나리오의 것**이라
   * B가 채택되면 A의 안분 내역이 사라진다. 그런데 비교 카드는 **A 컬럼을 항상 그린다** —
   * 거기 뜬 `giftTaxAddedToExpense`가 입력액과 다른 이유를 설명하려면 A 자신이 들고 있어야 한다.
   *
   * 일반 양도에서는 안분이 없으므로 undefined다.
   */
  giftTaxApportionment?: {
    /** 사용자가 입력한 증여세 상당액(총액). */
    raw: number;
    /** 채무비율 안분 후 = raw × 인수채무 ÷ 증여가액. */
    apportioned: number;
    /** 인수 채무액 B (산식 분자). */
    debtAmount: number;
    /** 증여가액 C (산식 분모). */
    giftValuation: number;
  };
  /**
   * 필요경비 가산 — 증여자 자본적지출 (시행시기 가드 후 실제 산입액).
   * §97조의2 ① 2호, 2023.12.31. 개정. 양도일 < 2024.1.1 시 0.
   */
  donorCapexAddedToExpense: number;
  /** 시행시기 가드 발동 여부 (양도일 < 2024-01-01 로 donorCapex 무시됨) */
  donorCapexGuardApplied: boolean;
  /** [표시 전용] 증여자 자본적지출이 개산공제 때문에 필요경비에 닿지 않았다 — true일 때만 싣는다. */
  donorCapexUnapplied?: boolean;
  /** 실제 합산 적용된 capex — 수증자 capitalExpenditure + donorCapexAddedToExpense */
  effectiveCapex: number;
  /**
   * 취득가액 산정 방식 echo (표시 전용) — true면 증여자 취득 당시 환산취득가(§163⑨·§164⑦),
   * false면 증여자 취득 당시 실가 승계. 결과뷰 근거 문구 분기용.
   */
  acquisitionWasEstimated?: boolean;
  /**
   * 본문 필요경비가 **개산공제(§163⑥)로 확정**됐는가 — 표시 라벨 분기 전용.
   *
   * 종전에는 UI가 `필요경비 === floor(기준시가 × 3%)` **금액 자기일치**로 이를 역추론했다.
   * 그 방식은 공유지분 축소·§97② swap 등으로 등식이 깨지면 개산공제를 "양도비 등"으로
   * **성격 자체를 오표시**한다. 엔진이 아는 사실이므로 엔진이 알려준다
   * (memory `feedback_ui_engine_dual_truth_avoidance`).
   */
  necessaryExpenseIsLumpDeduction?: boolean;
  /**
   * 개산공제 base로 **실제 사용된 값**(= 지분 기준시가 = floor(기준시가 × 지분율)).
   * 표시 산식 「… × 3%」가 표시된 값을 만들어내도록 하는 echo
   * (memory `feedback_engine_result_display_drift`). 단독소유면 기준시가와 같다.
   */
  lumpDeductionBase?: number;
  /**
   * [echo] 함께 양도 배율 분리 카드(`TransferTaxInput.areaSplitShare`)이고 필요경비가 개산공제일 때만 — 개산공제는
   * 한 필지 공제액(`wholeDeduction` = `lumpDeductionBase` × 개산공제율)의 이 카드 면적 몫이다(`areaSplitShareOf`).
   * `lumpDeductionBase`는 한 필지 값이라 「개산공제 = 기준시가 × 3%」만 적으면 거짓 등식이 된다 — 명세서가 몫 산식으로 그린다.
   * 계획서 `docs/00-pm/split-pre-deemed-inherited-land-double-deduction.plan.md` §14.7.
   */
  lumpDeductionAreaSplit?: { wholeDeduction: number; cardAreaM2: number; totalAreaM2: number; part: "appurtenant" | "excess" };
  /** 환산 모드(기준시가 직접 입력)일 때 취득시 기준시가 echo — 환산 산식 재현용 */
  estimatedStdPriceAtAcquisition?: number;
  /** 환산 모드(기준시가 직접 입력)일 때 양도시 기준시가 echo — 환산 산식 재현용 */
  estimatedStdPriceAtTransfer?: number;
  /** 양도차익 (증여세 상당액 차감 후 최종) */
  transferGain: number;
  /**
   * [echo] 당초 증여 때 인수한 채무 부분(매입분)을 나눈 시나리오 A′ 요약 — 비교 카드 A 열이 「증여분 · 매입분」 두 블록을 그린다.
   * 집계가 부모 카드(`properties[i]`)의 detail에 **채택과 무관하게 항상** 싣는다(채택하지 않은 쪽은 반사실 실행에서 만든다).
   * 있으면 이 카드의 `acquisitionPrice`·`transferGain`은 증여분 카드 값(조각 후)이다 — 조각 전 값은 이 echo가 갖는다. 없으면 조각 없음(현행 표시).
   */
  purchasedPartSplit?: CarryoverPurchasedPartSplit;
  /**
   * [echo] 소유자 분리(토지만·건물만)에서 이 시나리오의 **본인 파트** 양도가액·취득가액(차감분) — 비교 카드·서식 부제 표시 전용.
   * 위 `acquisitionPrice`는 자산 전체 값이고 `transferGain`은 본인 파트 값이라 둘을 한 카드에 적으면 「양도가액 − 취득가액 = 양도차익」이 서지 않는다.
   * 채택되지 않은 시나리오는 결과에 분리 상세가 없어 표시층이 이 값을 만들 수 없다. 소유자 같음·분리 계산 없음이면 undefined.
   * 계획서 `carryover-owner-split-display-gift-tax.plan.md` V-4·V-1.
   */
  ownerSplitPart?: CarryoverOwnerSplitPart;
  /**
   * 장기보유특별공제액 (증여자 취득일 기산 보유기간 적용).
   * 결과 카드·신고서 양식 표시용. UI 신고서 양식 표에서 main LTHD 대신 이 값을 사용.
   */
  longTermHoldingDeduction?: number;
  /**
   * 장기보유특별공제율 (증여자 취득일 기산 보유기간 적용).
   * 신고서 양식 보유/거주분 분할 계산에 사용.
   */
  longTermHoldingRate?: number;
  /** [echo] 율이 둘인 조특법 §97의3 특례의 율 표기(「임대분 70% · 그 밖 26%」) — `longTermHoldingRate`는 두 율을 섞은 값이다. 특례가 없으면 undefined. */
  longTermHoldingRateText?: string;
  /** 과세대상 양도차익 (12억 초과분 안분 후) */
  taxableGain?: number;
  /** 과세표준 (기본공제 차감 후) */
  taxBase?: number;
  /** 산출세액 */
  calculatedTax?: number;
  /** 결정세액 (산출세액 - 세액공제·감면. 지방소득세·농특세 제외) */
  determinedTax: number;
  /** 지방소득세 (결정세액 × 10%) */
  localIncomeTax?: number;
  /** 총 납부세액 (결정세액 + 지방소득세) */
  totalTax?: number;
}

/**
 * Scenario B (이월과세 미적용) 상세 결과
 */
export interface CarryoverScenarioBDetail {
  /**
   * 취득가액 — 일반 양도는 증여 당시 평가액(giftDateValuation). **부담부증여(§159)는 §159①1호 안분값**(양도인 취득가액 × 채무액 / 증여가액 — 결과의
   * §159 명세 슬롯 합)이다(`acquisitionIsBurdenedGiftShare`). 종전에는 부담부증여에서도 증여 당시 평가액을 실어 카드·묶음 합산 신고서가 B의 실제 값과 어긋났다.
   */
  acquisitionPrice: number;
  /** `acquisitionPrice`가 부담부증여 §159①1호 안분값인가 — 카드 라벨 분기 전용(UI가 부담부증여 여부를 다른 필드로 역추론하지 않는다). */
  acquisitionIsBurdenedGiftShare?: boolean;
  /** `acquisitionPrice`가 부담부증여 × 재개발(§166)의 **신고서 취득가액**(인가 전·후·청산금 분 합 역산)인가 — 카드 라벨 분기 전용(`acquisitionIsBurdenedGiftShare`와 배타). */
  acquisitionIsRedevelopmentFiling?: boolean;
  /** 수증자 증여 등기접수일 기산 보유연수 */
  holdingPeriodYears: number;
  /** 양도차익 */
  transferGain: number;
  /** [echo] 소유자 분리 본인 파트 양도가액·취득가액 — `CarryoverScenarioADetail.ownerSplitPart`와 같은 정의. */
  ownerSplitPart?: CarryoverOwnerSplitPart;
  /** 장기보유특별공제액 */
  longTermHoldingDeduction?: number;
  /** 장기보유특별공제율 */
  longTermHoldingRate?: number;
  /** [echo] `CarryoverScenarioADetail.longTermHoldingRateText`와 같은 정의. */
  longTermHoldingRateText?: string;
  /** 과세표준 */
  taxBase?: number;
  /** 산출세액 */
  calculatedTax?: number;
  /** 결정세액 */
  determinedTax: number;
}

/**
 * 배우자등 이월과세 상세 결과 (TransferTaxResult.carryoverTaxationDetail).
 * carryoverTaxation 입력 제공 시만 포함.
 */
export interface CarryoverTaxationDetail {
  /** 적용 가능 여부 (기간·관계·자산 요건 모두 통과) */
  isEligible: boolean;
  /** 적용기간 (5년 or 10년) — 증여 등기접수일 기준 */
  applicablePeriodYears: 5 | 10;
  /**
   * 적용배제 사유 (있을 시). **출처(사용자 선언 ↔ 엔진 자동)를 함께 적는다** —
   * 결과 카드가 이 구분을 표시하는데, 종전에는 전부 「사용자 선언」이라 적혀 있었다
   * (2026-09-05 · 코드리뷰 Q19). 귀속은 `transfer-tax-carryover-eligibility.ts` 게이트 순서다.
   *
   * - "expropriation": ② 1호 — **엔진 자동**(고시일·증여 등기접수일). 고시일이 없으면 옛 이력의 선택값 — `expropriationExclusionSource`로 가른다
   * - "one_house_exemption": ② 2호 — **선언 또는 엔진 자동** ⚠️ 두 경로가 이 값 하나를 공유한다
   *   (선언: eligibility `:85` / 자동: `transfer-tax-carryover.ts:502`). 출처를 가르려면
   *   여기에 echo 필드가 필요하다 — 없으므로 카드는 둘 다 적는다.
   * - "tax_comparison": ② 3호 — **엔진 자동** 비교과세 (B 채택)
   * - "period_exceeded": ③ — **엔진 자동** (양도일 > 증여일 + 적용기간)
   * - "relation_invalid": ① — **엔진 자동** (관계·증여자 사망·증여일로 판정)
   * - "family_business": ④ — **사용자 선언**(`exclusionDeclared.isFamilyBusinessInheritedAsset`).
   *   「엔진 자동」이 아니다 — validation 차단 후의 방어코드 경로이지만 값의 출처는 사용자다.
   */
  exclusionReason?: "expropriation" | "one_house_exemption" | "tax_comparison" | "period_exceeded" | "relation_invalid" | "family_business";
  /**
   * [echo] `one_house_exemption`의 **출처** (D45) — 저장 당시 선언(레거시)인가, 엔진 자동 판정(D-8)인가.
   * `exclusionReason === "one_house_exemption"`일 때만 채워진다.
   */
  oneHouseExclusionSource?: "legacy_declaration" | "auto";
  /** [echo] `expropriation`(② 1호)의 **출처** — 날짜로 자동 판정했는가, 고시일이 없어 옛 이력의 선택값을 썼는가. 없으면 자동 판정 전의 결과다. */
  expropriationExclusionSource?: "legacy_declaration" | "auto";
  /**
   * [echo] **배우자 예외로 ② 2호를 적용하지 않았다** (D45) — D-8이 걸릴 조합(A 1세대1주택 · B 불해당)
   * 이었는데 `spouseGiftOneHouseAtGiftDate`로 풀린 경우에만 true.
   */
  spouseOneHouseExceptionApplied?: boolean;
  /** Scenario A — 이월과세 적용 시나리오 */
  scenarioA: CarryoverScenarioADetail;
  /** Scenario B — 미적용 시나리오 (비교용) */
  scenarioB: CarryoverScenarioBDetail;
  /** 채택 시나리오 (A·B 중 결정세액 큰 쪽. 동률이면 A) */
  adoptedScenario: "A" | "B";
  /** ② 3호 비교과세 적용배제 여부 (B 채택 시 true) */
  comparisonExclusion: boolean;
  /**
   * [echo] 증여자 신축·증축 §114조의2 가산세 — `carryoverTaxation.donorBuilt`가 입력됐을 때만 존재한다.
   * `applied=false`면 가산세가 붙지 않은 이유를 `notAppliedReason`에 싣는다(침묵 금지 — 결과 화면 중립 안내의 소스).
   */
  donorBuiltPenalty?: DonorBuiltPenaltyEcho;
  /**
   * **[다건 전용] ②3호를 신고단위 결정세액으로 비교한 실적.**
   *
   * `scenarioA.determinedTax`·`scenarioB.determinedTax`는 **그 자산만** 떼어낸 값이라
   * 다건에서는 채택 결과를 설명하지 못한다(A가 작은데 A를 채택하는 조합이 실재한다 —
   * A/B 전환이 세율군을 바꿔 다른 자산과의 §104⑤ 누진 합산이 함께 움직이기 때문이다).
   * 다건 엔진은 집계를 두 번 돌린 **신고 전체 결정세액**을 여기에 싣는다.
   *
   * 단건 계산에서는 **항상 undefined** — 그때는 위 두 값이 곧 신고 전체 결정세액이다.
   *
   * @see lib/tax-engine/transfer-tax-aggregate-carryover-scope.ts
   */
  filingUnitComparison?: {
    /** §97의2①을 **적용**했을 때의 신고 전체 결정세액 */
    determinedTaxWithCarryover: number;
    /** **적용하지 않았을** 때의 신고 전체 결정세액 */
    determinedTaxWithout: number;
  };
  /**
   * **[echo] 채택 시나리오가 실제로 쓴 §104② 기산 사실.** 단건 세액에는 영향이 없다
   * (이미 그 입력으로 계산된 결과를 그대로 되비출 뿐이다).
   *
   * ## 왜 필요한가 — 다건 엔진이 「채택 결과」를 볼 방법이 없었다
   *
   * 단건 엔진은 STEP 0.475에서 `workingInput`을 **채택 시나리오의 입력**으로 갈아탄 뒤
   * 세율을 정한다. 시나리오 A는 `acquisitionDate`가 **증여자 취득일**(+ `acquisitionCause`는
   * `"gift"`)이고, 시나리오 B는 **증여 등기접수일**(+ `"purchase"`)이다
   * (`transfer-tax-carryover.ts` `inputABase` · `buildInputB`).
   *
   * 반면 다건 엔진(`transfer-tax-aggregate.ts`)의 세율군 분류(`classifyRateGroup`)와
   * 그룹 세액 재계산(`aggregateByGroup` → `calcTax`)은 **원본 item**을 본다. 그 item은
   * `acquisitionCause === "carryover_gift"` 그대로라 §104②2호 판정이 **채택 결과와 무관하게**
   * 최상위 `donorAcquisitionDate`의 유무만으로 갈렸다 — A를 채택했는데 `short_term`으로,
   * B를 채택했는데 `progressive`로 분류되는 어긋남이다.
   *
   * ## 왜 재도출이 아니라 echo인가
   *
   * 「A면 증여자 취득일, B면 등기접수일」을 다건 쪽에서 다시 유도하면 시나리오 입력 구성이
   * 바뀔 때 한쪽만 따라가는 dual-truth가 된다. 그래서 **단건이 실제로 쓴 입력**을 그대로 싣는다.
   *
   * 형태는 §104② 판정 헬퍼가 받는 **사실 집합**(`RateBasisFacts`)과 동일하다 —
   * 소비자는 이 값을 그대로 입력에 덮어쓰기만 하면 된다(판단을 넘기지 않는다).
   */
  adoptedRateBasis?: RateBasisFacts;
}

/** 증여자 신축·증축 §114조의2 가산세 echo (CarryoverTaxationDetail.donorBuiltPenalty) */
export interface DonorBuiltPenaltyEcho {
  /** 가산세가 실제로 붙었는가 */
  applied: boolean;
  /**
   * 붙지 않은 이유 —
   * `scenario_b`: ②3호 비교로 B 채택(수증자 취득가액 = 증여 당시 평가액, 환산·감정 아님) ·
   * `carryover_excluded`: ②1호·②2호·③ 기간·관계 등으로 이월과세 자체가 배제 ·
   * `outside_penalty_window`: A 채택이지만 5년 경과·시행일 전 양도·증축 85㎡ 이하 ·
   * `zero_base`: (부담부증여) A 채택이지만 가산세 기준액(채무비율 안분 후 건물분)이 0원이다 — 당초 증여자의 건물 기준시가·감정가액이 0.
   */
  notAppliedReason?: "scenario_b" | "carryover_excluded" | "outside_penalty_window" | "zero_base";
  buildingType: "new" | "extension";
  /** 증여자 신축·증축일 (YYYY-MM-DD) */
  constructionDate: string;
  /** 신축·증축일 + 5년 되는 날 (YYYY-MM-DD, 당일 포함) — applied 또는 outside_penalty_window일 때만 */
  fifthAnniversary?: string;
  /** 가산세 base (건물분 환산취득가액, 증축은 증축 부분) — applied일 때만 */
  base?: number;
  /** 가산세 (base × 5%) — applied일 때만 */
  penalty?: number;
  /**
   * base 를 비율로 구한 산식 `base = multiplicand × numerator ÷ denominator` — 증축(비주택)·일체 주택에서만 존재한다(건물 단독 신축의 base 는 증여자 환산취득가액 그대로).
   * 일체 주택: multiplicand = 건물분 양도가액, numerator = 취득 당시 건물분 기준시가(증축은 증축 부분 기준시가), denominator = 양도 당시 건물분 기준시가.
   * 증축(비주택): multiplicand = 양도가액, numerator = 증축 부분 취득(완공) 당시 기준시가, denominator = 양도 당시 기준시가.
   */
  formula?: { multiplicand: number; numerator: number; denominator: number };
  /**
   * 부담부증여(§159) × 이월과세 — 가산세 base 가 **채무비율 안분 후** 건물분 값임을 알린다(PR-4). `method`: K-5 환산(`estimated`) · K-7 감정(`appraisal`).
   * 부담부증여에서만 존재한다 — 일체 주택 안분(`housingSplit`)·`formula` 와 배타다.
   */
  burdenedGift?: { method: "estimated" | "appraisal" };
  /**
   * 「건물(토지 제외)」 신축의 건물분 산정 — 기준시가가 토지분 + 건물분인 건물에 `housingSplit` 이 실렸다(표시가 「주택공시가격」 대신 「기준시가」로 쓴다).
   * 일체 주택 echo 에는 없다. 계획서 donor-built-114-2-penalty-land-base PR-2.
   */
  propertyKind?: "building";
  /** 일체 주택(또는 `propertyKind: "building"`) 건물분 산정 내역 — applied일 때만 */
  housingSplit?: {
    /** 증여자 취득 당시 건물분 기준시가 B_acq */
    acquisitionBuilding: number;
    /** 양도 당시 건물분 기준시가 B_tr */
    transferBuilding: number;
    /** 양도가액 건물분 S_b */
    saleBuilding: number;
    /**
     * 양도 당시 주택공시가격 — 영 §164⑨ 특례가 걸리면 차감 후(H_T′). `transferBuilding` 은 이 금액을 토지·건물 기준시가 비율로 나눈 건물 몫이다.
     * 특례 detail 이 있을 때만 싣는다(`sec164_9` 와 함께 — 특례 없는 셀의 응답은 종전과 바이트 동일).
     */
    transferHousing?: number;
    /** 영 §164⑨ 공익수용(1호)·공매·경락(2호) 특례 산출근거 — 본인 신축 echo 와 같은 모양·같은 생성 함수. 특례 detail 이 있을 때만(불발 포함) */
    sec164_9?: NonNullable<NonNullable<SelfBuiltHousingPenaltyEcho["housingSplit"]>["sec164_9"]>;
  };
}
