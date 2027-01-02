/**
 * 양도소득세 공개 타입 정의
 *
 * Layer 2 (Pure Engine)의 퍼블릭 API 타입. 엔진 본체(`../transfer-tax.ts`) 외에도
 * API Route / Store / UI / 테스트 등 다수 파일에서 공유되므로 본체와 분리하여
 * 타입 의존 그래프를 얕게 유지한다.
 *
 * 소득세법 §92~§118 기반.
 */

import type { GiftHouseholdBasis } from "../one-house/gift-household-basis";
import type { CarryoverRateResidence } from "../one-house/spouse-carryover-residence";
import type { SurchargeApplication } from "../transfer-tax-surcharge-predicate";
import type { FbImputedTerms, FbSliceGains } from "../family-business-lthd-slices";
import type {
  HouseInfo,
  PresaleRight,
  MultiHouseGracePeriodInput,
} from "../multi-house-surcharge";
import type {
  NonBusinessLandInput,
} from "../non-business-land";
import type {
  NewHousingReductionInput,
} from "../new-housing-reduction";
import type {
  FilingPenaltyInput,
  DelayedPaymentInput,
} from "../transfer-tax-penalty";
import type {
  Pre1990LandValuationInput,
} from "../pre-1990-land-valuation";
import type { ParcelInput } from "../multi-parcel-transfer";
import type { LandRebuildPriorHouse } from "../transfer-land-rebuild-rate";
import type { SaleSplitExemption } from "../sale-split-deemed-unclear";
import type { SelfBuiltHousingInput } from "./transfer-self-built-housing.types";
import type { InheritanceAcquisitionInput, CommercialInheritanceValuationInput } from "./inheritance-acquisition.types";
export type { TransferReductionStub } from "./transfer-reductions-stub.types";
export type { Rental97Result } from "../transfer-reductions/types";
export type { New994Result } from "../transfer-reductions/types";
export type { Unsold989Result } from "../transfer-reductions/types";
export type { New99Result } from "../transfer-reductions/new-99";
export type { Unsold988Result } from "../transfer-reductions/unsold-98-8";
export type { UnsoldHybridResult, Unsold986RentalPeriodEcho } from "../transfer-reductions/unsold-hybrid";
import type { InheritanceHouseValuationInput } from "./inheritance-house-valuation.types";
import type { MixedUseAssetInput } from "./transfer-mixed-use.types";
import type { CarryoverTaxationInput } from "./transfer-carryover.types";
import type { CommercialAppurtenantLandInput } from "./commercial-appurtenant.types";
import type { PreDeemedPurchaseInput } from "./transfer-pre-deemed-purchase.types";
export type { CommercialAppurtenantLandInput } from "./commercial-appurtenant.types";
export type { PreDeemedPurchaseInput, PreDeemedPurchaseDetail } from "./transfer-pre-deemed-purchase.types";

// CarryoverTaxationInput, CarryoverTaxationDetail 은 transfer-carryover.types.ts 에 정의됨.
// 외부 소비자 편의를 위해 재수출.
export type { CarryoverTaxationInput, CarryoverTaxationDetail } from "./transfer-carryover.types";

/**
 * §155⑦ 각 호 — 농어촌주택의 3유형.
 * 1호 상속(피상속인 취득 후 5년 이상 거주) / 2호 이농(취득 후 5년 이상 거주) / 3호 귀농.
 */
export type RuralHouseKind = "inherited" | "farm_exit" | "return_to_farm";

/**
 * §155① 신규 주택의 **취득 경위** (결정 #43 · G6-4) — 명부 행에는 「취득일」 하나뿐이라 권리(분양권·조합원입주권)로 취득해 완공된 주택에
 * 완공일을 넣으면 해석이 부적용으로 본 순차 사례까지 §155①이 고지 없이 성립했다. 경위와 권리 취득일을 받아 갈래를 나눈다.
 *
 * - `general` 일반 취득(매매·상속·증여 등) — 취득일 그대로
 * - `successor_right` 조합원입주권을 승계취득해 완공 — `rightAcquisitionDate` = 승계취득일
 * - `original_member_house` 원조합원이 기존주택을 헐어 재개발·재건축으로 완공 — 기존주택의 연장이라 취득일 = 기존주택 취득일
 * - `original_member_non_house` 원조합원(상가·토지 등 주택 아님)으로 완공 — `rightAcquisitionDate` = 관리처분계획 인가일
 * - `presale` 분양권으로 취득해 완공 — `rightAcquisitionDate` = 분양권 취득일
 * - `self_rebuild` 보유 주택을 헐고 다시 지은 주택(자가 재건축·신축) — 기존주택의 연장이라 취득일 = 헐기 전 주택 취득일
 * - `unknown` 모름(또는 미입력) — §155①만이 근거이면 불성립 + 확인 필요
 * - `not_collected` 명부 행이 없는 경로(직접 선언·증여 부담부)에서 경위를 답하지 않았다(그 경로의 질문은 `declared-new-house-origin.ts`) — 현행대로 판정하고 확인 필요를 알린다
 */
export type NewHouseOriginKind =
  | "general"
  | "successor_right"
  | "original_member_house"
  | "original_member_non_house"
  | "presale"
  | "self_rebuild"
  | "unknown"
  | "not_collected";

/**
 * 「소득세법 시행규칙」 §75① — §156의2③ 전단·§156의3② 전단의 「3년 이내에 양도하지 못하는
 * 경우로서 재정경제부령으로 정하는 사유」.
 *
 * ⚠️ **`TemporaryTwoHouseDelayReason`(§155⑱)과 다르다** — 그쪽은 5호인데 여기는 **3호뿐**이다
 *    (4호 현금청산금 소송 · 5호 수용재결·매도청구소송이 **없다**). 재사용하면 조용히 넓어진다.
 */
export type RightDisposalDelayReason =
  /** 1호 한국자산관리공사에 매각을 의뢰한 경우 */
  | "kamco"
  /** 2호 법원에 경매를 신청한 경우 */
  | "auction"
  /** 3호 「국세징수법」에 따른 공매가 진행 중인 경우 */
  | "public_sale";

/**
 * §89② 배제의 예외 — 권리 취득 후 **3년이 지나** 종전주택을 양도한 경우의 선언.
 * 「소득세법 시행령」 §156의2④ · §156의3③ / 「소득세법 시행규칙」 §75①.
 */
export type RightThreeYearException =
  | {
      /** §156의2④ · §156의3③ — 신축주택 완성·이주·거주 */
      kind: "new_house";
      /** ④1호·2호 「관리처분계획등(분양권)에 따라 취득하는 주택이 **완성된**」 날 */
      completionDate: Date;
      /** ④1호 「완성된 후 3년 이내에 그 주택으로 **세대전원이 이사**」 — 자기선언 */
      movedInWithin3Years: boolean;
      /** ④1호 「**1년 이상 계속하여 거주**할 것」 — 자기선언 */
      residedOneYearOrMore: boolean;
    }
  | {
      /**
       * §156의2④**2호 전단** · §156의3③2호 전단 — 신축주택이 **완성되기 전**에 종전주택을 양도.
       *
       * 🔑 완성일이 **없어도 성립**한다. 2호는 「완성되기 전 **또는** 완성된 후 3년 이내」라
       *    전단은 완성일 비교가 필요 없고, 사업이 진행 중이면 준공일 자체가 정해지지 않는다.
       * 🔑 이때 **1호(이사·거주)는 장래 요건**이다 — 아직 완성되지 않았으니 이행할 수 없고,
       *    그래서 §156의2⑬(분양권은 §156의3⑩)가 「제4항제1호의 요건을 충족하지 **못하게 된 때**」의
       *    추징을 따로 규정한다. ⇒ 두 boolean은 **이행 예정**의 선언이다.
       */
      kind: "before_completion";
      /** ④1호 「완성된 후 3년 이내에 세대전원이 이사」할 것 — 자기선언(장래) */
      movedInWithin3Years: boolean;
      /** ④1호 「1년 이상 계속하여 거주」할 것 — 자기선언(장래) */
      residedOneYearOrMore: boolean;
    }
  | {
      /** 「소득세법 시행규칙」 §75① — 경매·공매 등 */
      kind: "delay";
      reason: RightDisposalDelayReason;
      /**
       * §75①은 요건이 **둘**이다 — 「3년이 되는 날 **현재** 해당」 **그리고**
       * 「**해당 각 호의 어느 하나의 방법에 따라 양도된** 경우」. §155⑱은 전자만 요구하므로
       * 그쪽을 복사하면 후자가 빠진다.
       */
      disposedByThatMethod: boolean;
    }
  | {
      /** 둘 다 해당하지 않음을 **명시 선언** — 이때만 §89② 배제가 확정된다 */
      kind: "none";
    };

/**
 * §89② 배제의 예외 — **동거봉양·혼인 합가** 세대의 최초양도주택 성격 선언.
 * 「소득세법 시행령」 §156의2⑧(동거봉양)·⑨(혼인). 분양권은 §156의3⑥이 그대로 준용한다.
 *
 * ⑧ 본문은 「1주택과 1조합원입주권, **1주택과 2조합원입주권**, 2주택과 1조합원입주권 또는
 * 2주택과 2조합원입주권 등」을 **명문으로 열거**한다 ⇒ 권리 2개 세대에도 예외가 있다.
 *
 * ⚠️ **§155④⑤와 술어를 공유하지 말 것** — 그쪽은 주택 + 주택 조합이라 아래 3·4·5호의
 *    「합가 전 보유 구성」 요건이 아예 없다. 재사용은 합가일·선양도 **두 사실까지**다.
 *
 * 🔑 각 갈래는 **최초양도주택을 합가 전에 소유하던 자**가 그때 무엇을 갖고 있었는지를 가른다
 *    (⑧1호 각 목). 갈래마다 붙는 요건이 다르므로 하나의 boolean으로 뭉칠 수 없다.
 */
export type MergedHouseholdFirstHouse =
  | {
      /** ⑧3호(⑨2호) — 합친 날 이전에 **1주택만**(1호가목·2호가목) 소유하던 자의 주택 */
      kind: "house_only";
    }
  | {
      /**
       * ⑧4호가목(⑨3호가목) — 합가전 조합원입주권이 **관리처분계획등의 인가로 최초 취득**된 것
       * (최초 조합원입주권)인 경우.
       */
      kind: "initial_right";
      /** 「최초양도주택이 … **사업시행계획 인가일 이후 취득**된 것」 — 자기선언 */
      acquiredAfterApproval: boolean;
      /** 「취득 후 **1년 이상 거주**하였을 것」 — 자기선언 */
      residedOneYear: boolean;
    }
  | {
      /** ⑧4호나목(⑨3호나목) — 합가전 조합원입주권이 **매매 등으로 승계취득**된 것인 경우 */
      kind: "succeeded_right";
      /** 「최초양도주택이 합가전 조합원입주권을 **취득하기 전부터 소유**하던 것」 — 자기선언 */
      ownedBeforeRight: boolean;
    }
  | {
      /** ⑧4호다목(⑨3호다목) — 합친 날 이전 취득한 **분양권**인 경우 */
      kind: "presale_right";
      /** 「최초양도주택이 … 분양권을 **취득하기 전부터 소유**하던 것」 — 자기선언 */
      ownedBeforeRight: boolean;
    }
  | {
      /**
       * ⑧5호(⑨4호) — 합친 날 이전에 **권리만**(1호나목·2호나목) 소유하던 자의 그 권리에 의하여
       * **합친 날 이후에 취득하는** 주택.
       */
      kind: "right_only";
    }
  | {
      /**
       * 합친 날 이전에 **일시적 2주택**(종전주택 + 신규 주택)이던 자의 종전주택 — 권리는 상대방의 것이다.
       * ⑧·⑨ 각 호에는 없고 회신이 인정한다(서면-2022-부동산-5519 · 서면-2018-부동산-1263).
       */
      kind: "temporary_two_house";
    }
  | {
      /** 어느 호에도 해당하지 않음을 **명시 선언** — 이때만 이 축의 예외가 확정 배제된다 */
      kind: "none";
    };

/**
 * §155⑧·§167의10①3호 공통 — 재정경제부령이 정하는 「부득이한 사유」.
 * 법문 예시: 취학, 근무상의 형편, 질병의 요양, 그 밖에 부득이한 사유.
 */
export type UnavoidableReasonKind = "study" | "work" | "illness" | "other";

/**
 * §155⑱ 각 호 — §155① 처분기한(3년/⑯ 5년)의 예외 사유.
 * 「다른 주택을 취득한 날부터 **3년이 되는 날 현재**」 해당해야 한다(기준시점 주의).
 */
/**
 * 동거봉양 합가의 직계존속 연령 요건(결정 #9) — 「합가일 현재 만 나이」 기준(재산세과-291 · 서면법규과-820 · 사전-2015-법령해석재산-0424).
 *   · `over_60`       — 직계존속(배우자의 직계존속 포함) 중 1명 이상이 만 60세 이상 (§155④ 본문·1호·2호 · §156의2⑧2호 · §155② 단서)
 *   · `care_benefit`  — 요양급여를 받는 60세 미만 직계존속(§155④3호) — **§155④ 경로에서만** 인정, §156의2⑧2호·§155② 단서에는 없다
 *   · `none`          — 위에 해당하지 않는다(사실의 선언 → 불성립, 고지 없음)
 * 미선택(`undefined`)은 모름이다.
 */
export type ParentalCareParentAge = "over_60" | "care_benefit" | "none";

export type TemporaryTwoHouseDelayReason =
  /** 1호 한국자산관리공사에 매각을 의뢰한 경우 */
  | "kamco"
  /** 2호 법원에 경매를 신청한 경우 */
  | "auction"
  /** 3호 「국세징수법」에 따른 공매가 진행 중인 경우 */
  | "public_sale"
  /** 4호 정비사업 현금청산금 지급 소송 진행 중 또는 종료됐으나 미지급 */
  | "cash_settlement_suit"
  /** 5호 정비사업 수용재결·매도청구소송 진행 중 또는 종료됐으나 미지급 */
  | "expropriation_suit";

// ── 부담부증여 / 상업용건물 / 재개발 타입 (800줄 정책 — sibling 파일 분리) ──
import type { BurdenedGiftInfo } from "./transfer-burdened-gift.types";
export type { BurdenedGiftInfo, TransferBurdenedGiftBreakdown, BurdenedGiftValuationMode } from "./transfer-burdened-gift.types";
import type { CommercialBuildingValuationInput } from "./commercial-building.types";
export type { CommercialBuildingValuationInput, CommercialBuildingValuationResult } from "./commercial-building.types";
import type { RedevelopmentInfo } from "./transfer-redevelopment.types";
export type { RedevelopmentInfo, RedevelopmentResult, RedevelopmentBranchDetail, RedevelopmentValuationMeta } from "./transfer-redevelopment.types";

// ── 가업상속공제 자산 양도 §97의2④ 타입 (800줄 정책 — sibling 엔진 파일 분리) ──
import type { FamilyBusinessInheritanceTransferInput } from "../transfer-tax-family-business";
export type { FamilyBusinessInheritanceTransferInput, FamilyBusinessCgtDetail } from "../transfer-tax-family-business";

// ── 수정신고(경정) 타입 (800줄 정책 — sibling 파일 분리) ──
import type { AmendmentInput } from "./transfer-amendment.types";
import type { SameRateGain } from "../lthd-same-piece";
import type { LandSameHousehold } from "../later-land-residence";
import type { RebuildLandTerms } from "../one-house/self-rebuild-aggregation";
export type { AmendmentInput, AmendmentDetail, AmendmentUnderReductionMode } from "./transfer-amendment.types";

/** `TransferTaxInput.splitCarryoverBasis`의 파트 한 칸 — 해결자 전용(와이어 아님). */
export interface SplitCarryoverPartBasis {
  /** 증여자 취득 당시 그 파트 기준시가 총액(양수) — 환산 파트에서만 세운다 */
  stdAtAcq?: number;
  /** §97의2①3호 증여세 상당액(한도 적용 후) — 환산 파트에서만 세운다. 실가 파트는 종전대로 `*DirectExpenses`에 합산된다 */
  giftTaxExpense?: number;
}

/** `TransferTaxInput.areaSplitShare` — 배율 분리 카드 한 장의 면적 몫(엔진 내부 · 와이어 아님). */
export interface AreaSplitShare {
  /** 한도 초과 면적 ÷ 필지 전체 면적 — route `resolveCompanionSplit`의 값 그대로 */
  excessRatio: number;
  /** 이 카드 — 초과 카드 = floor(전체 × excessRatio), 한도 내 카드 = 나머지 */
  part: "appurtenant" | "excess";
  /** 이 카드 면적(㎡) — 표시용 */
  cardAreaM2: number;
  /** 필지 전체 면적(㎡) — 표시용 */
  totalAreaM2: number;
}

export interface TransferTaxInput {
  /** 물건 종류 */
  propertyType: "housing" | "land" | "building" | "right_to_move_in" | "presale_right" | "mixed-use-house" | "commercial_building" | "general_building_unit" | "general_building" | "redevelopment_apt";
  /** 양도가액 (원, 정수) */
  transferPrice: number;
  /** 총 물건 양도가액 (지분 모드 전용) — 12억 안분 분모. 미설정 시 transferPrice (사례 27) */
  totalPropertyTransferPrice?: number;
  /** [엔진 내부 · 와이어 아님] SR1225-60 — `transferPrice`가 입력값이 아니라 함께 양도의 기준시가 안분값(영 §166⑥)이다. 보상액 합계와 견주지 않는다. */
  transferPriceApportioned?: true;
  /** [엔진 내부 · 와이어 아님] SR1225-60 — `totalPropertyTransferPrice`가 1세대1주택 단위의 합계액(주택 + 부수토지)으로 덮였다(`applyOneHouseUnitPrice`). */
  oneHouseUnitPriced?: true;
  /**
   * 같은 물건의 지분을 **한 사람이 나눠 취득해 전부 양도**하는 카드(축 B · 지분 분할 취득)인가 — route(⑭)가 싣는다.
   * 공유(타인 소유 지분이 있음)와 구별하는 데만 쓴다 — 입주권 공유지분 양도의 「확인 필요」 고지는 공유에만 붙인다(#11).
   * 폼·Zod 입력이 아니다(서버가 다자산 구성에서 도출).
   */
  soleSplitAcquisition?: boolean;
  /** 부담부증여 12억 안분 분모 (F-1 해석 B — 증여가액 C). 우선순위 1번 분모 */
  burdenedGiftDenominator?: number;
  /**
   * **엔진 내부 전달용** — 재개발(§166) × 이월과세 시나리오 A의 증여세 상당액(「소득세법」 §97의2①3호, 시행령 §163의2② — 한도 적용 전).
   * `transfer-tax-carryover.ts`가 A 입력에만 싣고 `runRedevelopmentGainSteps`가 인가 전 분 필요경비 독립 산입항(`RedevelopmentSplitInput.carryoverGiftTaxExpense`)으로 넘긴다.
   * 요청 body·Zod·route 매핑에 없는 필드라 클라이언트가 보낼 수 없다(anchor가 잠근다). 재개발 경로는 `expenses`·`transferExpense`를 읽지 않아 종전에는 증여세가 사라졌다.
   */
  carryoverGiftTaxExpense?: number;
  /** 양도일 */
  transferDate: Date;
  /** 취득가액 (0이면 환산취득가 사용) */
  acquisitionPrice: number;
  /** 취득일 */
  acquisitionDate: Date;
  /**
   * 매매계약일 — 분양·매매계약 + 계약금 납부 기준일 (선택).
   * 조특법 §99·§99의3·§98 시리즈·§97의2·§97의5·§99의2 등 신축·미분양·임대 감면 13개 조문의
   * 시한 판정 1차 기준. 미입력 시 acquisitionDate fallback (조문 단서 "매매계약 + 계약금 = 취득").
   * 자산-수준 폼 필드 `AssetForm.assetContractDate`와 1:1 매핑.
   */
  assetContractDate?: Date;
  /**
   * 필요경비 (deprecated — 호환 유지).
   * 신규 입력은 `capitalExpenditure` + `transferExpense` 분리 사용.
   * 두 신규 필드 미입력 시 이 값을 자본+양도비 합으로 간주, §97② 단서 swap 비활성.
   */
  expenses: number;
  /** 자본적 지출액 (소득세법 §97① 2호 가목) — §97② 단서 swap 비교에 사용 */
  capitalExpenditure?: number;
  /** 양도비 (소득세법 §97① 2호 나목) — §97② 단서 swap 비교에 사용 */
  transferExpense?: number;
  /**
   * 감가상각비 계상액 (소득세법 §97③) — 양도자산 보유기간에 그 자산의 감가상각비로서 각 과세기간의
   * 사업소득금액 계산 시 필요경비에 산입했거나 산입할 금액. **취득가액에서 공제**한다
   * (시행규칙 별지 제84호서식 부표3 ④ 차감항목 「감가상각비」·코드 141).
   *
   * 실가·감정가액·매매사례가액·환산취득가액 모두에 적용된다(조심2013서4988 — 「환산가액을 적용하는
   * 경우라 하여 이를 달리 적용한다는 규정이 없다」). §97②2호 단서(swap) 비교는 **차감 후** 취득가액으로
   * 한다(사용자 결정 2026-10-02 · 해석례 미확보 — 계획서 V-1).
   * 이월과세·부담부증여·토지건물 분리취득·겸용·다필지·재개발은 validate가 막는다(Phase C).
   * 미입력 = 0 = 종전과 동일.
   */
  depreciationAmount?: number;
  /** 환산취득가 사용 여부 */
  useEstimatedAcquisition: boolean;
  /** 취득시 기준시가 (환산취득가 사용 시 필수) */
  standardPriceAtAcquisition?: number;
  /** 양도시 기준시가 (환산취득가 사용 시 필수) */
  standardPriceAtTransfer?: number;
  /**
   * 양도 주택의 양도 당시 기준시가(주택 공시가격) — 명부 없는 중과 판정 구성(§155⑳ 거주주택·불성립 임대 호 복원·§155①⑦ 의제)의
   * 양도 주택 행 전용(`noRosterSellingHouse`). 소득세법 시행령 §167의3①1호(가액기준 3억 이하) 판정에 쓴다.
   *
   * `standardPriceAtTransfer`와 따로 둔 이유: 그 값은 실가 모드에서 ④가 싣지 않는다 — 실으면 감면 기준시가 폴백·장특·환산 등
   * 중과와 무관한 축이 함께 움직인다(계획서 `calc-selling-house-std-price-value-region.plan.md` Q-4). 명부가 있으면 양도 주택 행
   * `houses[selling].officialPrice`가 같은 값을 싣는다.
   */
  sellingHouseStdPriceAtTransfer?: number;
  /**
   * 동일조정기간 내 취득·양도 시 「양도당시 기준시가」 환산 입력
   * — 소득세법 시행령 §164⑧ · 시행규칙 §80①~⑤.
   *
   * 미제공이면 STEP 0.47은 no-op이다(회귀 0). 제공되고 §164⑧ 요건
   * (양도당시 기준시가 == 취득당시 기준시가)이 성립할 때만 `standardPriceAtTransfer`가 치환된다.
   *
   * 자산 종류를 가리지 않는다 — 토지·건물·개별주택·공동주택·오피스텔·상업용건물 공통
   * (시행규칙 §80①1호가목 괄호가 개별주택가격·공동주택가격 공시를 명시적으로 포함).
   */
  sameAdjustmentPeriod?: SameAdjustmentPeriodTransferInput;
  /** [엔진 내부 · 와이어 아님] STEP 0.47이 `standardPriceAtTransfer`를 영 §164⑧ 환산액으로 바꿨다 — 영 §164⑨1호 ㎡당 트랙이 이 총액에서 출발한다(V-18). */
  stdPriceAtTransferBySec164_8?: true;
  // ── 공익수용 양도당시 기준시가 차감 특례 (소득세법 시행령 §164⑨ 1호) — 모두 optional, 미제공 시 현행 ──
  /** 양도원인 — "public_expropriation" 시 §164⑨1호 특례 게이트 후보. 2호(공매·경락)는 아래 isAuctionTransfer. */
  transferCause?: "general" | "public_expropriation";
  /** 양도시 기준시가 (원/㎡) — min[] 첫 후보 */
  standardPricePerSqmAtTransfer?: number;
  /** 양도 면적 (㎡) — min[] × 면적 */
  transferArea?: number;
  /** 보상가액 (원/㎡) — min[] 후보 */
  compensationPerSqm?: number;
  /** 보상산정 기초 기준시가 (원/㎡) — min[] 후보 */
  compensationBasisStdPrice?: number;
  // ── §164⑨ 2호 공매·경락 특례 (계획 P4) — 1호와 배타(N3). 총액 2후보 ──
  /** §164⑨2호 대상(국세징수법 공매·민사집행법 강제경매·저당권실행 경매). transferCause와 배타. */
  isAuctionTransfer?: boolean;
  /** 그 공매 또는 경락가액 (총액, 원) — min(양도당시 기준시가 총액, 공매·경락가액) 후보 */
  auctionPrice?: number;
  // ── §164⑨ 1호 주택(라목) 총액 트랙 (계획 P5) — 개별주택가격은 총액이라 원/㎡ 분해 없음 ──
  /** 보상액 총액 (원) — 주택 수용 min(개별주택가격, 보상액, 보상기초) 후보 */
  housingCompensationTotal?: number;
  /** 보상액 산정 기초 기준시가 총액 (원) — 주택 수용 min 후보 */
  housingCompensationBasisTotal?: number;
  // ── §164⑨ 1호 건물 split 토지분 트랙 (계획 P6/D6) — 토지·건물 취득일 분리 양도의 토지분만 ──
  // 시행규칙 §80⑧: 보상기초=토지 개별공시지가만 → §164⑨1호는 split 토지분에만 적용(건물 무변경).
  // 값은 **총액**(split의 landStdAtTransfer가 총액이라 min[]도 총액 3후보). 건물 자산·수용·환산 전용.
  /** 토지분 보상액 총액 (원) — split min(양도시 토지 기준시가 총액, 보상액, 보상기초) 후보 */
  splitLandCompensationTotal?: number;
  /** 토지분 보상액 산정 기초 기준시가 총액 (원) — split min 후보 */
  splitLandCompensationBasisTotal?: number;
  /** 세대 보유 주택 수 */
  householdHousingCount: number;
  /**
   * SR1225-79 — 함께 양도 컴패니언 전용 엔진 내부 값(⑭ `bundled-split-helpers`가 싣는다 · ⑫ Zod에 없다 — 클라이언트가 보낼 수 없다).
   * 주 자산에 다른 보유 주택 목록이 있는데 이 자산에는 목록이 닿지 않았다 — 명부 없는 중과 고지가 「목록이 입력되지 않아」 대신
   * 「목록은 첫 자산에만 적용되어」로 시작한다(`noRosterSurchargeFallbackNotice`). 세액 불변.
   */
  rosterOnPrimaryAsset?: boolean;
  /**
   * §104①4호 단서(영 §167의6 1호) — 양도 당시 양도자가 속한 1세대가 **다른** 분양권
   * (주택의 입주자로 선정된 지위)을 보유하지 않는지. `propertyType === "presale_right"` +
   * 2018.1.1~2021.5.31 양도 + 조정대상지역 조합에서만 의미가 있다. 미제공 시 단서 불성립
   * (모름 = 혜택 불성립) — §104①4호 50% 단일세율이 그대로 적용된다.
   */
  presaleRightNoOtherRight?: boolean;
  /**
   * §104①4호 단서(영 §167의6 2호) — 양도자가 30세 이상이거나 배우자가 있는지(미성년자는
   * 제외하며, 배우자가 사망·이혼한 경우를 포함한다). 위 `presaleRightNoOtherRight`와 짝.
   * 미제공 시 단서 불성립.
   */
  presaleRightAgeOrSpouseMet?: boolean;
  /** 세대 보유 조합원입주권 수 (양도일 현재) — §89①4호 가목 판단. 미제공 시 0 */
  householdRightCount?: number;
  /**
   * §89①4호 1세대1입주권 **판정 사실** — 판정 메뉴 전용 운반 상자 (P4-3b).
   *
   * 🔑 계산기는 같은 두 사실을 `redevelopment.exemptionEligibleAtApproval`·
   *    `redevelopment.otherHouseAcquisitionDate`로 보낸다. 판정 메뉴가 그 블록을 쓸 수 없는
   *    이유는 그것이 §166 3분할 **산식 입력**을 필수로 끌고 오기 때문이다(Q-7 분할선).
   *    ⇒ 상자는 둘, **규칙은 `resolveOneRightExemptionClause` 하나**다.
   */
  oneRightExemptionFacts?: {
    eligibleAtApproval: boolean;
    otherHouseAcquisitionDate?: Date;
    /** 나목 괄호 「대통령령으로 정하는 사유」(시행령 §155⑱ 1~5호) — `redevelopment.otherHouseDisposalDelayReason`과 같은 사실. */
    otherHouseDisposalDelayReason?: TemporaryTwoHouseDelayReason;
    /** 나목 ⑱ 사유의 「그 방법으로 양도」 선언 — `redevelopment.otherHouseDisposalDelayDisposedByThatMethod`와 같은 사실(D-06). */
    otherHouseDisposalDelayDisposedByThatMethod?: boolean;
    /**
     * 양도하는 입주권의 관리처분계획인가일(E-3 후속) — 분양권 요건(법률 제18578호 부칙 제7조②·③)과
     * 재건축 기준일 고지용. 계산기는 같은 값을 `redevelopment.approvalDate`(필수)로 보낸다.
     */
    approvalDate?: Date;
    /** 출자 자산 — `redevelopment.originalAssetType`과 같은 사실(#13 · 토지면 아래 선언이 「예」일 때만 4호 성립) */
    originalAssetType?: "land" | "housing";
    /** 토지 출자일 때만 — 인가일·양도일 두 시점 모두 같은 세대가 철거 대상 건물을 소유(#13) */
    landHouseholdOwnedBuilding?: boolean;
  };
  /** 거주기간 (월) */
  residencePeriodMonths: number;
  /**
   * 거주 구간(전입일~전출일) — 판정 메뉴·계산기의 구간 입력 모드가 싣는다(2026-11 리뷰 I-07). 기한 말일 현재 거주를 정확히 셀 때만 쓴다
   * (`one-house/deadline-holding.ts`). 구간 합이 `residencePeriodMonths`와 다르면 쓰지 않는다.
   */
  residenceIntervals?: { start: Date; end: Date }[];
  /**
   * 판정 메뉴 전용 — 양론 반대 입장(C2·C7)이 빼는 행까지 빼고 다시 도출한 §155① 짝(2026-11 리뷰 D-79 안 A). `null`은 「다시 도출했는데 짝이 없다」,
   * 키 없음은 「보내지 않았다」(직접 API·중과 메뉴 — 종전 동작). 양론 재판정 입력만 읽는다(`one-house/contested-issues.ts`) — 세액 경로는 보지 않는다.
   */
  contestedTemporaryTwoHouse?: TransferTaxInput["temporaryTwoHouse"] | null;
  /**
   * 판정 메뉴 전용 — 양론 C1(상속주택 지분 동일세대원 증여) 반대 입장(A) 기준으로 다시 도출한 §155① 짝(D-79 C1 변형). 뜻은 `contestedTemporaryTwoHouse`와 같다 —
   * C2·C7 짝과 반대 입장이 달라(C1은 행을 되돌리고 C2·C7은 뺀다) 따로 싣는다. 양론 재판정 입력만 읽는다.
   */
  contestedGiftedInheritedTemporaryTwoHouse?: TransferTaxInput["temporaryTwoHouse"] | null;
  /** 양도일 기준 조정대상지역 여부 */
  isRegulatedArea: boolean;
  /** 취득일 기준 조정대상지역 여부 */
  wasRegulatedAtAcquisition: boolean;
  /**
   * 양도 자산 법정동코드 (선택 — 10자리 권장, 5자리 시군구도 가능).
   * 제공 시 isRegulatedArea/wasRegulatedAtAcquisition boolean fallback 대신
   * data/regulated-areas.ts의 정밀 시점 판정을 사용.
   * 미제공 시 boolean fallback 유지 (회귀 0 보장).
   */
  regionCode?: string;
  /**
   * 소재지 법정동이 「동 안 일부 지구만 조정대상지역」인 동일 때 — 그 주택이 지정 지구 안인가(사용자 선언).
   * 위치 사실이라 모든 날짜 판정에 같은 값을 쓴다(`isRegulatedByBjdCode`의 `inDistrict`). 미선언 = 지정(모름=불리) + 확인 필요.
   */
  regionInDesignatedDistrict?: boolean;
  /** 미등기 여부 */
  isUnregistered: boolean;
  isNonBusinessLand: boolean; // 비사업용 토지 여부
  /**
   * 양도 당시 이 비사업용 토지가 「소득세법」 §104의2② **지정지역**에 있는가(사용자 선언).
   *
   * 양도일이 2009.3.16.~2015.12.31.이면 지정지역 **밖**의 비사업용 토지는 8호 중과가 유예된다(§104⑥ · 제12169호 부칙 제20조 — `data/nbl-rate-deferral-era.ts`).
   * `false`일 때만 유예가 켜진다. **미선언(undefined) = 모름 → 중과 유지 + 확인 필요**(모르는데 유리하게 적용하면 과소신고가산세 부담).
   * 유예 기간 밖이거나 비사업용 토지가 아니면 읽지 않는다.
   */
  isDesignatedArea?: boolean;
  /**
   * 비사업용 토지 파트의 **양도소득 몫**(정수 분수) — 상업용건물처럼 건물분이 섞인 자산에서 엔진이 파생한다
   * (토지분 양도차익 × 초과 면적 비율 ÷ 자산 양도차익, NBL2611-V5-BX01). 있으면 `nonBusinessLandAreaRatio`의
   * 4자리 반올림 대신 이 분수로 파트 소득을 나눈다. 미지정=기존 면적비율 경로.
   */
  nonBusinessLandPartShare?: { numerator: number; denominator: number };
  nonBusinessLandAreaRatio?: number; // 부분 면적비율(목장 §168의10③·기타토지 §168의11①·복합용도 §168의11⑥·연접 다필지 §168의11⑤·바닥면적 외 §101①2호나목) — 엔진 파생(judgeNonBusinessLand), 미지정=1 전량중과
  /**
   * 조합원입주권 승계취득 여부 (propertyType === "right_to_move_in" 일 때만 의미).
   * true = 승계조합원 (장특공제 배제), false/미지정 = 원조합원.
   * 소득세법 §95② 본문 괄호(「조합원으로부터 취득한 것은 제외한다」): 조합원입주권은 원조합원에 한해 장기보유특별공제 적용.
   */
  isSuccessorRightToMoveIn?: boolean;
  /** 1세대 여부 */
  isOneHousehold: boolean;
  /** 일시적 2주택 정보 */
  temporaryTwoHouse?: {
    previousAcquisitionDate: Date;
    newAcquisitionDate: Date;
    /**
     * §155⑯ 공공기관·법인 지방이전 특례 — 「제1항 중 "3년"을 "5년"으로 본다」.
     * 후단으로 **1년 요건(종전주택 취득 후 1년 경과)도 면제**된다 — 효과가 둘이다.
     *
     * 요건: 수도권 1주택 + 수도권 소재 법인·공공기관의 수도권 밖 이전 +
     * 그 임원·사용인·종사자 세대가 취득한 신규주택이 이전한 시·군 또는 **연접** 시·군 소재.
     * 「수도권 1주택」은 종전 주택 법정동코드로, 「연접」은 두 시·군 코드로 자동 판정하고(코드가 없으면 이 선언을 따른다 — W-2),
     * 나머지는 자기선언이다(`meetsPublicInstitutionRelocationRegion` · 2026-11 리뷰 D-08·D-54).
     */
    publicInstitutionRelocation?: boolean;
    /**
     * §155⑯ 「이전한 시·군」 — 법인·공공기관이 이전한 시·군 코드(행안부 표준 10자리).
     * `newHouseSigunguCode`와 함께 주면 「또는 이와 연접한 시·군」을 **자동 판정**한다.
     * 미제공 시 자기선언(`publicInstitutionRelocation`)을 그대로 신뢰한다.
     */
    relocatedSigunguCode?: string;
    /** §155⑯ 신규주택 소재 시·군 코드(행안부 표준 10자리) */
    newHouseSigunguCode?: string;
    /**
     * §155⑱ — §155① 본문 괄호「(제18항에 따른 사유에 해당하는 경우를 포함한다)」.
     * 해당 시 **3년(또는 ⑯의 5년) 처분기한을 초과해도** 요건 B를 충족한 것으로 본다.
     *
     * ⚠️ 판정 기준시점은 양도일이 아니라 **「다른 주택을 취득한 날부터 3년이 되는 날 현재」**다
     * (계획서 G-2). 자기선언 입력이므로 UI가 기준시점을 명시한다.
     */
    disposalDelayReason?: TemporaryTwoHouseDelayReason;
    /**
     * §155⑱ 「해당 각 호의 매각 등의 방법으로 양도하는 경우」 — **2022-02-15 전 양도분의 요건**이다(대통령령 제32420호가 삭제 —
     * `data/temporary-two-house-delay-era.ts`). 그 전 양도에서 `disposalDelayReason`을 골랐으면 이 값이 true여야 처분기한 예외가 적용된다
     * (미입력 = 모름 = 불성립). 2022-02-15 이후 양도에서는 읽지 않는다.
     */
    disposalDelayDisposedByThatMethod?: boolean;
    // ── §155①2호 조정대상지역 — 「종전의 주택이 조정대상지역에 있는 상태에서 조정대상지역에 있는
    //    신규 주택을 취득」 (OH-01 A2b). 판정: `resolveRegulatedAtNewAcquisition`.
    /** 신규 주택 법정동코드(10자리 — 명부 행 주소). 있으면 신규 취득일 기준 정밀 판정(선언보다 우선). */
    newHouseRegionCode?: string;
    /** 신규 주택이 지정 지구 안인가 — `regionInDesignatedDistrict`와 같은 규약(명부 행 선언). */
    newHouseInDesignatedDistrict?: boolean;
    /** 코드가 없을 때 — 신규 주택 취득 당시 신규 주택이 조정대상지역이었나(사용자 선언). */
    newHouseRegulatedAtAcquisition?: boolean;
    /** 양도주택 `regionCode`가 없을 때 — 신규 주택 취득 당시 종전 주택이 조정대상지역이었나(사용자 선언). */
    previousHouseRegulatedAtNewAcquisition?: boolean;
    /**
     * 종전의 주택이 **양도 주택이 아니라 명부의 다른 행**이다 — 합가 D8 「상대 쪽 두 주택」 짝(B → C)에서 A(양도 주택)가 아니라
     * B가 「종전의 주택」이다(§155① 본문 「그 주택(이하 이 항에서 "종전의 주택")」 · 사전-2026-법규재산-0643).
     * true면 종전 주택의 조정 여부를 양도주택 `regionCode`가 아니라 아래 `previousHouseRegionCode`로 판정한다(없으면 선언).
     */
    previousHouseIsRosterRow?: boolean;
    /** `previousHouseIsRosterRow`일 때 종전 주택(명부 행) 법정동코드 — `regionCode`와 같은 규약. */
    previousHouseRegionCode?: string;
    /** `previousHouseIsRosterRow`일 때 종전 주택이 지정 지구 안인가(명부 행 선언) — `regionInDesignatedDistrict`와 같은 규약. */
    previousHouseInDesignatedDistrict?: boolean;
    /**
     * 신규 주택 매매계약 체결·계약금 지급일 — 대통령령 제29242호 부칙 제2조②2호·제30395호 부칙
     * 제15조②2호(기준일 이전 계약이면 종전 규정)와 §155①2호 괄호(조정대상지역 공고 전 계약 제외).
     */
    newHouseContractDate?: Date;
    /** §155①2호 가목(2019-12-17 체제) — 신규 주택으로 세대전원 이사·전입신고를 마친 날. */
    wholeHouseholdMoveInDate?: Date;
    /**
     * §155①2호 단서 — 신규 주택 취득일 현재 거주하던 기존 임차인과 **전 소유자** 사이 임대차계약의
     * 종료일(취득일 이후 갱신한 계약은 인정하지 않는다). 가·나목 기한이 이 날까지(최대 2년) 늘어난다.
     */
    existingTenantLeaseEndDate?: Date;
    /**
     * 명부에서 신규 주택으로 도출된 행 id(`houses[].id`) — 엔진이 그 행의 상속 사실을 읽어, 동일세대에서 상속받은 주택이면
     * 「신규 주택 취득」이 아니라고 본다(사전-2023-법규재산-0464 · 2026-11 리뷰 D-76 · `judgeNewHouseOrigin`). 직접 선언 경로는 없다.
     */
    newHouseRowId?: string;
    /**
     * 신규 주택의 취득 경위 — 권리로 취득한 주택이면 갈래를 가른다(`one-house/new-house-origin.ts`).
     * 🔑 **키 자체가 없으면 판정하지 않는다(종전 동작)** — 직접 호출·옛 기록. 화면 경로는 항상 싣는다
     * (명부 행이 없는 경로가 경위를 답받지 못하면 `kind: "not_collected"`).
     */
    newHouseOrigin?: {
      kind: NewHouseOriginKind;
      /** 권리 취득일 — 의미는 `kind`마다 다르다(위 설명). 비어 있으면 모름과 같이 불성립이다. */
      rightAcquisitionDate?: Date;
      /** 조합원입주권(승계) 관리처분계획 인가일 — 2006.1.1. 전 인가·승계분은 §89② 대상이 아니라 갈래를 가르지 않는다. */
      rightApprovalDate?: Date;
      /**
       * 종전주택 보유 중 취득한 분양권이 완공된 갈래(직접 해석 없음)의 **반대 입장 재판정 플래그** — 판정 메뉴 양론(`contested-issues.ts`) 전용.
       * `"156_3"`이면 §156의3②③으로 판정한다. 비우면 엔진 입장(§155① 완공일 기산).
       */
      holdingPresalePosition?: "155_1" | "156_3";
    };
  };
  /**
   * §156의2⑤ 대체주택 비과세 특례 — 재개발·재건축 시행기간 중 거주목적 대체주택 취득 후 양도.
   * 양도 대상 = 대체주택 (acquisitionDate·transferDate·transferPrice 등은 대체주택 값).
   * checkExemption E-5 분기에서 요건 판정 → 1세대1주택 의제(§154① 보유·거주 요건 면제).
   * 설계: docs/02-design/features/transfer-replacement-house-156-2-5.engine.design.md
   */
  replacementHouse?: {
    /** 사업시행계획인가일 (대체주택은 이 날 이후 취득 요건) */
    businessApprovalDate: Date;
    /**
     * 재개발·재건축 신축주택 준공(완성)일 (완성 후 N년내 양도·이사 기산).
     * `soldBeforeCompletion`이면 없다 — 「완성되기 전」 양도는 완성일과 비교할 요건이 없다(S15-4 · R-3 `before_completion`과 같은 구조).
     * 둘 다 없으면 양도 시기 요건(3호)은 불성립이다(날짜를 지어내지 않는다).
     */
    completionDate?: Date;
    /**
     * §156의2⑤3호 전단 「관리처분계획등에 따라 취득하는 주택이 **완성되기 전** … 대체주택을 양도할 것」 — 완성 전 양도 **명시 선언**.
     * 사업이 진행 중이면 준공일 자체가 정해지지 않는다.
     */
    soldBeforeCompletion?: boolean;
    /** 대체주택 거주개월수 (1년 이상 요건) */
    replacementResidenceMonths: number;
    /** 신축주택 1년 이상 거주 자기선언 (§156의2⑬ 사후관리 전제) */
    willResideNewHouse: boolean;
  };
  /**
   * §89② 배제의 예외 — **권리 취득일부터 3년이 지나 종전주택을 양도**하는 경우의 선언
   * (「소득세법 시행령」 §156의2④ · §156의3③ / 「소득세법 시행규칙」 §75①).
   *
   * §156의2③·§156의3②(3년 이내)를 못 채운 세대에 남는 예외는 **둘뿐**이다:
   *   · `new_house`  — 신축주택 완성 후 3년 내 세대전원 이사 + 1년 이상 계속 거주 (④1호·2호)
   *   · `delay`      — 3년이 되는 날 현재 매각의뢰·경매·공매 **이고 그 방법으로 양도** (시행규칙 §75①)
   *   · `none`       — 둘 다 해당하지 않음을 **명시 선언** ⇒ 그때 비로소 §89② 배제가 확정된다
   *
   * ⚠️ **미제공(undefined)은 「해당 없음」이 아니다.** 선언이 없으면 판정 불가로 남긴다 —
   *    신규 필드라 기존 저장분에 값이 없고, 미입력을 미해당으로 읽으면 3년 초과 세대 전체가
   *    갑자기 과세로 뒤집힌다(memory `feedback_no_unfavorable_application_without_legal_basis`).
   *
   * 계획서: `docs/00-pm/transfer-89-2-exclusion-phase2-5.plan.md` §1
   */
  rightThreeYearException?: RightThreeYearException;
  /**
   * §89② 배제의 **합가 예외** 선언 — 「소득세법 시행령」 §156의2⑧·⑨(§156의3⑥ 준용).
   *
   * ⚠️ **미선언(`undefined`)은 「미해당」이 아니라 「판정 불가」다.** 신규 필드라 기존 저장분에
   *    값이 없고, 미입력을 미해당으로 읽으면 합가 세대 전체가 갑자기 과세로 뒤집힌다.
   */
  mergedHouseholdFirstHouse?: MergedHouseholdFirstHouse;
  /*
   * (폐지) `generalHouseHeldAtInheritance` — §156의2⑥·⑦ · §156의3④·⑤ 「상속개시 당시 보유한 주택」 선언 토글. 결정 #8로 날짜
   * 판정(분양권=행 `acquisitionDate`, 입주권=행 `inheritedDate`)으로 바뀌었다. 신축주택 갈래는 `generalHouseRightAtInheritance`.
   */
  /**
   * §156의2⑮ · §156의3⑫ — 피상속인이 상속개시 당시 **주택은 없고 조합원입주권과 분양권만**
   * 소유한 경우 상속인이 **하나를 선택**해 상속받은 것으로 본다.
   *
   * 🔑 후단이 면제하는 것은 「분양권 또는 조합원입주권을 소유하고 있지 않은 경우여야 한다」는
   *    요건**뿐**이다 — 「주택 미소유」는 ⑮ 본문이 전제로 요구하므로 면제되지 않는다.
   */
  inheritedRightChoiceWhenBothHeld?: "redevelopment_right" | "presale_right";
  /**
   * 양도일 현재 **비거주자**(소득세법 §1의2①2호) — 판정 메뉴 전용 입력(계산기는 보내지 않는다).
   * 소득세법 §121② 단서 · 시행령 §180의2: §89①3호는 2010-01-01 이후 양도분부터 배제(§154①2호 나·다목
   * 요건 충족자 예외), §89①4호는 2020-01-01 이후 양도분부터 배제. `one-house/non-resident.ts`.
   */
  transferorNonResidentAtTransfer?: boolean;
  /**
   * 매매특약에 따라 **잔금청산 전에 주택을 멸실(철거)**했다 — 판정 메뉴 전용 입력(계산기는 보내지 않는다, 결정 #46).
   * 양도물건은 양도일(잔금청산일) 현황으로 판정한다: 2022-12-20 이후 체결한 계약이면 잔금청산일 현재 나대지라 주택
   * 양도가 아니다(기획재정부 재산세제과-1543). `one-house/demolished-before-balance.ts`.
   */
  demolishedBeforeBalance?: { contractDate: Date };
  /**
   * 매매특약에 따라 **잔금청산 전에 주택을 주택 외 용도로 용도변경**했다 — 판정 메뉴 전용 입력(계산기는 받지 않는다, 집행기준 89-154-3).
   * 2022-10-21 ~ 2025-02-27 계약이면 양도일 현황으로 판정해 주택 양도가 아니다(기획재정부 재산세제과-1322). 그 밖은 매매계약일 현재.
   * `one-house/usage-changed-before-balance.ts`.
   */
  usageChangedBeforeBalance?: { contractDate: Date };
  /**
   * §154① **보유기간 기산일** override — 1세대1주택 판정 서브트리 전용(양도 자산 입력이 아니라 **엔진이 채운다**).
   *
   * 토지만 출자한 원조합원의 완공APT는 보유기간을 **사용승인서 교부일**부터 센다 — 「소득세법 시행령」
   * §162①4호 「자기가 건설한 건축물에 있어서는 … 사용승인서 교부일」 · 서면-2022-부동산-1616(2023.09.14.
   * 「토지를 소유한 조합원이 재개발로 취득한 주택의 보유기간 계산은 사용검사필증교부일부터 양도일까지」).
   * 멸실된 주택이 없어 §154⑧1호 통산도 걸리지 않는다. `redev-apt-judgment-input.ts`가 채운다.
   *
   * ⚠️ **보유 기산일만 옮긴다.** `acquisitionDate`(= §166 산식의 토지 취득일 · 「취득 당시」 조정대상지역·
   * 2017.8.3. 경과규정 판정일)는 그대로다 — 거주요건 판정 기준일(사용승인일 vs 인가일)은 사용자 결정 대기다.
   */
  exemptionHoldingStartDate?: Date;
  /**
   * 보유 중 **비거주자였던 기간** — 1세대1주택 보유기간은 거주자로서 보유한 기간만 통산한다
   * (부동산납세과-615 · 서면인터넷방문상담4팀-1424). 예외: 비거주자가 그 주택을 3년 이상 보유하고
   * 그 주택에서 거주한 상태로 거주자로 전환되면 통산(시행령 §154⑧2호). 판정 메뉴 전용 입력.
   */
  nonResidentHoldingPeriod?: {
    /** 비거주자가 된 날 — 없으면 취득 당시부터 비거주자 */
    startDate?: Date;
    /** 거주자가 된 날(입국일 등) */
    endDate: Date;
    /** §154⑧2호 — 그 주택에서 거주한 상태로 거주자로 전환됐다(3년 이상 보유는 날짜로 판정) */
    residedAtConversion?: boolean;
  };
  /**
   * 보유 중 **주택 외 용도(점포 등)로 사용한 기간** — 주택을 점포로 용도변경했다가 다시 주택으로 바꿔 양도하는 경우 비과세 보유기간은
   * 주택으로 사용한 기간만 통산한다(집행기준 89-154-24). 판정 메뉴 전용 입력. 비주택으로 취득한 자산(`nonHousingToHousingConversion`)과는
   * 함께 쓰지 못한다.
   */
  nonHousingUsePeriod?: {
    /** 주택 외 용도로 용도변경한 날 */
    startDate: Date;
    /** 다시 주택으로 용도변경(주거용 사용 개시)한 날 */
    endDate: Date;
  };
  /**
   * §154① 단서 — 1세대1주택 비과세 보유·거주 요건 면제 사유 (소득세법 시행령 §154 ① 단서).
   * 폼은 FLAT(provisoReason 등), API 변환 시 이 nested 객체로 조립. 미지정 시 본문 요건만 판정.
   * 1·2·3호 = 보유+거주 면제, 5호 = 거주만 면제. 거주 충족(1호 5년·3호 1년)은 residencePeriodMonths 재사용.
   */
  oneHouseExemptionProviso?: {
    reason:
      | "rental_5yr_residence"      // 1호    : 보유+거주 면제 (거주 5년 전제)
      | "expropriation"             // 2호 가 : 보유+거주 면제 (수용)
      | "overseas_migration"        // 2호 나 : 보유+거주 면제 (해외이주, 출국일+2년)
      | "overseas_residence"        // 2호 다 : 보유+거주 면제 (국외거주, 출국일+2년)
      | "unavoidable"               // 3호    : 보유+거주 면제 (부득이, 거주 1년 전제)
      | "pre_designation_contract"  // 5호    : 거주만 면제 (조정 공고 전 계약)
      | "rental_registration_4ho";  // 4호(2020.2.11. 삭제 전): 거주만 면제 — 대통령령 제30395호 부칙 제38조
    /**
     * 삭제된 4호(임대사업자 등록 주택) 판정 사실 — `reason === "rental_registration_4ho"`일 때만 읽는다.
     * 판정 leaf: `one-house/rental-registration-4ho.ts`. 미입력 필드는 **판정 보류**(면제로 추정하지 않는다).
     */
    rentalRegistration4ho?: Rental4hoRegistrationFacts;
    /** 나·다목 출국일 (2년 기산). 라우트에서 toDate 변환 */
    departureDate?: Date;
    /**
     * 나·다목 단서 「출국일 현재 1주택을 보유하고 있는 경우로서」 — 출국일 현재 세대가 **이 주택 1채만** 보유했는가
     * (사용자 선언, 장기임대주택 등 특례 주택도 센다 — 사전-2019-법령해석재산-0188). 2008.2.22. 이후 양도분에만 읽는다.
     * `true`가 아니면(아니오·미입력) 단서 불성립 — 모름=불리.
     */
    departureOnlyHouse?: boolean;
    /** 가목 수용일 (5년 기산; 미제공 시 transferDate). toDate */
    expropriationDate?: Date;
    /** 가목 사업인정 고시일 (acquisitionDate < 고시일 전제). toDate */
    businessApprovalDate?: Date;
    /**
     * 1호 「임차일부터 양도일까지의 기간 중 세대전원이 거주한 기간」(개월). 취득 전 임차 거주를 포함한다 —
     * 본문 거주요건(보유기간 중 거주)과 기산점이 달라 별도로 받는다. 미입력이면 본문 거주기간으로 판정한다
     * (그 값은 취득일 기산이라 이 기간보다 길 수 없다 — 유리하게 추정하지 않는다).
     */
    rentalLeaseResidenceMonths?: number;
    /** 1호 「해당 임대주택의 임차일」 — `rentalLeaseResidenceMonths`의 상한. 없거나 개월이 임차일~양도일보다 길면 그 개월을 쓰지 않는다. toDate */
    rentalLeaseStartDate?: Date;
  };
  /**
   * §154⑤ 단서(2021-01-01~2022-05-09 양도) — 다주택 처분 후 **최종 1주택** 보유기간 재기산 판정 사실(OH-22 · I-1).
   * 판정 leaf: `one-house/final-house-restart.ts`. **미입력이면 판정 보류**(재기산 없음으로 추정하지 않는다).
   */
  finalOneHouseRestart?: FinalOneHouseRestartFacts;
  /**
   * 취득 원인 (매매·상속·증여·이월과세증여). 미지정 시 매매로 간주.
   * "carryover_gift" = 소득세법 §97조의2 이월과세 대상 증여 (배우자·직계존비속).
   * 기존 "gift"는 이월과세 미적용 단순 증여 취득 — 하위 호환 유지.
   */
  /**
   * 취득 원인. "newConstruction" = 자가건축 주택 (소득세법 시행령 §162①4호).
   * 신축 케이스에서 사용승인일 등 영 §162①4호 기준 취득일 안내 + 부수토지 일체과세 UI 트리거.
   * 엔진 분기는 buildingFootprintArea + holdingMonths 조건으로 판정 (acquisitionCause 단독 판정 금지).
   * @deprecated `"burdened_gift"`는 Phase 2(2026-05-12) 이후 deprecation — `transferType: "burdened_gift"` 사용 권장.
   */
  acquisitionCause?: "purchase" | "inheritance" | "gift" | "carryover_gift" | "newConstruction" | "burdened_gift";
  /**
   * [엔진 내부] 조특법 §99·§99의3 취득 원인 게이트가 읽는 **실제 취득 원인** — 이월과세 시나리오 B(`buildInputB`)만 싣는다.
   * B는 §104②2호 세율 보유기간 때문에 `acquisitionCause`를 `"purchase"`로 바꾸지만 수증자는 최초 계약자·건설자가 아니다
   * (서면인터넷방문상담4팀-1192 등 — `new-99-acquisition-cause.ts`). 사용자 입력 필드가 아니다(⑫에 없음).
   */
  reductionAcquisitionCause?: "purchase" | "inheritance" | "gift" | "carryover_gift" | "newConstruction" | "burdened_gift";
  /**
   * 상속 자산 — 상속 당시 **분양권**이었고 상속인이 잔금을 내고 취득했는가(US-07). §98의3·§98의5·§98의7은 「예」일 때만 적용한다
   * (기획재정부 조세법령운용과-1103). 「아니오」는 불성립, 「모름」·미제공은 불성립 + 확인 필요(`unsold-98-acquisition-cause.ts`).
   * `acquisitionCause === "inheritance"`가 아니면 읽지 않는다.
   */
  inheritedPresaleCompletedByHeir?: "yes" | "no" | "unknown";
  /**
   * 중과 가산율 완화 대상 주택인가(「소득세법」 §104⑧ «보유기간 등을 고려하여 대통령령으로 정하는 주택») — 2027 · 2028년 양도 다주택 중과 주택에만 묻는다.
   * `"yes"`만 완화 세율이고, 없거나 `"unknown"`이면 원칙 세율로 계산하고 완화 시 세액을 병기한다. 유예(`gracePeriod`)와 다른 제도다.
   */
  surchargeReliefHouse?: import("../data/multi-house-surcharge-rate-history").SurchargeReliefAnswer;
  /**
   * 이 양도를 2027.1.1. 이후 **예정신고(§105) 또는 확정신고(§110)** 하는가 — 기한후신고 · 수정신고 · 경정청구는 아니다.
   * 2026.5.10.~12.31. 양도 주택의 중과 완화(법률 제22151호 부칙 §14②)가 읽는다. 신고 단위 사실이라 한 신고의 자산은 값이 같다.
   */
  filedFrom2027?: import("../data/multi-house-surcharge-rate-history").SurchargeReliefAnswer;

  /**
   * 양도 형태 (양도자 관점) — Phase 2(2026-05-12) 신규.
   * "regular": 일반 양도 (매매·교환 등). 미지정 시 기본값.
   * "burdened_gift": 부담부증여 (소령 §159 — 채무 인수분을 유상 양도로 의제). burdenedGiftInfo 필수.
   * 부담부증여는 취득 사건이 아니라 양도 사건이므로 acquisitionCause와 별도 차원.
   */
  transferType?: "regular" | "burdened_gift";
  /**
   * 상속 시 피상속인 취득일 — 단기보유 단일세율 판정 보유기간 통산용.
   *
   * 근거는 「소득세법」 **§104②1호**다("제1항제2호·제3호…의 보유기간은… 상속받은 자산은
   * 피상속인이 그 자산을 취득한 날"). ⚠️ **§95④이 아니다** — §95④은 오히려 LTHD 보유기간을
   * "그 자산의 취득일"로 묶어 상속 통산을 **막는** 조항이고, 단서 예외는 §97의2①(증여 이월과세)와
   * **가업상속공제 적용 비율분**뿐이다. (2026-08-11 정정 — 종전 주석이 §95④으로 오기했다.)
   *
   * ⇒ 일반 상속의 LTHD는 상속개시일 기산 유지. 가업상속공제분만 §95④ 후단으로 이 날짜를 쓰며,
   *    그 경로는 `fbLthdLatter`가 별도로 전달한다.
   */
  decedentAcquisitionDate?: Date;
  /**
   * 상속인이 아닌 사람(수유자)이 유증·사인증여로 받은 자산 — `acquisitionCause === "inheritance"`일 때만 의미.
   * §104②1호 통산(`resolveRateBasis`)을 적용하지 않는다(서면인터넷방문상담4팀-3304). 양도 주택 명부 행에도 실려
   * §167의3①7호를 막는다(부동산거래관리과-307). 계획서 `docs/00-pm/non-heir-bequest-followups.plan.md`.
   */
  nonHeirBequest?: boolean;
  /**
   * [엔진 내부] 「소득세법」 §104①2·3호 세율 보유기간 기산일 — **겸용주택 컴패니언 주택 카드 전용**.
   *
   * §104①2호 괄호("주택(이에 딸린 토지로서 대통령령으로 정하는 토지를 포함한다. 이하 이 항에서 같다)")에 따라
   * 주택 부수토지는 토지·건물 중 늦은 취득일부터 세율 보유기간을 센다(조심 2024인3140 — 토지를 먼저 산 사안 ·
   * 단건 겸용 `rateParts` · 분리취득 `resolveAppurtenantLandRateBasisDate`의 `max`와 같은 규칙).
   * 토지를 나중에 취득해 세율이 갈리면 건물 카드에는 싣지 않는다(SR1225-23).
   * 파트 카드는 장기보유특별공제를 파트별로 계산하려고 취득일(`acquisitionDate`)을 카드마다 따로 가지므로,
   * 세율 기산일만 이 필드로 맞춘다. §104② 단서(피상속인·증여자 취득일)는 이미 반영된 날짜다. 사용자 입력 필드가 아니다.
   */
  housingRateBasisDate?: Date;
  /**
   * [엔진 내부] §104① 단기세율을 **비주택**(「주택, 조합원입주권」 괄호 밖)으로 판정한다 — 겸용주택 컴패니언의 상가 카드 전용.
   *
   * 「소득세법 시행령」 §154③ 본문은 「법 제89조제1항제3호를 적용할 때」 겸용주택 전부를 주택으로 보는 규정이라, 그 상가 카드는
   * 비과세 판정을 위해 `propertyType: "housing"`으로 싣지만 세율은 상가 토지·건물 그대로다(단건 겸용 `rateParts`의
   * `commercial_land`·`commercial_building`). 사용자 입력 필드가 아니다.
   */
  nonHousingForRate?: boolean;
  /**
   * [엔진 내부] SR1225-136 — 겸용주택 파트 카드(취득 때 전부 상가였던 건물)의 `nonHousingToHousingConversion`은 1세대1주택 비과세 판정
   * (보유 기산 · 거주 「취득 당시」 · §155① 순서)에만 쓰고, 「소득세법」 §95⑤ 혼합 공제율은 걸지 않는다 — 단건 겸용과 같다(결정 Q-54 (4) — 장특은 취득일부터).
   * 사용자 입력 필드가 아니다(`mixed-use-usage-change-cards.ts`가 주입).
   */
  mixedPartUsageConversion?: boolean;
  /**
   * [엔진 내부] 「소득세법」 §95④ **후단** — 가업상속공제가 적용된 **비율에 해당하는 자산**의
   * LTHD 보유기간을 피상속인 취득일부터 기산한다.
   *
   * `applyFamilyBusinessCgtStep`이 두 재귀 호출(의제 §97의2④ · 일반 §97) **모두**에 주입한다
   * (계획서 Q2 — 상증령 §15㉑의 두 세액은 다 「가업상속공제를 받고 양도하는 재산」이다).
   * 재귀 시 `familyBusinessInheritance`가 제거되므로 이 필드가 유일한 전달 경로다.
   *
   * 공제율은 **보유분만** 가중한다 — 표2 거주분은 상속개시일 기산 유지(계획서 Q3,
   * 사전-2025-법규재산-0506 질의2). 사용자 입력 필드가 아니다.
   */
  fbLthdLatter?: {
    /** 가업상속공제적용률 r (0~1) — 소령 §163의2③ (표시용 · 계산은 아래 분수) */
    appliedRate: number;
    /**
     * 같은 적용률의 정수 분수 — 양도차익 안분에 쓴다(계획서 F-3). 없으면 `appliedRate`를 소수 6자리
     * basis로 바꾼다(종전과 비트 동일 · 직접 구성한 테스트 입력 호환).
     */
    appliedRateFraction?: { numerator: number; denominator: number };
    /** 피상속인 취득일 */
    decedentAcquisitionDate: Date;
    /**
     * §97의2④ 의제 취득가액의 두 항(1호·2호) — **의제 재귀에만** 싣는다(일반 §97 재귀는 두 부분 base가 같아
     * 현행 비례 안분이 맞다 — 계획서 Q-4). 있으면 STEP 4가 `sliceGains`(부분별 양도차익)를 만든다.
     */
    imputedTerms?: FbImputedTerms;
    /** 부분별 양도차익 — STEP 4(`withFbSliceGains`)가 채운다. 있으면 LTHD가 부분마다 제 공제율을 곱한다. */
    sliceGains?: FbSliceGains;
  };
  /**
   * §154⑧3호 — 상속주택 자체 양도 시 상속개시 당시 상속인·피상속인 동일세대 여부.
   * true 시 상속개시 전 동일세대 기간을 §154① 비과세·§95② 표2 "대상 판정"에 통산:
   *  - 보유: decedentCohabitationHoldingStartDate로 기산일 backdate (resolveExemptionHoldingStartDate).
   *  - 거주: decedentCohabitationResidenceMonths를 통산 (resolveExemptionResidenceMonths).
   * ⚠️ LTHD 보유분·단기세율(decedentAcquisitionDate) 및 표2 "거주분 공제율"에는 통산 미적용
   *    (모두 상속개시일 기산 유지 — 사전법령해석재산 2021-202: 통산은 표2 대상 판정 한정).
   */
  decedentSameHouseholdBeforeInheritance?: boolean;
  /** §154⑧3호 — 상속개시 전 상속인·피상속인이 동일세대로서 거주·보유를 시작한 날 (비과세 보유기간 기산 backdate). */
  decedentCohabitationHoldingStartDate?: Date;
  /**
   * §154⑧3호 — 상속개시 전 동일세대 통산 거주 개월. 비과세 거주요건·§95② 표2 "대상 판정"에만 통산.
   * 표2 거주분 공제율은 residencePeriodMonths(상속개시일부터 실거주)를 별도 사용 — 대상판정/공제율 분리.
   */
  decedentCohabitationResidenceMonths?: number;
  /** §154⑧1호 — 헐고 다시 지은 양도 주택(자가 재건축)의 헐린 주택 사실 */
  selfRebuiltHouse?: import("../one-house/self-rebuild-aggregation").SelfRebuiltHouseFact;
  /**
   * 증여 시 증여자 취득일 — 단기보유 단일세율 판정 보유기간 통산용 (이월과세 패턴).
   * 장기보유특별공제 보유기간에는 적용하지 않음.
   */
  donorAcquisitionDate?: Date;
  /** §154① 거주요건 경과규정(2017.8.3) 판정용 실제 취득일 — 이월과세 시 수증자 취득일(보유기산일과 별개). 미지정 시 acquisitionDate */
  residenceTransitionAcquisitionDate?: Date;
  /**
   * 겸용 「함께 양도」 토지 파트 카드의 주택(건물) 취득일 — 비과세 **판정**만 이 날짜를 취득일로 읽는다(`house-judgment-view.ts`).
   * 장특 보유연수·세율 등 계산은 `acquisitionDate`(토지 취득일) 그대로다. 엔진 내부 값 — 폼·Zod 입력이 아니다.
   */
  houseJudgmentAcquisitionDate?: Date;
  /**
   * 겸용 「함께 양도」 토지 파트 카드 — 주택 판정은 따르되(위) 그 토지분은 나중 취득 보유·거주요건 미달이라 비과세를 거둔다(겸용 서브엔진 판정 결과).
   * 판정 입력이 아니다(판정 뒤 적용) · 엔진 내부 값 — 폼·Zod 입력이 아니다.
   */
  unitLandExemptExcluded?: true;
  /**
   * 겸용 「함께 양도」 주택 파트 건물 카드의 **차손** — 겸용 서브엔진이 주택 전체를 비과세로 판정했으면 비과세분 차손이라 다른 자산과 통산하지 않는다.
   * §155⑳은 STEP 2.5에서 비과세를 내는데 차손 카드는 그 전에 반환돼 판정이 필요하다. 판정 뒤 적용 · 엔진 내부 값 — 폼·Zod 입력이 아니다.
   */
  unitHouseExemptLoss?: true;
  /**
   * 이월과세 시나리오 A의 §95④ 단서 보유 기산일(증여자 취득일) — STEP 0.5가 명부 양도 행의 `holdingPeriodStartDate`로 옮긴다.
   * 명부 양도 행 취득일(④ — 증여 등기일)은 그대로 둔다. 엔진 내부 값(`transfer-tax-carryover.ts`) — 폼·Zod 입력이 아니다.
   */
  carryoverHoldingStartDate?: Date;
  /**
   * 이월과세를 적용한 시나리오 입력의 실제 취득일(증여 등기접수일 · 본인이 산 파트는 그 취득일) — 그 입력의 `acquisitionDate`·`landAcquisitionDate`는
   * 증여자 취득일로 바뀌어 있다. 조특법 §77은 증여자 취득일(§77⑨), §77의2·§77의3은 이 날로 취득 시기 요건을 판정한다(`reductionAcquisitionDatesOf`).
   * 엔진 내부 값 — 폼·Zod 입력이 아니다.
   */
  actualAcquisitionDates?: { land: Date; building: Date };
  /**
   * §154① 거주요건 **입주권 전환 시점 예외** 판정일 (#12) — 토지만 출자한 원조합원 완공APT에서 입주권 전환일
   * (= 관리처분계획 인가일 — 그날 보유 부동산이 입주권으로 바뀐다). 그 날 현재 조정대상지역이 아니었으면 사용승인일에 조정대상지역이어도 거주요건이 없다
   * (재산세제과-584). 판정 입력 번역(`translateRedevAptForHousingJudgment`)이 싣는 **엔진 내부** 값이다 — 폼·Zod 입력이 아니다.
   */
  residenceRightConversionDate?: Date;
  /**
   * 양도 주택이 재개발 **신축주택**일 때, 그 주택이 된 조합원입주권의 취득일 — 승계조합원은 입주권 승계 취득일,
   * 토지만 출자한 원조합원은 관리처분계획 인가일(#12 — 인가 전에는 토지만 보유). §156의2⑥ 괄호 「상속개시 당시 보유한
   * 조합원입주권에 의하여 사업시행 완료 후 취득한 신축주택」을 선언이 아니라 이 날짜로 판정한다(§155②의 E-8·#12와 같은 규칙).
   * 판정 입력 번역(`translateRedevAptForHousingJudgment`)이 싣는 **엔진 내부** 값이다 — 폼·Zod 입력이 아니다.
   */
  newBuildRightAcquisitionDate?: Date;
  /**
   * 재개발 **승계조합원 완공 신축주택을 증여 승계**한 경우의 세대 사실 상태 — 확인 필요 고지(문구·게이트)용. `declinedConsolidation` = 증여자와 같은 세대가
   * 아니거나 증여자가 주택을 출자한 원조합원이 아니라고 답했다(통산할 세대의 주택 보유가 없다). 판정 입력 번역(`translateRedevAptForHousingJudgment`)이
   * 싣는 **엔진 내부** 값이다 — 폼·Zod 입력이 아니다(계획서 redev-successor-gift-holding D-6).
   */
  redevSuccessorGift?: { declinedConsolidation: boolean };
  /**
   * §99의4①·§98의9①의 「그 주택 취득 **전에 보유하던** 다른 주택」 판정용 일반주택 취득일 (D4-05).
   *
   * 두 조문의 보유 주체는 **1세대**다. 이월과세(§97의2①)는 취득가액만 의제하고 취득시기를
   * 의제하지 않으므로(보유기간 승계는 §95④·§104②의 별도 명문), 시나리오 A 재귀 계산의
   * `acquisitionDate`(=증여자 취득일)로 이 요건을 판정하면 안 된다.
   * `residenceTransitionAcquisitionDate`(§154① 경과규정)와 같은 층위의 분리 축이다.
   * 미지정 시 `acquisitionDate`로 폴백한다(비-이월과세 경로는 동일값).
   */
  houseCountExclusionAcquisitionDate?: Date;
  /**
   * 증여받은 주택의 「증여자와 계속 같은 세대」 사실 — §154① 보유기간 통산·「취득 당시」 기준일 (리뷰 결정 #33·#34·#38).
   * 증여받은 주택이 아니면 undefined. 날짜 선택은 `one-house/gift-household-basis.ts` 한 곳이 한다.
   * 장기보유특별공제·§104② 세율 보유기간에는 쓰지 않는다.
   */
  giftHouseholdBasis?: GiftHouseholdBasis;
  /**
   * 증여를 받은 **당시** 증여자와 같은 세대였는가 — 위기 취득 특례(소득세법 부칙(2008.12.26.) 제14조①)의 취득 경위 배제(소득세 집행기준 104-0-10) 전용 3상태.
   * `giftHouseholdBasis.continuousSameHousehold`는 「증여일부터 양도일까지 계속」이라 「증여 당시 같은 세대였다가 이후 분리」를 별도세대와 가르지 못해 따로 받는다.
   * same = 배제 확정 · unknown(모름) = 배제 + 확인 필요 · separate = 특례 유지 · undefined(직접 호출·옛 이력) = 특례 유지. `continuousSameHousehold === true`면 이 값 없이도 같은 세대다.
   * 1주택 판정은 읽지 않는다(`giftHouseholdBasis`와 별개 축).
   */
  giftDonorHouseholdAtGift?: "same" | "separate" | "unknown";
  /**
   * 엔진 내부 전용 — 토지·건물 파트별 이월과세 시나리오 입력(`buildScenarioInput`). 파트별 취득가액을 입력받았으므로 취득일이 같고
   * 취득원인이 증여여도 배율 초과 부수토지를 나눌 수 있다. 외부 입력(⑫)에는 없다.
   */
  splitPartValuesGiven?: true;
  /**
   * 주택 split 파트 이월과세 **환산 파트**(P6)의 해결자 전용 내부 입력 — 와이어(Zod·④)가 아니다. 해결자(`calcSplitCarryoverScenarios`)의 시나리오 입력에서만 세운다.
   * 와이어에 실리면 `buildScenarioInput`이 비우고 재구성하므로 외부에서 보낸 값은 쓰이지 않는다(R-4 재귀 방지 규약과 같은 층위).
   *  · `stdAtAcq` — 증여자 취득 당시 그 파트 기준시가 총액(환산취득가액·개산공제(영 §163⑥)의 분자). 있으면 `calcAcqStdPair`가 이 값을 쓰고
   *    비례 안분(`stdSplit`)·㎡당 공시지가 × 면적을 건너뛴다. **지분 스케일을 하지 않는다**(물건 전체 값 — 지분은 개산공제 `computeEstimatedDeduction`에서만 곱한다).
   *  · `giftTaxExpense` — 소득세법 §97의2①3호 증여세 상당액. §97②2호 단서 비교(`applyAssetSwap`) **밖**에서 `calcSplitGain`이 필요경비에 더한다.
   *    (`*DirectExpenses`에 섞으면 환산 파트에서 증발하거나(본문 갈래) 단서 나목에 섞여 거짓 swap이 발동한다 — 계획서 p6 E-A·E-B)
   */
  splitCarryoverBasis?: {
    land?: SplitCarryoverPartBasis;
    building?: SplitCarryoverPartBasis;
  };
  /**
   * 해결자 전용 내부 입력 — 주택 split 파트 이월과세 시나리오 입력(`calcSplitCarryoverScenarios`)에서만 세운다(와이어 아님 — ⑭가 옮기지 않는다).
   * 시나리오는 파트 취득일을 증여자 취득일로 치환하므로 「토지가 건물보다 나중 취득」 날짜 비교가 원 입력과 달라진다 — 토지 보유기간 중 거주 규칙(`transfer-land-holding-residence.ts`)을 걸지 않고 종전 계산을 유지한다.
   */
  landHoldingResidenceSkip?: boolean;
  /**
   * 해결자 전용 내부 입력(와이어 아님) — 이월과세 부수토지 카드·파트 이월과세의 수증일(토지 매매면 취득일)부터 토지 보유기간 중 거주 개월. **거주요건만** 읽는다
   * (`transfer-tax-carryover-inputs.ts` `carryoverCardResidence` · `transfer-tax-split-carryover.ts`). 장기보유특별공제의 거주 연수는 `landHoldingResidenceMonths`를 읽는다.
   */
  landRequirementResidenceMonths?: number;
  /**
   * 해결자 전용 내부 입력(와이어 아님) — 배우자 이월과세를 적용한 시나리오에서 표2 **거주기간별 공제율**에만 더하는 증여 전 거주 개월(`one-house/spouse-carryover-residence.ts` · 사전-2022-법규재산-0523).
   * 비과세 거주요건·표2 대상 판정은 `giftHouseholdBasis`가 같은 개월을 이미 더하고, 장기거주 기본공제(§103① 단서)는 읽지 않는다.
   */
  carryoverRateResidence?: CarryoverRateResidence;
  /** 해결자 전용 내부 입력(와이어 아님) — 위 개월이 미답일 때만, 세대 보유 시작일부터 전부 거주했다고 가정한 개월. 확인 필요 고지의 반사실 계산만 읽는다. */
  carryoverRateResidenceIfLived?: CarryoverRateResidence;
  /**
   * ⚠️ 엔진 내부 전달용 — 주택·건물 부담부증여 × 토지·건물 취득일 다름(`bgPartDatesDiffer`) 또는 소유자 분리(`bgOwnerSplitOf` — 비소유 파트 0)에서 부담부증여 단계가 싣는 §159 파트 값.
   * `calcSplitGain`이 다시 안분하지 않고 그대로 쓴다(설계서 `bg-house-building-split.design.md` §5.1). 와이어(⑫)에는 없다.
   */
  burdenedGiftSplitParts?: {
    land: import("../burdened-gift-split-parts").BurdenedGiftSplitPart;
    building: import("../burdened-gift-split-parts").BurdenedGiftSplitPart;
  };
  /** 조세특례 감면 목록 */
  reductions: TransferReduction[];
  /**
   * **§77 공익수용 감면 전용** — 수용된 토지를 거주자가 **직접 경작**했는가.
   *
   * 「농어촌특별세법 시행령」 §4①1호가 §77 감면의 농특세 비과세를 「「조세특례제한법」 제69조제1항
   * 본문에 따른 거주자가 **직접 경작한 토지**(8년 이상 경작할 것의 요건은 적용하지 아니한다)로
   * **한정**」한다. ⇒ 이 값이 true일 때만 농특세가 비과세된다.
   *
   * ⚠️ **미입력은 비과세로 보지 않는다** — 비과세가 예외이므로 입증되지 않으면 과세한다.
   * ⚠️ §69 자경농지 감면의 「8년」 요건과 **별개**다(그 요건은 적용하지 않는다고 조문이 명시).
   */
  isSelfCultivatedExpropriatedLand?: boolean;
  /** 당해 연도 기사용 기본공제 (원) */
  annualBasicDeductionUsed: number;
  /**
   * 세대 보유 주택 상세 목록 (선택)
   * 제공 시 주택 수 산정 엔진을 통해 정밀 계산.
   * 미제공 시 householdHousingCount 사용 (하위 호환).
   */
  houses?: HouseInfo[];
  /**
   * 세대 보유 분양권/입주권 목록 (선택)
   * houses 제공 시 함께 전달 권장.
   */
  presaleRights?: PresaleRight[];
  /**
   * SR1225-36 — 취득일 없이 개수만 받은 세대의 조합원입주권 · 분양권(증여세 마법사). 명부(`houses`) · 권리 목록(`presaleRights`)과
   * 함께 오면 ⑫가 400이다. fallback 중과 주택 수(`noRosterCountedRightCount`)에 더하고, §89② 예외는 판정하지 않는다(배제 + 확인 필요).
   */
  undatedRightCount?: number;
  /**
   * 양도일과 **같은 날** 취득한 분양권·입주권 — 「양도일 현재 보유」에서 뺀 것(코드 리뷰 결정 #1). `presaleRights`에는 없다.
   *
   * ⑭ 매퍼(`splitPresaleRightsAtTransfer`)가 양도일 당일 취득분만 여기로 나눈다(양도일 다음 날 이후 취득분은 어디에도 싣지 않는다).
   * 판정에는 쓰지 않고, 「같은 날 권리를 보유로 세면 결론이 달라지는가」를 다시 판정해 달라질 때만 확인 필요를 고지하는 데만 쓴다
   * (`one-house/same-day-right.ts`). 계산기 단건 route·판정 메뉴 route가 읽는다.
   */
  sameDayAcquiredPresaleRights?: PresaleRight[];
  /**
   * 세대가 보유한 분양권·입주권이 **없다고 명시적으로 확인**했는가 — §89①4호 가·나목 분양권
   * 게이트(`oneRightPresaleGate`) 전용(2026-10-06, 계획서 `roster-required-other-assets.plan.md`
   * §4-6 남은 별건 3).
   *
   * `presaleRights`가 비어 있거나(`undefined`) 미제공일 때만 쓴다 — 목록에 항목이 있으면
   * 이 필드와 무관하게 그 목록으로 판정한다.
   *
   * ⚠️ **미확인(`undefined`·`false`)을 「없음」으로 보지 않는다** — 계산기 ⑧이 「보유한 분양권·
   *    조합원입주권이 없습니다」(`householdNoPresaleRightsConfirmed`) 확인을 강제하고서야 이
   *    필드를 `true`로 echo한다. API 직접 호출이 목록 없이 이 필드도 생략하면 가·나목의 분양권
   *    요건을 「판정할 수 없음」(`"undetermined"`)으로 본다 — 「모름 → 유리」로 비과세를 주지
   *    않는다(memory `feedback_unknown_fact_applies_unfavorably`).
   * ⚠️ **판정 메뉴(`/api/calc/one-house-exemption`)는 예외다** — 그 화면은 이 확인 토글이
   *    없고, 목록이 비면 그 자체가 조사의 결론(「없음」)이다(2026-10-06 사용자 결정,
   *    `project_judgment_menu_empty_list_is_none`). 그 route가 이 필드를 항상 `true`로 덮어쓴다.
   */
  householdNoPresaleRightsConfirmed?: boolean;
  // `multiHouseTemporaryTwoHouse`(중과 전용 `{previousHouseId, newHouseId}`)는 2026-07-31 폐기.
  //   프로덕션에서 아무도 채우지 않아 일시적 2주택 중과배제 분기 전체가 잠들어 있었고(계획서 F-1),
  //   중과 엔진이 §155① 기한을 재구현해 비과세 정본과 어긋났다(F-2).
  //   이제 §155① 비과세용 `temporaryTwoHouse`(위) 하나만 받고, 엔진이 정본 판정 결과를
  //   `MultiHouseSurchargeInput.deemedOneHouseBy155`로 넘긴다(영 §167의10①15호).
  /**
   * §155⑧ — 부득이한 사유로 취득한 **수도권 밖 소재 주택**을 함께 보유한 상태에서
   * **일반주택(= 양도 대상)** 을 양도하는 경우 1세대1주택으로 본다.
   *
   * 「부득이한 사유가 **해소된 날부터 3년 이내**」 양도 요건이 붙는다.
   * 🔶 해소 전 양도(「양도일 현재 미해소」 선택)는 명문이 없다 — 기한이 기산되지 않은 것으로 보아 적용한다
   * (계획서 W-1 · memory `feedback_no_unfavorable_application_without_legal_basis`). 해소일도 「미해소」도 없는 빈 값은
   * 「모름」이라 적용하지 않는다(#31).
   *
   * 중과 배제는 15호가 아니라 영 §167의10①**4호**가 직접 규정한다.
   */
  unavoidableOutsideCapitalHouse?: {
    reason: UnavoidableReasonKind;
    /**
     * 이 특례를 선언한 명부 행 id. 그 행이 이미 주택 수에서 빠졌으면(`knownHouseExclusionHouseIds`) 같은 주택을 특례 상대방으로
     * 다시 쓰지 않는다(조특법 §99의4 등과 한 주택 한 번만 반영 · NH-12). 직접 API·레거시 기록은 비어 있고, 그때는 대조하지 않는다.
     */
    houseId?: string;
    /** 선언 행의 법정동코드 — 「수도권 밖」 요건(영 §155⑧). 없거나 수도권이면 특례 불성립(「모름」은 혜택 불성립) */
    regionCode?: string;
    /** 부득이한 사유가 해소된 날 — `unresolvedAtTransfer`와 택일. 해소일이 있으면 3년 기한(2012.2.2. 전 해소분은 기한 없음) */
    resolvedDate?: Date;
    /**
     * 「양도일 현재 부득이한 사유가 해소되지 않음」 명시 선택 — 해소일과 택일(#31). 둘 다 없으면 「모름」이라 특례 불성립
     * (직접 호출 방어 · ⑧·⑫가 먼저 막는다). 종전에는 해소일 빈 값을 「미해소」로 읽었다.
     */
    unresolvedAtTransfer?: boolean;
  };
  /**
   * §155⑦ — 농어촌주택(수도권 밖 읍·면 소재)과 일반주택을 각각 1개씩 보유한 1세대가
   * **일반주택(= 양도 대상)** 을 양도하는 경우 1세대1주택으로 본다.
   *
   * ⑪(귀농 후 최초 1개 한정)·⑫(3년 영농 사후관리)는 과거·미래 양도 이력이 필요해
   * **엔진이 판정할 수 없다** → 경고로 노출한다(계획서 G-4).
   */
  ruralHouse?: {
    /**
     * 이 특례를 선언한 명부 행 id. 그 행이 이미 주택 수에서 빠졌으면(`knownHouseExclusionHouseIds`) 같은 주택을 특례 상대방으로
     * 다시 쓰지 않는다(조특법 §99의4·소득세법 시행령 §155②③ 등과 한 주택 한 번만 반영 · NH-12). 직접 API·레거시 기록은 비어 있고,
     * 그때는 대조하지 않는다.
     */
    houseId?: string;
    kind: RuralHouseKind;
    /** 수도권 밖 + 읍(도시지역 제외)·면 소재 — 자기선언(계획서 W-3) */
    isOutsideCapitalEupMyeon: boolean;
    /** 1호 — 피상속인이 취득 후 거주한 연수 (5년 이상) */
    decedentResidenceYears?: number;
    /**
     * 1호 — 상속개시 당시 피상속인과 동일세대(D7). §155② 단서 괄호 「이하 제3항, 제7항제1호 … 에서 같다」로
     * 동일세대 상속은 동거봉양 합가 전 보유분이 아니면 1호의 「상속받은 주택」이 아니다. 미입력은 판정 메뉴 ⑧이 막는다.
     */
    decedentSameHouseholdAtInheritance?: boolean;
    /** 1호 — 동거봉양 합가 전부터 보유하던 주택(위 단서의 예외) */
    parentalCareMergeInheritedHouse?: boolean;
    /** 2호 — 이농인이 취득일 후 거주한 연수 (5년 이상) */
    ownerResidenceYears?: number;
    /** 3호 — 귀농주택 취득일. ⑦ 단서: 취득일부터 5년 이내 일반주택 양도 한정 */
    acquisitionDate?: Date;
    /** 3호·⑩2호 — 취득 당시 고가주택(§89①3호)이 아닐 것 */
    isHighPriceAtAcquisition?: boolean;
    /** 3호·⑩3호 — 대지면적 660㎡ 이내 */
    landAreaSqm?: number;
    /** 3호·⑩5호 — 세대전원 이사·거주 */
    wholeHouseholdMoved?: boolean;
    /**
     * 2호·3호 — 이 주택에 5년 이상 거주하다 이농한 뒤 다시 이 주택으로 귀농했다. `true`면 3호 귀농주택이 아니고
     * (재산세과-1504 · 부동산납세과-67 「당초 5년 이상 거주한 사실이 있는 이농주택으로 귀농하는 경우 … 귀농주택에
     * 해당하지 아니」) 2호 이농주택 특례도 적용하지 않는다(부동산납세과-67 — 부적용 사유는 회신에 없다).
     * 미전송(레거시 기록)은 해당 없음으로 본다 — 화면 경로는 ⑧이 답을 받아 항상 싣는다.
     */
    returnedToFarmExitHouse?: boolean;
    /**
     * 3호·⑩4호 — 「영농 또는 영어의 목적으로 취득」 요건의 목(가·나·다). 귀농주택 정의에 명문으로 들어 있는 요건이다.
     * - `ga` 1,000㎡(귀농주택 2007.2.28. 전 취득분은 990㎡) 이상 농지를 소유하는 자(또는 배우자)가 농지소재지 주택을 취득
     * - `na` 그 농지를 소유하기 전 1년 이내에 농지소재지 주택을 취득(대통령령 제27074호 — 귀농주택 2016.3.31. 이후 취득분만)
     * - `da` 어업인(또는 배우자)이 취득
     * - `none` 어느 목에도 해당하지 않음(확정) · `unknown` 모름
     * 🔑 **키가 없으면 「모름」과 같이 불성립**이다(원칙 1) — 판정 메뉴·계산기 화면 경로는 ⑧이 답을 받아 항상 싣는다.
     */
    farmlandBasis?: "ga" | "na" | "da" | "none" | "unknown";
    /** ⑩4호 — 농지 소유자·어업인이 본인인가 배우자인가(배우자 인정은 목마다 시행 시기가 다르다). 가·나·다목일 때만 의미가 있다. */
    farmlandHolder?: "self" | "spouse";
    /**
     * ⑪ — 이 귀농주택 특례(§155⑦)로 **이미 일반주택을 비과세 양도한 적**이 있는가(`has`면 「귀농 후 최초로 양도하는 1개」가 아니다).
     * 다주택 상태의 과세 양도는 세지 않는다(대법원 2005.12.23. 선고 2004두10869). 키가 없거나 `unknown`이면 불성립이다.
     */
    priorReturnFarmExemption?: "none" | "has" | "unknown";
    /**
     * ⑩1호 — 귀농주택이 연고지(종전 소득세법 시행규칙 §73①②)에 있는가. **2016-02-17 전에 취득한 귀농주택에만** 읽는다(2016.2.17. 삭제 ·
     * 그 개정령 부칙 제10조·제22조 종전 규정). `no` 불성립 · `unknown`·키 없음은 불성립 + 확인 필요(결정 #44 관례 · 2026-11 리뷰 D-85).
     */
    hometownLocated?: "yes" | "no" | "unknown";
    /**
     * 3호 — 양도하는 일반주택을 **귀농 전에 취득**했는가. 「귀농주택으로 귀농이후에 일반주택을 취득하여 양도하는 경우」를 다룬 국세청
     * 해석(1998.07.27.·2010.03.15. — 목록의 제목만 확인했고 본문은 확인 필요)에 기댄 요건이다(1세대1주택 리뷰 결정 #44 하위 3).
     * 상속 등으로 이어진 보유를 날짜 비교로 오판하지 않도록 직접 묻는다. `no`·`unknown`·키 없음은 불성립이다.
     */
    generalHouseAcquiredBeforeReturn?: "yes" | "no" | "unknown";
  };
  /**
   * §155⑥1호 — 「문화유산의 보존 및 활용에 관한 법률」에 따른 **지정문화유산**,
   * 「근현대문화유산의 보존 및 활용에 관한 법률」에 따른 **국가등록문화유산** 및
   * 「자연유산의 보존 및 활용에 관한 법률」에 따른 **천연기념물등**에 해당하는 주택을
   * 일반주택과 각각 1개씩 보유하는가.
   *
   * 🔑 §155⑥의 2·3호는 **삭제**됐다 ⇒ 요건은 boolean 하나다.
   * 📌 `HouseInfo.isCulturalHeritage`가 이미 있으나 그것은 §167의3 **중과 주택 수** 축이다.
   *    같은 사실을 가리키지만 비과세(§155⑥) 판정은 별도 경로이고, `houses` 목록이 없는
   *    입력에서도 성립해야 하므로 세대 단위 선언을 따로 받는다(`ruralHouse` 전례).
   */
  culturalHeritageHouse?: boolean;
  /**
   * §155⑥1호 국가유산주택으로 선언한 명부 행 id(NH-12). 그 행이 이미 주택 수에서 빠졌으면(`knownHouseExclusionHouseIds`) 이 선언을
   * 쓰지 않는다. 직접 API·레거시 기록은 비어 있고, 그때는 대조하지 않는다.
   */
  culturalHeritageHouseId?: string;

  /**
   * §155의2 — 장기저당담보주택(역모기지)에 대한 1세대1주택 특례.
   *
   * 법문(시행령 MST 286211 실독):
   *   ① 「국내에 1주택을 소유한 1세대가 … 장기저당담보대출계약을 체결하고 장기저당담보로 제공된
   *      주택을 양도하는 경우에는 제154조제1항의 규정을 적용함에 있어 **거주기간의 제한을 받지
   *      아니한다**」 — 1호 계약체결일 현재 가입자 60세 이상 · 2호 계약기간 10년 이상 + 만기까지
   *      매월·매분기 등 대출금 수령 · 3호 만기에 주택 처분으로 일시 상환.
   *   ② 동거봉양 합가로 2주택이 된 경우 **먼저 양도하는 주택**을 1주택으로 **보아** §154① 적용.
   *      거주기간 면제는 **장기저당담보주택을 양도할 때만**이다(「장기저당담보주택은」).
   *   ③ 계약기간 **만료 이전**에 양도하면 ①②를 적용하지 않는다.
   *
   * 🔑 **보유 2년 요건은 면제되지 않는다** — 면제되는 것은 거주기간뿐이다.
   * 🔑 **중과 배제(영 §167의10①15호)와 무관하다** — 15호는 「제155조 또는 조세특례제한법」만
   *    열거하므로 §155의2 의제는 들어가지 않는다(조문 실독).
   * ⚠️ UI 입력 경로는 P4(판정 메뉴)에서 만든다 — 현재 계산기 화면에는 이 필드의 입력란이 없다.
   */
  longTermMortgageHouse?: {
    /** ①1호 — 계약체결일 (60세 판정 기준일) */
    contractDate: Date;
    /** ①1호 — 계약체결일 현재 가입자 나이 */
    borrowerAgeAtContract: number;
    /** ①2호 — 계약기간(년) */
    contractYears: number;
    /** ①3호 — 만기에 해당 주택을 처분해 일시 상환하는 계약조건인가 */
    maturityLumpSumRepayment: boolean;
    /** ③ — 계약기간 만료 **이전**에 양도하는가. true면 ①②를 적용하지 않는다 */
    transferredBeforeMaturity: boolean;
    /**
     * 양도 대상 주택이 **장기저당담보주택 자체**인가.
     *
     * ②에서 「먼저 양도하는 주택」이 담보주택이 아닌 다른 주택일 수 있다 — 그때 1주택 의제는
     * 성립하지만 **거주기간 면제는 붙지 않는다**(법문이 「장기저당담보주택은」으로 한정).
     */
    isTransferredHouseMortgaged: boolean;
    /** ② — 담보주택 보유 직계존속과 **동거봉양 합가**로 2주택이 된 경우 */
    parentalCareMerge?: boolean;
  };

  /**
   * §155의3 — 상생임대주택에 대한 1세대1주택 특례.
   *
   * 법문(시행령 MST 286211 실독) ①: 「국내에 1주택(제155조, 제155조의2, 제156조의2, 제156조의3 및
   * 그 밖의 법령에 따라 **1세대1주택으로 보는 경우를 포함**한다)을 소유한 1세대가 … 양도하는 경우에는
   * **제154조제1항, 제155조제20항제1호 및 제159조의4**를 적용할 때 해당 규정에 따른 거주기간의
   * 제한을 받지 않는다」 — 1호 증가율 5% 이하 + 2021-12-20~2026-12-31 체결·임대개시 ·
   * 2호 직전임대차 **1년 6개월** 이상 · 3호 상생임대차 **2년** 이상.
   *
   * 🔑 **의제가 아니라 거주요건 면제다** — 중과 배제(§167의10①15호)가 켜지면 오류다.
   * 🔑 면제 범위가 **세 조문**이다. 하나라도 빠뜨리면 그만큼 과대 과세가 된다.
   * 🔑 괄호가 「1세대1주택으로 보는 경우를 포함」이므로 **의제 1주택 세대에도** 적용된다.
   * 📌 시점 분기 불요 — 2022-08-02 개정(거주요건 면제)이 부칙 제2조로 **2021-12-20 이후 체결분
   *    전체에 소급 적용**된다(대통령령 제32830호 부칙 §2 실독). 그 이전 문언(「1년간 실제 거주한
   *    것으로 본다」)이 규율하는 사건은 존재하지 않는다 — 상생임대차 2년 임대 요건 때문에 가장 이른
   *    충족 시점이 2023년이다.
   */
  winWinRentalHouse?: {
    /** ①1호 — 상생임대차계약 체결일 (2021-12-20 ~ 2026-12-31) */
    winWinContractDate: Date;
    /** ①1호 — 직전임대차계약 대비 임대보증금·임대료 증가율(%) */
    increaseRatePct: number;
    /**
     * ①2호 — 직전임대차계약에 따라 임대한 기간(개월).
     *
     * ⚠️ ③ 「임대기간은 **월력**에 따라 계산하며, 1개월 미만인 경우에는 1개월로 본다」 ·
     *    ④ 임차인 사정으로 인한 새 계약 기간 합산은 **이 엔진이 계산하지 않는다** — 개월 수가
     *    이미 그 규칙을 반영한 값이라고 본다. P4 입력 화면이 날짜에서 개월을 도출한다면
     *    ③④를 그 화면에서 적용해야 한다(엔진은 개월 수만 받는다).
     */
    priorLeaseMonths: number;
    /** ①3호 — 상생임대차계약에 따라 임대한 기간(개월) */
    winWinLeaseMonths: number;
    /**
     * ①3호 임대기간이 **종료된 날** — 2026-09-30 개정(대통령령 제36737호) §155①(본문) 양도기한
     * 「제3호에 따른 임대기간이 종료된 날부터 1년이 되는 날과 2029년 12월 31일 중 빠른 날까지
     * (2026년 12월 31일 이전에 해당 임대기간이 종료되는 경우에는 2027년 12월 31일까지로 한다)」
     * 산정에만 쓴다. 2026-10-01(부칙 제1조 시행일) **전** 양도에는 쓰이지 않는다(그 전에는 양도기한
     * 자체가 없었다 — `qualifiesWinWinRental`). 미입력이어도 2027-12-31까지의 양도는 종료일이 결론을
     * 바꾸지 못해 성립하고(기한이 종료일과 무관하게 그 날 이후 — 결정 #45), 2028-01-01 이후 양도는 기한 미판정으로
     * 불성립(법 근거 없이 유리 적용 금지) + 결론을 가를 때만 확인 필요 고지.
     */
    winWinLeaseEndDate?: Date;
  };
  /** 혼인합가 정보 */
  marriageMerge?: {
    marriageDate: Date;
    /** MHS2612-MS-15 — 혼인 뒤 새로 취득한 주택·분양권·입주권 응답(`MultiHouseSurchargeInput.marriageMerge`와 같은 값) */
    newAcquisitionSinceMarriage?: "yes" | "no" | "unknown";
    /** MHS2612-MS-15 — 「같은 날 먼저 양도」 행의 취득일(혼인일 < 취득일 < 양도일) */
    sameDayPriorAcquisitionDates?: Date[];
  };
  /** 동거봉양 합가 정보 */
  parentalCareMerge?: {
    mergeDate: Date;
    /**
     * 합가일 현재 직계존속(배우자의 직계존속 포함)의 연령 요건 — 사용자 선언(결정 #9). 미선택(`undefined`) = 모름 →
     * §155④·§156의2⑧2호 불성립 + 결론을 가를 때만 확인 필요. 판정은 `one-house/parental-care-age.ts`.
     */
    parentAge?: ParentalCareParentAge;
  };
  /** 합가·혼인 세대 내 먼저 양도하는 주택 여부 (§155④⑤ "먼저 양도" 요건). 비과세 판정용. */
  isFirstTransferredInMerge?: boolean;
  /**
   * P4 양론 C6 — 판정 메뉴 route가 **반대 입장 재판정에서만** 켠다(본문·Zod에는 없다 — 사용자가 보낼 수 없다).
   * 켜지면 동거봉양 합가(§155④) 후 입주권 양도에도 혼인합가와 같은 「합가 상대 쪽 1채 제외」를 적용한다
   * (국심-2006-서-3136 쪽). 기본(꺼짐)은 조심-2021-서-1117 쪽 — 입주권에 §155④를 적용하지 않는다.
   */
  contestedRightSaleParentalCareMergeApply?: boolean;
  /** 양도(일반)주택이 상속개시일부터 소급 2년 내 피상속인 증여분 여부 (§155② 일반주택 제외 게이트). true면 §155② 특례(단독상속·최대지분 공동상속주택) 미적용 — §155③ 소수지분에는 이 괄호가 없다(L-11). */
  generalHouseGiftedFromDecedentWithin2yr?: boolean;
  /**
   * 위 증여의 **증여일** — 소급 2년 내 증여주택 제외는 2018-02-13 이후 증여분부터다
   * (대통령령 제28637호 부칙 제16조 — OH-12c). 미입력(구 저장분)이면 종전 동작(제외 적용)을 유지한다.
   * `data/inheritance-general-house-era.ts` `isDecedentGiftExclusionApplicable`.
   */
  generalHouseGiftDate?: Date;
  /**
   * §155② 괄호 — 양도 일반주택이 상속개시 **후** 취득이지만 「상속개시 당시 보유한 조합원입주권이나 분양권에
   * 의하여 사업시행 완료 후 취득한 신축주택」인가(OH-12). `"none"`은 해당 없음 선언.
   * 연혁(입주권 2014-02-21·분양권 2021-01-01 양도분)은 `data/inheritance-general-house-era.ts`가 본다.
   */
  generalHouseRightAtInheritance?: import("../data/inheritance-general-house-era").GeneralHouseRightAtInheritance;
  /** 양도 주택 ID (houses 제공 시) */
  sellingHouseId?: string;
  /**
   * 비과세 판정용 주택수에서 **이미 알려진** 제외 건수(상속주택·조특법 감면주택 등 —
   * `runHouseCountExclusionStep`의 합계). 엔진이 `houses` 롤스터와 `householdHousingCount`를
   * 대조해 「알려진 제외로 설명되는 불일치」와 「입력하지 않은 주택」을 가른다
   * (`resolveMergeComposition` — §155④⑤ 합가 전 구성 판정). 사용자 입력이 아니라
   * STEP 0.9/0.95가 채우는 echo다.
   */
  knownHouseExclusionCount?: number;
  /**
   * `knownHouseExclusionCount` 중 **§155②③ 상속주택** 몫 — §155 특례 중첩 상한 판정용 echo.
   *
   * §155의 두 특례가 겹친 3주택(①+④⑤ · ⑦+①)은 국세청이 인정했지만, 상속주택 제외까지 더해 **세 특례**가 겹친 경우를
   * 인정한 해석은 확인되지 않았고 불허 회신만 있다(⑳+③+① — 사전-2016-법령해석재산-0584 · 조심-2021-중-5977).
   * ⇒ 이 값이 1 이상이면 두 중첩 술어(`mergeOverlapTwoHouseHolds` · `ruralTemporaryTwoHouseOverlapCountHolds`)는
   *    성립하지 않는다(모름=불리 · 확인 필요). 조특법 §99의4형 제외는 §155 특례가 아니라 세지 않는다.
   * 사용자 입력이 아니라 STEP 0.9/0.95 등이 채우는 echo다.
   */
  inheritedHouseExclusionCount?: number;
  /**
   * §155②③ 상속주택 제외 **정본 결과 전체** echo (S07-11) — STEP 0.95(`runHouseCountExclusionStep`)가 채운다.
   *
   * 판정 서브트리(`collectInheritedUnmet` · `era-undetermined`)는 `OneHouseJudgeInput`의 키만 읽으므로, 재개발 신축주택처럼
   * 입력이 서브트리 진입 전에 바뀌는 경로(취득일 = 준공일 치환 · `redevelopment` strip)에서 정본을 다시 부르면
   * STEP 0.95와 **다른 입력**으로 다른 답이 나온다. 그래서 정본이 낸 결과를 그대로 이어받게 한다 —
   * 서브트리가 같은 판정을 두 번 하지 않는다. 사용자 입력이 아니라 echo다(Zod 대상 아님).
   * 비어 있으면(엔진 직접 호출 등) 서브트리가 입력으로 정본을 부른다(종전 동작).
   */
  inheritedHouseExclusionDetail?: import("../transfer-inheritance-exclusion").InheritedHouseExclusionResult;
  /**
   * `knownHouseExclusionCount` 중 **어느 명부 행인지 특정된** 몫(PR-3 — `merge-composition-
   * unknown-unfavorable.plan.md` §3-4). §155②③ 상속주택(`excludedHouses[].houseId`) ·
   * 조특법 §99의4·§98의9·보유 감면주택(행에 연결된 선언만) — `resolveMergeComposition`이
   * 이 행들을 명부에서 빼고 합가 전 구성을 판정한다(사용자 결정 Q-4). 사용자 입력이 아니라
   * STEP 0.9/0.95 등이 채우는 echo다.
   */
  knownHouseExclusionHouseIds?: ReadonlyArray<string>;
  /**
   * 조특법 §71의2① 인구감소지역주택 후보 중 **모름·미답·해석 미확보 때문에 불성립으로 본** 것의 사유(결정 #42) — STEP 0.9가 채우는 echo다.
   * 판정(`checkExemption`)이 「그 후보를 소유주택에서 뺐다면 결론이 달라지는가」를 가려 **결론을 가를 때만** 확인 필요를 알린다.
   * 사용자 입력이 아니다(Zod 대상 아님).
   */
  popDecline71_2Unconfirmed?: { reasons: string[] };
  /**
   * §155④⑤ 합가 전 구성 판정(`resolveMergeComposition`)에 **명부 입력 경로가 없는 호출부**임을
   * 알린다(2026-10-05 Q-10). **공개 입력이 아니라 echo다** — 엔진이 `burdenedGiftInfo.houseRosterInputUnavailable`
   * (증여세 마법사만 싣는 표식)과 `transferType === "burdened_gift"`가 함께 있을 때 파생해 세운다
   * (`one-house/roster-input-path.ts` · 1h-G1-12). Zod(⑫)에 열지 않는다 — 열면 재개발 아파트 비과세·§155⑳ 세대 구성에 번진다.
   * true면 명부가 없어도 불성립(`roster_missing`) 대신 판정 보류(`unknown`)로 두어 합가를 허용한다.
   * 계산기(부담부증여 모드 포함)·판정 메뉴·표식 없는 API 직접 호출·겸용주택은 세우지 않는다.
   */
  noMergeRosterInputPath?: boolean;
  /**
   * ⚠️ 공개 입력이 아니라 echo다 — 부담부증여 수증자의 세대(`one-house/donee-household.ts` `applyDoneeHousehold`가 싣는다).
   * `same`·`unknown`이면 §155①·②·④⑤ 의제가 서지 않는다. 겸용 파트 카드는 `burdenedGiftInfo`를 지우므로 route가 이 값을 직접 싣는다.
   */
  doneeHousehold?: import("../one-house/donee-household").DoneeHousehold;
  /** 다주택 중과 한시 유예 조건부 판정 (소령 §167의3 한시 배제 2022.5.10~2026.5.9). houses + 유예 윈도우 활성 시 mhInput.gracePeriod로 전달(STEP 0.5). */
  gracePeriod?: MultiHouseGracePeriodInput;
  /**
   * 비사업용 토지 상세 정보 (선택)
   * 제공 시 judgeNonBusinessLand()로 정밀 판정 후 isNonBusinessLand 덮어씀.
   * 미제공 시 isNonBusinessLand 플래그 그대로 사용 (하위 호환).
   */
  nonBusinessLandDetails?: NonBusinessLandInput;
  /**
   * [엔진 내부 · NBL2611-R23] 배우자등 이월과세(§97의2) 자산(`acquisitionCause === "carryover_gift"`)의 `nonBusinessLandDetails`는
   * **이월과세가 적용되는 시나리오 A 기준**이다(소유기간 기산 = 증여자 취득일 — 영 §168의14③3호 괄호 「법 제97조의2제1항을 적용받는 경우에는」).
   * 이월과세가 배제돼 시나리오 B(수증자 기준)가 채택·비교되면 같은 raw를 **수증일 기준 일반 증여**로 다시 매핑한 이 입력을 쓴다 — `buildInputB`만 읽는다.
   * ⑭ route 매핑이 raw에서 만든다(`buildNblEngineInputGiftBasis`). 공개 입력이 아니다 — Zod(⑫)에 열지 않는다.
   */
  nonBusinessLandDetailsIfCarryoverExcluded?: NonBusinessLandInput;

  // ── 사례 35: 주택 → 상가 용도변경 LTHD 기산일 분기 ──
  // 근거: 사전법규재산 2022-684·881, 서울행법 2012구단26961 (다주택 용도변경 시 변경일 전 보유기간 LTHD 배제)
  /** 주택 → 상가 단일 용도변경 여부. true 시 conversionDate·wasMultiHouseAtConversion 필수. */
  houseToCommercialConversion?: boolean;
  /** 용도변경일 (건축물대장 변경 완료일). houseToCommercialConversion=true 시 필수. */
  conversionDate?: Date;
  /** 용도변경 당시 다주택자(중과대상) 여부. true → LTHD 기산일 = conversionDate. false → acquisitionDate 유지. */
  wasMultiHouseAtConversion?: boolean;

  /**
   * [엔진 내부] 같은 물건의 앞 파트 카드(일반건물 토지·건물·증축)가 받은 장기보유특별공제율과 과세 양도차익 — 공제율이 같으면
   * 합계 × 율 기준으로 절사 잔액을 이 카드가 받는다(`lthd-same-piece.ts`). 합산 엔진 `buildAssetRecords`만 채운다. Zod(⑫)에 열지 않는다.
   */
  samePiecePriorLthdGains?: SameRateGain[];

  // ── §114조의2 가산세 판정용 필드 ──
  /** 취득가 산정 방식 (actual 실거래가 / estimated 환산 / appraisal 감정 / salesCase 매매사례가액 §176의2③1호) */
  acquisitionMethod?: "actual" | "estimated" | "appraisal" | "salesCase";
  /** 감정가액 (acquisitionMethod === "appraisal" 시) */
  appraisalValue?: number;
  /** 매매사례가액 (acquisitionMethod === "salesCase" 시 — §176의2③1호 추계 취득가액) */
  similarSalesValue?: number;
  /**
   * §114조의2 **가산세 판정 축** 직접 주입 (2026-10-06 A1 Q-A5) — 일반건물 카드가 쓴다.
   *
   * 건물 파트가 감정가액이고 자산 단위 `acquisitionMethod`가 `"actual"`인 카드(`buildProperties`)에서,
   * 게이트(산정방식)와 base(건물 감정가액)를 **파트-국소 신호**로 싣는다. `acquisitionMethod:"appraisal"`로
   * 바꿔 싣지 않는 이유 — 단건 `calcTransferGain` 감정 분기가 개산공제를 `standardPriceAtAcquisition`(카드엔 없음)으로
   * **재계산해 카드 `expenses`를 덮어써** 개산공제가 0이 된다(G-2를 엔진 안에서 재현).
   * `resolvePenaltyAxis`(`transfer-tax-finalize.ts`)가 splitDetail 축보다 뒤에 읽는다.
   */
  penaltyAxis?: { acquisitionMethod: "estimated" | "appraisal"; base: number };
  /**
   * 일체 주택 **본인 신축** × §114조의2 가산세 base 를 「해당 건물」분으로 구하는 입력 (Q-12, `transfer-tax-self-built-housing-penalty.ts`).
   * 있으면 환산·감정 가산세 base 가 토지분을 뺀 건물분이 된다(양도차익·결정세액 불변). **필요한데 없으면 던진다**(INVALID_INPUT · route 400 — PR-4 엄격화, Q-2). 영 §164⑨ 공익수용·공매 결합만 종전 base(자산 전체)를 유지하고 «확인 필요» 를 싣는다.
   * 주택·본인 신축·매매 취득·환산|감정 전용 — 부담부증여·이월과세·분리(split)·PHD·겸용·증축·비주택 건물에는 받지 않는다.
   */
  selfBuiltHousing?: SelfBuiltHousingInput;
  /**
   * §114조의2 가산세가 **이월과세 증여자 신축·증축**(`carryoverTaxation.donorBuilt`)에서 왔다는 표식 — 가산세 설명 문구만 가른다.
   * 이월과세 해결자(`transfer-tax-carryover-donor-penalty.ts`)가 A 채택 입력에만 싣는 **내부 값**이며 와이어(Zod)에는 없다.
   */
  penaltyDonorBuilt?: boolean;
  /** 본인 신축·증축 여부 */
  isSelfBuilt?: boolean;
  /** 신축(new) / 증축(extension) */
  buildingType?: "new" | "extension";
  /** 신축일 또는 증축 완공일 */
  constructionDate?: Date;
  /** 증축 바닥면적 합계 (㎡) */
  extensionFloorArea?: number;
  /**
   * 증축부분 취득(증축완공)시 기준시가 (원) — §114조의2① 증축부분 한정 환산취득가 분자.
   * buildingType==="extension" + 환산(K-5) 시 사용. 증축부분 환산취득가 =
   * 양도가 × (이 값 ÷ 양도시 건물 기준시가). 미입력 시 건물 전체 base fallback.
   */
  extensionStdPriceAtAcquisition?: number;
  /**
   * 증축부분에 한정한 감정가액 (원) — §114조의2① 「증축한 부분에 한정한 감정가액」의 5%가 가산세 base.
   * 통상(비-부담부) 경로에서 buildingType==="extension" + 감정가액(acquisitionMethod==="appraisal") 일 때,
   * 5년·85㎡·2020.1.1 게이트가 열리면 **필수**(건물 전체 감정가액으로 대신하지 않는다) · 상한은 감정가액(건물 전체).
   * 부담부증여는 `burdenedGiftInfo.presumedExtensionAppraisalValue`가 같은 역할이라 이 필드를 읽지 않는다.
   */
  extensionAppraisalValue?: number;
  /**
   * 환산취득가 이미 계산 여부 (aggregate 경로 전용).
   * aggregate 엔진이 buildProperties()를 통해 이미 계산된 환산취득가를 전달할 때 true.
   * finalize.ts STEP 10.5: penaltyBase 결정 시 useEstimatedAcquisition fallback으로 사용.
   * 단건 경로에서는 useEstimatedAcquisition이 같은 역할을 함.
   */
  usedEstimatedAcquisition?: boolean;
  /**
   * 환산취득가 base 금액 (aggregate 경로 전용).
   * buildProperties()를 통해 card.estimatedBase가 전달됨.
   * finalize.ts STEP 10.5: usedEstimatedAcquisition=true 시 penaltyBase로 사용.
   */
  estimatedBase?: number;
  /**
   * 신축주택·미분양주택 감면 상세 정보 (선택)
   * 제공 시 determineNewHousingReduction()으로 정밀 감면 판정 (조문 매트릭스 기반).
   * 미제공 시 reductions[] 배열의 new_housing/unsold_housing 항목으로 단순 처리 (하위 호환).
   */
  newHousingDetails?: NewHousingReductionInput;
  /** 신고불성실가산세 입력 (선택, 미제공 시 가산세 계산 생략) */
  filingPenaltyDetails?: FilingPenaltyInput;
  /** 지연납부가산세 입력 (선택, 미제공 시 가산세 계산 생략) */
  delayedPaymentDetails?: DelayedPaymentInput;
  /** 기본공제 스킵 (§103). aggregate 엔진에서 호출 시 true. default false. */
  skipBasicDeduction?: boolean;
  /**
   * SR1225-58 — 엔진 내부 플래그(Zod에 넣지 않는다). 위기 취득 주택의 지방소득세를 지방세법 §103의3⑩ 가산율로 다시 계산하는 병기 계산에서만 켠다
   * (`transfer-tax-local-crisis-notice.ts`). 지방 기준 세율 계산이 다주택 중과의 위기 취득 세율 배제를 무시한다(비사업용 토지는 그대로) — 그 계산에서는 지방소득세만 읽는다.
   */
  assumeLocalCrisisSurcharge?: true;
  /** P3 특칙 — §98의3④·§98의5③·§98의6③ 단기세율(§104①2·3호) 배제. 엔진 내부 주입 (STEP 7). */
  suppressShortTermRate?: boolean;
  /**
   * 소득금액 차감형 주택 감면의 대상이 이 자산 양도소득금액의 일부일 때 그 비율 — 겸용주택을 함께 양도할 때의 비사업용 토지 카드 전용
   * (`mixed-use-part-cards.ts`: 주택 부수토지 배율 초과분 ÷ 카드 전체. 상가 토지에서 온 몫은 감면 대상이 아니다). 없으면 전부.
   */
  incomeDeductionShare?: { numerator: number; denominator: number };
  /** 단기세율을 배제한 세율 특칙 조문 — 산출세액 단계 고지(US-81)가 적용 조문만 밝히도록. 엔진 내부 주입 (STEP 7). */
  suppressShortTermRateBy?: "unsold_98_3" | "unsold_98_5" | "unsold_98_6";
  /** P5 특례 — §98①1호 세율 20% 단일 (§104① 불구). 엔진 내부 주입 (STEP 7). */
  forceFlatRate20?: boolean;
  /**
   * 반사실 — §104⑦ 다주택 중과를 **세율·장특 두 축 모두** 적용하지 않은 세액(다주택 중과 판정 메뉴 시뮬레이션 B).
   * 서버 route만 주입한다(Zod 스키마에 없다 — 클라이언트가 보낼 수 없다). 술어 `resolveSurchargeApplication` 최상단에서 닫는다.
   * 겸용 «바꾼 부분» 카드도 싣는다 — 단건 겸용이 주택분에 중과를 걸지 않았을 때(SR1225-136 · `mixed-use-usage-change-cards.ts`).
   */
  forceNoMultiHouseSurcharge?: boolean;
  /**
   * 엔진 내부 주입(STEP 0.45 · `transfer-tax-precalc.ts`) — 명부 없는 fallback에서 양도 주택이 감면주택(영 §167의3①5호·3호)으로
   * 중과 배제된다. 술어 `resolveSurchargeApplication`의 fallback 분기가 읽는다(리뷰 US-38). Zod 스키마에 없다 — 클라이언트가 보낼 수 없다.
   */
  surchargeExcludedByReduction?: boolean;
  /**
   * 함께 양도 배율 분리 카드(한도 내·한도 초과)의 **면적 몫** — route `splitCompanionIntoTwo`만 싣는다(Zod 스키마에 없다 — 클라이언트가 보낼 수 없다).
   * 엔진은 한 필지 값(상속·증여 취득가액 ①②③ 채택값 · 개산공제)을 **자산 전체 기준으로** 정한 뒤 이 몫으로 나눈다(`areaSplitShareOf`).
   * 계획서 `docs/00-pm/split-pre-deemed-inherited-land-double-deduction.plan.md` Q-2 (a) · Q-6 (a).
   */
  areaSplitShare?: AreaSplitShare;
  /** P5 모드 2 — 보유 감면주택 §89①3호 주택수 제외 (7개 조문 ②·§98 령②·§99②). */
  specialHouseExclusions?: import("../transfer-reductions/unsold-hybrid-p5").SpecialHouseExclusionInput[];
  /**
   * 1990.8.30. 이전 취득 토지 기준시가 환산 입력 (선택).
   * 제공 시 엔진이 calculatePre1990LandValuation()으로 기준시가를 산출하여
   * useEstimatedAcquisition=true, acquisitionPrice=0, standardPriceAt*를 자동 주입한다.
   * propertyType === "land" + acquisitionDate < 1990-08-30 일 때만 의미 있음.
   */
  pre1990Land?: Pre1990LandValuationInput;
  /**
   * 의제취득일(1985.1.1.) 전 «매수» — 영 §176조의2④ ①·② 비교 입력(선택 · `transfer-pre-deemed-purchase.ts`).
   * 취득일(`acquisitionDate`)은 의제취득일로 오고, 실제 취득일은 여기로 온다.
   */
  preDeemedPurchase?: PreDeemedPurchaseInput;
  /**
   * 다필지 분리 계산 입력 (선택).
   * 제공 시 각 필지별로 면적 안분 → 취득가 산출 → 장특공제를 독립 계산 후 합산.
   * propertyType === "land" + 환지·합병 등 2필지 이상인 경우 사용.
   */
  parcels?: ParcelInput[];
  /**
   * 개별주택가격 미공시 취득 시 3-시점 환산취득가 계산 입력 (선택).
   * 제공 시 calcSplitGain이 §164⑦ 2-단계 추정 알고리즘으로 취득시 기준시가를 산출.
   * useEstimatedAcquisition===true + landAcquisitionDate 제공 시에만 의미 있음.
   */
  preHousingDisclosure?: PreHousingDisclosureInput;
  /**
   * 인별 5년 감면 이력 (선택, 조특법 §133).
   * 제공 시 5년 누적 한도를 초과하는 분은 당해 감면에서 자동 차감.
   * 미제공 또는 빈 배열 시 연간 한도만 적용(기존 동작 유지).
   */
  priorReductionUsage?: { year: number; type: string; amount: number }[];
  /**
   * 상속 부동산 취득가액 의제 입력 (선택, 소령 §176조의2④·§163⑨).
   * 제공 시 STEP 0.45에서 상속개시일을 기준으로 의제취득일 전/후 분기:
   *   - 전: max(환산가액, 피상속인 실가×물가상승률)
   *   - 후: 상속세 신고가액 (매매사례·감정·수용·경매·유사매매·보충적평가 중 신고한 가액)
   * acquisitionCause === "inheritance" 일 때만 의미 있음.
   */
  inheritedAcquisition?: InheritanceAcquisitionInput;

  /**
   * 상속 주택 환산취득가 보조 입력 (자산 종류 = 주택 + 상속개시일 < 2005-04-30 시 사용).
   * 3-시점 토지·주택 분리 입력으로 상속개시일 시점 합계 기준시가를 자동 산출.
   * 결과는 inheritedAcquisition.standardPriceAtDeemedDate/standardPriceAtTransfer에 자동 주입.
   */
  inheritedHouseValuation?: InheritanceHouseValuationInput;

  /**
   * 상속 상가 §164⑥ 취득당시 기준시가 보조 입력 (자산 종류 = 상업용건물 + 상속개시일 < 2005-01-01 시 사용).
   * 최초고시(2005) 역환산으로 취득당시 기준시가(P_A)를 산정 → §163⑨2호 max(상증법 평가액, P_A).
   * 결과는 inheritedAcquisition.commercialValuationStdPrice에 자동 주입(STEP 0.45). opt-in.
   */
  commercialInheritanceValuation?: CommercialInheritanceValuationInput;

  /**
   * 건물(토지 제외 · `propertyType: "building"`) §164⑤ 취득당시 기준시가 (원, 물건 전체 100%) — 소령 §163⑨2호 ②.
   * 의제취득일 이후 · 기준일 연도 ≤ 2000 상속·증여 건물에서만 읽는다(범위 밖은 무시). 결과는
   * inheritedAcquisition.buildingValuationStdPrice에 지분 안분 후 주입(STEP 0.45). opt-in — 없으면 평가액만.
   * 계획서: docs/00-pm/building-163-9-proviso-164-5.plan.md
   */
  inheritedBuildingSec164Value?: number;

  /**
   * 겸용주택(1세대 1주택 + 상가) 분리계산 입력.
   * propertyType === "mixed-use-house" 일 때 필수.
   * 소득세법 시행령 §160 ① 단서 — 2022.1.1 이후 양도분 강제 분리.
   */
  mixedUse?: MixedUseAssetInput;

  /**
   * 배우자등 이월과세 입력 (소득세법 §97조의2).
   * acquisitionCause === "carryover_gift" 일 때만 유효.
   * 기간 판정·비교과세 두 시나리오 계산·채택 시나리오 자동 결정을 엔진이 수행.
   */
  carryoverTaxation?: CarryoverTaxationInput;

  /**
   * 부담부증여 입력 (소득세법 시행령 §159).
   * acquisitionCause === "burdened_gift" 일 때 필수.
   *
   * 본 필드 제공 시 엔진이 STEP 0에서:
   *   1. 상증법 §60~§66 Max 평가 산정 (보충적·담보·임대)
   *   2. 채무비율 = (lendingDepositTotal + mortgageDebtAmount) / max
   *   3. 자산별 양도가액·취득가액 안분 (§159 ① 1호·2호)
   *   4. transferPrice/acquisitionPrice/expenses override
   *
   * 양도자 = 증여자 본인이므로 §97의2(이월과세) 미적용.
   * Phase 1 가드: propertyType === "general_building" 한정 (1세대1주택은 Phase 3).
   */
  burdenedGiftInfo?: BurdenedGiftInfo;

  /**
   * 재개발/재건축 양도 정보 (시행령 §166 + §164⑦ 단서 + §166⑤ LTHD 분기).
   *
   * propertyType === "redevelopment_apt" 또는 "right_to_move_in" 시 제공 가능.
   * 미제공 시 기존 분기(일반 housing/right_to_move_in)로 처리.
   *
   * 본 필드 제공 시 엔진은 redevelopment.ts orchestrator로 라우팅하여
   * 인가전·인가후 기존건물분·청산금 분 3분할 양도차익을 산정한다.
   *
   * 사례 매트릭스 (예제 xlsx 36~46):
   * - 본 PR 핵심: 사례 44 (APT-환산-납부-주택출자, 산출 56,799,400)
   */
  redevelopment?: RedevelopmentInfo;

  // ── 토지/건물 취득일 분리 계산 (housing·building 공통) ──
  /**
   * 토지 취득일 — housing·building에서 토지와 건물의 취득일이 다를 때 제공.
   * 미제공 시 acquisitionDate 단일값으로 보유기간 계산 (기존 동작).
   * 소득령 §162①: 토지는 등기접수일, 건물은 사용승인일이 취득일.
   */
  landAcquisitionDate?: Date;
  /**
   * 토지/건물 가액 분리 방식.
   * "apportioned": 기준시가 비율로 자동 안분 (기본, 소득령 §166⑥).
   * "actual": 사용자가 각 가액을 직접 입력.
   */
  landSplitMode?: "apportioned" | "actual";
  /**
   * 토지 파트 취득 방식 (파트별 독립 4-way, 신설).
   * 미제공 시 자산 전체 `useEstimatedAcquisition`/`acquisitionMethod`에서 단방향 파생(§6.1 SoT,
   * 기존 동작 100% 보존). 제공 시 `buildingAcqMode`와 독립적으로 조합 가능
   * (예: 토지 실가 + 건물 환산) — 소득령 §166⑥·§163⑥.
   */
  landAcqMode?: "actual" | "estimated" | "appraisal" | "salesCase";
  /** 건물 파트 취득 방식 — landAcqMode와 동일 규칙, 파트 독립 */
  buildingAcqMode?: "actual" | "estimated" | "appraisal" | "salesCase";
  /**
   * **별개 취득** — 토지·건물을 서로 다른 시점에 각각 취득해 취득가액이 파트별로 실재하는가.
   *
   * true면 취득가액 축이 파트별로 완결된다(총액 잔액 도출·비율 안분 폐지, 소득세법 §97①1호·§114⑦).
   * 판정은 API 변환의 `isSeparateAcquisition()`(lib/calc/transfer-tax-split-acq-mode.ts)이 담당한다 —
   * 폼 전용 플래그(`hasSeperateLandAcquisitionDate`·`isMixedUseHouse`)가 필요해 엔진은 재판정할 수 없다.
   */
  isSeparateAcquisition?: boolean;
  /** 사용자가 토지 취득일을 따로 넣었고 건물 취득일과 같은 날이다(`isSeparateAcquisition`은 false) — 헐고 다시 지은 주택의 나중 취득 토지 판정만 읽는다. */
  landSameDayDeclared?: boolean;
  /**
   * 공유지분율 (0 < r ≤ 1, 기본 1) — **필요경비 개산공제(소득령 §163⑥) base 축소 전용**.
   *
   * 기준시가·면적은 물건 전체(100%) 값을 유지한다: 환산 산식에서 분자·분모로 함께 나타나 상쇄되고,
   * §166⑥ 안분 비율(`landStd / total`)과 감면 차분 비율도 100% 스케일을 전제하기 때문이다.
   * 개산공제만 「지분 기준시가 × 3%」가 되어야 §97②2호 가목의 **합계액**(환산취득가 + 개산공제)이
   * 같은 스케일로 맞는다.
   *
   * API 변환이 `getOwnershipRatio(asset)`로 파생해 전달한다(엔진 재판정 없음).
   * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.{plan,engine.design}.md
   */
  ownershipRatio?: number;
  /**
   * **개산공제(소득령 §163⑥) base 축소 전용 지분율** — `ownershipRatio`보다 먼저 읽는다(`lumpSumDeductionRatioOf`).
   *
   * 일반건물 이월과세(§97의2) 환산 카드만 싣는다(`general-building-carryover-basis.ts` → `buildProperties`). 그 카드 입력에는
   * `ownershipRatio`를 싣지 않는다 — 카드 금액은 이미 지분분이라, 같은 키를 실으면 그 키를 읽는 다른 지점(가산세 · 부담부증여 축소 등)이
   * 이중 축소할 수 있다. 종전에는 이 카드의 개산공제가 물건 전체 기준시가 × 3% 그대로였다
   * (계획서 `docs/00-pm/gb-carryover-estimated-share-lump-deduction.plan.md` · Q-2 (다)).
   * route가 엔진에 직접 넘기는 내부 키다(⑫ Zod 없음).
   */
  lumpSumDeductionOwnershipRatio?: number;
  /**
   * **건물분 취득 당시 기준시가** (소득세법 §99①1호 나목 — 국세청장 산정·고시).
   * 기준일은 `acquisitionDate`(건물 취득일)의 직전 고시분(소득령 §164③).
   *
   * `propertyType === "building"` + `isSeparateAcquisition` 전용. 주택(라목)은 개별·공동주택가격이
   * 부수토지를 포함한 결합 공시라 파트 독립 입력이 성립하지 않는다(§163⑥2호가목 개산공제 법정액 이탈).
   * 미입력 시 결합 총액 역산으로 후퇴한다(한시).
   */
  buildingStandardPriceAtAcquisition?: number;
  /**
   * 취득 당시 **계약서 토지·건물 구분금액**(#17-6) — 같은 날 취득한 주택의 배율 초과분 분리 경로(`housingExcessSplitAppliesToInput`)에서 취득가액(실지거래가액)을
   * 토지·건물로 가르는 구분 기장 가액. 둘 다 있어야 하고 합이 `acquisitionPrice`와 같다. 없으면 종전대로 취득시 기준시가 비율 안분.
   * 엔진이 §100③(30% 이상 차이 → 불분명 의제)을 양도일 연혁대로 판정해 계약서 구분금액 또는 안분 가액을 쓴다(`housing-excess-acq-contract.ts`).
   */
  acqContractLandPrice?: number;
  acqContractBuildingPrice?: number;
  /** 영 §166⑧1호(다른 법령에서 정하는 바에 따라 가액을 구분) 해당 신고 — 양도일 2025.1.1. 이후에만 효력(그 전 양도분은 무시) */
  acqContractOtherLaw?: boolean;
  /**
   * 양도 방식 (구분양도|일괄양도) — 엔진 명시 입력.
   * "actual": 계약서 등 토지·건물 실지 양도가액 구분 기재(land/buildingTransferPrice 직접).
   * "apportioned": 구분 불분명 → 양도시 기준시가 비율 안분(부가세령 §64①1호, 소득령 §166⑥).
   * 미제공 시 land/buildingTransferPrice 존재 여부로 기존 방식대로 자동 판단(회귀 0).
   */
  saleSplitMode?: "actual" | "apportioned" | "appraisal";
  /**
   * §166⑧ 예외 — 「소득세법」 제100조 제3항 **단서**의 제외 사유. 선택 시 30% 판정을 하지 않는다.
   *   `"other_law"`             1호 다른 법령에서 정하는 바에 따라 가액을 구분한 경우
   *   `"demolished_land_only"`  2호 함께 취득한 후 건물 등을 철거하고 토지만 사용하는 경우
   *
   * ⚠️ **자동 판정이 불가능한 사실관계**라 사용자 신고로 받는다. 이탈 사실 자체는 결과
   * (`SaleSplitJudgmentDetail.landOver`·`buildingOver`)에 그대로 남는다 — 「예외로 인정받은
   * 이탈」과 「애초에 이탈이 없었음」은 신고서에서 다른 사실이다.
   *
   * ⏳ **폼·API 배관(①②③④⑧⑨⑫⑬)은 Phase 1-E다.** 지금은 엔진 계약만 완성돼 있다
   * (계획서 `general-building-sale-split-mode.plan.md` §12.6·§12.9).
   */
  saleSplitExemption?: SaleSplitExemption;
  /**
   * 양도시 **감정평가가액** (토지분) — 안분 basis 서열 **1순위**
   * (「부가가치세법 시행령」 제64조 제1항 제1호 단서 · 「소득세법 시행령」 제166조 제6항이 차용).
   *
   * ⚠️ 토지·건물 **양쪽 모두 양수**여야 basis로 채택된다. 「감정평가법인등이 **평가한** 가액」이므로
   * 0은 평가 결과가 아니라 **그 파트를 평가하지 않았다**는 뜻이다
   * (`sale-split-apportion-basis.ts` `usableAppraisal`). 기준시가는 0도 값일 수 있어 기준이
   * 다른데, 그 비대칭은 **의도된 것**이다(계획서 §13.2).
   */
  landAppraisalAtTransfer?: number;
  /** 양도시 감정평가가액 (건물분) — 위와 동일한 규칙. */
  buildingAppraisalAtTransfer?: number;
  /**
   * 감정일자 — **시기 요건 판정에 필수**다. 유효 창 = **[(양도연도 − 1)-01-01, 양도연도-12-31]**
   * (부가령 §64①1호 괄호 「직전 과세기간 개시일부터 … 종료일까지」 + 「소득세법」 제5조 제1항 역년).
   * 창을 벗어난 감정은 basis로 쓰지 않고 **기준시가로 후퇴**한다(사유는 `appraisalRejected`에 남는다).
   */
  appraisalDateAtTransfer?: Date;
  /**
   * 취득 당시 **감정평가가액** (토지분) — 비-별개 취득의 취득가액 총액 안분 basis(「소득세법」 제100조 제2항 「취득가액 … 함께 취득」 →
   * 영 §166⑥ → 「부가가치세법 시행령」 제64조 제1항 제1호 단서). 토지·건물 **양쪽 모두 양수**일 때만 기준시가 비율 대신 쓴다.
   * 시기 요건은 판정하지 않는다(양도 쪽 Q-9와 같다). 환산 분자·개산공제는 기준시가 그대로다(계획서 `owner-split-residue-followups.plan.md` §2.5).
   */
  landAppraisalAtAcquisition?: number;
  /** 취득 당시 감정평가가액 (건물분) — 위와 동일한 규칙. */
  buildingAppraisalAtAcquisition?: number;
  /** 토지 파트 매매사례가액 (landAcqMode === "salesCase" 시 직접 입력, §176의2③1호) */
  landSalesCaseValue?: number;
  /** 건물 파트 매매사례가액 (buildingAcqMode === "salesCase" 시 직접 입력) */
  buildingSalesCaseValue?: number;
  /** 토지 양도가액 (실제 모드 or 안분 override 시) */
  landTransferPrice?: number;
  /** 건물 양도가액 (실제 모드 or 안분 override 시) */
  buildingTransferPrice?: number;
  /**
   * 공유지분 — 지분 몫으로 줄이기 전 **계약서 구분 기재(100%)**. 위 두 값은 지분 몫이다.
   * 있으면 §100③을 계약서 금액으로 판정하고 결론만 지분에 적용한다(`sale-split-contract-judgment.ts`).
   * 한쪽만 기재했으면 반대쪽은 `totalPropertyTransferPrice`로 정한다.
   */
  contractLandTransferPrice?: number;
  contractBuildingTransferPrice?: number;
  /** 토지 취득가액 (실거래가 모드 시) */
  landAcquisitionPrice?: number;
  /** 건물 취득가액 (실거래가 모드 시) */
  buildingAcquisitionPrice?: number;
  /**
   * 토지 파트의 취득원인 — 건물과 다를 수 있다(예: 건물 신축 + 토지 상속).
   *
   * 「소득세법」 제104조 제2항 단서는 보유기간 기산을 **해당 자산별로** 정한다
   *   1호 상속받은 자산 → 피상속인이 그 자산을 취득한 날
   *   2호 제97조의2 제1항(배우자등 이월과세) 자산 → 증여자가 그 자산을 취득한 날
   * ⇒ 토지·건물 취득원인이 다르면 **토지 파트의 세율 보유기간은 토지의 원인**으로 따진다.
   * 미제공 시 자산 단위 `acquisitionCause`를 그대로 쓴다(회귀 0).
   */
  landAcquisitionCause?: "purchase" | "inheritance" | "gift" | "carryover_gift";
  /**
   * 건물만 증여받고 토지는 매수한 주택(D2 증여)에서, 건물 증여자와 증여일부터 양도일까지 **계속 같은 세대**인가 — 서면-2025-법규재산-4289.
   * `true`일 때만 `landPartPriorHouseholdResidenceMonths`를 토지 파트의 표2 거주기간 공제율과 표2 대상 판정(거주 2년)에 더한다(건물 파트·비과세 거주요건에는 쓰지 않는다).
   * 게이트·상한: `transfer-split-land-residence.ts`(엔진·⑧·⑫ 공유). 미전송 = 종전 계산.
   */
  landPartDonorSameHousehold?: boolean;
  /** 건물 증여 전, 토지를 보유한 동안 건물 소유자와 같은 세대로 이 집에 거주한 개월 수(0 이상 정수). `landPartDonorSameHousehold === true`일 때 필수다 */
  landPartPriorHouseholdResidenceMonths?: number;
  /**
   * 토지를 건물보다 **나중에** 취득한 분리취득 주택 — 구간 입력에서 ④가 각 거주 구간과 [토지 취득일, 양도일]의 겹침 개월을 합해 싣는 **토지 보유기간 중 거주 개월**.
   * 토지 파트 표2 거주기간별 공제율의 거주 연수에만 쓴다(표2 대상 판정·건물 파트는 `residencePeriodMonths` 그대로).
   * 직접 개월 입력은 이 값이 없어 엔진이 `min(residencePeriodMonths, 토지 보유 개월)`로 상한한다(확인 필요 고지). 게이트·검증: `transfer-land-holding-residence.ts`(엔진·⑫ 공유).
   * 토지가 건물보다 나중 취득이 아니면 보내지 않는다(보내면 엔진·⑫가 막는다). 미전송 = 종전 계산(토지가 먼저인 경우) 또는 직접 입력 상한(나중인 경우).
   */
  landHoldingResidenceMonths?: number;
  /**
   * **토지**(부수토지 카드는 그 카드) 취득일 기준 조정대상지역 여부 — 주택보다 나중에 취득한 부수토지의 거주요건(`later-land-residence.ts`).
   * `regionCode`가 있으면 코드 판정이 우선한다. 둘 다 없으면 토지분 거주요건을 걸지 않는다.
   */
  landWasRegulatedAtAcquisition?: boolean;
  /**
   * 나중 취득 부수토지를 증여·상속으로 받았고 상대방이 **동일세대**일 때만(분리취득 주택의 토지 · 부수토지 카드 · 통째 이월과세의 토지).
   * 거주요건 판정에만 쓴다(`later-land-residence.ts`). 없으면 토지 취득일 그대로 판정한다.
   */
  landSameHousehold?: LandSameHousehold;
  /** 토지 파트 피상속인 취득일 — `landAcquisitionCause === "inheritance"` 시 §104②1호 통산 */
  landDecedentAcquisitionDate?: Date;
  /**
   * 토지 파트 영 §164④ 가액(②, 총액·지분 스케일 후) — 1990.8.30. 전 상속·증여 토지(영 §163⑨ 단서 1호)에서
   * `landAcquisitionPrice`(①상속개시일·증여일 평가액)와 **많은 금액**을 취득가액으로 한다(동점 = 평가액).
   * 단서 구간이 아니면 무시한다. ④가 ㎡당 가액 × 면적을 한 함수로 산출해 보낸다.
   */
  landSec164Value?: number;
  /**
   * 토지 파트 영 §164④ 가액 — **지분 반영 전**(물건 전체) 총액. 1985.1.1. 전 상속·증여 토지 파트에서만 ④가 보낸다.
   * ③ 환산취득가액(파트 양도가액 × 이 값 ÷ 양도시 토지 기준시가 — 의제취득일 현재 기준시가 = §164④ 등급 환산값)의 분자이자
   * ③ 채택 시 개산공제 base다. 양도시 기준시가가 전체 값이라 분자도 전체 값이어야 한다(계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §13).
   */
  landSec164ValueWhole?: number;
  /** 면적 입력 방식 「일부 양도」 — 단서 구간에서는 ①의 기준 면적이 미확정이라 차단(`transfer-split-part-cause.ts`). 그 밖은 무영향 */
  isPartialAreaTransfer?: boolean;
  /**
   * 건물 파트 영 §164⑦ 가액(②) — 건물 몫 총액(지분 스케일 후). 건물 취득원인 상속·증여 + 토지 매매(overlay `purchase`)에서
   * 건물 취득일이 2005-04-30 전이면(영 §163⑨ 단서 2호) `buildingAcquisitionPrice`(①상속개시일·증여일 평가액)와 **많은 금액**을
   * 건물 취득가액으로 한다(동점 = 평가액). 그 구간이 아니면 무시한다. ④가 `inhHouseVal*` 4필드 + 면적을 한 함수로 산출해 보낸다.
   */
  buildingSec164Value?: number;
  /**
   * 주택 구분 — 단독·다가구(`house_individual`)만 단서 2호 ②가 열린다(공동주택은 영 §164⑥ 체계). 생략 = 단독이 아님(모름 = 불성립).
   * ④가 `deriveInheritanceHouseKind`로 파생해 단서 구간에서만 싣는다. D1-H(주택 부수토지 단서 2호)도 같은 사실을 쓴다.
   */
  buildingHouseKind?: "house_individual" | "house_apart";
  /**
   * 비주택 건물(`building`)을 2001-01-01 ~ 2005-04-29에 상속·증여받은 D2(토지 매매) — 국세청장이 토지·건물을 일괄 고시하는 오피스텔·상업용 건물인가.
   * `"no"`면 일반 건물이라 영 §163⑨ 단서 2호 구간 밖(평가액 그대로) · `"yes"`·생략은 leaf가 막는다. 그 밖의 자산·날짜에서는 읽지 않는다.
   */
  buildingBundledStdPrice?: "yes" | "no";
  /**
   * D1-H — 토지 상속·증여 + 건물 매매에서 토지를 받을 당시 지금의 주택이 그 위에 있었는가. `"yes"`일 때만 토지 취득일이
   * 1990-08-30 이후·2005-04-30 전이면(영 §163⑨ 단서 2호 — 주택 부수토지) `landAcquisitionPrice`와 `landHouseSec164Value` 중
   * **많은 금액**을 토지 취득가액으로 한다(주택 구분은 `buildingHouseKind` — 단독·다가구만). 생략·`"unknown"`은 비교하지 않고 결과에 확인 필요를 고지한다.
   */
  landHouseExisted?: "yes" | "no" | "unknown";
  /** D1-H — 토지 몫 영 §164⑦ 가액(②, 총액·지분 스케일 후). ④가 `inhHouseVal*` 3필드 + 수증일 공시지가 × 면적을 한 함수로 산출해 보낸다. 그 구간이 아니면 무시한다 */
  landHouseSec164Value?: number;
  /**
   * 이 주택의 개별주택가격 최초공시일 YYYY-MM-DD — 영 §163⑨ 단서 2호 구간의 끝(영 §164⑦ 「당해 주택에 대하여 … 최초로 공시한 주택가격」).
   * 단독·다가구로 확인된 주택에서 2005-04-30보다 뒤일 때만 고정 경계 2005-04-30을 대신한다(`houseDisclosureBoundary`) —
   * 자산 단위(`inheritedAcquisition.assetKind`)·D2-4·D1-H(`buildingHouseKind`) 세 경로가 같은 값을 읽는다. 생략 = 2005-04-30.
   * 계획서 docs/00-pm/transfer-house-first-disclosure-per-house.plan.md
   */
  houseFirstDisclosureDate?: string;
  /**
   * 토지 파트 증여자 취득일 — §104②2호 통산은 `carryover_gift`(§97의2① 자산)만이다(단순 증여는 통산 없음).
   * 주택·건물 분리 계산에서는 그 원인 자체가 미지원이라 차단된다(D0 G-1 — `transfer-split-part-cause.ts`).
   */
  landDonorAcquisitionDate?: Date;
  /**
   * 구주택 멸실·신축 통산(해석 (5) — 서면법규과-1222, 사전-2023-법규재산-0097) — 같은 토지 위 **본인 소유 구주택**을 멸실하고 주택을 신축해 양도한 경우,
   * 토지 파트의 §104② 세율 보유기간을 「구주택 부수토지 기간 + 신축주택 부수토지 기간」(멸실~신축 취득일 제외, 일수 버림)으로 판정한다.
   * 주택 split(토지 취득일 있음) + 건물 취득원인 `newConstruction`에서만 유효하다(그 밖은 엔진 진입 leaf가 거부). 생략 = 현행 `max(토지, 주택 취득일)`.
   * 설계: docs/02-design/features/appurtenant-land-rebuild-rate-basis.engine.design.md
   */
  landRebuildPriorHouse?: LandRebuildPriorHouse;
  /**
   * 토지 파트 배우자등 이월과세(소득세법 §97의2①) — 토지만(A)·둘 다(C). **자산 단위 `carryoverTaxation`과 상호배제**다.
   * ⑭ 합성기(`composeSplitCarryover`)가 와이어(`landCarryoverPart` + `carryoverGiftEvent`)에서 만든다 — 증여세 상당액은
   * 영 §163의2②로 안분된 값(한도 전)이고, 한도(파트 gain)는 해결자(`calcSplitCarryoverScenarios`)가 건다.
   * 설계: docs/02-design/features/transfer-split-part-carryover.engine.design.md §1.5
   */
  landCarryoverTaxation?: CarryoverTaxationInput;
  /** 건물 파트 배우자등 이월과세 — 건물만(B)·둘 다(C). 위 `landCarryoverTaxation`과 같은 규약 */
  buildingCarryoverTaxation?: CarryoverTaxationInput;
  /** 파트 이월과세의 증여 사건 echo 전용 — 계산에는 쓰이지 않는다(파트 `*CarryoverTaxation`이 사건 사실을 이미 싣는다) */
  carryoverGiftEvent?: { giftRegistryDate: Date; giftTaxCalculated: number; giftTaxBase: number };
  /** 토지 자본적지출·필요경비 */
  landDirectExpenses?: number;
  /** 건물 자본적지출·필요경비 */
  buildingDirectExpenses?: number;
  /**
   * 토지 양도시 기준시가 — 환산취득가 분리 계산 시 사용.
   * 미제공 시 standardPriceAtTransfer × 토지 안분비율로 추정.
   */
  landStandardPriceAtTransfer?: number;
  /**
   * 건물 양도시 기준시가 — 환산취득가 분리 계산 시 사용.
   * 미제공 시 standardPriceAtTransfer - landStandardPriceAtTransfer로 추정.
   */
  buildingStandardPriceAtTransfer?: number;
  /**
   * 취득시 토지 단위 기준시가 (원/㎡) — 토지 기준시가 산출용.
   * 토지 기준시가 = standardPricePerSqmAtAcquisition × acquisitionArea.
   * 주택: 개별공시지가, 일반건물: 개별공시지가.
   */
  standardPricePerSqmAtAcquisition?: number;
  /**
   * 취득 면적 (㎡) — 토지 기준시가 산출용.
   * standardPricePerSqmAtAcquisition과 함께 사용.
   */
  acquisitionArea?: number;
  /**
   * 토지·건물의 소유자가 다른 경우 본인 소유 부분 지정.
   * "both" (기본): 토지·건물 모두 본인 → 분리 양도차익 양쪽 합산.
   * "building_only": 건물만 본인 (토지는 배우자·타인 소유) → 건물 분만 자기 신고.
   * "land_only": 토지만 본인 → 토지 분만 자기 신고.
   * "both" 외 값 사용 시 landAcquisitionDate 필수.
   */
  selfOwns?: "both" | "building_only" | "land_only";
  /**
   * [엔진 내부 · STEP 0.45가 채운다] 소유자 분리(`selfOwns ≠ "both"`) 상속·증여 자산의 취득세 등 부대비용(영 §89①3호).
   * 평가액(물건 전체)은 기준시가 비율로 토지·건물에 나누지만, 부대비용은 본인이 소유 파트분으로 낸 금액이라
   * 나누지 않고 소유 파트 취득가액에 전액 더한다(계획서 inheritance-incidental-closed-paths.plan.md Q-1 a).
   */
  ownedPartIncidentalCost?: number;
  /**
   * 건물 상속·증여 + 토지 매매(D2) — 건물을 상속·증여받을 때 낸 취득세 등 부대비용(영 §89①3호). 0 이상 정수.
   * 건물 파트 취득가액(평가액 또는 §163⑨ 단서 2호 비교 결과)이 정해진 **뒤**에 더한다(계획서 inheritance-incidental-closed-paths.plan.md C-2).
   */
  buildingIncidentalCost?: number;
  /**
   * 토지만 본인(`selfOwns === "land_only"`)인 주택에서 건물(주택) 소유자가 **양도일 현재** 본인과 같은 세대인가.
   * false면 그 토지는 이 세대의 1세대1주택에 딸린 토지가 아니다 — 비과세·표2 미적용(`land-only-owner-household.ts`).
   * 미응답은 ⑧·⑫가 막는다(예·아니오 2택). 엔진은 undefined를 종전 동작(같은 세대)으로 읽는다.
   */
  buildingOwnerSameHousehold?: boolean;
  /**
   * SR1225-140 — 토지만 본인(`selfOwns === "land_only"`)인 주택에서 **건물도 이번 계약으로 함께 양도되는가**(건물 소유자가 다른 사람이어도 `true`).
   * `false`면 부수토지만 분할 양도한 것이라 1세대1주택에 부수되는 토지로 보지 않는다(시행규칙 §72② 본문 — 수용 예외 후단은 `land-only-owner-household.ts`)
   * · 계약 총액을 모두 토지분으로 본다(법 §100③ 미적용 — `resolveTransferPriceSplit`). 미응답은 ⑧·⑫가 막는다. 엔진은 undefined를 종전 동작(함께 양도)으로 읽는다.
   */
  landOnlyBuildingSoldTogether?: boolean;
  /**
   * 토지만 본인 × 같은 세대 — 건물(주택) 소유자와 **중간에 세대를 합쳤는가**(`true` 합가함 · `false` 처음부터 같은 세대 · 미응답).
   * 합가일 이후만 토지를 「주택부수토지로서 보유」한 기간으로 본다(재산46014-610 · 부동산거래관리과-515·764·622) — 비과세 보유요건·장특 표2 보유연수·
   * 세율 기산에 반영한다(`land-only-owner-household.ts` `landOnlyHouseholdMergeDate`). 입력 경로는 미응답을 ⑧·⑫가 막고, 엔진은 undefined를 처음부터 같은 세대(종전)로 읽는다.
   */
  buildingOwnerHouseholdMerged?: boolean;
  /** 세대를 합친 날 — `buildingOwnerHouseholdMerged === true`일 때만 쓴다(그 밖에는 무시). */
  buildingOwnerHouseholdMergeDate?: Date;
  /**
   * 건물 정착면적 (㎡) — 부수토지 한도 산정용.
   * ⚠️ 축별 근거 조문이 다르다(배율 수치 3/5/5/10은 동일) — 세율 축 「소득세법 시행령」 §167의5 /
   *    비사업용 토지 축 같은 영 §168의12 / 비과세 축 같은 영 §154⑦.
   * 나대지 취득 후 주택 신축·일괄양도 케이스에서 companion 토지의 부수토지 인정 한도를
   * 계산할 때 사용. undefined이면 부수토지 일체과세 자동 분기 비활성화.
   * 겸용주택(`isMixedUseHouse=true`)에서도 동일 필드를 재사용한다.
   */
  buildingFootprintArea?: number;
  /**
   * 보유 중 **수평 증축**으로 정착면적이 늘었다 — 늘어난 한도 내 부수토지는 증축일부터 보유요건(영 §154① 2년 · 2012-06-29 전 양도 3년)을
   * 채워야 1세대1주택 비과세다(국세청 재일46014-165 · 재일46014-1298). `buildingFootprintArea`는 증축 후(양도일 현재) 정착면적이다.
   * 판정: `resolveHouseExtensionLandExclusion`(`transfer-tax-appurtenant-land.ts`).
   */
  houseFootprintExtension?: {
    /** 증축 부분 취득일 — 사용승인서 교부일, 그 전에 사실상 사용·임시사용승인이면 그중 빠른 날(영 §162①4호) */
    extensionDate: Date;
    /** 증축 전 건물 정착면적(㎡) — `buildingFootprintArea`보다 작아야 한다 */
    preExtensionFootprintArea: number;
  };
  /**
   * @deprecated 배율 3단계(3/5/10배)를 boolean으로 표현 못함 (영 §167의5·§168의12·§154⑦ 공통).
   * 신규 코드는 appurtenantLandZone 사용.
   */
  isUrbanArea?: boolean;
  /**
   * 부수토지 인정 한도 zone — 세율 축 「소득세법 시행령」 §167의5(비사토 축 §168의12·비과세 축 §154⑦ 동일 수치).
   * - "metropolitan_residential": 수도권 도시지역 + 주거·상업·공업 → 3배
   * - "non_metropolitan_or_green": 수도권 녹지 또는 수도권 외 도시지역 → 5배
   * - "non_urban": 도시지역 외 → 10배
   * buildingFootprintArea가 있을 때만 유효.
   * ⚠️ 용도지역 기준 시점: 공익사업 수용 양도(2025-11-28 이후, 사업인정 고시일 전에 취득한 토지)는 세 조문 모두
   *    「사업인정 고시일 전날 현재 해당 토지의 용도지역」이다(§154⑦·§167의5·§168의12 후단 — 대통령령 제35878호). 엔진은 이 구분을
   *    입력으로 받지 않고 이 값을 그대로 쓰며, 결과 경고(`expropriationZoneBaseDateNotice`)로 기준일을 알린다.
   */
  appurtenantLandZone?: "metropolitan_residential" | "non_metropolitan_or_green" | "non_urban";
  /**
   * 함께 양도 **주택 카드**(컴패니언)의 부수토지 면적 사실 — 주 자산의 `appurtenantLandZone`·`buildingFootprintArea`·`acquisitionArea`와 같은 사실(#17 · #17-1).
   * 컴패니언 주택은 앞의 두 키를 자기 item에 싣지 않는다(형제 토지 카드의 주택 컨텍스트 전용 키라 싣는 순간 토지 세율 자동 분기가 움직인다).
   * 그래서 배율 판정(`appurtenantLandFactsOfInput`)이 이 값을 같은 자리에서 읽는다 — 같은 날 취득·별개취득 초과분 분리(G-2)·«초과분 미분리» 고지가
   * 주 자산과 같은 판정을 한다. 이 키는 한도 판정 사실만 운반하고 세율 자동 분기(형제 토지 카드 컨텍스트)는 움직이지 않는다.
   */
  companionHousingLand?: {
    /** 토지 면적(㎡) — 주 자산이 `acquisitionArea`로 싣는 값과 같은 식 */
    landAreaM2: number;
    /** 건물 정착면적(㎡) */
    footprintM2: number;
    /** 소재지 구분 — 비면 배율을 정하지 못한다(미입력 fallback 금지) */
    zone?: "metropolitan_residential" | "non_metropolitan_or_green" | "non_urban";
  };
  /**
   * NBL2611-C4(R16) — 배율 초과분(주택 부수토지 · 건물(비주택) 부속토지)을 **비사업용 토지로 보지 않는** 사유의 판정 사실.
   * 배율을 넘는 면적은 비사업용 토지(법 §104의3①4·5호)가 원칙이나, 영 §168의14③3호(공익수용 무조건 의제 — 기간·지역·면적 기준과 무관)와
   * ①(유예기간 — 주택 부수토지)은 그 면적을 비사업용으로 보지 않는다. 판정 leaf: `non-business-land/public-expropriation-deeming.ts`.
   * 주택 배율 초과분(G-2·동일일 분리·§155⑳·함께 양도 주택 카드)과 일반건물·상업용건물 부속토지 초과분이 같은 사실을 읽는다.
   */
  appurtenantExcessFacts?: {
    /** 공익수용 사업인정고시일 — `transferCause === "public_expropriation"`일 때만 읽는다. 미입력이면 의제 불성립 + 확인 필요(차단하지 않는다). */
    expropriationNoticeDate?: Date;
    /** 영 §168의14① 유예기간 구간 — **주택 배율 초과분만** 읽는다(건물 부속토지는 영 §168의12가 아니라 유예 대상이 아니다). 사유별 법정기간으로 이미 풀린 구간. */
    graceIntervals?: { startDate: Date; endDate: Date }[];
  };
  /**
   * 장기임대주택 보유자 거주주택 비과세 특례 입력 (소령 §155⑳).
   * applyException=true 시 임대주택을 주택수에서 제외하여 1세대1주택 비과세 적용.
   * 시나리오 B(PHRP)는 §161① 기준시가 안분으로 직전거주주택 양도일 이후분만 비과세.
   */
  rentalHousingException?: import("../transfer-tax/rental-housing-exception/types").RentalHousingExceptionInput;
  /**
   * 엔진 내부 표식 — §155⑳ 장기임대주택을 선언했는데 ⑳이 불성립이다(호별·거주 요건 또는 세대 구성). STEP 0.96(`restoreRentalUnitsToHouseCount`)이
   * 싣고 §156의2⑤ 대체주택 술어(`one-house/replacement-house.ts`)가 읽는다. API로 받지 않는다.
   */
  rentalResidenceUnmet?: boolean;
  /**
   * 엔진 내부 표식 — §155④⑤ × ⑳ 합가 상대 쪽 임대 1채를 빼고 합가 의제로 판정한다(`one-house/merge-rental-carveout.ts`).
   * `withMergeRentalCarveout`만 싣는다. API로 받지 않는다. 임대가 명부 밖이면 `rentalRowId`가 없다.
   */
  mergeRentalCarveout?: {
    rentalRowId?: string;
    /**
     * MHS2612-MS-19 — 임대가 명부 밖(카드에만 있음)이면 그 임대 카드 호. `rentalRowId`와 배타다(명부 행 변형은 행 id로 뺀다).
     * 다주택 중과 주택 집합(STEP 0.5)이 이 호를 카드 행으로 더한다(`assembleSurchargeHouseSet` R3).
     */
    cardUnits?: readonly import("../transfer-tax/rental-housing-exception/types").RentalUnitInput[];
  };

  // ── 부수토지 일체과세 — companion 전용 필드 (사례 28, 세율 축: §104①2호 괄호·영 §167의5) ──
  /**
   * companion 토지 세율 수동 오버라이드 (부수토지 일체과세 자동 분기 무시).
   * 미지정(undefined) 시 landNature 명시 입력 기반으로 자동 판단.
   *
   * - "shortTermHousing70": 1년 미만 주택 70% 강제 (「소득세법」 §104①3호 괄호)
   * - "shortTerm60":        1년~2년 주택 60% 강제 (같은 법 §104①**2호** 괄호)
   * - "progressive":        일반 누진세율 강제
   *
   * 법령 근거: 「소득세법」 §104①2·3호 괄호 / 같은 법 시행령 §167의5 / 같은 법 §104①후단
   */
  manualHoldingPeriodOverride?: "shortTermHousing70" | "shortTerm60" | "progressive";

  /**
   * 토지 성질 명시 입력 (propertyType === "land" 자산에서만 사용).
   * 사용자가 자산 카드에서 선언.
   * - "appurtenant_to_housing": 주택 부수토지 — §104①2호 괄호·영 §167의5 일체과세 대상
   * - "non_appurtenant": 독립 나대지 — 일체과세 대상 아님, 토지 본래 세율 적용
   * - undefined: 미선언 (단독 자산 양도 시 생략 가능)
   *
   * 부수토지 판정은 면적 한도(영 §167의5: 도시지역 3~5배 / 그 밖의 지역 10배)와 무관하게
   * 사용자가 사실 관계에 근거하여 선언하는 값. 면적 초과분은 엔진이 자동으로 분리.
   */
  landNature?: "appurtenant_to_housing" | "non_appurtenant";

  /**
   * 이 자산을 companion으로 취급하는 primary 자산의 컨텍스트 (부수토지 일체과세용).
   * aggregate 엔진에서 companionEngine 조립 시 route.ts가 주입.
   * 미제공 시 부수토지 일체과세 자동 분기 비활성화.
   */
  primaryContextForCompanionRate?: {
    /** primary 자산 종류 — (F-13 역할 표시는 `oneHouseUnitRole`) */
    propertyType: TransferTaxInput["propertyType"];
    /** primary 보유기간 (월, 취득일~양도일 사전 계산) */
    holdingMonths: number;
    /** primary 건물 정착면적 (㎡) */
    buildingFootprintArea?: number;
    /** @deprecated isUrbanArea 단일 boolean. appurtenantLandZone 사용 권장 */
    isUrbanArea?: boolean;
    /** 부수토지 인정 한도 zone (세율 축 — 영 §167의5) */
    appurtenantLandZone?: "metropolitan_residential" | "non_metropolitan_or_green" | "non_urban";
    /** 일괄양도 모드 */
    bundledSaleMode?: "actual" | "apportioned";
  };

  /**
   * **F-13 — 일괄양도의 「1세대1주택 단위」 역할** (route가 표시 · 합산 엔진이 소비).
   *
   * 「소득세법」 §89①3호: 비과세 대상은 「각 목의 주택」과 「주택부수토지(배율 이내)」이고, 12억 고가주택
   * 판정은 「**주택 및 이에 딸린 토지**의 양도 당시 실지거래가액의 합계액」이다. 주택과 부수토지를 카드 둘로
   * 나눠 받으면 합산 엔진이 이 표시로 단위를 묶어 ① 12억 판정·안분 분모를 합계액으로 ② 부수토지 카드는
   * 짝 주택의 판정을 따르게 한다(`appurtenantHouseVerdict`).
   * - "house": 일괄양도의 주 자산 주택(`propertyType === "housing"`)
   * - "appurtenant_land": 배율 **이내**로 확인된 주택부수토지 카드(분리 후 한도 내 카드 또는 초과 없음 확인)
   * - "appurtenant_excess": 배율 **초과**분 카드(비사업용 토지 — §104의3①5호). 비과세·표2 대상은 아니지만 **12억 판정·안분 분모**의
   *   합계액에는 든다(#18 — 법문 괄호 「주택 및 이에 딸린 토지의 … 합계액」에 배율 한정이 없고 서면4팀-2677·재산세제과-915·
   *   서울행법 2018구단74696·조심2018서2003도 초과분까지 넣은 전체 가액으로 판정했다).
   */
  oneHouseUnitRole?: "house" | "appurtenant_land" | "appurtenant_excess";

  /**
   * **F-13 — 짝 주택의 1세대1주택 판정** (`oneHouseUnitRole === "appurtenant_land"` 카드에 합산 엔진이 주입).
   * 주택 카드를 먼저 계산한 결과다 — 부수토지 카드는 `checkExemption`에서 이 판정을 따른다.
   */
  appurtenantHouseVerdict?: {
    isExempt: boolean;
    isPartialExempt: boolean;
    /** 짝 주택의 취득일 — 부수토지로서의 보유기간 기산(주택·토지 중 늦은 날) */
    houseAcquisitionDate: Date;
    /** 짝 주택이 헐고 다시 지은 주택(§154⑧1호)일 때 — 「나중 취득」 부수토지의 기준은 헐기 전 취득일이다(`rebuildLandTerms`) */
    houseRebuildLand?: RebuildLandTerms;
    /** 짝 주택의 거주요건 판정 기준일(`resolveResidenceJudgmentDate`) — 카드 취득일이 이보다 뒤여야 카드에 거주요건을 건다 */
    houseResidenceJudgmentDate?: Date;
    /** 짝 주택의 소재지 법정동코드·지구 선언 — 카드 취득일 기준 조정대상지역 판정 */
    regionCode?: string;
    regionInDesignatedDistrict?: boolean;
    /** 짝 주택의 거주 면제가 부수토지에도 미친다(수용 제외 — `expropriationLandCutoff`로 따로 견준다) */
    houseWaivesLandResidence?: boolean;
    /** 짝 주택이 이월과세 §97의2②2호로 배제됐는가 — 부수토지도 따른다(F-13 Q-4) */
    carryoverOneHouseExcluded: boolean;
    /**
     * 짝 주택(건물)을 배우자에게 증여받았는가 — 증여 전 같은 세대 거주(`priorResidenceMonths`)는 짝 주택의 이월과세 적용 여부와 무관한 세대의 사실이다. 카드의 표2 대상 판정에 더하고,
     * 카드 자신이 이월과세를 적용하면 거주기간별 공제율에도 더한다(사전-2022-법규재산-0523 「해당 지분」 · `spouse-carryover-residence.ts`).
     * - `donorAcquisitionDate`: 짝 주택이 이월과세를 **적용한** 계산일 때만 — 카드의 표2 보유연수를 이날부터 센다(법 §95④ 단서). 세율 기산(`houseAcquisitionDate`)은 바꾸지 않는다.
     * - `maxPriorResidenceMonths`: 짝 주택이 미적용이고 개월이 미답일 때만 — 칸의 상한. 카드가 확인 필요를 고지한다(적용한 짝 주택은 주택 카드가 고지한다).
     */
    houseSpouseGift?: { giftDate: Date; priorResidenceMonths: number; donorAcquisitionDate?: Date; maxPriorResidenceMonths?: number };
    /**
     * 짝 주택의 장특 표2 「1주택」 축(주택 수 제외 반영 후 1주택 ∨ §155 의제 — `lthdTable2OneHouseAxis`).
     * 부수토지 카드는 자기 원시 주택 수(주 자산 주택 수 복제본)가 아니라 이 값으로 표2 대상을 본다(S08-5 —
     * 「소득세법 시행령」 §159의4 괄호·§95② 단서 「이에 딸린 토지를 포함한다」). 미주입이면 종전(카드 자기 판정).
     */
    oneHouseForTable2?: boolean;
    /**
     * 짝 주택이 표2 「대상 **자산**」인가(`isLthdTable2SubjectAsset(house)`) — 토지만 본인 × 건물(주택) 소유자 다른 세대(V-3′)면 false.
     * 부수토지 카드는 짝 주택을 따른다(F-13): false면 그 토지도 이 세대 1주택에 딸린 토지가 아니라 표1이다. `undefined`(verdict 미주입 직접 호출)는 종전대로 대상.
     * 계획서 `bundled-other-household-appurtenant-table2.plan.md`.
     */
    houseTable2Subject?: boolean;
    /**
     * ⑳(장기임대주택 거주주택 특례)을 선언한 짝 주택이 임대주택을 세대 주택 수에 넣어 장특 표1로 계산했는가 —
     * ⑳ 불성립(STEP 0.96 되돌림) · ⑳ 충족이지만 §89②로 막힘(Q-9 · 사용자 결정 2026-12-23) · 명부 「장기임대」 행.
     * 부수토지 카드는 「이에 딸린 토지」라 같은 1주택 축을 따른다(카드 자기 주택 수는 주 자산 복제본이라 임대주택을 모른다). 엔진 내부(합산 엔진 주입).
     */
    houseTable1ByRentalUnits?: boolean;
    /**
     * 짝 주택이 푼 다주택 중과 판정(`result.surchargeEcho`) — 부수토지 카드는 「주택(이에 딸린 토지를 포함한다)」(§104⑦)이라 그대로 따른다.
     * 다른 세대 토지만 본인은 짝 주택이 이미 «중과 없음»이라 자동으로 빠진다. `undefined`(verdict 미주입 직접 호출) = 종전.
     * 계획서 `bundled-appurtenant-card-multi-house-surcharge.plan.md`.
     */
    houseSurcharge?: SurchargeApplication;
    /**
     * 짝 주택이 토지만 본인 × 건물(주택) 소유자 다른 세대인가(`landOnlyBuildingOwnerOtherHousehold(house)`) — 참이면 그 부수토지는 이 세대 주택에 딸린 토지가 아니라
     * 일반 토지다(서면법규과-944): 단기세율을 짝 주택 일체과세가 아니라 일반 토지 세율로 정한다. `houseTable2Subject === false`와 같지 않다(다른 사유로도 false).
     * 계획서 `bundled-other-household-appurtenant-short-rate.plan.md`.
     */
    houseLandOnlyOtherHousehold?: boolean;
    /**
     * 짝 주택이 토지만 본인 × 같은 세대 × 「합가함」으로 판정된 세대합가일(`landOnlyHouseholdMergeDate(house)`) — `undefined` = 합가 아님·미입력 = 종전.
     * 합가 이전 기간은 주택부수토지로서의 보유가 아니라(재산46014-610 · 부동산거래관리과-515) 부수토지 카드의 보유요건·표2 보유연수·세율 기산이 이 날을 따른다.
     * 계획서 `bundled-merge-date-appurtenant-card.plan.md`.
     */
    houseMergeDate?: Date;
    /**
     * 5A — 짝 주택에 수용 단서(「소득세법 시행령」 제154조 제1항 단서 제2호 가목)가 성립할 때 그 단서가 덮는 토지 취득 기한
     * (`expropriationProvisoLandCutoff`). `undefined` 단서 불성립 · `null` 괄호 없는 연혁 · `Date` 사업인정 고시일 전 취득분만.
     */
    expropriationLandCutoff?: Date | null;
    /**
     * 짝 주택이 영 §155⑳ 시나리오 B(직전거주주택보유주택 — RH-B1·RH-B2, §154⑩ 안분 경로 포함)로 계산됐을 때 그 §161 안분 입력.
     * 부수토지 카드도 같은 3시점 기준시가·같은 판정 근거로 §161(①·② · ④ 장특표)을 적용한다 — 단일 입력은 토지분까지 한 번에 안분한다
     * (사용자 결정 2026-12-23 A · `appurtenant-card-phrp.ts`). `undefined` = 짝 주택이 B가 아니다(종전). 엔진 내부(합산 엔진 주입).
     */
    housePhrp?: {
      rentalHousingException: import("../transfer-tax/rental-housing-exception/types").RentalHousingExceptionInput;
      /** 짝 주택 판정의 근거 조문(`eligibility.laws` — §155⑳ 또는 §154⑩) */
      laws: string[];
    };
  };

  /**
   * **#17-2 확장 — 고가주택 + 배율 초과 부수토지의 «같은 1세대1주택 단위 배율 초과분 양도차익 몫»** (엔진 내부 값 — 합산 엔진·겸용 파트 카드가 주입).
   *
   * 기획재정부 재산세제과-915(2011.10.27.) 회신 방식은 «기준면적 이내 토지분 = 전체 부수토지 양도차익의 안분값 − 배율 초과분 양도차익(음수면 0)»이다.
   * 카드가 갈라진 입력(함께 양도 부수토지 카드 · 겸용 파트 카드)에서는 한도 내 토지 카드가 초과분 카드의 양도차익을 스스로 알 수 없어,
   * 단위를 아는 쪽이 그 카드의 몫(X)을 싣는다. 이 카드의 한도 내 토지분 과세 양도차익 = max(0, 안분(이 카드 양도차익 + X) − X).
   * 미주입(또는 0)이면 종전 계산이다. 안분 대상이 아닌 경우(비과세 아님 · 12억 이하 · 나중 취득 토지 보유요건 미달)에는 쓰이지 않는다.
   * API 입력(⑫)이 아니다 — Zod에 없다.
   */
  highValueExcessShare?: number;

  /**
   * **겸용주택 파트 카드 전용 — 주택 부수토지 카드에서 «증축 증가분»(늘어난 한도 내 토지)의 양도차익 몫** (엔진 내부 값 — `mixed-use-part-cards.ts`가 주입).
   *
   * 겸용 엔진(`buildHousingPart`)은 증축으로 늘어난 한도 내 토지분(`extensionLandPart.gain`)을 비과세에서 떼어 전액 과세한다(재일46014-2028 · 계획서 house-extension §11).
   * 파트 카드는 증축 입력(면적·증축일)을 몰라 이 몫을 스스로 계산할 수 없으므로 겸용 엔진이 낸 값을 싣는다. 이 카드 과세 양도차익 = 몫 + (전액 비과세 0 · 일부 비과세 안분(이 카드 − 몫)).
   * 미주입(또는 0)이면 종전 계산이다. API 입력(⑫)이 아니다 — Zod에 없다.
   */
  houseExtensionLandShare?: number;

  /**
   * **겸용주택 파트 카드 전용 — 주택 부수토지 카드의 「주택(건물) 취득일」** (엔진 내부 값 — `mixed-use-part-cards.ts`가 주입).
   *
   * 소득세법 기본통칙 95-0…1: 1세대1주택에 딸린 토지로서 주택보다 보유기간이 오래된 부수토지의 장특은 표1(토지 전체 보유기간)과
   * 표2(주택 부수토지로서의 보유기간) 중 큰 공제율이다. 파트 카드는 취득일이 토지 취득일 하나뿐이라 «주택 부수토지로서의 보유기간»
   * (= 건물 보유기간)을 알 수 없어 겸용 엔진이 건물 취득일을 싣는다. 미주입이면 종전 계산이다. API 입력(⑫)이 아니다 — Zod에 없다.
   */
  appurtenantHouseAcquisitionDate?: Date;

  /**
   * **겸용주택 토지 카드 전용 — 주택 감면이 볼 「그 주택」의 취득일(건물)** (엔진 내부 값 — `mixed-use-part-cards.ts`가 주택 토지·배율 초과 토지 카드에 주입).
   * 겸용 단건은 소득금액 차감형 감면(§99·§99의3·§98 시리즈)을 건물 취득일로 판정한다(`resolveMixedIncomeDeduction`). 카드의 `acquisitionDate`는 토지 취득일이라
   * 토지를 나중에 샀으면 요건·5년 경과 판정이 갈렸다. API 입력(⑫)이 아니다 — Zod에 없다.
   */
  reductionHouseAcquisitionDate?: Date;

  /**
   * **겸용주택 파트 카드 전용 — 조특법 §97의3·§97의4 판정의 주택 단위 사실** (엔진 내부 값 — `mixed-use-part-cards.ts`가 주택 토지·건물 카드에만 주입).
   *
   * 임대기간 분 안분(조특령 §97의3⑤)과 특례 채택(같은 조 ③ 신청)은 주택 단위인데 카드는 토지·건물로 갈려 자기 취득일만 안다.
   * 단독 양도 겸용 엔진(`transfer-tax-mixed-use-rental97.ts`)이 쓴 두 취득일과 채택 결과를 실어 같은 값을 낸다. API 입력(⑫)이 아니다 — Zod에 없다.
   */
  rental97HouseUnit?: { buildingAcquisitionDate: Date; landAcquisitionDate: Date; comparison?: { specialApplied: boolean; deductionWithSpecial: number; deductionWithoutSpecial: number } };

  /**
   * 상업용건물·오피스텔 환산취득가 계산 입력 (선택).
   * propertyType === "commercial_building" + useEstimatedAcquisition === true 일 때 필수.
   * 소득세법 시행령 §164⑥·§176조의2②2호.
   */
  commercialBuildingValuation?: CommercialBuildingValuationInput;

  /**
   * 상업용건물·오피스텔 부수토지 초과분 판정 (선택, 「지방세법 시행령」 §101①2호·§101②).
   * 미제공 시 판정 생략(현행 불변). 취득방법 무관이라 환산 전용 위 필드와 별개다.
   */
  commercialAppurtenantLand?: CommercialAppurtenantLandInput;

  /** 가업상속공제 §97의2④ 의제 취득가액 입력 (선택). 미제공 시 일반 §97 산식 불변. */
  familyBusinessInheritance?: FamilyBusinessInheritanceTransferInput;
  /**
   * 다필지(`parcels`) 자산에 배분된 공통 양도비 — 함께 양도 route가 총 양도비의 이 자산 몫(「소득세법」 §100② 후단)을 넣는다(`bundled-route.ts`).
   * **엔진 내부 주입 — 와이어 필드 아님**(Zod에 없다). 다필지 엔진이 필지 안분 양도가액 비율로 필지 양도비에 나눈다(`multi-parcel-transfer.ts`).
   * 자산 단위 `expenses`를 쓰지 않는 이유: 다필지 요청의 `expenses`는 필지 칸과 겹칠 수 있다(API 직접 호출 픽스처가 필지 합계를 함께 싣는다).
   * 계획서 docs/00-pm/parcel-bundled-common-expense.plan.md Q-1 a.
   */
  parcelCommonTransferExpense?: number;

  /** 수정신고(경정) 입력 (선택). 제공 시 추가납부세액·가산세 산출 (국세기본법 §45·§48). */
  amendment?: AmendmentInput;

  /**
   * 비주택 → 주택 용도변경 (「소득세법」 §95⑤·⑥ · 「소득세법 시행령」 §154⑤ 단서).
   * 미제공 시 현행 동작 그대로 — 취득일부터 전기간에 단일 표를 적용한다.
   */
  nonHousingToHousingConversion?: {
    /** 사실상 주거용으로 사용한 날. 불분명하면 공부상 용도변경일(§95⑥ 단서). */
    residentialUseStartDate: Date;
    /**
     * §95⑤2호 적용을 위해 주택 보유기간 밖으로 잘려나간 거주 개월 수.
     * ⚠️ **API 변환 계층에서 산출**한다(엔진은 스칼라 `residencePeriodMonths`만 받는다).
     * 결과 화면 절사 안내 문구 전용 — 계산에는 쓰지 않는다.
     */
    residenceMonthsTrimmed: number;
  };

  /** 장기거주 1세대1주택 기본공제(§103① 단서) 요건 답 — 비우면 모름(초과분 미적용 + 고지) */
  longResidenceFacts?: import("../long-residence-basic-deduction").LongResidenceFacts;
  /**
   * 겸용 파트 카드가 잃는 사실 — 물건 전체(상가 포함) 양도가액, 부담부증여 여부, 비과세 보유요건을 채우지 못해 비과세에서 뺀 토지 카드인가(`excludedLand`),
   * 겸용 단건이 판정하지 않는 물건인가(`unjudged` — `isMixedHousingJudged`), 겸용 엔진이 1세대1주택으로 본 물건인가(`oneHouse` — 특례 포함). route가 카드를 만들 때만 싣는다.
   */
  longResidenceCard?: { wholePrice: number; burdenedGift: boolean; excludedLand?: true; unjudged?: true; oneHouse?: true };

  /**
   * [고지 전용 — 세액 불변] 물건을 나눈 파트 카드가 잃어버리는 사실. route가 카드를 만들 때 싣고 `transfer-amendment-2027.ts`만 읽는다.
   * - `partOfBuildingSale`: 건물과 함께 양도한 물건의 토지 파트(일반건물·겸용) — 독립된 토지 양도가 아니다.
   * - `usageConversion`: 겸용주택의 일부 용도변경 방향(카드에는 용도변경 입력이 없다).
   */
  lawChangeNoticeFacts?: {
    partOfBuildingSale?: true;
    /** 기업승계 고지(조특법 §30의8②)의 대상 건물 · 상가분인가 — 겸용 파트 카드가 주택분(부수토지 · 배율 초과분 포함)과 상가분을 가른다 */
    businessAsset?: boolean;
    usageConversion?: "house_to_non_house" | "non_house_to_house";
  };
}

// TransferReduction union — transfer-reduction-input.types.ts로 분리 (800줄 정책, 2026-06-11)
export type { TransferReduction } from "./transfer-reduction-input.types";
import type { TransferReduction } from "./transfer-reduction-input.types";

/**
 * §164⑧ · 시행규칙 §80① 환산 입력 — 자산 종류와 무관한 사실만 담는다.
 *
 * `holdingMonths`는 **입력받지 않는다** — 이미 필수인 `acquisitionDate`·`transferDate`에서
 * 엔진이 §80⑤(1월 미만 절상 · 초일산입 예규)로 파생한다.
 */
export interface SameAdjustmentPeriodTransferInput {
  /**
   * 가목(`prev`) — 양도일까지 새 기준시가 미고시 → 전기 대비 상승률
   * 나목(`new`)  — 양도일부터 2월이 되는 날이 속하는 월 말일까지 새 기준시가 고시 +
   *                **거주자가 이 산식으로 확정신고를 선택**한 경우(§80①1호나목)
   * 미지정 시 `"prev"`.
   */
  formula?: "prev" | "new";
  /** 가목 — 전기의 기준시가 (§80②2호). §80③ 대체 산정값도 이 필드로 주입한다 */
  priorStandardPrice?: number;
  /** 나목 — 새로운 기준시가 */
  newStandardPrice?: number;
  /** 기준시가 조정월수 (§80②1호). 미입력 시 12 */
  adjustmentMonths?: number;
  /** 전기 기준시가 부존재 시 대체 산정 근거 (§80③1~3호) — 표시·검증 전용, 계산 무영향 */
  priorBasis?: "direct" | "nearby_land" | "first_notice_rate" | "ratio_conversion";
  /** 값의 출처 — 자동 조회 / 수동 입력. 표시·감사 전용, 계산 무영향 */
  priceSource?: "lookup" | "manual";
}

export interface CalculationStep {
  /** 단계명 (예: '양도차익 계산') */
  label: string;
  /** 안정 식별자 — 표시 계층은 라벨이 아니라 이것으로 단계를 찾는다(`transfer-step-key.ts`). 옛 저장 결과에는 없다. */
  stepKey?: import("../transfer-step-key").TransferStepKey;
  /** 산식 설명 */
  formula: string;
  /** 결과 금액 */
  amount: number;
  /** 법적 근거 조문 (P2: 결과 시각화용) */
  legalBasis?: string;
  /** 세부 항목 여부 — 들여쓰기로 표시 */
  sub?: boolean;
  /**
   * 「보유 기간분 장특」 sub-step 전용 — 소득세법 §95② **표2가 보유기간별 공제율 한 열뿐**인 양도분(2020.12.31. 이전,
   * `isLthdTable2HoldingOnlyEra`)임을 알린다. 거주 기간분은 0이지만 표2로 계산됐다는 신호(부표1 ⑯ 코드 01)이며,
   * 표시 계층(`isTable2Applied`)이 「거주분 금액 > 0」 휴리스틱 대신 읽는다. 표시 전용 — 세액 무관.
   */
  lthdTable2HoldingOnly?: boolean;
}

// TransferTaxResult interface — transfer-result.types.ts로 분리 (800줄 정책).
// 하위 호환을 위해 본체에서 재수출하므로 외부 소비자 import 경로는 변경 없음.
export type { TransferTaxResult } from "./transfer-result.types";

// PHD 재수출 (./transfer-phd.types.ts 분리)
export type { PreHousingDisclosureInput, PreHousingDisclosureResult } from "./transfer-phd.types";
import type { PreHousingDisclosureInput } from "./transfer-phd.types";

// SplitGain 재수출 (./transfer-split-gain.types.ts 분리)
export type {
  SplitPartResult,
  SplitGainResult,
  SplitLandExpropriationValuationDetail,
} from "./transfer-split-gain.types";

/**
 * 삭제된 소득세법 시행령 §154①4호(2020.2.11. 삭제 전 — 임대사업자 등록 주택 거주기간 제한 면제)
 * 경과조치 판정 사실. 대통령령 제30395호 부칙 제38조 ①(시행 전 양도) · ②(2019-12-16 이전 등록 신청).
 */
export interface Rental4hoRegistrationFacts {
  /** 소득세법 §168① 사업자등록 **신청일** */
  businessRegistrationApplicationDate?: Date;
  /** 민간임대주택에 관한 특별법 §5① 임대사업자 등록 **신청일**(분양권 상태 신청 포함 — 법규과-518) */
  rentalRegistrationApplicationDate?: Date;
  /**
   * 신청 당시 세대가 조정대상지역에 이 주택(분양권 상태였다면 그 분양권) 1채만 보유했는가 — **선언**.
   * 부칙 제38조② 「조정대상지역에 1주택을 보유한 거주자로서」의 판정 시점은 직접 선례 미확보(계획서 §9.7 L-3(a)).
   */
  regulatedOneHouseAtApplication?: boolean;
  /** 양도일 현재 등록 상태 — 말소(자동·자진·멸실)면 종전 4호 단서(임대의무기간·5%)를 따지지 않는다 */
  statusAtTransfer?: "maintained" | "auto_cancelled" | "voluntary_cancelled" | "demolition_cancelled" | "other";
  /** 「유지」일 때 — 민간임대주택법 §43 임대의무기간 중 양도인가 */
  transferredDuringMandatoryPeriod?: boolean;
  /** 「유지」일 때 — 임대보증금·임대료 연 증가율 5% 초과 증액이 있었는가 */
  rentIncreaseOver5Percent?: boolean;
  /** 5% 초과 증액 계약의 체결·갱신일(여럿이면 가장 늦은 날) — 대통령령 제29523호 부칙 제6조 */
  rentIncreaseContractDate?: Date;
  /** 2019-12-17 이후 매매·증여 등으로 등록 신청자의 임대사업자 지위를 포괄승계했고 양도일 현재 그와 별도 세대(사전-2024-법규재산-0747 · 매매는 Q-2 재결정 · 이혼 재산분할은 해당 없음 — 법규과-1427) */
  giftSuccessionSeparatedHousehold?: boolean;
}

/** §154⑤ 단서 「처분」의 유형 — 양도·증여·용도변경만 처분이다(그 밖(멸실 등)은 기록만 받는다). */
export type FinalHouseDisposalKind = "transfer" | "gift" | "conversion" | "other";

/** 양도 주택을 보유하는 동안 처분한 **다른 주택**(조합원입주권 포함 — 재산세제과-194 쟁점7) 1건. */
export interface FinalHouseDisposalFact {
  kind: FinalHouseDisposalKind;
  /** 처분일(양도는 잔금일 등 양도시기, 증여는 증여일, 용도변경은 사실상 용도변경일) */
  date: Date;
  /**
   * 처분 당시 양도 주택과 §155·§155의2·§156의2·§156의3에 따라 **일시적으로 2주택**이었던 관계인가 — 선언.
   * 단서 괄호가 그 2주택을 「2주택 이상」에서 뺀다(재산세제과-678). 다만 다른 주택을 모두 처분한 뒤
   * 새로 취득해 일시적 2주택이 된 경우는 빼지 않는다(같은 괄호 후단) — 그때는 false로 선언한다.
   */
  temporaryTwoHouseSpecial: boolean;
}

/** §154⑤ 단서 최종 1주택 재기산 판정 사실(OH-22). */
export interface FinalOneHouseRestartFacts {
  /** 양도 주택을 보유하는 동안 세대가 다른 주택(조합원입주권 포함)을 처분한 적이 있는가 */
  hadOtherHouseDisposal: boolean;
  /** `hadOtherHouseDisposal`이 true일 때의 처분 목록 */
  disposals: FinalHouseDisposalFact[];
}
