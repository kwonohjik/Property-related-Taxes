/**
 * 양도소득세 결과 타입 정의 (TransferTaxResult)
 *
 * 800줄 정책 준수를 위해 `transfer.types.ts`에서 분리. 하위 호환을 위해
 * `transfer.types.ts`가 본 타입을 재수출하므로 외부 소비자 import 경로는 변경 없음.
 */

import type { CalculationStep } from "./transfer.types";
import type { SurchargeReliefReference } from "../transfer-surcharge-relief";
import type { DonorBuiltEchoEntry } from "../gb-result-donor-built-echoes";
import type { PurchasedPartEchoEntry } from "../result-purchased-part-echoes";
import type { RateClause } from "../transfer-tax-rate-clause";
import type { SurchargeApplication } from "../transfer-tax-surcharge-predicate";
import type { ExcludedHouse, ExclusionReason, MultiHouseSurchargeResult } from "../multi-house-surcharge";
import type { MarriageSubtractionStatus } from "./multi-house-surcharge.types";
import type { NonBusinessLandJudgment } from "../non-business-land";
import type { NewHousingReductionResult } from "../new-housing-reduction";
import type { TransferTaxPenaltyResult } from "../transfer-tax-penalty";
import type { Pre1990LandValuationResult } from "../pre-1990-land-valuation";
import type { PreDeemedPurchaseDetail } from "./transfer-pre-deemed-purchase.types";
import type { PublicExpropriationReductionResult } from "../public-expropriation-reduction";
import type { GbDesignatedLandResult } from "../gb-designated-land-reduction";
import type { ReplacementLandResult } from "../replacement-land-reduction";
import type { SelfFarmingReductionResult } from "../self-farming-reduction";
import type { ParcelResult } from "../multi-parcel-transfer";
import type { Rental97Result } from "../transfer-reductions/types";
import type { New994Result } from "../transfer-reductions/types";
import type { Unsold989Result } from "../transfer-reductions/types";
import type { New99Result } from "../transfer-reductions/new-99";
import type { Unsold988Result } from "../transfer-reductions/unsold-98-8";
import type { UnsoldHybridResult } from "../transfer-reductions/unsold-hybrid";
import type { InheritanceHouseValuationResult } from "./inheritance-house-valuation.types";
import type { MixedUseGainBreakdown } from "./transfer-mixed-use.types";
import type { CarryoverTaxationDetail } from "./transfer-carryover.types";
import type { SelfBuiltEchoEntry, SelfBuiltHousingPenaltyEcho } from "./transfer-self-built-housing.types";
import type { TransferBurdenedGiftBreakdown } from "./transfer-burdened-gift.types";
import type { CommercialBuildingValuationResult } from "./commercial-building.types";
import type { CommercialNblPartEcho } from "./commercial-appurtenant.types";
import type { FbLthdSliceDetail } from "./fb-lthd.types";
export type { FbLthdSlice, FbLthdSliceDetail } from "./fb-lthd.types";
import type { RedevelopmentResult } from "./transfer-redevelopment.types";
import type { FamilyBusinessCgtDetail } from "../transfer-tax-family-business";
import type { PreHousingDisclosureResult } from "./transfer-phd.types";
import type { SplitGainResult } from "./transfer-split-gain.types";
import type {
  ExpropriationValuationDetail,
  AuctionValuationDetail,
  HousingExpropriationValuationDetail,
} from "../transfer-tax-expropriation-valuation";

/**
 * 「소득세법」 §95⑤·⑥ — 비주택 → 주택 용도변경 장기보유특별공제 적용 내역 echo.
 *
 * 공제율을 **정수 %**로 담는다(8 = 8%). 소수 rate로 합산하면 표1(0.02 배수) + 표2(0.04 배수)
 * 조합에서 부동소수 오차가 1원 과소를 만들기 때문에 엔진이 정수 %로 계산하고, 표시 계층도
 * 같은 값을 그대로 쓴다(`conversion-holding-pct.ts` 참조).
 */
/**
 * 비사업용 토지 +10%p 중과배제(`nblSurchargeExcluded`)의 사유 — 효과(가산 0 · 해당 호 §104①1호)는 같고 **근거가 다르다**.
 * - `crisis_acquisition`: 취득일 기준 — 2009.3.16.~2012.12.31. 취득(부칙 제9270호 §14①)
 * - `transfer_deferral`: 양도일 기준 — 2009.3.16.~2015.12.31. 양도 + 지정지역 아님(§104⑥ · 제12169호 부칙 제20조)
 */
export type NblSurchargeExclusionReason = "crisis_acquisition" | "transfer_deferral";

export interface UsageConversionDetail {
  /**
   * 사실상 주거용으로 사용한 날 — `yyyy-MM-dd`.
   * ⚠️ **`Date`가 아니다**: 결과는 IndexedDB에 JSON으로 저장·복원되므로 Date는 왕복 후 문자열이 된다.
   */
  residentialUseStartDate: string;
  /** 비주택으로 보유한 완성연수 (취득일 ~ 주거용 사용 개시일) */
  nonHousingYears: number;
  /** 주택으로 보유한 완성연수 (주거용 사용 개시일 ~ 양도일 — §95⑥) */
  housingYears: number;
  /** 표1(일반) 보유분 공제율 — 정수 % */
  table1Pct: number;
  /** 표2(1세대1주택) 보유분 공제율 — 정수 % */
  table2HoldingPct: number;
  /** 표2 거주분 공제율 — 정수 % */
  residencePct: number;
  /** 표1 + 표2 보유분 합계가 40%를 넘어 §95⑤1호 단서로 잘렸는지 */
  holdingRateCapped: boolean;
  /** 주택 보유기간 밖이라 §95⑤2호 적용에서 제외된 거주 개월 수 (0이면 절사 없음) */
  residenceMonthsTrimmed: number;
}

/**
 * §90①의 `B`를 감면율별로 쪼갠 조각 — `TransferTaxResult.reducibleIncomeBuckets` 참조.
 * `income`은 **기본공제 前** 감면대상 양도소득금액, `rate`는 그 조각에 곱할 감면율이다.
 */
export interface ReducibleIncomeBucket {
  /** 감면대상 양도소득금액 (기본공제 前·감면율 前) */
  income: number;
  /** 이 조각에 곱할 감면율 (§90①의 E) */
  rate: number;
}

/** 부분 비사업용 자산의 파트별 장특 echo — `transfer-tax-lthd-nbl-part.ts`가 만든다(표시 전용 + 다건·세율 파트 분리의 단일 소스). */
export interface NblPartLthdDetail {
  /** 비사업용 파트 양도차익 — 면적(또는 파트) 비율로 나눈 몫 */
  nonBusinessGain: number;
  /** 그 밖의 파트(사업용분·상가 건물분) 양도차익 */
  businessGain: number;
  /** 비사업용 파트 장특 공제액(2016.1.1. 전 양도는 0 — 구 §95② 괄호 배제) */
  nonBusinessDeduction: number;
  /** 그 밖의 파트 장특 공제액(표1 — 취득일 기산) */
  businessDeduction: number;
  /** 비사업용 파트가 구 §95② 괄호로 배제된 경우의 사유 — 배제가 아니면 없다 */
  nonBusinessExclusionReason?: import("../legal-codes/transfer").LthdExclusionReason;
  /** 비사업용 파트 보유기간이 §95④ 단서로 2016.1.1.부터 기산되는가(2016년 양도 · 2016.1.1. 이전 취득) */
  nonBusinessAnchoredTo2016: boolean;
  /** 장특 차감 **후** 비사업용 파트 소득의 몫(정수 분수) — 이후 §104⑤ 파트별 세율이 이 몫으로 소득을 나눈다 */
  netShare?: { numerator: number; denominator: number };
  /** step 산식 문구(풀어쓰기) */
  formula: string;
}

export interface TransferTaxResult {
  /** 전액 비과세 여부 */
  isExempt: boolean;
  /**
   * **부분** 비과세 여부 — 「소득세법」 §89①3호 각 목에는 해당하나 12억 초과 고가주택이라
   * 초과분만 과세되는 상태 (2026-08-10 D-8에서 승격).
   *
   * ## 왜 노출하는가 — `isExempt`만으로는 §89①3호 해당 여부를 알 수 없다
   *
   * 전액 비과세는 조기반환(`buildExemptEarlyResult`)이라 `isExempt: true`지만, **고가주택은
   * 정상 경로를 끝까지 흘러 `isExempt: false`로 끝난다**. 그래서 「§89①3호 각 목의 주택
   * (고가주택 **포함**)의 양도에 해당하는가」는 **`isExempt || isPartialExempt`**로 봐야 한다.
   *
   * 소비자: `calcCarryoverScenarios`의 §97의2②2호 자동 판정.
   */
  isPartialExempt?: boolean;
  /**
   * §89①3호 각 목의 **전액 비과세 대상**인데 조기반환하지 않고 정상 경로로 계산했다 — 부수토지 비과세 제외(배율 초과 G-2 ·
   * 나중 취득 토지 보유요건 미달 G-3)나 PHD 때문이다. 이때 `isExempt`·`isPartialExempt`는 둘 다 false라, 「§89①3호 해당」은
   * **`isExempt || isPartialExempt || isExemptCore`**다. 참일 때만 싣는다.
   *
   * 소비자: 주택 split 파트 이월과세의 §97의2②2호 판정(`transfer-tax-split-carryover.ts` — G-3 토지만 과세여도 건물은 비과세 해당이다).
   */
  isExemptCore?: true;
  /**
   * [echo] `isExemptCore` 중 **부수토지 비과세 제외가 실제로 적용된** 결과 — 배율 초과분(G-2 · `excessLand`)·나중 취득 토지 보유요건 미달(G-3 · `laterLand`).
   * 건물분(과 G-2의 배율 이내 토지분)은 비과세다. `isExemptCore`만으로는 고를 수 없다 — §155⑳ 시나리오 B 미적용도 같은 플래그로
   * 정상 경로를 타지만 부수토지 제외 없이 전액 과세된다. `landOnly`는 토지만 본인 소유(건물분은 본인 신고분이 아니다)다 — 토지만 본인 × G-3처럼
   * 비과세로 남는 몫이 없으면 싣지 않는다. 결과 화면의 비과세 사유 카드(`LandExclusionExemptBasisCard`)만 읽는다. 세액 계산에는 미사용.
   */
  housingLandExemptExclusion?: { excessLand: boolean; laterLand: boolean; laterLandCause?: "residence"; laterLandRejudgedFrom?: "gift" | "inheritance"; landOnly?: true; extensionLand?: true };
  /** 비과세 사유 */
  exemptReason?: string;
  /**
   * [echo] §89② 예외(「소득세법 시행령」 §156의2·§156의3)로 받은 비과세의 표시 줄 — 1주택 판정의 같은 이름 필드를 그대로 싣는다
   * (`OneHouseJudgment.article89ExceptionApplied`). `exemptReason`(예: 「혼인 합가 (§155⑤) 1세대1주택 비과세」)만 보이면
   * 조합원입주권·분양권이 있는 세대가 실제로 기댄 조문이 결과 화면에서 사라진다. 세액 계산에는 미사용.
   */
  article89ExceptionApplied?: { label: string; legalBasis: string[] };
  /**
   * 정보성 경고 메시지 — F-2 (2026-05-12).
   * 비스코프 케이스 안내·계산 가정·실무 주의사항 등을 결과 카드·사이드바에 amber 배지로 노출.
   * 미설정 시 undefined (현재 케이스 12 다주택 중과 + 부담부증여에서만 채워짐).
   * 차단(throw)이 아닌 정보 전달용.
   */
  warnings?: string[];
  /**
   * [echo] 2026.12.22. 공포 개정세법 중 이 결과에 닿지만 **아직 반영하지 않은** 항목(`data/amendment-2027-notice.ts`). 세액 불변.
   * 결과 「확인이 필요한 사항」·PDF가 그린다. 해당이 없으면 키가 없다.
   */
  lawChangeNotices?: import("../data/amendment-2027-notice").Amendment2027Notice[];
  /**
   * [echo] 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③ · 시행령 §163⑩) — **route가 입력 가격을 치환한 내역**.
   * 엔진은 치환된 `transferPrice`·`acquisitionPrice`로만 계산하므로 이 값은 세액에 쓰이지 않는다(표시용).
   * 상대방을 고른 쪽만 싣는다(해당 없음은 키 없음). 조정하지 않은 경우(요건 미충족·모름)도 사유와 함께 싣는다.
   */
  relatedPartyPriceAdjustment?: {
    sale?: import("../related-party-price-adjustment").RelatedPartyPriceAdjustment;
    purchase?: import("../related-party-price-adjustment").RelatedPartyPriceAdjustment;
  };
  /** [echo] 매수자 부담 양도소득세 합산 — route가 양도가액을 바꾼 내역. 엔진은 읽지 않는다(표시용). */
  buyerPaidTaxAddition?: import("../transfer-buyer-paid-tax").BuyerPaidTaxAddition;
  /** 양도차익 */
  transferGain: number;
  /**
   * [echo] 전액 비과세 자산의 gross 양도차익 (양도가액 − 취득가액 − 필요경비).
   * 비과세 조기반환(buildExemptEarlyResult) 시 `transferGain`은 0으로 유지되므로,
   * 신고서 양식 표시(전체·비과세 양도차익, 단건 취득가액 역산)에서만 사용하는 echo.
   * 비과세가 아니면 undefined. 세액 계산에는 미사용.
   */
  exemptGrossGain?: number;
  /** 과세 양도차익 (12억 초과분 안분 후) */
  taxableGain: number;
  /** 환산취득가 사용 여부 */
  usedEstimatedAcquisition: boolean;
  /** 환산취득가 base 금액 (개산공제 제외) — 환산/감정가액 모드에서만 */
  estimatedBase?: number;
  /** 개산공제액 (취득시 기준시가 × 3%) — 환산/감정가액 모드에서만 */
  estimatedDeduction?: number;
  /**
   * [echo] 환산취득가 산정에 쓰인 취득시 기준시가. 결과 산식 표시 전용 (계산 로직 불변).
   * 환산취득가 모드(useEstimatedAcquisition)이고 토지/건물 분리(split) 아닐 때만 부착.
   * 감정가액·매매사례가액 모드는 비율 산식이 아니므로 미부착.
   */
  estimatedStdPriceAtAcquisition?: number;
  /** [echo] 환산취득가 산정에 **실제로** 쓰인 양도시 기준시가(영 §164⑨ 특례면 낮춘 분모 — `appliedConversionStdPrice`). 결과 산식 표시 전용. */
  estimatedStdPriceAtTransfer?: number;
  /** 엔진이 실제 차감한 필요경비 합계 (자본적지출+양도비, swap 적용 후). 신고서 양식 분리 표시용 */
  expenses?: number;
  /** §97② 단서 swap 발동 여부 (환산/감정가액 모드 + 자본+양도비 > 환산+개산공제) */
  swapApplied?: boolean;
  /**
   * 자본적 지출 표시값 (소득세법 §97① 2호) — 원시 입력의 자본적지출. 표시 전용 echo.
   * 신고서 양식은 **실가 모드에서 자본적지출을 필요경비 칸**에 그린다(서식 부표3 ⑥→⑬ → 부표1 ⑭).
   * 취득가액 칸에 얹는 예외(§97②2호 단서 swap · 이월과세 시나리오 A)만
   * `components/calc/results/transfer/exempt-gross-gain.ts`의 `capExInAcquisitionColumn`이 판정한다.
   */
  capitalExpenditureForDisplay?: number;
  /** §97② 단서 swap 비교 (분리 입력 시만 표시) */
  swapComparison?: {
    /** 환산취득가 + 개산공제 — 가목. §97③ 감가상각비 **공제 전** 값(사용자 결정 2026-10-20) */
    estimatedSide: number;
    directSide: number;
    chosen: "estimated" | "direct";
  };
  /**
   * [echo] 엔진이 실제로 쓴 감가상각비(§97③) — 표시 전용(세액 불변). 취득가액에서 공제됐다.
   * 취득가액 초과분은 취득가액까지로 절삭된 값이다. 미입력·0이면 없다.
   * ⚠️ §97②2호 단서(swap) 채택 시에는 취득가액을 차감하지 않으므로 **공제되지 않는다**
   *    (단서 비교의 가목도 공제 전 값이다) — 표시부는 `swapApplied`로 가른다.
   */
  depreciationAmount?: number;
  /** #3 공익수용 환산 양도시 기준시가 min[] 특례 산출근거 (Record) — 게이트 충족 시만 */
  expropriationValuationDetail?: ExpropriationValuationDetail;
  /** §164⑨2호 공매·경락 특례 산출근거 (총액 2후보) — 게이트 충족 시만. 1호와 배타(P4) */
  auctionValuationDetail?: AuctionValuationDetail;
  /** §164⑨1호 주택(라목) 총액 트랙 특례 산출근거 (총액 3후보) — 게이트 충족 시만 (P5) */
  housingExpropriationValuationDetail?: HousingExpropriationValuationDetail;
  /** 장기보유특별공제액 */
  longTermHoldingDeduction: number;
  /** 장기보유특별공제율 */
  longTermHoldingRate: number;
  /**
   * 장특공제 배제 사유 echo (§95② 본문 괄호 — 미등기·분양권·승계입주권·§104⑦ 다주택 중과).
   * 배제 경로에서만 채워짐 — 공제율 미달(보유 3년 미만 등) 0원은 undefined. UI 표시 전용.
   */
  lthdExclusionReason?: import("../legal-codes/transfer").LthdExclusionReason;
  /**
   * 장특 표2 「1주택」 축 echo — 주택 수 제외 반영 후 1주택 ∨ §155 등 의제(「소득세법 시행령」 §159의4 괄호).
   * 이 카드의 L-3 게이트가 본 값과 같다. 일괄양도의 부수토지 카드는 짝 주택의 이 값을 받아
   * (`appurtenantHouseVerdict.oneHouseForTable2`) 자기 원시 주택 수 대신 쓴다(S08-5). 세액 무영향 — 합산 엔진 전달용.
   */
  lthdTable2OneHouseAxis?: boolean;
  /**
   * 장특에 **실제로 적용한 공제표**(§95② 표1·표2) — 엔진이 보유·거주분을 낸 경로가 싣는다. 있으면 표시 계층은
   * sub-step 존재로 추정하지 않는다(`lthd-split-display.ts` `isTable2Applied`). 재개발·겸용·다필지와 옛 이력에는 없다.
   */
  lthdAppliedTable?: "table1" | "table2";
  /** 2028.1.1. 이후 양도에 적용한 §95② 표1(`t1`)·표2(`t2`) 또는 §95③ 표(`t3`). 그 전 양도 · 공제 없음은 없다. */
  lthdTable?: "t1" | "t2" | "t3";
  /** 공제의 이름 — 2028.1.1. 이후 양도만 싣는다. 없으면 화면 · 신고서 · PDF는 「장기보유특별공제」다. */
  lthdName?: string;
  /**
   * 이 자산에 푼 다주택 중과 판정(`resolveSurchargeApplication`) echo — 짝 부수토지 카드가 그대로 따른다(`toHouseVerdict` · `appurtenant-card-surcharge.ts`).
   * 재판정하지 않고 싣는다(이중 진실 금지).
   */
  surchargeEcho?: SurchargeApplication;
  /**
   * 장기보유특별공제 보유기간 실제 기산일 (사례 35).
   * - 기본값: acquisitionDate (용도변경 미적용 시)
   * - 다주택 용도변경 적용 시: conversionDate (사전법규재산 2022-684·881)
   * UI ⑦ 결과 카드에서 `lthdStartDate !== acquisitionDate` 비교로 override 자가 판정.
   */
  lthdStartDate: Date;
  /**
   * 비과세 양도소득금액 — 소득세법 시행령 §161①·② 안분 결과 비과세 부분
   * 장기임대주택 거주주택 비과세 특례(§155⑳ + §161) 적용 시에만 채워짐
   * = §95① 양도소득금액 − 과세대상 양도소득금액
   * 결과 표의 "비과세 양도소득금액" 행에 표시
   */
  nontaxableGainAmount?: number;
  /** 기본공제 */
  basicDeduction: number;
  /** 장기거주 1세대1주택 기본공제(§103① 단서) 판정 — 대상이 될 수 있는 주택에만. `amount`는 250만원을 넘겨 뺀 금액(`basicDeduction`에 들어 있다) */
  longResidenceDeduction?: import("../long-residence-basic-deduction").LongResidenceOutcome;
  /** 과세표준 (소득세법 §92 — 원 단위) */
  taxBase: number;
  /** 적용 세율 */
  appliedRate: number;
  /** 누진공제액 */
  progressiveDeduction: number;
  /** 산출세액 */
  calculatedTax: number;
  /** 중과세 유형 */
  surchargeType?: string;
  /** 추가 세율 */
  surchargeRate?: number;
  /** 중과세 유예 여부 */
  isSurchargeSuspended: boolean;
  /**
   * 중과 유예 근거 목 — §167의3①12의2 가목(a)/나목(na)/다목(da).
   * isSurchargeSuspended === true일 때만 유의미 (echo, MultiHouseSurchargeResult에서 전파).
   */
  surchargeSuspensionBasis?: "a" | "na" | "da";
  /** 나·다목 유예 시 계산된 양도 기한(절대기한 반영 후). basis가 na/da일 때만 유의미. */
  surchargeSuspensionDeadline?: Date;
  /** 한시 유예 근거 호 — §167의10①12의2 / §167의3①12의2 / §167의11①12호 / §167의4③6의2 (echo, MultiHouseSurchargeResult에서 전파 · 없으면 구 결과) */
  surchargeSuspensionClause?: string;
  /**
   * 부칙 §9270호 §14① — 2009.3.16~2012.12.31 취득 주택 세율 중과배제(조정지역 다주택이어도 기본세율).
   * 세율만 배제·§95② 장기보유특별공제 배제는 유지(서울고법 2024누55534 → 대법원 2025두33460 심리불속행 · 서울행정법원 2024구단68630).
   * echo(MultiHouseSurchargeResult 전파 · 명부 없으면 fallback 술어의 같은 판정 — 리뷰 US-08).
   */
  rateSurchargeStatutoryExcluded?: boolean;
  /**
   * 취득 경위(같은 세대원 증여·상속 · 상가 원조합원)가 위기취득 세율 배제를 막았다는 echo — `MultiHouseSurchargeResult.crisisOriginBar` 전파(명부 없으면 fallback 술어의 같은 판정).
   * 이 echo가 있으면 `rateSurchargeStatutoryExcluded`는 싣지 않는다(다주택 중과 세율·§95② 장기보유특별공제 배제 모두 그대로). 안내문은 `warnings`에 실린다. 세액 불변.
   */
  crisisOriginBar?: MultiHouseSurchargeResult["crisisOriginBar"];
  /**
   * 명부 없는 fallback에서 양도 주택이 감면주택(영 §167의3①5호·3호)이라 중과를 배제했다(STEP 0.45 — 리뷰 US-38). echo.
   * 다건 집계가 그룹 세액을 다시 구할 때 입력을 교정하고(`transfer-tax-aggregate-asset-records.ts`) 세율군을 progressive로 분류한다.
   * 정밀 판정이 있으면 싣지 않는다(그 판정 echo `multiHouseSurchargeEvaluation`가 같은 결론을 나른다).
   */
  surchargeExcludedByReduction?: boolean;
  /**
   * STEP 7이 세율 입력에 주입한 조특법 세율 특칙 echo(리뷰 US-39) — §98①1호 20%(`flat_rate_20`) 또는
   * §98의3④·§98의5③·§98의6③ 단기세율 배제(`suppress_short_term` + 조문). 다건·일괄양도 집계가 그룹 세액을
   * 다시 구할 때 **같은 입력**으로 되돌리는 재료다(단건 엔진 안에서만 주입되는 내부 플래그라 밖에서는 재현되지 않는다).
   */
  rateSpecialInjected?:
    | { kind: "flat_rate_20" }
    | { kind: "suppress_short_term"; by?: "unsold_98_3" | "unsold_98_5" | "unsold_98_6" };
  /**
   * 비사업용 토지 +10%p 중과배제(기본세율). 장특 표1 유지. echo. 사유는 `nblSurchargeExcludedBy`.
   */
  nblSurchargeExcluded?: boolean;
  /** `nblSurchargeExcluded`의 사유 echo */
  nblSurchargeExcludedBy?: NblSurchargeExclusionReason;
  /**
   * 엔진이 적용한 §104① 호 — 신고서 ③ 세율구분 코드 산정의 단일 소스.
   * §104① 후단·§104⑦ 후단 비교의 **승자**이므로 「해당 호 집합」은 표현하지 않는다.
   */
  rateClause?: RateClause;
  /**
   * 비사업용 토지 + 단기세율 채택 표지 — 신고서 ③ 세율구분 코드 1-35·1-36 표시 전용(NBL2611-V9-RI05). 세액 무영향.
   * 상세: `RateCalcResult.nonBusinessLandShortTerm`(transfer-tax-rate-calc.ts).
   */
  nonBusinessLandShortTerm?: boolean;
  /**
   * §104⑦ 후단 비교에서 단기세율(§104①2·3호)이 이긴 다주택 중과 후보 호 — 신고서 ③ 세율구분 코드
   * (별지 제84호서식 «1년 미만 / 1년 이상 2년 미만 보유 조정대상지역 내 주택으로서 1세대2주택(3주택)에 해당하는 주택») 표시 전용(R-c10-01). 세액 무영향.
   * 출처: `calcTax`의 `candidateClauses`(`surchargeClauseBeatenByShortTerm`).
   */
  surchargeShortTermClause?: import("../transfer-tax-rate-clause").SurchargeRateClause;
  /** §104⑧ 완화 가산율(완화 대상으로 답한 중과 주택에만 — `CalcTaxResult.surchargeReliefRate`). 통산 키 · 신고서 ③ 코드가 읽는다. */
  surchargeReliefRate?: number;
  /** 완화 대상인지 모르는 중과 주택을 «완화 대상»으로 보고 같은 신고를 다시 계산한 세액(병기 · 계획서 Q-1). 세액에는 쓰지 않는다. */
  surchargeReliefReference?: SurchargeReliefReference;
  /**
   * [echo] 차손 조기 반환의 다주택 중과 판정이 주택 수에 산입한 조합원입주권·분양권 수(`SurchargeApplication.countedRightCount`) — 신고서 ③ 코드 표시 전용(R-c10-04). 세액 무영향.
   * 차손 부수토지 카드는 정밀 판정을 싣지 않아 이 수만 따로 싣는다(차손 조기 반환도 `surchargeEcho`를 싣는다 — 짝 주택이 차손이어도 카드가 중과를 따른다).
   */
  surchargeCountedRightCount?: number;
  /**
   * [echo] 파트별 세율(소득세법 §104⑤) 판정을 거친 자산의 파트별 적용 호 — 신고서 ③ 세율구분 코드의 파트 열·합계 열 표시 전용(세액 무영향).
   * 파트 판정(`resolveSplitAwareTax`의 `splitPartDetail`)이 있을 때만 싣는다. `rateClause`(다건 호별 합산·차손 통산 그룹 키)와 섞지 않는다.
   * 계획서 `docs/02-design/features/split-part-filing-rate-code.plan.md`.
   */
  splitPartRateClauses?: import("../transfer-tax-split-part-rate-clause").SplitPartRateClause[];
  /**
   * §104 밖 세율 특례 표지(조특법 §98①1호 20%) — 신고서 ③ 세율구분 코드(1-92) 표시 전용.
   * `rateClause`(§104 호 축)에 섞지 않는다 — 그룹핑 키가 그 값을 읽는다.
   */
  specialRateBasis?: import("../transfer-tax-rate-clause").SpecialRateBasis;
  /** 총 감면세액 */
  reductionAmount: number;
  /** 감면 유형 (표시용 한글 라벨 — "자경농지", "장기임대주택" 등) */
  reductionType?: string;
  /**
   * 적용된 감면의 내부 식별자 (재계산·§133 한도 그룹핑용).
   * "self_farming" | "long_term_rental" | "new_housing" | "unsold_housing" | "public_expropriation"
   */
  reductionTypeApplied?: string;
  /**
   * 감면대상 양도소득금액 (합산 재계산의 분자, 조특령 §66 비율 적용 후).
   * 자경농지 편입일 부분감면 시 편입일 비율로 안분된 양도소득금액.
   * 편입 없으면 전체 양도소득금액과 동일.
   */
  reducibleIncome?: number;
  /**
   * 다건 어댑터 전용(`breakdownToFilingResult`) — 영 §167의2② 반영 후 §90①의 B(별지 84호 부표1 ⑲). 단건 엔진은 싣지 않는다.
   */
  eligibleIncomeAfterLoss?: number;
  /**
   * 다건 합산 M-8이 `reducibleIncome`에 **추가로** 곱해야 할 감면율 (미설정 = 1).
   * §97 계열·legacy 장기임대·legacy 신축·하이브리드는 별지84호 부표1 ⑲ 표시 계약 때문에
   * `reducibleIncome`에 감면율을 곱하지 않으므로, 그 잔여 감면율을 여기로 운반한다.
   * 근거·anchor: `transfer-tax-reductions-calc.ts` ReductionCandidate 주석 (코드리뷰 D8-01).
   */
  aggregateReductionRate?: number;
  /**
   * 「소득세법」 §90①의 **C(기본공제)를 흡수시킬 감면대상소득 버킷** — 감면율 오름차순.
   *
   * §90①: 감면액 = A × (B − C) / D × E. 다건 합산 M-8은 자산별 결과만 보고 `B`와 `E`를
   * 되살려야 하는데, `reducibleIncome` 한 필드로는 **유형마다 의미가 갈려** 되살릴 수 없다:
   *   · §97 계열 — `reducibleIncome` = B(감면율 前), 율은 `aggregateReductionRate`
   *   · §77·§77의2·§77의3 — `reducibleIncome` = **B × E**(율이 박혀 있고 율 필드는 미설정)
   * 게다가 §77은 현금분·채권분이 **서로 다른 율**을 갖고, §77의2는 현금분이 **감면대상 자체가
   * 아니다**. 단일 평균율로는 어느 쪽도 정확히 복원되지 않는다.
   *
   * ⇒ 「(감면율 前 소득, 그 율)」 쌍의 목록을 그대로 싣는다. `Σ income` = B이고,
   *   `Σ applyRate(income − 흡수분, rate)` = §90①의 `(B − C) × E`다.
   *   버킷에 실리지 않은 소득은 **비감면소득**이므로 §103②에 따라 C를 먼저 흡수한다.
   *
   * 미설정이면 M-8이 `[{ income: reducibleIncome, rate: aggregateReductionRate ?? 1 }]`로
   * 합성한다 — §97 계열·legacy·하이브리드는 그 합성이 정확하므로 설정하지 않는다.
   *
   * ⚠️ **기본공제 前 금액이어야 한다.** 단건 경로는 자산별 기본공제를 이미 뺀 뒤 율을 곱하지만,
   *    이 버킷은 그 차감 **前** 소득을 담는다 — 다건은 C를 신고 단위로 다시 배분하기 때문이다
   *    (집계는 `skipBasicDeduction: true`로 단건 엔진을 부른다).
   */
  reducibleIncomeBuckets?: ReducibleIncomeBucket[];
  /** 결정세액 (원 미만 절사) */
  determinedTax: number;
  /** §114조의2 신축·증축 가산세 (환산취득가액 or 감정가액 × 5%) */
  penaltyTax: number;
  /**
   * §114조의2 가산세 산정 기준액 (= 가산세 ÷ 0.05).
   * 환산취득가액 모드: 건물 환산취득가액. 감정가액 모드: 감정가액(2020.1.1 이후).
   * 결과 카드 산식 표시용 ("건물 환산취득가 X × 5%"). 가산세 미발동 시 0.
   */
  penaltyBase: number;
  /**
   * [echo] 일체 주택 본인 신축의 §114조의2 가산세 base 를 **건물분**으로 구했을 때의 산정 내역(`selfBuiltHousing` 입력이 base 를 정했을 때만).
   * 표시부는 값을 재계산하지 않고 이 echo 를 읽는다.
   */
  selfBuiltHousingPenalty?: SelfBuiltHousingPenaltyEcho;
  /** [echo, 어댑터 전용] §114조의2 가산세의 산정방식 — 집계에는 건별 step 이 없어 어댑터가 싣는다. 감정가액만이면 `"appraisal"`(상세명세서 라벨), 아니면 undefined(환산취득가액). */
  penaltyMethod?: "appraisal";
  /** [echo, 어댑터 전용] 집계에 든 카드별 일체 주택 본인 신축 §114조의2 가산세 echo(건물분) — 어댑터가 `properties[].selfBuiltHousingPenalty` 를 모아 싣는다(Q-12 PR-3). 단건 result 는 `selfBuiltHousingPenalty` 로 읽는다. */
  selfBuiltPenaltyEchoes?: SelfBuiltEchoEntry[];
  /** [echo, 어댑터 전용] 집계에 든 카드별 증여자 신축·증축 §114조의2 가산세 echo — 어댑터가 `properties[].carryoverTaxationDetail.donorBuiltPenalty` 를 모아 싣는다(PR-5a). 단건 result 는 `carryoverTaxationDetail`/`splitDetail` 로 읽는다. */
  donorBuiltPenaltyEchoes?: DonorBuiltEchoEntry[];
  /** [echo, 어댑터 전용] 집계에 든 카드 중 **시나리오 A로 채무 부분(매입분)을 나누어 계산한** 카드의 echo — 어댑터가 `properties[].carryoverTaxationDetail.scenarioA.purchasedPartSplit`(A 채택)을 모아 싣는다. PDF·상세명세서의 한 줄 고지가 읽는다(UI 설계서 `carryover-gift-debt-purchased-part-parts` §5). */
  purchasedPartEchoes?: PurchasedPartEchoEntry[];
  /**
   * [echo] 지방소득세 과세표준에 산입되는 가산세 = **§114조의2분만**.
   *
   * 국세기본법 §47의2~§47의4 신고불성실·납부지연 가산세는 지방소득세 과세표준에서
   * 제외된다(지방세법 §103의3). 엔진이 직접 산출한 result는 `penaltyTax` 자체가
   * §114조의2분만이라 이 필드가 없어도 되지만, **어댑터를 거친 result**는 그렇지 않다:
   *   · `aggregateToFilingResult`      → `penaltyTax`에 국기법분이 합산돼 있다
   *   · `mixedUseToFilingResult`       → 겸용엔 §114조의2가 없어 `penaltyTax`는 `penaltyDetail`에 담기지 않은 국기법분이다
   *                                      (상세가 있으면 0 — R-c06-01, 없는 G-43 전 result는 국기법분 그 자체)
   *   · `breakdownToFilingResult`      → `penaltyTax`에 국기법분이 합산돼 있다
   * 따라서 지방소득세 산식을 쓰는 표시부는 `penaltyTax`가 아니라 이 필드를 봐야 한다
   * (`local-income-tax-display.ts` 단일 소스). 미지정이면 `penaltyTax`로 폴백한다.
   */
  localTaxPenalty?: number;
  /**
   * 지방소득세 = 결정세액 × 10% + 건물별 §114조의2 가산세 × 10%, 각각 원 미만 절사(`localIncomeTaxOf`).
   *
   * 근거: 과세표준 「지방세법」 §103②(=「소득세법」 §92 과세표준) × 세율 §103의3 − 감면 §103의4,
   * 여기에 §114조의2분을 §103의9②(환산·감정취득가액 × 0.5%)로 따로 가산한다.
   * 축 설명: `components/calc/results/transfer/local-income-tax-display.ts`.
   */
  localIncomeTax: number;
  /** 지방소득세가 「소득세의 10%」와 다를 때만 — 「지방세법」 §103의3 직접 적용 내역과 10% 참고값. */
  localIncomeTaxDetail?: import("../transfer-local-income-tax").LocalIncomeTaxDetail;
  /**
   * [echo] 농어촌특별세 **총액** (「농어촌특별세법」 §5①1호 — 조특법 감면세액 × 20%).
   *
   * 엔진은 세 갈래로 나눠 산정하고 `totalTax`에 합산한다:
   *   · 소득금액차감형(§99의3·§99·§98의8)  → `new993Detail.ruralSurtax` 등 detail에도 부착
   *   · 하이브리드(§98의7·§99의2 등)        → 해당 detail에 부착
   *   · **세액감면형(§77·§77의2·§77의3·§97 계열)** → 부착할 detail이 없다
   * 종전에는 총액 필드가 없어 표시부가 detail 11종을 훑어 재구성했고, 그래서 세액감면형은
   * 구조적으로 0이 됐다(신고서·명세서·요약카드·PDF 전부). 표시부는 이 필드를 정본으로 쓴다
   * — 해석은 `transfer/reduction-eligible-income.ts`의 `resolveRuralSurtax` 단일 소스.
   * 미지정(옛 저장 결과)이면 종전 detail 합산으로 폴백한다.
   */
  ruralSurtax?: number;
  /**
   * NH-38 — 농어촌특별세 미납분의 납부지연가산세(「국세기본법」 §2 1호 차목·§47의4①).
   * 소득세분 `penaltyDetail.delayedPaymentPenalty`와 **별도**다(Q-22 — 세목 간 상계 안 함) — `totalTax`에 포함된다.
   * 납부지연 입력이 있고 미납 농특세가 있을 때만 존재한다.
   */
  ruralSurtaxDelayedPenalty?: import("../transfer-tax-rural-surtax-penalty").RuralSurtaxDelayedPenaltyDetail;
  /**
   * US-29 — 양도소득분 지방소득세의 가산세(지방세기본법 §53 무신고 · §54 과소신고 · §55 납부지연 · §57② 감면).
   * 국세 가산세(`penaltyDetail`)와 **별도**이며 `totalTax`에 포함된다(지방세법 §103의2 3호). `localIncomeTax`(본세)에는 넣지 않는다.
   * 가산세 입력(`filingPenaltyDetails`·`delayedPaymentDetails`)이 없으면 존재하지 않는다.
   */
  localIncomePenalty?: import("../transfer-tax-local-income-penalty").LocalIncomePenaltyDetail;
  /** 총 납부세액 */
  totalTax: number;
  /** 계산 과정 steps */
  steps: CalculationStep[];
  /**
   * 다주택 중과세 상세 판정 결과 (houses[] 제공 시만 포함)
   * UI에서 제외 주택 목록·배제 사유 표시용
   */
  multiHouseSurchargeDetail?: {
    effectiveHouseCount: number;
    rawHouseCount: number;
    excludedHouses: ExcludedHouse[];
    exclusionReasons: ExclusionReason[];
    isRegulatedAtTransfer: boolean;
    warnings: string[];
    excludedPresaleRights?: Array<{ id: string; reason: string }>; // #2b §167의4⑤ 배우자 분양권/입주권 차감
    /** MHS2612-MS-14·MS-55 — 혼인 배우자 차감 창의 열림·닫힘 사유 echo(세액 불변) */
    marriageSubtractionStatus?: MarriageSubtractionStatus;
    /** MHS2612-MS-12·MS-45 — 중과 판정 주택 집합에 더한 §155⑳ 카드 임대 호 행 id(출처 표시 전용 · 세액 불변) */
    cardRentalHouseIds?: string[];
    /** 부칙 §9270호 §14① — 2009.3.16~2012.12.31 취득 주택 세율 중과배제(기본세율). 장특 배제는 유지. */
    rateSurchargeStatutoryExcluded?: boolean;
    /** MHS2612-MS-20 (O-37) — 위기 취득 판정일 echo(계산기 중과 카드는 `original_member_house` 갈래만 읽는다). 세액 불변 */
    crisisAcquisition?: MultiHouseSurchargeResult["crisisAcquisition"];
    /** 취득 경위(같은 세대원 증여·상속 · 2009.3.15. 이전 소유 상가 원조합원)가 위기취득 세율 배제를 막았다(집행기준 104-0-9·10). 세액 불변 echo */
    crisisOriginBar?: MultiHouseSurchargeResult["crisisOriginBar"];
  };
  /**
   * houses[] 정밀 다주택 중과 판정의 **원본 결과** echo (2026-08-13 F01). 세액 로직 불변.
   *
   * 바로 위 `multiHouseSurchargeDetail`은 **표시용 부분집합**이라 세율 재계산에 필요한
   * `surchargeApplicable`·`surchargeType`·`isSurchargeSuspended`가 없다. 그래서 다건 집계
   * (`transfer-tax-aggregate-helpers.ts`)가 자산별 세액을 다시 구할 때 이 판정을 재사용하지
   * 못하고 **원시 플래그**(householdHousingCount·isRegulatedArea)로 되돌아가, 단건이 배제한
   * 중과가 다건에서 되살아났다.
   *
   * 정밀 결과를 **재판정하지 않고 그대로 싣는다** — 집계가 `runMultiHouseSurchargeStep`을
   * 다시 부르면 이중 진실이 된다.
   */
  multiHouseSurchargeEvaluation?: MultiHouseSurchargeResult;
  /**
   * SR1225-130 — 이 자산이 중과 판정 근거를 싣는 자산인가(`showsSurchargeJudgment` echo · 세액 불변). 결과 PDF의 판정 근거 줄이 읽는다.
   * 위 원본 echo는 조합원입주권 · 분양권 양도와 토지만 출자한 원조합원의 청산금 단독신고에도 남고(다건 재계산용), 재개발 완공 주택 결과에는 표시용 상세가 없어 둘 다 게이트가 못 된다.
   */
  surchargeJudgmentShown?: boolean;
  /**
   * 비사업용 토지 판정 상세 결과 (nonBusinessLandDetails 제공 시만 포함)
   * UI에서 사업용/비사업용 판정 근거 표시용
   */
  nonBusinessLandJudgmentDetail?: NonBusinessLandJudgment;
  /**
   * 장기임대 §97의3·§97의4 장특공제 특례 평가 결과 (Phase 2 — 2026-06-11).
   * reductions에 rental_97_3/rental_97_4 본 필드 항목 포함 시 세팅 (불적용 사유 포함).
   */
  rental97LthdDetail?: Rental97Result;
  /**
   * 비주택 → 주택 용도변경 §95⑤·⑥ 적용 내역 echo (2026-08-05).
   * 미적용(토글 없음·2025-01-01 전 양도·표2 대상 아님)이면 undefined.
   * 계산 로직은 이 필드를 읽지 않는다 — 결과 화면 산출근거 표시 전용.
   */
  usageConversionDetail?: UsageConversionDetail;
  /**
   * 장기임대 §97 본문/단서·§97의2·§97의5 세액감면 평가 결과 (Phase 2 — 2026-06-11).
   * reductions에 해당 항목 포함 시 세팅 (불적용 사유 포함).
   */
  rental97TaxDetail?: Rental97Result;
  /**
   * §99의4 농어촌·고향주택 주택수 제외 평가 결과 (2026-06-11).
   * reductions에 new_99_4_rural/new_99_4_hometown 포함 시 세팅 (불적용 사유·추징 경고 포함).
   * eligible 시 비과세·12억 안분·LTHD 표2에 유효 주택수(count−1) 반영 — 중과 주택수는 미반영(R-D).
   */
  new994Detail?: New994Result;
  /**
   * §98의9 수도권 밖 준공후미분양 주택수 제외 평가 결과 (2026-06-11).
   * eligible 시 §99의4 동일 경로 — 동시 적격이면 §99의4 우선(F-4). 종부세 ②는 범위 외. */
  unsold989Detail?: Unsold989Result;
  /**
   * §99의4·§98의9 **선언 전건** 평가 결과 — 명부 행에서 온 선언이면 행 id(`houseId`)를 싣는다.
   * `new994Detail`·`unsold989Detail`은 각 유형의 **첫 선언**이라 같은 유형 두 번째 행이 보이지 않는다
   * (`docs/00-pm/transfer-calc-count-exclusion-row-link.plan.md` Q-6). 표시 전용 — 세액 불변.
   */
  houseCountExclusionDetails?: import("../transfer-reductions/unsold-98-9").HouseCountExclusionDetail[];
  /** §99 신축주택(IMF 1차) 차감 — 5년 내 전액/5년 후 안분 + 재개발 변형(령 §99①) (P1) */
  new99Detail?: New99Result;
  /** §98의8 준공후미분양 50% 공제 — 5년 발생분 × 50% + 임대 5년(등록 후 기산) (P1) */
  unsold988Detail?: Unsold988Result;
  /** §98의7 9억↓ 미분양 하이브리드 — 5년 내 세액감면 100%/5년 후 공제 (P2) */
  unsold987Detail?: UnsoldHybridResult;
  /** §99의2 신축·미분양·1세대1주택 하이브리드 — 6억 OR 85㎡ (P2) */
  unsold992Detail?: UnsoldHybridResult;
  /** §98의3 서울 밖 미분양 — 100%(과밀 60%)·농특세 비과세 (P3) */
  unsold983Detail?: UnsoldHybridResult;
  /** §98의5 수도권 밖 미분양 — 인하율별 60/80/100%·농특세 비과세 (P3) */
  unsold985Detail?: UnsoldHybridResult;
  /** §98의6 준공후미분양 50% — 1호/2호 (5년 내 감면 1호 한정) (P3) */
  unsold986Detail?: UnsoldHybridResult;
  /** §98의2 지방 미분양 — 특칙 전용 (장특 표2·기본세율, 감면세액 없음) (P4) */
  unsold982Detail?: UnsoldHybridResult;
  /** §98의4 비거주자 10% 세액감면 — 5년 무관 단일, 중과 배제 비대상 (P4) */
  unsold984Detail?: UnsoldHybridResult;
  /** §98 미분양 국민주택 — 세율 20% 특례 (P5) */
  unsold98Detail?: UnsoldHybridResult;
  /** P5 모드 2 — 보유 감면주택 주택수 제외 판정 echo */
  specialHouseExclusionDetail?: import("../transfer-reductions/unsold-hybrid-p5").SpecialHouseExclusionResolution;
  /** 신축·미분양 감면 상세 (newHousingDetails 제공 시) — 매칭 조문·감면율·5년 안분 표시용 */
  newHousingReductionDetail?: NewHousingReductionResult;
  /**
   * 공익사업용 토지 수용 감면 상세 결과 (조특법 §77)
   * reductions에 public_expropriation 유형 포함 시만 세팅
   */
  publicExpropriationDetail?: PublicExpropriationReductionResult;
  /**
   * 개발제한구역 매수대상 토지 감면 상세 결과 (조특법 §77의3)
   * reductions에 gb_designated_land 유형 포함 시만 세팅. 40%/25%/비적격 판정 표시용.
   */
  gbDesignatedLandDetail?: GbDesignatedLandResult;
  /** 공공매입임대주택 건설용 토지 감면 상세 (조특법 §97의10) — reductions에 public_rental_land가 있을 때만 */
  publicRentalLandDetail?: import("../public-rental-land-reduction").PublicRentalLandResult;
  /**
   * 대토보상 과세특례 상세 결과 (조특법 §77의2 — 40% 세액감면 모드)
   * reductions에 replacement_land_comp 유형 포함 시만 세팅.
   */
  replacementLandDetail?: ReplacementLandResult;
  /**
   * 자경농지 감면 상세 결과 (조특법 §69 + 시행령 §66④1호·§66⑦)
   * reductions에 self_farming 유형 포함 시만 세팅.
   * 편입일 부분감면·3년 유예 경과 여부·감면대상 양도소득금액 포함.
   */
  selfFarmingReductionDetail?: SelfFarmingReductionResult;
  /**
   * 신고불성실·지연납부 가산세 상세 결과
   * filingPenaltyDetails 또는 delayedPaymentDetails 제공 시만 포함
   */
  penaltyDetail?: TransferTaxPenaltyResult;
  /**
   * 수정신고(경정) 상세 결과 — input.amendment 제공 시만 포함.
   * 추가납부 본세·§48② 감면·신고불성실·납부지연·총 납부세액.
   */
  amendmentDetail?: import("./transfer-amendment.types").AmendmentDetail;
  /**
   * 1990.8.30. 이전 취득 토지 기준시가 환산 상세 결과
   * pre1990Land 제공 시만 포함. UI에 5유형 분류·분모/비율 capping 내역 표시용.
   */
  pre1990LandValuationDetail?: Pre1990LandValuationResult;
  /** 의제취득일 전 «매수» — 영 §176조의2④ ①·② 비교 내역(적용했을 때만) */
  preDeemedPurchaseDetail?: PreDeemedPurchaseDetail;
  /** 다필지 계산 상세 결과 (parcels 제공 시만 포함) */
  parcelDetails?: ParcelResult[];
  /** 필지마다 세율 판정이 갈린 다필지 자산의 세율 파트 — 다건 집계가 같은 파트로 세율·기본공제·차손을 다시 정한다. 갈리지 않으면 없다. */
  parcelRateParts?: import("../transfer-tax-parcel-rate-parts").ParcelRatePart[];
  /** 토지/건물 분리 계산 상세 (landAcquisitionDate 제공 시) — 각 양도차익·장특 내역 표시용 */
  splitDetail?: SplitGainResult;
  /** 개별주택가격 미공시 취득 환산 상세 (preHousingDisclosure 제공 시) — 안분비율·산식 표시용 */
  preHousingDisclosureDetail?: PreHousingDisclosureResult;
  /** 상속 취득가액 의제 상세 (inheritedAcquisition 제공 시) — case A/B 비교 표시용 */
  inheritedAcquisitionDetail?: import("./inheritance-acquisition.types").InheritanceAcquisitionResult;
  /** 상속 주택 환산취득가 상세 (inheritedHouseValuation 제공 시) — 3-시점·1990 환산 산식 표시용 */
  inheritedHouseValuationDetail?: InheritanceHouseValuationResult;
  /** 겸용주택 분리계산 (propertyType === "mixed-use-house"). UI 4-카드. */
  mixedUseDetail?: MixedUseGainBreakdown;
  /** 배우자등 이월과세 상세 (carryoverTaxation 제공 시). UI 비교 카드. */
  carryoverTaxationDetail?: CarryoverTaxationDetail;
  /**
   * 재개발/재건축 양도 상세 (redevelopment 제공 시). UI 3분할 카드 + FilingFormTable 3열.
   * 시행령 §166②1호 안분 결과 (preApproval / postApprovalExistingHouse / settlement).
   * 환산 케이스는 valuationMeta 포함 (§164⑦ 단서 발동 여부).
   */
  redevelopmentDetail?: RedevelopmentResult;
  /** 장기임대 거주주택 비과세 특례(§155⑳·§161). rentalHousingException 제공 시. */
  rentalHousingExceptionDetail?: import("../transfer-tax/rental-housing-exception/types").RentalHousingExceptionResult;
  /** Phase 2: 조특법 §99의3 신축주택 과세특례 상세. type==="new_99_3" 시. UI 5년 안분·부호·농특세 산식. */
  new993Detail?: import("../transfer-reductions/new-99-3").New993Result;
  /**
   * 세율 적용 주석 — 부수토지 일체과세(§89①3호·영§154⑦) 등 특수 세율 분기 시 한국어 주석.
   * 신고서 양식 표의 세율 행 아래에 표시. 일반 누진세율 케이스는 undefined.
   * 예: "부수토지 일체과세(§89①3호·영§154⑦): 70%"
   */
  shortTermNote?: string;
  /**
   * 상업용건물·오피스텔 환산취득가 산정 상세 결과.
   * commercialBuildingValuation 제공 + 환산 모드 시만 포함.
   * 결과 카드 산식 표시·신고서 토지/건물 분리 표 재현에 사용.
   */
  commercialBuildingValuationDetail?: CommercialBuildingValuationResult;
  /**
   * 상업용건물 부수토지 초과분의 **토지분·건물분 파트 산출 echo**(NBL2611-V5-BX01) — 초과분(또는 §101① 단서)이 있고 비사업용 판정이 난
   * 상가에만 존재한다. 비사업용 파트는 토지분 양도차익 × 초과 비율이고 건물분에는 +10%p가 걸리지 않는다.
   */
  commercialNblPart?: CommercialNblPartEcho;
  /**
   * 부분 비사업용 자산의 **파트별 장기보유특별공제 echo**(NBL2611-V5-G1 · R15) — 2016.1.1. 전 양도(구 §95② 괄호 배제) 또는
   * 2016년 양도(§95④ 단서 2016.1.1. 기산)라 비사업용 파트와 그 밖의 파트(사업용분·상가 건물분)의 규칙이 갈릴 때만 존재한다.
   * 이때 `longTermHoldingDeduction`은 두 파트 공제액의 합이다.
   */
  nblPartLthd?: NblPartLthdDetail;
  /**
   * 가업상속공제 자산 §95④ 후단 장기보유특별공제의 **부분별 echo**(계획서 transfer-fb-lthd-portion-gain §5.3) — 의제 §97의2④
   * 결과에서만 존재한다(`{...imputedResult, familyBusinessDetail}`로 그대로 반환되어 최상위에 실린다). 표시 전용 — 공제액은
   * `longTermHoldingDeduction`이 정본이다. 이전 이력(IndexedDB `resultData`)에는 없으므로 optional로만 읽는다.
   */
  fbLthdDetail?: FbLthdSliceDetail;
  /**
   * 일반건물(토지+건물 일괄) 환산취득가 산정 상세 결과.
   * propertyType === "general_building" aggregate 경로에서만 포함.
   * 결과 카드 산식 표시·신고서 토지/건물 분리 표 재현에 사용.
   */
  generalBuildingValuationDetail?: import("../general-building-valuation").GeneralBuildingOutput;
  /**
   * 부담부증여 양도세 명세 (burdenedGiftInfo 제공 시만 포함).
   * 상증법 평가 Max + 채무비율 + 자산별 안분 결과 + Phase 2 증여세 연결용 export.
   * 결과 카드 "상증법 평가 명세" 섹션 + "납세의무자: 증여자" 라벨 표시에 사용.
   */
  transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown;
  /**
   * 가업상속공제 §97의2④ 의제 취득가액 상세 (familyBusinessInheritance 제공 시만 포함).
   * UI 시니어 후속 위임 — 결과 카드 산식 표시용.
   */
  familyBusinessDetail?: FamilyBusinessCgtDetail;
}

/**
 * 감면·취득가액 상세 카드가 읽는 필드 묶음 — `ReductionDetailCards`의 **단일 계약**.
 *
 * ## 왜 별도 타입인가
 *
 * 일괄(bundled) 모드의 `PerPropertyBreakdown`은 자산별로 `calculateTransferTax`를 완전히
 * 호출하고도(계산은 정상) **결과의 Detail을 버려서** 산출근거 카드가 화면에 나오지 않았다.
 * 이 타입을 두 곳(`TransferTaxResult` · `PerPropertyBreakdown`)이 함께 만족하게 해서
 * **같은 컴포넌트를 단건·일괄 양쪽에서 재사용**한다(dual-truth 회피).
 *
 * 필드를 추가할 때는 `pickReductionDetails()`(transfer-tax-aggregate.ts)에도 함께 넣는다 —
 * 타입만 넓히면 일괄 경로에서 값이 조용히 비어 있다.
 *
 * ⚠️ `calculatedTax`·`taxBase`는 **포함하지 않는다**. 일괄에서는 합산 과세표준 기준이라
 *    자산별 값이 다르다(`refCalculatedTax`·`taxBaseShare`가 그 자리를 대신한다).
 *    호출부가 명시 prop으로 넘겨 의미를 드러낸다.
 */
export type TransferReductionDetailSource = Pick<
  TransferTaxResult,
  | "selfFarmingReductionDetail"
  | "inheritedAcquisitionDetail"
  | "inheritedHouseValuationDetail"
  | "newHousingReductionDetail"
  | "rental97LthdDetail"
  | "usageConversionDetail"
  | "lthdName"
  | "rental97TaxDetail"
  | "new994Detail"
  | "unsold989Detail"
  | "houseCountExclusionDetails"
  | "new99Detail"
  | "unsold988Detail"
  | "unsold987Detail"
  | "unsold992Detail"
  | "unsold983Detail"
  | "unsold985Detail"
  | "unsold986Detail"
  | "unsold982Detail"
  | "unsold984Detail"
  | "unsold98Detail"
  | "new993Detail"
  | "publicExpropriationDetail"
  | "replacementLandDetail"
  | "gbDesignatedLandDetail"
  | "publicRentalLandDetail"
  | "specialHouseExclusionDetail"
>;

/**
 * 평가·판정 상세 카드가 읽는 필드 묶음 — `ValuationDetailCards`의 **단일 계약** (R1-a).
 *
 * `TransferReductionDetailSource`(감면 24종)와 같은 목적이다. 일괄(bundled) 모드가
 * 자산별로 `calculateTransferTax`를 완전히 호출하고도 결과의 Detail을 버려
 * **산출근거가 화면에 안 나오던** 표시 갭을 좁힌다. 계산에는 영향이 없다.
 *
 * 필드를 추가할 때는 `pickValuationDetails()`(transfer-tax-aggregate.ts)에도 함께 넣는다 —
 * 타입만 넓히면 일괄 경로에서 값이 조용히 빈다(침묵 누락).
 *
 * `splitDetail`·`pre1990LandValuationDetail`은 단건 결과뷰의 인라인 렌더를
 * `SplitGainDetailSection`·`Pre1990LandValuationDetailCard`로 추출한 뒤 편입했다(R1-b).
 *
 * ⚠️ **제외**: `mixedUseDetail`·`redevelopmentDetail`·`generalBuildingValuationDetail`은 해당 자산이
 *    일괄에서 차단되어(PR #854) 도달 불가. `amendmentDetail`은 집계 최상위에 이미 있다.
 */
export type TransferValuationDetailSource = Pick<
  TransferTaxResult,
  | "commercialBuildingValuationDetail"
  | "commercialNblPart"
  | "nonBusinessLandJudgmentDetail"
  | "nblSurchargeExcluded"
  | "nblSurchargeExcludedBy"
  | "multiHouseSurchargeDetail"
  | "multiHouseSurchargeEvaluation"
  | "surchargeJudgmentShown"
  | "lthdExclusionReason"
  | "expropriationValuationDetail"
  | "housingExpropriationValuationDetail"
  | "auctionValuationDetail"
  | "preHousingDisclosureDetail"
  | "rentalHousingExceptionDetail"
  | "familyBusinessDetail"
  | "fbLthdDetail"
  | "carryoverTaxationDetail"
  | "splitDetail"
  | "preDeemedPurchaseDetail"
  | "pre1990LandValuationDetail"
  | "selfBuiltHousingPenalty"
  | "parcelDetails"
>;
