/**
 * AssetForm 관련 타입·팩토리·마이그레이션
 * calc-wizard-store.ts 800줄 정책에 따라 분리.
 *
 * 겸용주택 + 보유 중 일부 용도변경 관련 필드 디폴트·마이그레이션은
 * `calc-wizard-asset-mixed-use.ts`로 별도 분리(800줄 정책 준수, 2026-04-30).
 * NBL 관련 서브 타입(NblBusinessUsePeriod 등 4종)은
 * `calc-wizard-asset-nbl.ts`로 별도 분리(2026-05-11).
 */

import type { ResidencePeriod } from "./calc-wizard-asset-residence";
import type { CarryoverTaxationForm } from "./calc-wizard-asset-carryover";
export type { ResidencePeriod, CarryoverTaxationForm };
export { type ParcelFormItem, migrateParcel } from "./calc-wizard-parcel";
import type { ParcelFormItem } from "./calc-wizard-parcel";

// ── NBL 서브 타입 (별도 모듈, 800줄 정책) ──
export type {
  NblBusinessUsePeriod,
  ResidenceHistoryInput,
  GracePeriodInput,
  NblGracePeriodInput,
  HouseEntry,
  RentalDeclaration,
  PresaleRightEntry,
} from "./calc-wizard-asset-nbl";

// ── 감면 폼 타입 (별도 모듈, 800줄 정책) ──
export type {
  AssetReductionForm,
  ReductionType,
  PriorReductionUsageItem, SpecialHouseExclusionFormItem,
} from "./calc-wizard-asset-reduction";
import type { AssetReductionForm } from "./calc-wizard-asset-reduction";

// ── 팩토리·마이그레이션은 별도 모듈 (800줄 정책) ──
export { makeDefaultAsset, makeDefaultCompanionAsset, migrateAsset } from "./calc-wizard-asset-factory";

/**
 * 자산 1건의 폼 상태 (문자열 기반).
 * 주된 자산과 동반 자산을 구분하지 않고 동일한 구조로 관리.
 * assets[0]이 대표 자산 (isPrimaryForHouseholdFlags = true).
 */
import type { BurdenedGiftFormSlice } from "./calc-wizard-asset-bg";
export type { BurdenedGiftFormSlice } from "./calc-wizard-asset-bg";
import type { RedevelopmentFormSlice } from "./calc-wizard-asset-redev";
export type { RedevelopmentFormSlice } from "./calc-wizard-asset-redev";
import type { InheritanceAcquisitionFormSlice } from "./calc-wizard-asset-inheritance-acq";
export type { InheritanceAcquisitionFormSlice } from "./calc-wizard-asset-inheritance-acq";
import type { NblOtherFormSlice } from "./calc-wizard-asset-nbl-other";
import type { FamilyBusinessRateBasis } from "@/lib/tax-engine/family-business-applied-rate";
export type { NblOtherFormSlice } from "./calc-wizard-asset-nbl-other";
import type { GeneralBuildingFormSlice } from "./calc-wizard-asset-gb";
export type { GeneralBuildingFormSlice } from "./calc-wizard-asset-gb";
// 일부양도 취득가액 안분 계산기 (B4-2b) — UI 전용 슬라이스
import type { PartialAreaApportionFormSlice } from "./calc-wizard-asset-partial-area";
export type { PartialAreaApportionFormSlice, PartialApportionBasis } from "./calc-wizard-asset-partial-area";
import type { NblJudgmentFormSlice } from "./calc-wizard-asset-nbl-judgment";
export type { NblJudgmentFormSlice } from "./calc-wizard-asset-nbl-judgment";
import type { CommercialBuildingFormSlice } from "./calc-wizard-asset-cb";
export type { CommercialBuildingFormSlice } from "./calc-wizard-asset-cb";
// 비주택 → 주택 용도변경 (「소득세법」 §95⑤·⑥ · 시행령 §154⑤ 단서)
import type { UsageConversionFormSlice } from "./calc-wizard-asset-usage-conversion";
export type { UsageConversionFormSlice } from "./calc-wizard-asset-usage-conversion";
import type { SellingHouseOriginFormSlice } from "./calc-wizard-asset-selling-origin";
export type { SellingHouseOriginFormSlice } from "./calc-wizard-asset-selling-origin";

import type { HousingExcessFormSlice } from "./calc-wizard-asset-housing-excess";
import type { SplitAcquisitionFormSlice } from "./calc-wizard-asset-split-acq";
import type { AcqPriceConversionFormSlice } from "./calc-wizard-asset-acq-conversion";
import type { RentalHousingExceptionFormSlice } from "./calc-wizard-asset-rental-exception";
import type { PreDeemedPurchaseFormSlice } from "./calc-wizard-asset-pre-deemed-purchase";
import type { RelatedPartyPriceFormSlice } from "./calc-wizard-asset-related-party-price";
import type { BuyerPaidTaxFormSlice } from "./calc-wizard-asset-buyer-paid-tax";
import type { LandPriceFill } from "@/lib/utils/land-price-year";
/** 조회 기록(`${칸}LookupFill`)을 남기는 토지 공시지가 칸 — 형제 경로가 그 칸의 채운 연도를 읽는 곳만 */
export type LandPriceFillField =
  | "standardPricePerSqmAtAcq"
  | "cbLandPricePerSqmAtAcq"
  | "cbLandPricePerSqmAtFirst"
  | "cbLandPricePerSqmAtTransfer"
  | "inhHouseValLandPricePerSqmAtInheritance"
  | "inhHouseValLandPricePerSqmAtFirst"
  | "inhHouseValLandPricePerSqmAtTransfer"
  | "gbAcqLandPricePerSqm"
  | "gbFirstDisclosureLandPricePerSqm"
  | "gbTransferLandPricePerSqm";
/** 칸의 조회 기록 키 — 칸 하나에 평면 키 하나 */
export type LandPriceFillKey<F extends LandPriceFillField = LandPriceFillField> = `${F}LookupFill`;
/**
 * 토지 공시지가 칸이 조회로 채운 기록 — 칸(필드)별(UI 전용, 엔진 미전송 · 결정 5). 형제 경로(일괄 계산기 공시지가
 * 기준연도·`sharesAcqLandPriceYear`)가 고정 경계 대신 칸이 실제로 채운 연도를 읽는다. 기록 값과 칸 값이 다르거나
 * 없으면(직접 입력·옛 이력·stale 저장분 `undefined`) 종전 고정 경계. 읽기·쓰기: `lib/calc/building-std-batch-apply.ts`.
 * 칸마다 평면 키인 이유: 중첩 map 하나로 두면 같은 자산의 두 칸 조회가 겹칠 때 늦게 끝난 patch가 클릭 시점 렌더의
 * map을 펼쳐 먼저 끝난 칸의 기록을 지운다(자산 patch는 얕은 병합).
 */
export type LandPriceLookupFillSlice = { [F in LandPriceFillField as LandPriceFillKey<F>]?: LandPriceFill };

export interface AssetForm extends BurdenedGiftFormSlice, RedevelopmentFormSlice, InheritanceAcquisitionFormSlice, NblOtherFormSlice, GeneralBuildingFormSlice, PartialAreaApportionFormSlice, NblJudgmentFormSlice, CommercialBuildingFormSlice, UsageConversionFormSlice, SellingHouseOriginFormSlice, HousingExcessFormSlice, SplitAcquisitionFormSlice, AcqPriceConversionFormSlice, RentalHousingExceptionFormSlice, PreDeemedPurchaseFormSlice, RelatedPartyPriceFormSlice, BuyerPaidTaxFormSlice, LandPriceLookupFillSlice {
  assetId: string;
  assetLabel: string;
  /**
   * 자산 종류 — 6종 (API 전달 시 right_to_move_in/presale_right → housing 으로 변환,
   * commercial_building → "building" + commercialBuildingValuation 서브객체로 분리 전달)
   */
  assetKind: "housing" | "land" | "building" | "right_to_move_in" | "presale_right" | "commercial_building" | "general_building" | "redevelopment_apt";
  /** 입주권 승계조합원 여부 (assetKind === "right_to_move_in" 일 때만 의미) */
  isSuccessorRightToMoveIn: boolean;
  /**
   * 조합원입주권 **승계취득가액** (원) — `isSuccessorRightToMoveIn === true` 전용.
   *
   * 승계조합원은 「소득세법 시행령」 §166①의 적용 대상이 아니다 — 그 항은 「조합원이 당해 조합에
   * 기존건물과 그 부수토지를 **제공하고 취득한** 입주자로 선정된 지위를 양도하는 경우」로 요건을
   * 한정하는데, 승계자는 제공한 사실이 없다. 따라서 취득가액은 §97①1호 가목의 **실지거래가액**
   * 이고, 그 구성은 「권리가액 상당 + 프리미엄」이다(기준-2025-법규재산-0057, 2025-06-19).
   *
   * ⚠️ §166 섹션의 `redevActualAcquisitionPrice`(= 인가 **전** 종전 부동산의 취득가액)와는
   *    **다른 사실**이다. 승계자에게는 「인가 전 종전 부동산」 자체가 없다. 한 필드로 겸용하면
   *    라벨을 문자대로 따른 사용자가 종전 소유자의 취득가액을 넣어 과대과세된다(실측 97,922,000원).
   */
  successorRightAcqPrice: string;
  /**
   * 조합원입주권 승계취득 **이후 납입한 추가분담금**(원) — `isSuccessorRightToMoveIn === true` 전용.
   *
   * 기준-2025-법규재산-0057은 승계취득 케이스의 취득가액을 「권리가액 + 취득 이후 조합원
   * 분양계약에 따라 납입한 추가분담금 + (입증되는) 프리미엄」의 합으로 본다. API 변환이
   * `successorRightAcqPrice`와 합산해 엔진 `acquisitionPrice` 한 값으로 보낸다(엔진 필드 신설 없음).
   *
   * 미입력("")은 0으로 본다 — 승계 직후 양도라 추가분담금이 없을 수 있다.
   */
  successorRightAddedContribution: string;

  /**
   * ── 승계 입주권 §165① 기준시가 4칸 — 추계(환산·감정·매매사례) 전용 ──────────────
   *
   * 「소득세법 시행령」 §165①: 법 §99①2호 **가목**의 「대통령령으로 정하는 방법에 따라 평가한
   * 가액」이란 「**취득일 또는 양도일까지 납입한 금액과 취득일 또는 양도일 현재의 프리미엄에
   * 상당하는 금액을 합한 금액**」을 말한다.
   *
   * ⇒ 시점마다 **납입액 + 프리미엄** 2칸으로 받고 합산한다. 합계 1칸으로 받지 않는 이유는
   *   §165①의 구성과 1:1이라 사용자가 검산할 수 있고, 화면 미리보기로 합계를 확인시킬 수 있어서다.
   *   합산은 `transfer-successor-right.ts`의 헬퍼가 **단일 소스**로 수행한다(UI 미리보기·④ 변환 공용).
   *
   * ⚠️ 기존 `standardPriceAtAcq`·`standardPriceAtTransfer`와 **다른 칸**이다. 그 둘은 토지·건물의
   *    개별공시지가·건물기준시가(§99①1호)를 받는 칸이고, 이쪽은 §99①2호 가목의 권리 기준시가다.
   *    엔진에는 둘 다 `standardPriceAtAcquisition`/`standardPriceAtTransfer` 한 쌍으로 도달하므로
   *    ④ 변환에서 **승계일 때만** 이 4칸의 합계로 교체한다.
   *
   * 사용 범위:
   *   · 환산       → 4칸 전부 (§176의2②2호 분자·분모)
   *   · 감정·매매사례 → 취득 2칸만 (§163⑥ 개산공제 base)
   *   · 실거래가    → 미사용
   */
  successorRightStdPaidAtAcq: string;
  successorRightStdPremiumAtAcq: string;
  successorRightStdPaidAtTransfer: string;
  successorRightStdPremiumAtTransfer: string;
  /**
   * 「소득세법」 §104③ 미등기양도자산 — **컴패니언(2번째 이후) 자산 전용**.
   *
   * 주 자산은 폼-전역 `TransferFormData.isUnregistered`(Step4 ⑤ 특수 상황)를 쓴다. 일괄양도는
   * 자산마다 등기 여부가 다를 수 있어(한 물건은 등기·다른 물건은 미등기) 자산-수준 필드가 필요하다.
   *
   * ⚠️ 일반건물은 이 필드를 쓰지 않는다 — 토지·건물이 별개 등기부라 `gbLandUnregistered`·
   *    `gbBuildingUnregistered` 2축이다. 컴패니언 `general_building`은 2026-09-03에 열렸고
   *    (⑩ enum), ⑤도 그 2축을 받는다(F-7). 옛 기록에 남은 이 값은 ⑧·⑩이 막는다.
   */
  isUnregistered: boolean;
  /** 세대 Step(Step3/4)의 1세대1주택 비과세·다주택 중과 판정 기준 대표 자산 여부 */
  isPrimaryForHouseholdFlags: boolean;
  /** 양도시점 기준시가 (안분 키, 문자열) */
  standardPriceAtTransfer: string;
  /** 양도시 기준시가 레이블 (API 조회 결과 표시용) */
  standardPriceAtTransferLabel: string;
  /**
   * ① 동일조정기간 내 취득·양도 시 「양도당시 기준시가」 환산 (소령 §164⑧ · 소칙 §80①~⑤).
   *
   * 취득·양도 기준시가가 같아지는 구간(보유기간 중 새 기준시가 미고시)에서만 의미가 있다.
   * 환산 모드에서 두 값이 같으면 환산취득가액 = 양도가액이 되어 양도차익이 0이 되므로,
   * 이 입력이 없으면 과세 자체가 성립하지 않는다.
   *
   * ⚠️ 3중 패턴 — 여기 기본값(`sapFormula: "prev"`)은 ④ API 변환·⑧ validation과 **같아야** 한다.
   */
  /** 가목("prev", 기본) | 나목("new" — 양도일+2월 내 새 고시 + 확정신고 선택) */
  sapFormula: "prev" | "new";
  /** 가목 — 전기의 기준시가 (§80②2호) */
  sapPriorStdPrice: string;
  /** 나목 — 새로운 기준시가 */
  sapNewStdPrice: string;
  /** 기준시가 조정월수 (§80②1호). 빈 값이면 12 */
  sapAdjustMonths: string;
  /** 전기 기준시가 부존재 시 대체 산정 근거 (§80③1~3호) */
  sapPriorBasis: "direct" | "nearby_land" | "first_notice_rate" | "ratio_conversion";
  /**
   * §80③ 대체 산정 피연산자 — **UI 전용**이다(엔진에 보내지 않는다).
   *
   * 산정 결과는 `calcPriorStdPriceSubstitute`(엔진 leaf)로 계산해 `sapPriorStdPrice`에
   * 적어 넣는다. 즉 엔진이 받는 값은 여전히 「전기의 기준시가」 하나뿐이고, 피연산자는
   * 그 값을 어떻게 얻었는지를 폼에 남겨 재편집 가능하게 하는 역할만 한다.
   */
  /** §80③2호 — 국세청장이 최초로 고시한 기준시가 */
  sapFirstNoticeStdPrice: string;
  /** §80③2호 — 취득연도·신축연도·구조·내용연수를 고려해 고시한 기준율 (%) */
  sapNoticeBaseRate: string;
  /** §80③3호 — 전기의 (가목 + 나목) 합계액 */
  sapPriorLandBuildingSum: string;
  /** §80③3호 — 취득당시의 (가목 + 나목) 합계액 */
  sapAcqLandBuildingSum: string;
  /** 값 출처 — 자동 조회 / 수동 입력. 표시 전용 */
  sapPriceSource: "lookup" | "manual";
  /** 환산 사용 여부 토글 — OFF면 ④가 `sameAdjustmentPeriod`를 아예 보내지 않는다 */
  sapEnabled: boolean;
  /**
   * 직접 귀속 필요경비 (deprecated — backward-compat 유지).
   * 신규 입력은 `capitalExpenditure` + `transferExpense` 분리 사용.
   */
  directExpenses: string;
  /** 자본적 지출액 (소득세법 §97①2호) — §97② 단서 swap 비교에 사용 */
  capitalExpenditure: string;
  /** 양도비 (소득세법 §97①3호) — §97② 단서 swap 비교에 사용 */
  transferExpense: string;
  /** 감가상각비 계상액 (소득세법 §97③) — 사업소득금액 계산 시 필요경비에 산입한 금액. 취득가액에서 공제 */
  depreciationAmount: string;

  // ── 자산별 감면 (복수 선택 허용, 조특법 §127⑦) ──
  /** 이 자산에 적용할 감면 목록. 복수 체크 가능, 엔진이 §127⑦ 규칙 적용. */
  reductions: AssetReductionForm[];

  /** 상속 취득가액 산정 모드: auto=보충적평가, manual=직접입력 */
  /** 상속개시일 (YYYY-MM-DD) */
  inheritanceDate: string;
  /** 자산 종류 (토지/단독주택/공동주택 — 보충적평가용) */
  inheritanceAssetKind: "land" | "house_individual" | "house_apart";
  /**
   * 취득 당시 **토지** 면적 (㎡) — 축 A. 취득 기준시가 산정, Pre1990 환산, NBL landArea.
   *
   * ⚠️ **전 자산유형에서 토지 면적이다** — `assetKind === "building"`("건물(토지 제외)")도
   *    포함한다(2026-07-30 U-12 실측). 그 라벨은 「소득세법」 제99조 제1항 제1호 **나목**의
   *    *기준시가 공시 범위*를 뜻하고, 부수토지는 **가목**으로 별도 평가된다:
   *      `toPropertyType(building_non_residential)` → "land"(`StandardPriceInput.tsx:69~70`)
   *      → 조회 대상이 개별공시지가이고 이 필드가 그 곱셈 인자다.
   *    PR #912가 이를 "건물 연면적"으로 오라벨링했고 후속 마이그레이션이 값을
   *    `buildingFloorArea`로 옮기며 축 A를 비웠다 — **철회됨**. 건물 연면적은 별도 필드다.
   */
  acquisitionArea: string;
  /** 양도 당시 **토지** 면적 (㎡) — 축 A. 양도 기준시가 산정. */
  transferArea: string;
  /**
   * 건물 연면적 (㎡) — 축 B. 각 층 바닥면적의 합.
   *
   * 소비처: 「건물 기준시가 계산서」의 곱셈 인자(`standardPrice = floor(㎡당 × 연면적)`,
   * `building-standard-price-helpers.ts:111`). `BuildingStdPriceModalButton`의
   * `prefill.floorArea`로 주입되어 **취득·최초공시·양도 3시점에 같은 값**이 쓰인다.
   *
   * 시점 쌍이 아닌 **단일 필드**다(GB `gbBuildingArea` 선례). 연면적의 취득↔양도 차이는
   * 증축 전용 필드(`extensionFloorArea`)가 담당한다.
   */
  buildingFloorArea: string;
  /**
   * 면적 입력 시나리오 (UI 전용, API 전송 시 제외)
   * - "same"      : 취득면적 = 양도면적 (일반, 기본값)
   * - "partial"   : 일부 양도 — 취득 토지 중 일부만 양도
   * - "reduction" : 환지처분 (감환지) — 교부면적 < 권리면적 (소득령 §162①9호 단서)
   * - "increase"  : 환지처분 (증환지) — 교부면적 > 권리면적 (증가분은 별도 취득 분리)
   * UI에서 의제취득면적을 acquisitionArea에, 환지처분 공고일 익일을 acquisitionDate에 사전 반영.
   */
  areaScenario: "same" | "partial" | "reduction" | "increase";
  /** 환지처분 공고일 (areaScenario=reduction/increase 시, YYYY-MM-DD) */
  replottingConfirmDate: string;
  /** 환지 권리면적 (㎡, areaScenario=reduction 시) */
  entitlementArea: string;
  /** 환지 교부면적 (㎡, areaScenario=reduction 시) */
  allocatedArea: string;
  /** 환지 이전 종전면적 (㎡, areaScenario=reduction 시, 의제취득면적 산식에 사용) */
  priorLandArea: string;
  /**
   * 증환지 증가분 자산 여부 (handleAddIncrease로 자동 추가된 자산).
   * true 시 당초분(assets[0])에서 양도시 기준시가(㎡당·총액)를 live fallback으로 파생 —
   * 증가분 추가 순서와 무관하게 자동 반영(당초분을 나중에 조회/입력해도 적용). UI·API·validate 3중.
   */
  isReplotIncrement: boolean;
  /** 상속개시일 직전 공시가격: 토지=원/㎡, 주택=원 총액 */
  publishedValueAtInheritance: string;
  /** 상속·증여 취득의 취득세ㆍ등록면허세 기타 부대비용(원, 100% 기준) — 소득세법 시행령 §89①3호. 노출·전송 술어 `inheritanceIncidentalCostShown` */
  inheritanceIncidentalCost: string;
  /**
   * 「가목(§163⑨ 평가액)을 확인할 수 없음」 명시 선언 — pre-deemed(기준일 < 1985.1.1.) 전용.
   *
   * 「소득세법」 §97①1호 **단서**는 나목(환산 등 추계)을 「가목의 실지거래가액을 확인할 수 없는
   * 경우에 **한정**」한다. ①(상증법 평가액)도 ②(§164④~⑦)도 없으면 그 예외에 해당한다고
   * **선언**해야 나목으로 갈 수 있다 — 비워둔 것이 곧 선언은 아니다.
   *
   * ⚠️ **엔진에 보내지 않는다**(validate 계층 게이트). 선언 결과는 payload에 이미 드러난다 —
   *    ① 미입력이면 `reportedValue` 키가 실리지 않아 `clauseA=0` → `converted`로 간다.
   */
  preDeemedClauseAUnconfirmed: boolean;
  /** 직접 입력 취득가액 (매매 actual / 상속 manual / 증여 신고가액) */
  fixedAcquisitionPrice: string;

  // ── 자산별 소재지 (Step1 자산 편집 Sheet에서 입력) ──
  /** 주소 (Vworld 도로명) */
  addressRoad: string;
  /** 주소 (Vworld 지번) */
  addressJibun: string;
  /** 상세주소 */
  addressDetail: string;
  /** 선택한 동(예: "201동") — 공동주택 기준시가 조회 세대 식별 (UI 전용, 엔진 미전송) */
  addressDong: string;
  /** 선택한 호(예: "3204") — 공동주택 기준시가 조회 세대 식별 (UI 전용, 엔진 미전송) */
  addressHo: string;
  /**
   * 소재지 검색 결과에 **공동주택 세대 목록이 있었는가** (UI 전용, 엔진 미전송).
   *
   * 집합건물을 가르는 축이 따로 없어서 필요하다 — `assetKind`의 `"housing"`은 아파트와
   * 단독주택을 함께 담는다(계획서 §4-2). `AddressSearch`가 주소 선택 시 이미 세대 목록을
   * 조회하므로, 그 결과를 남겨 ⑧이 「고를 수 있었는데 안 골랐는가」를 판정한다.
   *
   * ⚠️ stale sessionStorage에서는 `undefined`로 온다 — **접근부에서 `?? false`로 방어**할 것
   * (memory `feedback_new_asset_field_stale_sessionstorage_guard`).
   */
  hasAddressUnits: boolean;
  /** 건물명 */
  buildingName: string;
  /** 경도 */
  longitude: string;
  /** 위도 */
  latitude: string;

  // ⛔ `isRegulatedAreaAtAcq`·`isRegulatedAreaAtTransfer`를 되살리지 말 것 (2026-09-05 · Q23).
  //    쓰기 지점이 저장소 전체에 0건이라 **항상 null**이었고 읽는 로직도 0건이었다.
  //    정본은 폼-전역 `wasRegulatedAtAcquisition`(§154① 거주요건) + 자산-수준 `regionCode`
  //    (엔진 `isRegulatedByBjdCode()` 정밀 판정)다. 자산별 캐시가 필요해지면 **읽는 쪽부터** 만들 것.
  /**
   * 법정동코드 10자리 (AddressSearch PNU 앞 10자리).
   * 제공 시 엔진이 isRegulatedByBjdCode()로 정밀 판정.
   * 미제공 시 isRegulatedArea boolean fallback.
   */
  regionCode?: string;
  /**
   * 소재 법정동이 「동 안 일부 지구만 조정대상지역」인 동일 때 — 지정 지구 안인가(사용자 선언). 주소를 바꾸면 지운다.
   * 엔진 `isRegulatedByBjdCode`의 `inDistrict`. 미선언 = 지정(모름=불리) + 확인 필요.
   */
  regionInDesignatedDistrict?: boolean;
  /**
   * 전체 PNU 19자리 (AddressSearch 결과). UI 전용 — 건물 기준시가 모달 prefill 시
   * 건축물대장 조회(BuildingRegisterLookupField) 활성화용. 엔진/검증 입력 아님.
   * 미제공(레거시·PNU 없는 주소) 시 모달에서 재조회 필요(종전 동작).
   */
  addressPnu?: string;

  // ── 취득시기 상이 필지 분리 (assetKind === "land" 전용) ──
  /** 토지 내 취득시기 상이 필지 분리 계산 여부 (소득세법 시행령 §162①9호 단서) */
  parcelMode: boolean;
  /** 취득시기 상이 필지 목록 */
  parcels: ParcelFormItem[];

  isOneHousehold: boolean;
  /** 거주 정보 — 1세대1주택 표2 장특공제용 (자세한 타입은 calc-wizard-asset-residence.ts) */
  residenceInputMode: "interval" | "direct";
  residencePeriods: ResidencePeriod[];
  residencePeriodMonthsAsset: string;
  /** 「거주한 적 없음」 — 2028.1.1. 이후 양도 주택은 거주 0개월이면 이 확인이 필요하다(`lthd-residence-declaration.ts`). */
  noResidenceDeclared: boolean;
  /** actual 모드 시 이 자산의 계약서상 양도가액 */
  actualSalePrice: string;
  /**
   * 공유 지분율 분자 (기본 100). 같은 물건을 다회 분할 취득(지분 단계취득)한 자산에서
   * 본 자산이 보유한 지분의 분자. 미설정 시 100 (단독 소유).
   * UI 입력은 100% 기준값(양도가·취득가·필요경비 등 모든 금액). API 변환 시 × ratio 자동 적용.
   * 예제 사례 27 (아파트 2회 지분취득) 패턴.
   */
  ownershipNumerator: string;
  /**
   * 공유 지분율 분모 (기본 100). 100/100 = 단독 소유.
   */
  ownershipDenominator: string;
  /**
   * 「나머지 지분은 타인 소유」 선언 — **표시·검증 전용. API로 보내지 않는다.**
   *
   * 지분율 < 100%인 **단건** 자산은 폼 데이터만으로 두 사용자가 구별되지 않는다:
   *  - 축 A(공유 소유): 물건의 60%만 내 것 → 이 1건으로 계산하는 것이 **정확**
   *  - 축 B 오입력: 100% 내 것인데 60%+40% 2회 취득 → 나머지 40%가 **통째로 누락**
   *
   * 그래서 종전에는 둘 다 막았다(`transfer-tax-validate-asset.ts` Gate-A). 그런데 ① 기본정보에는
   * 「공유 지분율」 입력칸과 「100% 기준으로 입력하세요」 안내가 **그대로 렌더**되어(`AssetSectionBasic`),
   * 값을 넣으면 통과 경로가 없는 dead-end였다(memory `feedback_ui_gate_removes_sole_input_path`).
   *
   * ⇒ 사용자가 **스스로 축 A임을 선언**하면 통과시킨다. 판정은 사용자, 계산은 엔진.
   *   자동판정은 금지다 — 폼 데이터로 판별 불가라 추정하면 조용히 틀린다.
   *
   * 계산에는 영향이 없다. 세액은 `ownershipNumerator/Denominator`가 결정하고 그 배선
   * (④⑫⑬⑭ + 엔진)은 이미 완비돼 있다. 이 필드는 게이트 통과 신호일 뿐이다.
   *
   * 계획서: `docs/02-design/features/transfer-fractional-single-asset-declaration.plan.md`
   */
  ownershipRemainderThirdParty: "" | "yes";
  /** 취득 원인 — purchase=매매, inheritance=상속, gift=증여, carryover_gift=이월과세(증여), newConstruction=신축(자가건축)
   * @deprecated `"burdened_gift"`는 D-1(2026-05-12) 이후 deprecation. 양도 시점의 거래 형태이지 취득 사건이 아님.
   * 신규 데이터는 `transferType: "burdened_gift"` 사용. 레거시 데이터는 normalize에서 자동 변환.
   */
  acquisitionCause: "purchase" | "inheritance" | "gift" | "carryover_gift" | "newConstruction" | "burdened_gift";
  /**
   * 상속 자산 · §98의3·§98의5·§98의7 감면 선택 시 — 상속 당시 분양권이었고 상속인(본인)이 잔금을 내고 취득했는가(US-07).
   * 「예」만 감면 적용(기획재정부 조세법령운용과-1103), 「아니오」 불성립, 「모름」 불성립 + 확인 필요. 선택 필드 — 옛 기록에는 없다(빈 값 = 미답).
   * ⑤ `UnifiedReductionGroupSection`·⑧ `transfer-tax-validate-reductions`·④ `transfer-tax-api`가 `asksInheritedPresaleQuestion` 하나로 게이트한다.
   */
  inheritedPresaleCompletedByHeir?: "" | "yes" | "no" | "unknown";
  /**
   * 다주택 중과 가산율 완화 대상 주택인가(「소득세법」 §104⑧ · 2027~2028년 양도). 빈 값 = 모름 — 원칙 가산율로 계산하고 완화 시 세액을 병기한다.
   * 물건이 아니라 이 카드(지분)의 답이다: 지분마다 취득일이 다르면 보유기간도 다르다. 노출 · 전송은 `surcharge-relief-scope.ts`가 정한다.
   */
  surchargeReliefHouse?: "" | "yes" | "no" | "unknown";
  /**
   * 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서 · 2027.1.1. 이후 양도) 요건 답. 비우면 모름 — 연 250만원으로 계산하고 사유를 고지한다.
   * 노출 · 전송은 `long-residence-scope.ts`가 정한다(지분 분할 취득이면 첫 카드의 답이 물건 전체의 답이다).
   */
  longResidenceFacts?: import("@/lib/tax-engine/long-residence-basic-deduction").LongResidenceFacts;

  /**
   * 양도 형태 (양도자 관점) — Phase 2(2026-05-12) 신규.
   * "regular": 일반 양도 (매매·교환 등)
   * "burdened_gift": 부담부증여 (소령 §159) — 채무 인수분을 유상 양도로 의제
   * "": 미선택 (UI 기본값 "regular"로 자동 보정)
   *
   * 부담부증여는 "취득" 사건이 아니라 "양도" 사건이므로 acquisitionCause와 별도 차원의 필드.
   * 부담부증여 ON 시 acquisitionCause는 증여자 당초 취득 정보(매매·상속·증여·신축)를 받음.
   */
  transferType: "" | "regular" | "burdened_gift";

  // ── 공익수용·협의매수 (양도원인) — #1 NBL 의제·#2 §77 감면·#3 환산 min[] 공용 사실 ──
  /**
   * 양도원인 — 공익수용·협의매수 여부. 기본 "general".
   * (종전 주석의 "assetKind==='land' 전용"은 **사실이 아니다** — `TransferModeBlock`의
   *  `SUPPORTED_ASSET_KINDS` 5종(housing·land·building·general_building·commercial_building)에 노출된다.)
   */
  transferCause: "general" | "public_expropriation";
  /**
   * 사업인정고시일 (YYYY-MM-DD) — NBL(§168의14③3호)·§77 고시일 단일 소스.
   * NBL publicNoticeDate·§77 businessApprovalDate에 fallback(`섹션필드 || 이 값`)으로 공급.
   */
  expropriationNoticeDate: string;
  /**
   * 보상가액 (원/㎡) — 양도당시 기준시가 차감 특례(**소득세법 시행령 §164⑨ 1호**)의 후보②.
   * 현행 노출 조건: 환산 + 토지 + 양도 ≥ 2009.02.04 (게이트가 법령 범위보다 좁음 — 계획 P3).
   * ※ 다필지는 필지별 값을 쓴다(`ParcelFormItem.compensationPerSqm`) — 필지마다 공시지가가 달라
   *   min[] 선택이 독립이기 때문. 이 자산-수준 필드는 단건 경로 전용.
   */
  compensationPerSqm: string;
  /** 보상액 산정의 기초가 되는 기준시가 (원/㎡) — 위 min[]의 후보③ */
  compensationBasisStdPrice: string;
  /**
   * §164⑨2호 공매·경락 대상 여부 (계획 P4). transferCause(1호 수용)와 **배타(N3)**.
   * ON 시 auctionPrice로 min(양도당시 기준시가 총액, 공매·경락가액). land·building UI 노출.
   */
  isAuctionTransfer: boolean;
  /** 그 공매 또는 경락가액 (총액, 원) — §164⑨2호 min의 후보 */
  auctionPrice: string;
  /**
   * 주택 수용 보상액 총액 (원) — §164⑨1호 주택 총액 트랙(P5). 개별주택가격은 총액이라
   * 원/㎡ 후보(compensationPerSqm)가 아닌 총액을 쓴다. housing 자산 전용.
   */
  housingCompensationTotal: string;
  /** 주택 수용 보상액 산정 기초 기준시가 총액 (원) — §164⑨1호 주택 총액 min 후보 */
  housingCompensationBasisTotal: string;
  /**
   * 토지분 보상액 총액 (원) — §164⑨1호 건물 split 토지분 트랙(P6/D6). 토지·건물 취득일 분리
   * 양도 시, **토지분** 환산 분모만 min(양도시 토지 기준시가 총액, 보상액, 보상기초)로 낮춘다.
   * 건물(나목) split 전용. 주택 split은 총액 미분해라 미지원(Q6 — validate 차단).
   */
  splitLandCompensationTotal: string;
  /** 토지분 보상액 산정 기초 기준시가 총액 (원) — §164⑨1호 건물 split min 후보 */
  splitLandCompensationBasisTotal: string;

  // ── 신축(자가건축) 취득일 4-시점 (영 §162①4호) ──
  /**
   * 사용승인일 (YYYY-MM-DD) — 영 §162①4호 취득일 기준.
   * 신축주택의 취득일은 사용승인일·사용검사필증 교부일·임시사용승인일·사실상 사용일 중 가장 이른 날.
   * acquisitionCause === "newConstruction" 시 필수 (또는 4시점 중 최소 1개).
   */
  occupancyApprovalDate: string;
  /**
   * 사용검사필증 교부일 (YYYY-MM-DD) — 도시계획법·건축법 용어 차이로 별도 입력.
   * 영 §162①4호: 실무상 사용승인일과 동일하거나 별도 시점일 수 있음. 입력 시 4시점 비교에 포함.
   */
  approvalCertificateDate: string;
  /**
   * 임시사용승인일 (YYYY-MM-DD) — 사용승인일보다 이른 경우에만 입력.
   * 영 §162①4호: 임시사용승인일이 사용승인일보다 이르면 임시사용승인일을 취득일로 봄.
   */
  temporaryApprovalDate: string;
  /**
   * 사실상 사용일 (YYYY-MM-DD) — 사용승인 전 실제 입주·사용한 경우.
   * 영 §162①4호: 사실상 사용일이 가장 이른 날이면 이 날을 취득일로 봄.
   */
  actualUseDate: string;

  // ── 부수토지 한도 산정 (영 §167의5 — 세율 축, 3단계) ──
  /**
   * @deprecated isUrbanArea 단일 boolean은 영 §167의5 3단계(3/5/10배) 표현 못함.
   * 신규 입력은 appurtenantLandZone 사용. 하위호환 위해 유지.
   */
  isUrbanArea: boolean | undefined;
  /**
   * 부수토지 인정 한도 zone (영 §167의5):
   * - "metropolitan_residential": 수도권 도시지역 + 주거·상업·공업 → 3배
   * - "non_metropolitan_or_green": 수도권 녹지 또는 수도권 외 도시지역 → 5배
   * - "non_urban": 도시지역 외 → 10배
   * undefined: 미선택 (자동 분기 시 가장 보수적 3배 적용)
   */
  appurtenantLandZone:
    | "metropolitan_residential"
    | "non_metropolitan_or_green"
    | "non_urban"
    | undefined;

  // ── 보유 중 수평 증축(정착면적 증가) — 늘어난 부수토지는 증축일부터 보유요건(영 §154①) ──
  /** 보유 중 증축(일반 주택: 정착면적 증가 · 겸용: 주택 부분 증축 — 첫 자산). 판정은 `lib/calc/house-footprint-extension.ts`. */
  hasFootprintExtension: boolean;
  /** 증축 부분 취득일(YYYY-MM-DD) — 사용승인서 교부일, 그 전 사실상 사용·임시사용승인이면 그중 빠른 날(영 §162①4호) */
  footprintExtensionDate: string;
  /** 증축 전 건물 정착면적(㎡) — 일반 주택은 현재 정착면적(`buildingFootprintArea`)보다 작아야 하고, 겸용은 같아도 된다(층만 올린 증축) */
  preExtensionFootprintArea: string;
  /** 겸용주택 — 증축 전 주택 연면적(㎡). 현재 주택 연면적(`residentialFloorArea`)보다 작다(계획서 §11) */
  preExtensionResidentialFloorArea: string;

  // ── companion 토지 세율 수동 오버라이드 ──
  /**
   * 부수토지 세율 수동 오버라이드.
   * undefined: 자동 분기 (엔진이 조건 판단)
   * "shortTermHousing70": 70% 강제 (주택 단기 세율)
   * "shortTerm60":        60% 강제 (1~2년 단기 세율)
   * "progressive":        누진세율 강제 (기본세율)
   */
  manualHoldingPeriodOverride: "shortTermHousing70" | "shortTerm60" | "progressive" | undefined;

  // ── 토지 자산 성격 (사례 28 — landNature 명시 입력 정책) ──
  /**
   * 토지 자산의 성격 (assetKind === "land" 전용).
   * - "appurtenant": 부수토지 — 주택·건물에 딸린 토지 (§89①3가 비과세 대상)
   * - "standalone":  독립 나대지 — 주택·건물과 무관한 순수 토지
   * undefined: 미선택 (일괄양도 land+housing 조합 시 validate에서 차단)
   *
   * 이 필드는 엔진이 appurtenantLandRateMode(폼-수준) 대신 자산-수준에서 일체과세 판단을 위해 사용.
   * 단독 토지 양도 시에는 엔진에 전달되지만 "standalone"이면 일체과세 분기를 타지 않음.
   */
  landNature: "appurtenant" | "standalone" | undefined;
  /** 이월과세(증여) 서브객체 — acquisitionCause === "carryover_gift" 시만 사용 (§97조의2) */
  carryover?: CarryoverTaxationForm;
  /** 본인 취득일 (YYYY-MM-DD) */
  acquisitionDate: string;
  /**
   * 매매계약일 — 분양계약일/일반매매계약일 (계약금 납부 기준일).
   * Round 9 (2026-05-06): 신축·미분양·임대 감면 13개 조문(§99·§99의3·§98 시리즈·§97의2·§97의5·§99의2)의
   * 시한 판정 1차 기준. 미입력 시 acquisitionDate fallback (조문 단서: "매매계약 + 계약금 납부 = 취득").
   * 주택 자산만 의미 있음. 토지·건물은 미사용.
   */
  assetContractDate?: string;
  /** 피상속인 취득일 (상속 시 단기보유 통산용, YYYY-MM-DD) */
  decedentAcquisitionDate: string;
  /** §154⑧3호 — 상속개시 당시 상속인·피상속인 동일세대 여부 (상속주택 자체 양도 보유기간 통산) */
  decedentSameHouseholdBeforeInheritance: boolean;
  /** §154⑧3호 — 상속개시 전 동일세대 거주·보유 개시일 (YYYY-MM-DD, 비과세 보유기간 기산) */
  decedentCohabitationHoldingStartDate: string;
  /** §154⑧3호 — 상속개시 전 동일세대 통산 거주 개월 (비과세 거주요건·표2 대상 판정용, 공제율은 실거주 별도) */
  decedentCohabitationResidenceMonths: string;
  /**
   * 증여받은 주택(`acquisitionCause === "gift"`)의 증여자와의 관계 — **판정 메뉴 전용 입력** (결정 #38).
   * 배우자는 혼인 유지, 그 밖의 친족은 같은 주소·생계 계속 여부를 묻는 문구와, 계산기로 넘길 때 이월과세(배우자·직계존비속)
   * 여부를 정하는 데 쓴다. 증여자 취득일은 기존 `donorAcquisitionDate`를 그대로 쓴다.
   */
  giftDonorRelation: "" | "spouse" | "lineal" | "other";
  /**
   * 증여일부터 양도일까지 증여자와 **계속 같은 세대**였는가 (결정 #38 — 이월과세 폼의 `donorSameHousehold`와 같은 사실).
   * `""` = 미답(⑧이 막는다). `"rejoined"` = 배우자 증여 뒤 이혼했다가 같은 사람과 재결합 — 「아니오」로 계산하고 확인 필요를 고지한다
   * (결정 #34 조건 · #38-6, 배우자 관계에서만 고를 수 있다). 증여자 사망은 질문을 띄우지 않으므로 아래 `giftDonorDeceased`가 정한다.
   */
  giftSameHousehold: "" | "yes" | "no" | "rejoined";
  /**
   * 증여를 받은 **당시** 증여자와 같은 세대였는가 — 위기 취득 특례(2009.3.16.~2012.12.31. 취득)의 취득 경위 배제(소득세 집행기준 104-0-10) 전용 3택.
   * `giftSameHousehold`는 「증여일부터 양도일까지 계속」이라 「증여 당시 같은 세대였다가 이후 분리」를 별도세대와 가르지 못해 따로 받는다.
   * `""` = 미답(④는 싣지 않는다 → 종전 판정 유지) · `giftSameHousehold === "yes"`면 증여 당시도 같은 세대라 묻지 않는다(④가 `same`으로 싣는다).
   * 증여받은 주택에서만 의미가 있고, 취득일이 위기 취득 창 안일 때만 ⑤ 위젯이 묻는다(UI 몫).
   */
  giftDonorHouseholdAtGift: "" | "same" | "separate" | "unknown";
  /** 세대가 이 주택 보유를 시작한 날 — `giftSameHousehold === "yes"`일 때 필수(증여자 취득일 ≤ 이 날 < 증여일). */
  giftHouseholdHoldingStartDate: string;
  /**
   * 증여 전 증여자와 같은 세대로 이 주택에 **거주한 기간(개월)** (결정 #38-7 — 상속 `decedentCohabitationResidenceMonths`와 같은 모양). `giftSameHousehold === "yes"`일
   * 때만 묻는다. `""` = 미답(통산 없이 판정하고, 거주했다면 결론이 달라질 때만 확인 필요를 고지) · `"0"` = 거주한 적 없음.
   * §154① 비과세 거주요건과 표2 대상 판정(거주 2년)에 통산한다 — 표2 공제율의 보유·거주기간에는 통산하지 않는다(결정 #38-9).
   */
  giftPriorHouseholdResidenceMonths: string;
  /**
   * 증여자가 양도 전에 사망했는가 (결정 #34 조건 · #38-6) — 이월과세 폼의 `donorDeceased`와 같은 사실·같은 문언(배우자=사망으로 혼인관계 소멸,
   * 직계존비속=양도 당시 사망). 참이면 「계속 같은 세대」 질문을 띄우지 않고 통산 없이 계산하며 엔진이 확인 필요를 고지한다.
   */
  giftDonorDeceased: boolean;
  /**
   * §155② 단서 **예외** — 동거봉양 합가 + 합가 이전부터 피상속인이 보유하던 주택인가.
   * `decedentSameHouseholdBeforeInheritance === true`일 때만 의미가 있다.
   *
   * 🔑 **동일세대 사실은 위 `decedentSameHouseholdBeforeInheritance`를 그대로 쓴다** — §154⑧3호와
   *    §155② 단서는 **같은 질문**이다(법제처 실독 2026-09-22 · MST 286211):
   *    §154⑧3호 「상속인과 피상속인이 상속개시 당시 **동일세대**인 경우」 ·
   *    §155② 단서 「상속인과 피상속인이 상속개시 당시 **1세대**인 경우」.
   *    주체·시점이 같고 「동일세대」·「1세대」는 법 §88 6호의 같은 개념이다.
   *    효과만 반대다(§154⑧3호 = 통산 유리 / §155② 단서 = 특례 배제 불리) — **사실은 하나**다.
   *
   * 이 필드가 없으면 동일세대 상속인은 §155② 단서 예외를 **주장할 길이 없어** 중과가 유지된다
   * (실측 −212,575,000 차이). 명부 행에는 종전부터 있던 칸이라 양도 주택만 비대칭이었다.
   */
  parentalCareMergeInheritedHouse?: boolean;
  /**
   * §155②1~4호 **순위 부적격** — 피상속인이 2주택 이상이었고 이 주택이 선순위가 아닌가.
   * true면 「상속받은 주택」으로 보지 않으므로 §167의3①7호 중과 배제가 서지 않는다.
   *
   * ⚠️ 이 칸이 없으면 기본값이 「순위 적격」이라 **선순위가 아닌 주택도 배제**된다(과소 과세).
   *    명부 행과 같은 기본값·같은 이름이다.
   */
  isRankingDisqualifiedInheritedHouse?: boolean;
  /**
   * 상속인이 아닌 사람이 유증·사인증여로 받았는가 — 취득원인 = 상속일 때만 의미. 취득일·취득가액은 상속 그대로다
   * (취득시기 = 상속개시일 — 사전-2015-법령해석재산-0095). 비사업용 토지의 상속 특례(소득령 §168의14③1호·1의2호·
   * 3호 나목·4호 나목 · §168의9③7호 · §168의10②1호)를 적용하지 않는다(서면5팀-927 · 부동산거래관리과-0994 ·
   * 기준-2019-법령해석재산-0324 · 사전-2024-법규재산-0820). 계획서 `docs/00-pm/nbl-bequest-non-heir.plan.md`.
   */
  nonHeirBequest?: boolean;
  /** 증여자 취득일 (YYYY-MM-DD) */
  donorAcquisitionDate: string;
  /** 매매 환산취득가 사용 여부 */
  useEstimatedAcquisition: boolean;
  /** 매매 감정가액 사용 여부 (소득세법 §97 + 시행령 §163⑥). useEstimatedAcquisition과 상호 배타.
   *  true 시 fixedAcquisitionPrice를 감정가액으로 해석, 개산공제 자동 적용. */
  isAppraisalAcquisition: boolean;
  /** 매매사례가액(추계) 취득 모드 — 소득세법 시행령 §176의2③1호.
   *  useEstimatedAcquisition·isAppraisalAcquisition 모두 false 일 때 매매사례가액 모드 선택 가능.
   *  3중 배타: isSalesCaseAcquisition=true 이면 다른 두 모드는 false 강제. */
  isSalesCaseAcquisition: boolean;
  /** 매매사례가액 (원) — isSalesCaseAcquisition=true 시 엔진으로 전달.
   *  RTMS 자동조회 onSelect 콜백으로만 자동채움. 수동 수정 시 similarSalesSource 제거. */
  similarSalesValue: string;
  /** RTMS 자동조회 출처 배지 — "rtms_auto" | undefined. 수동 수정 시 제거. */
  similarSalesSource: "rtms_auto" | undefined;
  /** 취득 주소의 시군구코드 (5자리) — RtmsSimilarSalesModal sigunguCode prop.
   *  주소 AddressSearch onChange → resolveSigunguCode()로 파생. NBL 전용 nblLandSigunguCode와 별개. */
  acquisitionSigunguCode: string;
  /** 본인이 신축·증축한 건물 여부 (§114조의2 가산세). acquisitionCause === "purchase" + 매매·housing/building 전용 */
  isSelfBuilt: boolean;
  /** 신축·증축 구분 */
  buildingType: "new" | "extension" | "";
  /** 신축·증축 완공일 (YYYY-MM-DD) */
  constructionDate: string;
  /** 증축 시 증축 부분 바닥면적 (㎡) — buildingType === "extension" 필수 */
  extensionFloorArea: string;
  /**
   * 증축부분 취득(증축완공)당시 기준시가 총액 (원).
   * buildingType === "extension" + K-5 환산 시 §114조의2① 증축부분 한정 base 산출용.
   * ★ extensionStdPriceAtTransfer(증축부분 양도기준시가)는 §176의2②2호 산식에서 상쇄되므로 입력 불필요.
   */
  extensionStdPriceAtAcquisition: string;
  /**
   * 증축부분에 한정한 감정가액 (원) — 통상(비-부담부) 경로 §114조의2① 감정가액 가산세의 base.
   * buildingType === "extension" + 감정가액 + 5년·85㎡ 게이트가 열릴 때만 입력·필수. 부담부증여는 `bgPresumedExtensionAppraisal`.
   */
  extensionAppraisalValue: string;
  /**
   * 일체 주택 본인 신축 × 감정가액 — 감정평가서에 **구분 표시된 건물 감정가액** (원). 소득세법 §114조의2① 「해당 건물의 감정가액」.
   * `selfBuiltHousingScope(...).directAppraisal` 이 참일 때만 칸이 열리고 ④가 싣고 ⑧이 요구한다(3중 패턴). 계획서 `self-built-housing-building-base-114-2.plan.md` Q-3.
   */
  selfBuiltBuildingAppraisal: string;
  /**
   * 일체 주택 본인 신축 × 감정가액 — 감정평가서에 건물 가액이 **구분 표시되어 있지 않다**(true) → 취득 당시 토지·건물 기준시가 비율로 나눈다
   * (영 §166⑥ · 부가가치세법 시행령 §64①1호). 기본 false = 건물 감정가액 직접 입력.
   */
  selfBuiltAppraisalNoSplit: boolean;

  // ── 토지/건물 취득일 분리 → SplitAcquisitionFormSlice (calc-wizard-asset-split-acq.ts) ──

  // ── 개별주택가격 미공시 취득 환산 (§164⑦) → AcqPriceConversionFormSlice (calc-wizard-asset-acq-conversion.ts) ──

  /** 매매 estimated 시 취득시점 기준시가 (원, 환산 분자) */
  standardPriceAtAcq: string;
  /** 취득시 기준시가 레이블 (API 조회 결과 표시용) */
  standardPriceAtAcqLabel: string;
  /** 의제취득일(1985.1.1.) 시점 기준시가 직접 입력 override 사용 여부 (PreDeemedInputs 전용) */
  useStandardPriceAtAcqOverride: boolean;
  /** 양도시 기준시가 직접 입력 override 사용 여부 (PreDeemedInputs 전용) */
  useStandardPriceAtTransferOverride: boolean;

  /**
   * 건물분 취득시 기준시가 (원) — 소득세법 §99①1호 나목(국세청장 산정·고시). 주택·건물 공용.
   * · 별개 취득(토지·건물 취득일 상이): 기준일은 **건물 취득일**의 직전 고시분(소득령 §164③) — 파트 독립 입력.
   * · 주택 비-별개 + 소유자 분리(S3-1): 개별주택가격(`standardPriceAtAcq`, 부수토지 포함 결합 공시)을
   *   토지 기준시가 : 이 값의 비율로 비례 안분하는 분모다. 미입력은 ⑧이 차단한다(뺄셈 fallback 금지).
   *   (일반건물 비-별개의 한시 후퇴만 미입력을 허용한다.)
   */
  buildingStandardPriceAtAcq: string;

  /** 취득 시점 ㎡당 공시지가 (원/㎡, 토지·비주거건물 전용) */
  standardPricePerSqmAtAcq: string;
  /** 양도 시점 ㎡당 공시지가 (원/㎡, 토지·비주거건물 전용) */
  standardPricePerSqmAtTransfer: string;

  // ── 상속 주택 환산·1990.8.30. 이전 토지 환산 → AcqPriceConversionFormSlice (calc-wizard-asset-acq-conversion.ts) ──


  // ── 비사업용 토지 정밀 판정 → NblJudgmentFormSlice (calc-wizard-asset-nbl-judgment.ts)
  // ── 상속 부동산 취득가액 의제 — InheritanceAcquisitionFormSlice (calc-wizard-asset-inheritance-acq.ts) ──

  // ── 장기임대주택 보유자 거주주택 비과세 특례 (소령 §155⑳) → RentalHousingExceptionFormSlice (calc-wizard-asset-rental-exception.ts) ──


  // ── 일반건물(general_building) + 겸용주택 필드 → GeneralBuildingFormSlice로 분리 ──
  // (calc-wizard-asset-gb.ts — 800줄 정책 준수, Phase 2 2026-06-22)

  // ── 부담부증여 (소령 §159 + 증여세 통합 §53·§56·§57·§69 + §47② 사전증여 합산) ──
  // bg* 필드 일체는 BurdenedGiftFormSlice로 분리 (calc-wizard-asset-bg.ts).

  // ── 재개발/재건축 (시행령 §166) — RedevelopmentFormSlice로 분리 (calc-wizard-asset-redev.ts) ──

  // ── 가업상속공제 §97의2④ 의제 취득가액 (소령 §163의2③) ──
  /** 가업상속공제 의제 취득가액 입력. undefined = 미사용 (일반 §97 산식). */
  familyBusinessInheritance?: {
    /** 피상속인 원취득가액 (원) */
    decedentAcquisitionPrice: number;
    /** 상속개시일 현재 자산가액 (원) — §60·§63 보충적 평가 */
    inheritanceMarketValue: number;
    /** 가업상속공제적용률 0~1 (소령 §163의2③) */
    fbDeductionAppliedRate: number;
    /** 상속개시일 (YYYY-MM-DD) */
    inheritanceDate: string;
    /** 피상속인 자본적지출 — §97의2④1호 base에 가산(적용률이 곱해진다) */
    decedentCapitalExpenditure?: number;
    /**
     * 적용률 법정량(공제금액 ÷ 가업상속 재산가액 — 소령 §163의2③). 있으면 「금액으로 입력」 모드이고
     * `fbDeductionAppliedRate`는 그 비율의 표시값이다. undefined = 「% 직접 입력」 모드(구 입력 포함).
     */
    fbRateBasis?: Extract<FamilyBusinessRateBasis, { kind: "deduction_ratio" }>;
  };
  /**
   * 지분 모드 × 가업상속공제 — «금액은 물건 전체(100%) 기준»을 확인했는가 (표시·검증 전용 · API로 보내지 않는다).
   * 엔진이 세 금액에 지분율을 곱하므로, 지분분으로 넣은 값(예전 입력 포함)이 한 번 더 곱해지는 것을 막는 확인이다.
   * FB 객체 밖에 둔다 — ④가 FB 객체를 통째로 싣기 때문(`ownershipRemainderThirdParty`와 같은 선례 · transfer-fb-share UQ-2).
   */
  fbShareBasisConfirmed: boolean;
}

/** 하위 호환 별칭 — 기존 코드에서 CompanionAssetForm을 참조하는 곳에 사용 */
export type CompanionAssetForm = AssetForm;
