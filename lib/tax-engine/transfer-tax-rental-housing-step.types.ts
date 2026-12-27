/**
 * STEP 2.5(§155⑳ 거주주택 비과세 특례) 입력 — `transfer-tax-rental-housing-step.ts`에서 타입만 분리(800줄 정책).
 */
import type { TransferTaxInput, CalculationStep, TransferTaxResult } from "./types/transfer.types";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { RentalHousingExceptionResult } from "./transfer-tax/rental-housing-exception/types";
import type { RentalArticle89Clause2Gate } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { AppurtenantCardPhrp } from "./appurtenant-card-phrp";

export interface RentalHousingStepArgs {
  /** carryover 등 보정 완료된 유효 입력 */
  effectiveInput: TransferTaxInput;
  /** 원본 입력 (가산세 입력 filingPenaltyDetails/delayedPaymentDetails 참조용) */
  input: TransferTaxInput;
  /** 양도차익 (STEP 2 결과) */
  transferGain: number;
  /** 환산취득가 사용 여부 */
  usedEstimated: boolean;
  /** [echo] §97③ 엔진이 취득가액에서 실제로 공제한 감가상각비 — 표시 전용(세액 불변). */
  depreciationAmount?: number;
  /** [echo] 엔진이 실제 적용한 필요경비(자본적지출+양도비 / 환산이면 개산공제) — 표시 전용(세액 불변). */
  appliedExpenses: number;
  /** 환산취득가 (분리 표기용) */
  estimatedBase: number;
  /** 개산공제 (분리 표기용) */
  estimatedDeduction: number;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  /**
   * 토지·건물 분리 계산 결과 (STEP 2). 주택 부수토지 **배율 초과분**을 비사업용 토지로
   * 분리(§104의3①5호)하려면 토지분 양도차익이 필요하다 — 없으면 분리하지 않는다.
   */
  splitDetail?: SplitGainResult;
  /** 계산 단계 배열 (push 부수효과) */
  steps: CalculationStep[];
  /**
   * §163⑨ 상속·증여 취득가액 의제 판정 결과 (STEP 0.45) — A19(2026-09-02).
   * 이 step은 조기반환이라 `finalizeTransferTax:604-605`를 타지 않는다. 넘겨받지 않으면
   * `inheritedAcquisitionDetail`·`inheritedHouseValuationDetail` 두 필드가 함께 사라져
   * `ReductionDetailCards`가 통째로 렌더되지 않는다. 세액 불변(표시 전용).
   */
  inheritedAcquisitionStep?: {
    result?: TransferTaxResult["inheritedAcquisitionDetail"];
    houseValuationResult?: TransferTaxResult["inheritedHouseValuationDetail"];
  };
  /** §99의4·§98의9 「취득 전 보유 주택」 판정 기준일 — STEP 0.9와 같은 값(세대 구성 판정의 조특법 제외용) */
  generalHouseAcquisitionDate?: Date;
  /** 판정 엔진이 다른 특례로 비과세·부분 비과세를 냈는가 — 그러면 세대 구성 「확인 필요」를 싣지 않는다(결론을 가르지 않는다 · composition-revoke Q-3) */
  otherExemptionStands?: boolean;
  /** 그 다른 특례의 비과세 사유 — ⑳ 불성립 B를 영 §154⑩으로 안분할 때 고지·전액 비과세 사유에 쓴다 */
  otherExemptReason?: string;
  /** N-01 — ⑳ 경로의 §89② 판정(`resolveRentalArticle89Clause2Gate`). `excluded`면 특례를 적용하지 않고 일반 경로로 넘긴다. */
  article89Clause2Gate?: RentalArticle89Clause2Gate;
  /**
   * [echo] STEP 0.9 보유 감면주택 주택수 제외(§89①3호 의제) 판정 — `SpecialHouseExclusionDetailCard`가 읽는다.
   * 이 step은 조기반환이라 넘겨받지 않으면 단건·다건 결과 화면에서 카드가 사라진다(`inheritedAcquisitionStep`과
   * 같은 이유). 세액 불변(표시 전용).
   */
  specialHouseExclusionDetail?: TransferTaxResult["specialHouseExclusionDetail"];
  /** [echo] STEP 0.9 §99의4·§98의9 주택수 제외 판정 — `New994DetailCard`·`Unsold989DetailCard`가 읽는다(위와 같은 이유 · 세액 불변). */
  new994Detail?: TransferTaxResult["new994Detail"];
  unsold989Detail?: TransferTaxResult["unsold989Detail"];
  houseCountExclusionDetails?: TransferTaxResult["houseCountExclusionDetails"];
  /**
   * 호별·거주 요건 불성립으로 이 step이 `null`(일반 경로 계속)을 돌려줄 때 그 판정(`applied: false`)을 담는 출구.
   * `null`은 「적용 안 함」만 알려서, 불성립 사유가 접힌 계산 과정(`steps`)에만 남고 결과 카드가 없었다(V-7) —
   * 호출부가 이 값을 최종 결과의 `rentalHousingExceptionDetail`로 싣는다. 세액 불변(표시 전용).
   */
  unmetOut?: { detail?: RentalHousingExceptionResult };
  /**
   * 함께 양도 부수토지 카드가 짝 주택의 ⑳ B(§161 안분)를 따를 때(`appurtenant-card-phrp.ts` · 사용자 결정 2026-12-23 A) — 짝 주택이 이미 지난
   * 세대 구성·§89② 게이트를 다시 보지 않고 요건 판정은 짝 주택의 것을 쓴다. 장특 파트는 카드 자신의 보유·거주다.
   */
  appurtenantCardPhrp?: AppurtenantCardPhrp;
}
