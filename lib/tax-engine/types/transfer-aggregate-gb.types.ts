/**
 * 양도소득세 다건 합산 결과 — **일반건물 echo 타입** (`transfer-aggregate.types.ts`에서 분리 · 800줄 정책).
 *
 * 소비자는 종전 경로(`./transfer-aggregate.types`)의 re-export로 계속 import한다.
 */

/**
 * **부담부증여 × 배우자등 이월과세** 판정 명세 (F27 — 일반건물 §159 분기 전용).
 *
 * 단건 경로의 `carryoverTaxationDetail`과 **다른 축**이다: 저쪽은 자산 1건의 A/B이고,
 * 이쪽은 카드 여러 장이 이루는 **신고 전체**의 A/B다(§97의2②3호가 「양도소득 **결정세액**」을
 * 비교하므로 카드 단위로는 판정할 수 없다).
 */
export interface GbBgCarryoverDetail {
  isEligible: boolean;
  applicablePeriodYears: 5 | 10;
  /** 채택 시나리오 — A: §97의2① 적용 · B: 미적용(②3호로 되돌아간 경우 포함) */
  adoptedScenario: "A" | "B";
  /** 신고단위 결정세액 — ②3호 비교의 두 항 */
  determinedTaxA: number;
  determinedTaxB: number;
  /** §95④ 단서 보유기간 기산일 */
  donorAcquisitionDate: Date;
  /** §97의2①3호 증여세 상당액 (§159 안분 단계가 한도까지 처리) */
  giftTaxAmount: number;
  /**
   * 시나리오별 카드 요약 (표시 전용 · PR-4) — 미채택 쪽 카드는 응답에 남지 않으므로 여기서만 보인다.
   * 이 필드가 생기기 전에 저장된 결과에는 없다.
   */
  scenarioA?: GbBgCarryoverScenarioSummary;
  scenarioB?: GbBgCarryoverScenarioSummary;
  /**
   * 증여받은 파트 (표시 전용 · `gb-bg-part-carryover-calc.plan.md` §4.6) — 엔진이 당초 증여자 값을 쓴 파트(`carryoverDonorBasis.parts`, 미지정 = 둘 다).
   * [A] 열의 꼬리표를 파트별로 단다. 이 필드가 생기기 전에 저장된 결과에는 없다(= 둘 다).
   */
  carryoverParts?: { land: boolean; building: boolean };
  /** §97의2①2호 — A 필요경비에 더한 당초 증여자 자본적지출(채무 비율 안분 전 · 표시 전용). 0이면 싣지 않는다. */
  donorCapexAddedToExpense?: number;
  /** [표시 전용] 위 금액이 개산공제 때문에 필요경비에 닿지 않았다 — true일 때만 싣는다. */
  donorCapexUnapplied?: boolean;
}

/**
 * 함께 부담부증여 묶음의 일반건물 자산 하나(비교 단위 하나)의 이월과세 명세 (PR-1 · `gb-bg-carryover-share-bundled.plan.md` §4.6).
 *
 * `determinedTaxA`·`determinedTaxB`는 **그 단위에만** ①을 적용 / 미적용했을 때의 **신고 전체** 결정세액이다(단건 엔진 단위의
 * `filingUnitComparison`과 같은 뜻). 다른 자산의 채택이 함께 정해지므로 최종 결정세액이 두 값 어느 쪽과도 다를 수 있다.
 * `scenarioA`·`scenarioB`는 최종 배정에서 이 단위만 반대 시나리오로 돌린 실행으로 만든다.
 */
export interface GbBgCarryoverUnitDetail extends GbBgCarryoverDetail {
  /** 자산 이름 — 카드 라벨 머리(`tagGbCards`)와 같은 값. */
  assetLabel: string;
}

/** §97②2호 단서 발동 비교 — 환산측(가목) < 직접측(나목)이면 나목 채택. */
/** 일반건물 부담부증여 × 이월과세(F27) 한 시나리오의 카드 요약 — 결과 화면 [A]/[B] 비교 카드용 */
export interface GbBgCarryoverScenarioSummary {
  /** 카드별 취득가액·양도차익 (토지 카드 1~3장 + 건물 카드) */
  /** `propertyId`는 카드가 토지·건물 중 어느 파트인지 가르는 데 쓴다(표시 전용 · 옛 결과에는 없다). */
  parts: { propertyId?: string; propertyLabel: string; acquisitionPrice: number; transferGain: number }[];
  /** 보유기간 기산일 (YYYY-MM-DD) — 토지 카드·건물 카드 */
  landHoldingStartDate: string;
  buildingHoldingStartDate: string;
}

export interface GbSwapComparison { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" }

/**
 * 함께 양도 일반건물 자산 하나의 결과 상세 — 단건 상세 + 그 자산의 §97②2호 단서 발동 비교.
 * 단건은 같은 값을 `AggregateTransferResult.swapComparison`에 싣는다(물건이 하나라 집계 단위와 같다).
 */
export type GbBundledAssetDetail = import("../general-building-valuation").GeneralBuildingOutput & {
  swapComparison?: GbSwapComparison;
  /**
   * 연간 합산(다건) 전용 — 이 일반건물의 부담부증여 §159·증여세 명세(표시 전용 · 단건 결과의 `transferBurdenedGiftBreakdown`과 같은 값).
   * 카드에 실린 자산 명세(`gbAssetBurdenedGift`)를 다건 펼침(`multi-gb-expansion.ts`)이 옮긴다. 함께 양도는 싣지 않는다 — 묶음 명세는
   * 증여계약 전체 1건(`AggregateTransferResult.burdenedGift`)이다(계획서 `multi-carryover-bg-gb-shares.plan.md` 트랙 BG · V-BG1·V-BG2).
   */
  burdenedGiftBreakdown?: import("./transfer-burdened-gift.types").TransferBurdenedGiftBreakdown;
  /**
   * 연간 합산(다건) 지분 분할(트랙 GS) — 이 일반건물의 지분별 결과 카드 블록 재료. `GbValuationDetail.shareBlockEcho`와 같은 값
   * (`assembleShareDetail`이 싣고 `multi-gb-expansion.ts`가 자산별 상세로 옮긴다). 지분 분할이 아니면 없다.
   */
  shareBlockEcho?: Record<string, GbShareBlockEcho>;
};

/**
 * 지분 분할(축 B) 지분 하나의 결과 카드 블록 재료 — §100③ 판정 · §163⑨ 상속 표지 · 의제취득일 전 ①②③ · §99-164-10 환산주택가격.
 * 지분마다 취득원인·평가액이 달라 물건 상세 한 벌에 실을 수 없다(`gb-fractional-result-blocks.plan.md` D-1).
 * 환산주택가격은 최초공시 3필드가 물건-수준이어도 **분자(취득당시 기준시가)가 지분-수준**이라 지분마다 값이 갈린다.
 */
export type GbShareBlockEcho = Pick<
  import("../general-building-valuation").GeneralBuildingOutput,
  | "saleSplitJudgment"
  | "acquisitionByInheritance"
  | "buildingAcquisitionByInheritance"
  | "preDeemedAcquisition"
  | "preDeemedPurchase"
  | "convertedHousing"
> & {
  /** 지분 이름 — 카드 라벨 머리(`tagGbCards`)와 같은 값(「자산 1」). */
  label: string;
  ownershipRatio: number;
};

/**
 * 지분 분할(축 B) 지분 하나의 상세명세서 산식 재료 — 그 지분 양도가액(§166⑥ 안분 분자) · 환산 경로 개산공제 base·율.
 * 물건 상세 한 벌은 첫 지분 것이라 둘째 지분부터 산식이 자기 값을 못 만들었다(`gb-carryover-estimated-share-lump-deduction.plan.md` §7 D-1).
 */
export interface GbShareFormulaEcho {
  shareTransferPrice: number;
  estimatedDeduction?: import("../general-building-valuation").GeneralBuildingOutput["estimatedDeduction"];
}

/** 일반건물 결과 상세 슬롯 — 지분 분할이면 지분별 블록 재료가 붙는다(키 = 지분 인덱스 = 카드 id 접미사). */
export type GbValuationDetail = import("../general-building-valuation").GeneralBuildingOutput & {
  shareBlockEcho?: Record<string, GbShareBlockEcho>;
  shareFormulaEcho?: Record<string, GbShareFormulaEcho>;
};
