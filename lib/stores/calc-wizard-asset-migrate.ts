/**
 * AssetForm sessionStorage 마이그레이션 — calc-wizard-asset-factory.ts에서 분리 (800줄 정책, 2026-06-19).
 *
 * 구형 AssetForm(landAreaM2, pre1990AreaSqm 등) → 현재 타입으로 정규화.
 * factory의 makeDefaultAsset과 짝(신규 필드 추가 시 양쪽 동기화). RENTAL_HOUSING_EXCEPTION_DEFAULTS는 factory에서 import.
 */

import { round2 } from "@/lib/tax-engine/area-utils";
import { migrateMixedUseFields } from "./calc-wizard-asset-mixed-use";
import { migratePreDeemedPurchaseFields } from "./calc-wizard-asset-pre-deemed-purchase";
import { migrateRelatedPartyPriceFields } from "./calc-wizard-asset-related-party-price";
import { migrateBuyerPaidTaxFields } from "./calc-wizard-asset-buyer-paid-tax";
import { normalizeRentalAndSplitFields } from "./calc-wizard-asset-migrate-rental-split";
import { migrateResidenceFields } from "./calc-wizard-asset-residence";
import { migrateRentalHousingException } from "./calc-wizard-asset-migrate-rhe";
import { migrateCarryoverFields } from "./calc-wizard-asset-carryover";
import { migrateSplitPartCarryoverFields } from "./calc-wizard-asset-carryover";
import {
  applyPhase3Normalize,
  migrateGeneralBuildingFields,
} from "./calc-wizard-asset-migrate-phase3";
import { migratePartialAreaApportionFields } from "./calc-wizard-asset-partial-area";
import { makeDefaultAsset } from "./calc-wizard-asset-factory";
import type { AssetForm } from "./calc-wizard-asset";
import { clearOutOfScopeRedevPatch } from "@/lib/calc/redev-field-scope";
import { gbUnifiedSec1639ClearPatch, giftEstimationClearPatch } from "@/lib/calc/transfer-tax-split-acq-mode";
import { gbSeparateOnRestorePatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbUnifiedCarryoverClearPatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { giftEstimatedModeBlocked } from "@/lib/calc/transfer-tax-validate-gift-163-9";
import { giftEstimationGenericScope } from "@/lib/calc/transfer-tax-validate-gift-163-9";
import { effectiveBuildingCauseMix } from "@/lib/calc/transfer-land-part-cause";
import { isFullFractionalBundle } from "@/lib/calc/transfer-tax-api-asset-basics";
import { sec164LandLatchClearPatch } from "@/lib/calc/transfer-163-9-base-date";
import { deriveLandCauseHost } from "./calc-wizard-asset-migrate-land-cause";
import { legacyCommercialFirstDisclosureDate } from "@/lib/calc/commercial-first-disclosure";
import { migrateNblB1Fields } from "./calc-wizard-asset-migrate-nbl";

/**
 * 금액 문자열(CurrencyInput 저장 규약 — 콤마 포함)이 양수인가.
 *
 * `parseAmount`는 `components/calc/inputs/CurrencyInput`에 있어 store가 컴포넌트를 import하는
 * 방향이 된다 — raw 객체 판정에만 쓰는 좁은 용도라 여기서 최소 구현한다.
 */

/**
 * 구형 AssetForm (landAreaM2, pre1990AreaSqm 있음) → 현재 타입으로 마이그레이션.
 * sessionStorage 또는 이력 데이터 rehydrate 시 호출.
 */
/**
 * 복원 자산 id 시퀀스 — `Date.now()`만으로는 같은 밀리초에 만들어진 자산이 충돌한다.
 * 복원은 hydration 시 1회라 렌더마다 값이 바뀌지 않는다.
 */
let restoredAssetSeq = 0;

export function migrateAsset(raw: unknown): AssetForm {
  const a = raw as Record<string, unknown>;
  /**
   * `assetId`는 표시용이 아니라 **자산 식별자**다 — 이것이 비면 조용히 깨지는 곳이 여럿이다:
   *   · `transfer-tax-validate-asset.ts`의 중복 판정은 `other.assetId !== a.assetId`인데
   *     둘 다 undefined면 `undefined !== undefined`가 false라 **서로 같은 자산으로 취급**된다.
   *   · `transfer-per-asset-summary.ts`·`bundled-sale-apportionment.ts`는 i>0 자산의
   *     propertyId로 `assetId`를 그대로 쓴다 — 비면 일괄 안분 매칭이 어긋난다.
   *   · 사이드바 요약이 `key={row.assetId}`라 React가 「unique key」 경고를 낸다.
   * factory는 채우지만 migrate는 채우지 않아, 이력·세션 복원 자산에서만 비어 있었다.
   */
  if (typeof a.assetId !== "string" || a.assetId === "") {
    a.assetId = `asset-restored-${Date.now()}-${++restoredAssetSeq}`;
  }
  // 세대 목록 유무 플래그 — 레거시 자산엔 없다. 없으면 「집합건물 아님」(안전측: 동·호 미요구).
  if (typeof a.hasAddressUnits !== "boolean") {
    a.hasAddressUnits = Boolean(String(a.addressDong ?? "").trim() || String(a.addressHo ?? "").trim());
  }
  if (a.landAreaM2 && !a.acquisitionArea) {
    a.acquisitionArea = a.landAreaM2;
    a.transferArea = a.landAreaM2;
  }
  delete a.landAreaM2;
  delete a.pre1990AreaSqm;
  if (!a.areaScenario) {
    a.areaScenario =
      a.acquisitionArea && a.transferArea && a.acquisitionArea !== a.transferArea
        ? "partial"
        : "same";
  }
  // §104③ 미등기양도자산(컴패니언 자산-수준) — stale 세션 가드. 없으면 undefined가 payload에
  // 실려 Zod optional을 통과하고 엔진이 등기 자산으로 처리한다(종전 동작 = 안전측).
  if (a.isUnregistered === undefined) a.isUnregistered = false;
  // 축 B 파트별 독립(§99①1호 나목) — stale sessionStorage 자산에 필드가 없으면 빈 문자열로 정규화
  if (a.buildingStandardPriceAtAcq === undefined) a.buildingStandardPriceAtAcq = "";
  // 토지 파트 취득 원인(건물 신축 + 토지 상속·증여, 2026-07-30) — 구 세션 복원 방어
  if (a.landAcquisitionCause === undefined) a.landAcquisitionCause = "";
  deriveLandCauseHost(a); // D1-2 — 토글을 켠 호스트(구 세션: 신축만 존재)
  // §104②1·2호 토지 파트 통산(2026-07-31) — 구 세션 복원 방어
  if (a.landDecedentAcquisitionDate === undefined) a.landDecedentAcquisitionDate = "";
  if (a.landDonorAcquisitionDate === undefined) a.landDonorAcquisitionDate = "";
  // 4289 — 건물 증여 전 동일세대 거주(D2 증여). 옛 세션·이력에는 칸이 없다 → OFF·미입력(= 종전 계산)
  if (a.landPartDonorSameHousehold === undefined) a.landPartDonorSameHousehold = false;
  if (a.landPartPriorHouseholdResidenceMonths === undefined) a.landPartPriorHouseholdResidenceMonths = "";
  if (!a.standardPricePerSqmAtAcq) a.standardPricePerSqmAtAcq = "";
  if (!a.standardPricePerSqmAtTransfer) a.standardPricePerSqmAtTransfer = "";
  // Round 9 (2026-05-06): 자산-수준 매매계약일 (감면 시한 판정)
  if (a.assetContractDate === undefined) a.assetContractDate = "";
  // §154⑧3호 상속주택 자체 양도 통산 (구 세션 복원 방어)
  if (a.decedentSameHouseholdBeforeInheritance === undefined)
    a.decedentSameHouseholdBeforeInheritance = false;
  if (a.decedentCohabitationHoldingStartDate === undefined)
    a.decedentCohabitationHoldingStartDate = "";
  if (a.decedentCohabitationResidenceMonths === undefined)
    a.decedentCohabitationResidenceMonths = "";
  // 증여받은 주택의 증여자와 같은 세대 사실(결정 #38) — 구 세션 복원 방어. 미답("")이라 ⑧이 판정 메뉴에서 답을 요구한다.
  if (a.giftDonorRelation === undefined) a.giftDonorRelation = "";
  if (a.giftSameHousehold === undefined) a.giftSameHousehold = "";
  // 위기 취득 특례 취득 경위 배제(집행기준 104-0-10) — 구 세션·옛 이력에는 칸이 없다. 미답("")은 ④가 싣지 않아 종전 판정을 유지한다.
  if (a.giftDonorHouseholdAtGift === undefined) a.giftDonorHouseholdAtGift = "";
  if (a.giftHouseholdHoldingStartDate === undefined) a.giftHouseholdHoldingStartDate = "";
  // 증여 전 동일세대 거주 개월(결정 #38-7) — 옛 이력에는 칸이 없다. 「0」이 아니라 미답("")이다: 통산 없이 판정하고 거주했다면 결론이 달라질 때만 확인 필요를 고지한다.
  if (a.giftPriorHouseholdResidenceMonths === undefined) a.giftPriorHouseholdResidenceMonths = "";
  if (a.giftDonorDeceased === undefined) a.giftDonorDeceased = false;
  // 공익수용·협의매수 (2026-07-02): 양도원인·사업인정고시일 (구 세션 복원 방어)
  if (a.transferCause === undefined) a.transferCause = "general";
  // ③ §164⑧ 환산 — 구 sessionStorage에는 이 키들이 없다. 미보정 시 `sapFormula`가 undefined인
  //    채로 RadioCardGroup에 내려가 선택이 비어 보이고, ④가 `formula: undefined`를 보낸다.
  if (a.sapEnabled === undefined) a.sapEnabled = false;
  if (a.sapFormula === undefined) a.sapFormula = "prev";
  if (a.sapPriorStdPrice === undefined) a.sapPriorStdPrice = "";
  if (a.sapNewStdPrice === undefined) a.sapNewStdPrice = "";
  if (a.sapAdjustMonths === undefined) a.sapAdjustMonths = "";
  if (a.sapPriorBasis === undefined) a.sapPriorBasis = "direct";
  if (a.sapFirstNoticeStdPrice === undefined) a.sapFirstNoticeStdPrice = "";
  if (a.sapNoticeBaseRate === undefined) a.sapNoticeBaseRate = "";
  if (a.sapPriorLandBuildingSum === undefined) a.sapPriorLandBuildingSum = "";
  if (a.sapAcqLandBuildingSum === undefined) a.sapAcqLandBuildingSum = "";
  /**
   * ③ 종전 저장분 정규화 — §80③ 대체 산정이 **피연산자 입력**으로 바뀌기 전에는
   * 사용자가 근거만 고르고 값을 **직접 타이핑**했다. 그 자산을 그대로 열면 ⑤가 칸을
   * 파생값 전용(읽기 전용)으로 잠그고 ⑧이 「피연산자를 입력하세요」로 차단해
   * **이미 입력한 값을 쓸 수 없는 상태**가 된다.
   * ⇒ 피연산자가 비어 있는데 값이 있으면 근거를 `direct`로 되돌린다(값 보존).
   */
  if (
    (a.sapPriorBasis === "first_notice_rate" || a.sapPriorBasis === "ratio_conversion") &&
    !a.sapFirstNoticeStdPrice && !a.sapNoticeBaseRate &&
    !a.sapPriorLandBuildingSum && !a.sapAcqLandBuildingSum &&
    !!a.sapPriorStdPrice
  ) {
    a.sapPriorBasis = "direct";
  }
  if (a.sapPriceSource === undefined) a.sapPriceSource = "manual";
  if (a.expropriationNoticeDate === undefined) a.expropriationNoticeDate = "";
  // §164⑨ 1호 특례 보상필드 — 자산-수준(단건 경로)
  if (a.compensationPerSqm === undefined) a.compensationPerSqm = "";
  if (a.compensationBasisStdPrice === undefined) a.compensationBasisStdPrice = "";
  // 비주택 → 주택 용도변경 §95⑤·⑥ (2026-08-05) — 구 세션 복원 방어.
  // undefined로 도달하면 ToggleCard가 uncontrolled로 뒤집히고 DateInput이 크래시한다.
  if (a.hasNonHousingConversion === undefined) a.hasNonHousingConversion = false;
  if (a.residentialUseStartDate === undefined) a.residentialUseStartDate = "";
  // §164⑨ 2호 공매·경락 특례 (P4)
  if (a.isAuctionTransfer === undefined) a.isAuctionTransfer = false;
  if (a.auctionPrice === undefined) a.auctionPrice = "";
  // §164⑨ 1호 주택 총액 트랙 (P5)
  if (a.housingCompensationTotal === undefined) a.housingCompensationTotal = "";
  if (a.housingCompensationBasisTotal === undefined) a.housingCompensationBasisTotal = "";
  // §164⑨ 1호 건물 split 토지분 트랙 (P6/D6)
  if (a.splitLandCompensationTotal === undefined) a.splitLandCompensationTotal = "";
  if (a.splitLandCompensationBasisTotal === undefined) a.splitLandCompensationBasisTotal = "";
  // §164⑨ 1호 특례 보상필드 — **필지별**(다필지 경로, 2026-07-16 신설).
  // 구 세션의 parcels[]에는 이 2필드가 없어 undefined → React controlled→uncontrolled 경고.
  // (세액은 parseAmount(undefined)=0이라 무영향)
  if (Array.isArray(a.parcels)) {
    for (const p of a.parcels as Record<string, unknown>[]) {
      if (p && p.compensationPerSqm === undefined) p.compensationPerSqm = "";
      if (p && p.compensationBasisStdPrice === undefined) p.compensationBasisStdPrice = "";
      if (p && p.inheritedSec164Value === undefined) p.inheritedSec164Value = "";
      if (p && p.inheritedIncidentalCost === undefined) p.inheritedIncidentalCost = "";
    }
  }
  if (a.isReplotIncrement === undefined) a.isReplotIncrement = false;
  // 갭 3b: NBL 유예기간 구 7-union(type·startDate) → 사유코드. 길이 단정 불가 → other_justifiable(12호 event_window) 일원화(손실 0).
  if (Array.isArray(a.nblGracePeriods)) {
    a.nblGracePeriods = (a.nblGracePeriods as Record<string, unknown>[]).map((g) =>
      g && g.reasonCode === undefined && (g.type !== undefined || g.startDate !== undefined)
        ? { reasonCode: "other_justifiable", anchorDate: (g.startDate as string) ?? "", endDate: (g.endDate as string) ?? "", description: (g.description as string) ?? "" }
        : g,
    );
  }
  if (a.nblBusinessIsRealEstateDealer === undefined) a.nblBusinessIsRealEstateDealer = false;
  // NBL 잔여 갭(2026-06-19): ② 농지개발사업지구 · ④ 기타토지 건물유무 · ③ 별장 농어촌주택 3요건 — 구 세션 복원 방어
  if (a.nblFarmlandIsFarmDevZone === undefined) a.nblFarmlandIsFarmDevZone = false;
  if (a.nblOtherHasBuilding === undefined) a.nblOtherHasBuilding = false;
  if (a.nblOtherBuildingFloorArea === undefined) a.nblOtherBuildingFloorArea = "";
  if (a.nblOtherMixedUseMode === undefined) a.nblOtherMixedUseMode = "";
  if (a.nblOtherMixedUseSpecificFloorArea === undefined) a.nblOtherMixedUseSpecificFloorArea = "";
  if (a.nblOtherMixedUseTotalFloorArea === undefined) a.nblOtherMixedUseTotalFloorArea = "";
  if (a.nblOtherMixedUseSpecificFootprint === undefined) a.nblOtherMixedUseSpecificFootprint = "";
  if (a.nblOtherMixedUseTotalFootprint === undefined) a.nblOtherMixedUseTotalFootprint = "";
  if (a.nblOtherUseParcels === undefined) a.nblOtherUseParcels = false;
  if (a.nblOtherParcels === undefined) a.nblOtherParcels = [];
  // 공장용 건축물 부속토지 (§102①1호 별표6 / §101①1호) — 이력 복원 시 신규 필드 채움.
  // 토글 기본 false라 기존 이력의 판정 결과는 바뀌지 않는다.
  if (a.nblFactoryEnabled === undefined) a.nblFactoryEnabled = false;
  if (a.nblFactoryLocationCategory === undefined) a.nblFactoryLocationCategory = "";
  if (a.nblFactoryTotalLandArea === undefined) a.nblFactoryTotalLandArea = "";
  if (a.nblFactorySegments === undefined) a.nblFactorySegments = [];
  if (a.nblFactoryIsRestrictedZone === undefined) a.nblFactoryIsRestrictedZone = false;
  if (a.nblFactoryAdditionalRecognizedArea === undefined) a.nblFactoryAdditionalRecognizedArea = "";
  if (a.nblFactoryFootprintArea === undefined) a.nblFactoryFootprintArea = "";
  if (a.nblFactoryIsUnregistered === undefined) a.nblFactoryIsUnregistered = false;
  // §168의11②·③ 수입금액비율 클러스터 — 이력 복원 시 신규 필드 채움 (COV-6).
  // 종전에는 이 18필드만 가드가 없어 옛 이력을 되살리면 controlled→uncontrolled로 뒤집히고
  // 재계산 시 수입금액비율 입력이 조용히 빈 값으로 재전송됐다.
  if (a.nblRevenueBusinessType === undefined) a.nblRevenueBusinessType = "";
  // NBL2611-V7-S — 구 이력에는 3호 조성 완료일·도소매업 품목이 없다. 빈 값으로 둔다(추정 금지): 3호를 골랐던 이력은 ⑧이 조성 완료일을, 도소매업을 골랐던 이력은 ⑧이 품목을 묻는다.
  if (a.nblOtherPrivateInvestCompletionDate === undefined) a.nblOtherPrivateInvestCompletionDate = "";
  if (a.nblRevenueWholesaleItem === undefined) a.nblRevenueWholesaleItem = "";
  if (a.nblRevenueWholesaleInMarket === undefined) a.nblRevenueWholesaleInMarket = false;
  if (a.nblRevenueCurrentRevenue === undefined) a.nblRevenueCurrentRevenue = "";
  if (a.nblRevenueCurrentLandValue === undefined) a.nblRevenueCurrentLandValue = "";
  if (a.nblRevenuePriorRevenue === undefined) a.nblRevenuePriorRevenue = "";
  if (a.nblRevenuePriorLandValue === undefined) a.nblRevenuePriorLandValue = "";
  if (a.nblRevenueCurrentBusinessStartDate === undefined) a.nblRevenueCurrentBusinessStartDate = "";
  if (a.nblRevenuePriorBusinessDays === undefined) a.nblRevenuePriorBusinessDays = "";
  if (a.nblRevenueCurrentDeposit === undefined) a.nblRevenueCurrentDeposit = "";
  if (a.nblRevenueCurrentRentDays === undefined) a.nblRevenueCurrentRentDays = "";
  if (a.nblRevenuePriorDeposit === undefined) a.nblRevenuePriorDeposit = "";
  if (a.nblRevenuePriorRentDays === undefined) a.nblRevenuePriorRentDays = "";
  if (a.nblRevenueCommonApportion === undefined) a.nblRevenueCommonApportion = false;
  if (a.nblRevenueCommonRevenue === undefined) a.nblRevenueCommonRevenue = "";
  if (a.nblRevenueOtherLandValue === undefined) a.nblRevenueOtherLandValue = "";
  if (a.nblRevenuePriorCommonRevenue === undefined) a.nblRevenuePriorCommonRevenue = "";
  if (a.nblRevenuePriorOtherLandValue === undefined) a.nblRevenuePriorOtherLandValue = "";
  // 유예기간 배열 — 자산마다 **새 인스턴스**여야 한다(공유 참조 금지).
  if (a.nblGracePeriods === undefined) a.nblGracePeriods = [];
  if (a.nblVillaBuildingFloorArea === undefined) a.nblVillaBuildingFloorArea = "";
  if (a.nblVillaAttachedLandArea === undefined) a.nblVillaAttachedLandArea = "";
  if (a.nblVillaCombinedStdValue === undefined) a.nblVillaCombinedStdValue = "";
  if (a.nblVillaIsInRestrictedArea === undefined) a.nblVillaIsInRestrictedArea = false;
  migrateNblB1Fields(a); // NBL2611-B1 — 별장 사용 없음 확인 · 레거시 「거주·사업 직접 관련」 정규화(Q-10 나·Q-12)
  // ── 장기임대 §97 시리즈 ~ 분리취득·§166⑧ 필드 normalize — 별도 모듈 (800줄 정책) ──
  //    구 sessionStorage 복원 시 신규 필드가 `undefined`로 남아 controlled→uncontrolled로
  //    뒤집히는 것을 막는 가드 묶음이다. `a`를 그대로 변형한다(반환 없음).
  normalizeRentalAndSplitFields(a);

  if (!a.phdFirstDisclosureHousingPrice) a.phdFirstDisclosureHousingPrice = "";
  if (!a.phdLandPriceYearAtAcq) a.phdLandPriceYearAtAcq = "";
  if (a.phdLandPriceYearAtAcqIsManual === undefined) a.phdLandPriceYearAtAcqIsManual = false;
  if (!a.phdLandPricePerSqmAtAcq) a.phdLandPricePerSqmAtAcq = "";
  if (!a.phdLandPricePerSqmAtAcq2001) a.phdLandPricePerSqmAtAcq2001 = "";
  if (a.phdAssistBuildingStdBy164_5 === undefined) a.phdAssistBuildingStdBy164_5 = false;
  if (!a.phdBuildingStdPriceAtAcq) a.phdBuildingStdPriceAtAcq = "";
  if (!a.phdLandPriceYearAtFirst) a.phdLandPriceYearAtFirst = "";
  if (a.phdLandPriceYearAtFirstIsManual === undefined) a.phdLandPriceYearAtFirstIsManual = false;
  if (!a.phdLandPricePerSqmAtFirst) a.phdLandPricePerSqmAtFirst = "";
  if (!a.phdBuildingStdPriceAtFirst) a.phdBuildingStdPriceAtFirst = "";
  if (!a.phdTransferHousingPrice) a.phdTransferHousingPrice = "";
  if (!a.phdLandPriceYearAtTransfer) a.phdLandPriceYearAtTransfer = "";
  if (a.phdLandPriceYearAtTransferIsManual === undefined) a.phdLandPriceYearAtTransferIsManual = false;
  if (!a.phdLandPricePerSqmAtTransfer) a.phdLandPricePerSqmAtTransfer = "";
  if (!a.phdBuildingStdPriceAtTransfer) a.phdBuildingStdPriceAtTransfer = "";
  if (!a.phdCommercialBuildingStdPriceAtAcq) a.phdCommercialBuildingStdPriceAtAcq = "";
  if (!a.phdCommercialBuildingStdPriceAtFirst) a.phdCommercialBuildingStdPriceAtFirst = "";
  if (!a.phdResidentialLandArea) a.phdResidentialLandArea = "";
  if (!a.inheritanceStartDate) a.inheritanceStartDate = "";
  if (a.hasDecedentActualPrice === undefined) a.hasDecedentActualPrice = false;
  if (!a.decedentAcquisitionPrice) a.decedentAcquisitionPrice = "";
  if (!a.inheritanceValuationMethod) a.inheritanceValuationMethod = "";
  if (!a.inheritanceIncidentalCost) a.inheritanceIncidentalCost = "";
  // P2b 통합: 상속 취득가액 manual 모드 폐지 → auto 강제 (기존 세션 호환).
  // manual 취득가액(fixedAcquisitionPrice)을 신고가액(publishedValueAtInheritance)으로 이전.
  // P2c: 상속 manual 세션(저장값·loose 접근) 감지 → fixedAcq를 신고가액(publishedValueAtInheritance)으로
  // 이전, mode 필드 폐기. inheritanceValuationMode는 AssetForm 타입에서 제거됨(항상 신고가액 경로).
  if ((a.inheritanceValuationMode as string | undefined) === "manual" && a.acquisitionCause === "inheritance") {
    if (!a.publishedValueAtInheritance && a.fixedAcquisitionPrice) {
      a.publishedValueAtInheritance = a.fixedAcquisitionPrice;
    }
    a.fixedAcquisitionPrice = "";
  }
  delete a.inheritanceValuationMode;
  // E-1 선언(U2-E) — 기존 세션에는 없는 신규 필드다. `undefined`로 두면 차단 게이트가 판정을
  // 못 하므로 명시적으로 `false`(=미선언 → 차단)로 채운다.
  if (a.preDeemedClauseAUnconfirmed === undefined) a.preDeemedClauseAUnconfirmed = false;
  if (a.useSupplementaryHelper === undefined) a.useSupplementaryHelper = false;
  if (!a.supplementaryLandArea) a.supplementaryLandArea = "";
  if (!a.supplementaryLandUnitPrice) a.supplementaryLandUnitPrice = "";
  if (!a.supplementaryBuildingValue) a.supplementaryBuildingValue = "";
  if (!a.inhBuildingSec164Value) a.inhBuildingSec164Value = "";
  if (a.inhHouseValEnabled === undefined) a.inhHouseValEnabled = false;
  if (!a.inhHouseValFirstDisclosureDate) a.inhHouseValFirstDisclosureDate = "2005-04-30";
  // 공동주택 국세청 고시 가액 유무 — 신규 필드. 미선택("")으로 채운다(답은 ⑧이 묻는다 — 기본값으로 답을 만들지 않는다).
  if (a.inhApartNtsPriceExisted !== "yes" && a.inhApartNtsPriceExisted !== "no") a.inhApartNtsPriceExisted = "";
  if (a.inhApartFirstPriceAgency !== "nts" && a.inhApartFirstPriceAgency !== "molit") a.inhApartFirstPriceAgency = "";
  if (!a.inhApartFirstPriceDate) a.inhApartFirstPriceDate = "";
  if (!a.inhHouseValLandArea) a.inhHouseValLandArea = "";
  if (!a.inhHouseValLandPricePerSqmAtTransfer) a.inhHouseValLandPricePerSqmAtTransfer = "";
  if (!a.inhHouseValLandPricePerSqmAtFirst) a.inhHouseValLandPricePerSqmAtFirst = "";
  if (!a.inhHouseValLandPricePerSqmAtInheritance) a.inhHouseValLandPricePerSqmAtInheritance = "";
  if (!a.inhHouseValHousePriceAtTransfer) a.inhHouseValHousePriceAtTransfer = "";
  if (!a.inhHouseValHousePriceAtFirst) a.inhHouseValHousePriceAtFirst = "";
  if (!a.inhHouseValBuildingStdPriceAtFirst) a.inhHouseValBuildingStdPriceAtFirst = "";
  if (!a.inhHouseValBuildingStdPriceAtInheritance) a.inhHouseValBuildingStdPriceAtInheritance = "";
  if (a.inhHouseValUseHousePriceOverride === undefined) a.inhHouseValUseHousePriceOverride = false;
  if (!a.inhHouseValHousePriceAtInheritanceOverride) a.inhHouseValHousePriceAtInheritanceOverride = "";
  if (a.useStandardPriceAtAcqOverride === undefined) a.useStandardPriceAtAcqOverride = false;
  if (a.useStandardPriceAtTransferOverride === undefined) a.useStandardPriceAtTransferOverride = false;
  // 이월과세(증여) carryover 서브객체 마이그레이션
  migrateCarryoverFields(a);
  // 파트 이월과세(§97의2①) 신규 키 — 구 세션·이력은 항상 「꺼짐」(P2 C)
  migrateSplitPartCarryoverFields(a);
  // 겸용주택 분리계산 + 보유 중 일부 용도변경 필드 (별도 모듈)
  migrateMixedUseFields(a);
  migratePreDeemedPurchaseFields(a);
  migrateRelatedPartyPriceFields(a);
  migrateBuyerPaidTaxFields(a);
  // 거주 정보 (자산-수준)
  migrateResidenceFields(a);
  // ③ 신축(자가건축) 취득일 4-시점 + 부수토지 필드 마이그레이션 (사례 28, 2026-05-07; G-5 4번째 시점)
  if (a.occupancyApprovalDate === undefined) a.occupancyApprovalDate = "";
  if (a.approvalCertificateDate === undefined) a.approvalCertificateDate = ""; // G-5: 사용검사필증 교부일
  if (a.temporaryApprovalDate === undefined) a.temporaryApprovalDate = "";
  if (a.actualUseDate === undefined) a.actualUseDate = "";
  if (a.isUrbanArea === undefined) a.isUrbanArea = undefined; // undefined 보존 (자동 분기 비활성 상태)
  if (a.appurtenantLandZone === undefined) a.appurtenantLandZone = undefined;
  // 보유 중 수평 증축(정착면적 증가) — 신규 필드(2026-12-04)
  if (typeof a.hasFootprintExtension !== "boolean") a.hasFootprintExtension = false;
  if (typeof a.footprintExtensionDate !== "string") a.footprintExtensionDate = "";
  if (typeof a.preExtensionFootprintArea !== "string") a.preExtensionFootprintArea = "";
  if (typeof a.preExtensionResidentialFloorArea !== "string") a.preExtensionResidentialFloorArea = "";
  if (a.manualHoldingPeriodOverride === undefined || a.manualHoldingPeriodOverride === "") {
    a.manualHoldingPeriodOverride = undefined; // 빈 문자열 → undefined 변환
  }
  // ③ landNature 마이그레이션 — 신규 필드 (사례 28 landNature 명시 입력 정책)
  if (a.landNature === undefined || !(["appurtenant", "standalone"].includes(a.landNature as string))) {
    a.landNature = undefined;
  }
  // acquisitionCause "newConstruction" 추가 — 알 수 없는 값이면 "purchase" fallback
  const validCauses = ["purchase", "inheritance", "gift", "carryover_gift", "newConstruction"];
  if (!a.acquisitionCause || !validCauses.includes(a.acquisitionCause as string)) {
    a.acquisitionCause = "purchase";
  }
  // assetKind "commercial_building"/"general_building"/"redevelopment_apt" 추가 — 알 수 없는 값이면 "building" fallback (③ normalize)
  const validKinds = ["housing", "land", "building", "right_to_move_in", "presale_right", "commercial_building", "general_building", "redevelopment_apt"];
  if (!a.assetKind || !validKinds.includes(a.assetKind as string)) {
    a.assetKind = "building";
  }

  // ③ 일부양도 취득가액 안분 계산기 (2026-07-30, B4-2b) — UI 전용 필드 5개
  migratePartialAreaApportionFields(a);

  // ③ 축 B(건물 연면적) 신설 — buildingFloorArea (2026-07-30, Phase F1 β-2)
  if (a.buildingFloorArea === undefined) a.buildingFloorArea = "";

  /**
   * ⛔ **`building`의 `acquisitionArea`를 `buildingFloorArea`로 이전하지 말 것**
   *    (2026-07-30 U-12 실측으로 철회 — 종전 β-2 블록은 데이터 손상이었다).
   *
   * PR #912(Phase A)는 `building`(건물, 토지 제외)의 `acquisitionArea`를 "건물 연면적"으로
   * 라벨링했고, β-2가 그 전제로 값을 `buildingFloorArea`로 옮기고 축 A를 비웠다.
   * **전제가 틀렸다** — `building`의 `acquisitionArea`는 처음부터 **토지 면적**이다:
   *
   *   · `StandardPriceInput.tsx:69~70` — `toPropertyType(building_non_residential)` → **"land"**.
   *     즉 조회 대상이 **개별공시지가**이고 곱셈 인자는 토지 면적이다(건물 ㎡당 단가가 아니다).
   *   · `calc-wizard-asset.ts` — `standardPricePerSqmAtAcq` 주석 "㎡당 **공시지가**".
   *   · `LandBuildingSplitSection.tsx:163` — 같은 필드를 "**토지 면적**"으로 입력받는다
   *     (「소득세법」 제99조 제1항 제1호 가목).
   *
   * 「소득세법」 제99조 제1항 제1호는 나목(건물)에 "딸린 토지" 문구를 두지 않고, 다목
   * (오피스텔·상업용건물)에만 "이에 딸린 토지를 포함한다"를 둔다(같은 조 제3항 제4호에서 확인).
   * 즉 **나목 건물의 부수토지는 가목으로 별도 평가**되므로 `building`에도 축 A가 실재한다 —
   * 라벨 "건물(토지 제외)"는 *기준시가 공시 범위*를 뜻하고, 토지가 없다는 뜻이 아니다.
   *
   * 실측(제거 전): `acquisitionArea "200"` → `""`, `buildingFloorArea "" → "200"`,
   *   토지분 취득 기준시가 100,000,000 → **null**(`calcLandStdPriceAtAcq` 면적 0).
   *   `assetKind` 미상 → `building` fallback 자산까지 휩쓸어 피해 범위가 더 넓었다.
   */

  /**
   * `building`의 면적 시나리오가 `["same"]`으로 축소됐다 → stale `partial`을 정규화한다.
   * `areaResetPatchForAssetKind`는 **assetKind를 바꿀 때만** 동작하므로, 이미 저장된
   * `building` + `partial` 조합은 이 마이그레이션이 아니면 그대로 남아 Select에 없는 값이
   * 선택된 상태가 된다(취득·양도 면적 2칸이 렌더되는 죽은 분기).
   */
  if (a.assetKind === "building" && a.areaScenario !== "same") {
    a.areaScenario = "same";
  }
  // ③ 재개발/재건축 redev* 필드 마이그레이션 (sessionStorage 호환 — 신규 필드 누락 보호)
  if (a.redevSubject === undefined) a.redevSubject = "";
  /**
   * 양도 대상 축을 **자산 종류로 일원화**한다 (2026-08-13).
   *
   *   입주권(`right_to_move_in`)  = 조합원입주권 양도 전담 (§166① · §95② 본문 괄호 · §89①4호)
   *   재개발APT(`redevelopment_apt`) = 재개발·재건축으로 완공된 APT 양도 전담 (§166②)
   *
   * 종전에는 재개발APT 자산 안의 ① 「양도 대상」 라디오(`redevSubject`)가 축을 겸해
   * 「APT 자산인데 입주권 양도」 조합이 저장될 수 있었다. 그 라디오를 없애면서, 이미 저장된
   * 조합은 **자산 종류를 승격시켜 의미를 보존**한다(값을 버리면 완공APT 계산으로 조용히 바뀐다).
   */
  if (a.assetKind === "redevelopment_apt" && a.redevSubject === "right") {
    a.assetKind = "right_to_move_in";
  }
  // 이후 `redevSubject`는 자산 종류에서 파생한다 — 저장값은 하위호환 잔재이므로 정규화해 둔다.
  if (a.assetKind === "right_to_move_in") a.redevSubject = "right";
  else if (a.assetKind === "redevelopment_apt") a.redevSubject = "apt";

  /**
   * 완공 APT 양도 전용 필드를 입주권 자산에서 **비운다** (2026-08-14).
   *
   *   `redevReceiveOnlyMode`      = 청산금 수령분 단독 신고 (사례 46)
   *   `redevNewHouseResidenceMonths` = 신축 APT 거주월수 (사례 45)
   *
   * 둘 다 **신축 APT가 존재해야** 성립하는 사실이라 완공 전 권리 양도인 입주권에는 없다.
   * 종전에는 두 필드가 입주권에서도 입력·송신돼 세액을 조용히 바꿨다(2026-08-14 실측:
   * 전자는 양도가액을 청산금 수령액으로 교체해 양도차익 1.7억 소실, 후자는 LTHD 14%→68%).
   *
   * 입력 UI를 숨기는 것만으로는 **이미 저장된 값이 남는다** — 그리고 카드가 사라져
   * 사용자가 끌 수단도 없다. 그래서 validate 차단이 아니라 여기서 정규화한다
   * ([[feedback-ui-gate-removes-sole-input-path]]).
   *
   * ⚠️ 이 정규화는 **세액을 바꾼다** — 위 승격(`redevelopment_apt` + `right` → 입주권)을 거친
   * 자산이 대상이면 종전의 잘못된 값이 사라지고 정상 값으로 바뀐다. 의도된 정정이다.
   */
  /**
   * 입주권에서 **도달 불가 입력 3종**을 비운다 (2026-08-23).
   *
   *   `isAppraisalAcquisition` · `isSalesCaseAcquisition`
   *     = 상단 축 A(일반 「취득가액 산정 방식」) 라디오가 켜던 추계 플래그. 그 라디오를 입주권에서
   *       제거했으므로 이제 **끄는 수단이 없다**. 남아 있으면 API가 취득가액을 0으로 보내
   *       「인가전 양도차익 = 권리가액 − 0」으로 오류 없이 과대과세된다(실측 — 계획서 §2.1).
   *       API 쪽에도 무력화 가드를 뒀지만(`transfer-tax-api.ts` `isRightToMoveIn`) 저장값 자체를
   *       정리해 두어야 화면·사이드바 표시까지 일관된다.
   *
   *   `redevIsSuccessorMember`
   *     = 사례 48 **완공APT** 승계조합원(신축APT 양도) 필드. 입주권의 승계 여부는 ① 기본정보의
   *       `isSuccessorRightToMoveIn`이 받는다 — **다른 사실**이다(#1245에서 ②-a 카드를 완공APT
   *       전용으로 분리). 입주권에 stale `"yes"`가 남으면 ⑤ 취득가액 카드가 숨겨지고
   *       `validateRedevelopmentAsset`이 「준공일을 입력하세요」로 막는데, 그 입력칸도 같은 숨겨진
   *       섹션 안에 있어 **채울 칸 없는 영구 차단**이 된다(실측 — 계획서 §2.4(3)).
   *
   * ⚠️ `useEstimatedAcquisition`은 **비우지 않는다** — 원조합원 입주권에서는 ⑤ 카드의
   *    실가/환산 라디오가 이 필드를 정본으로 쓴다. 비우면 §166③ 환산 모드가 꺼진다.
   *
   * ⚠️ **승계조합원 입주권의 추계 플래그 2종은 비우지 않는다** (2026-09-30 R1). 그쪽은
   *    `SuccessorRightAcquisitionBlock`의 산정 방식 라디오(감정·매매사례)가 이 플래그를 정본으로
   *    쓰고, API도 승계조합원에게는 두 플래그를 연다(`transfer-tax-api-primary-context.ts`
   *    `blocksAppraisalSalesCase`). 비우면 새로고침마다 고른 방식이 실지거래가액으로 되돌아간다.
   */
  if (a.assetKind === "right_to_move_in") {
    a.redevReceiveOnlyMode = "";
    a.redevNewHouseResidenceMonths = "";
    // `isSuccessorRightTransfer`와 같은 술어(바깥 if가 assetKind를 이미 확인). 그 모듈은
    // CurrencyInput을 import해 store → 컴포넌트 방향이 되므로 여기서는 필드만 본다.
    if (a.isSuccessorRightToMoveIn !== true) {
      a.isAppraisalAcquisition = false;
      a.isSalesCaseAcquisition = false;
    }
    a.redevIsSuccessorMember = "";
  }
  /**
   * ③ 조합원입주권 평가 3항 — stale sessionStorage 가드 (2026-09-08).
   *
   * 신규 필드라 저장된 폼에는 없다. `undefined`로 남으면 `parseAmount(undefined)`가
   * 도는 자리가 생기고, ⑤ `CurrencyInput`이 uncontrolled로 마운트된다.
   *
   * ⚠️ **다른 자산에서 입주권으로 바꾼 경우도 정리한다** — 위 `right_to_move_in` 블록과 달리
   *    여기서는 「입주권이 아닌 자산에 남아 있는 입주권 값」을 지운다. 남겨 두면 ④ API 변환이
   *    자산 종류를 보고 분기하므로 세액에는 닿지 않지만, 자산 종류를 되돌렸을 때
   *    ⑧ 자기일관 검사가 옛 값으로 오판한다.
   */
  if (a.bgRightMemberRightsValue === undefined) a.bgRightMemberRightsValue = "";
  if (a.bgRightPaidInstallments === undefined) a.bgRightPaidInstallments = "";
  if (a.bgRightPremium === undefined) a.bgRightPremium = "";
  if (a.assetKind !== "right_to_move_in") {
    a.bgRightMemberRightsValue = "";
    a.bgRightPaidInstallments = "";
    a.bgRightPremium = "";
  }
  // 승계조합원 입주권 취득가액 (§97①1호 가목) — sessionStorage 호환
  if (a.successorRightAcqPrice === undefined) a.successorRightAcqPrice = "";
  if (a.successorRightAddedContribution === undefined) a.successorRightAddedContribution = "";
  // §165① 기준시가 4칸 — 승계 입주권 추계(R-12). stale 저장값에는 없다.
  if (a.successorRightStdPaidAtAcq === undefined) a.successorRightStdPaidAtAcq = "";
  if (a.successorRightStdPremiumAtAcq === undefined) a.successorRightStdPremiumAtAcq = "";
  if (a.successorRightStdPaidAtTransfer === undefined) a.successorRightStdPaidAtTransfer = "";
  if (a.successorRightStdPremiumAtTransfer === undefined) a.successorRightStdPremiumAtTransfer = "";
  if (a.redevApprovalLawBasis === undefined) a.redevApprovalLawBasis = "";
  if (a.redevOriginalAssetType === undefined || a.redevOriginalAssetType === "") a.redevOriginalAssetType = "housing";
  if (a.redevSettlementDirection === undefined) a.redevSettlementDirection = "";
  if (a.redevApprovalDate === undefined) a.redevApprovalDate = "";
  if (a.redevSettlementSaleDate === undefined) a.redevSettlementSaleDate = "";
  if (a.redevRightsValue === undefined) a.redevRightsValue = "";
  if (a.redevSettlementAmount === undefined) a.redevSettlementAmount = "";
  if (a.redevPreApprovalExpenses === undefined) a.redevPreApprovalExpenses = "";
  if (a.redevPostApprovalExpenses === undefined) a.redevPostApprovalExpenses = "";
  if (a.redevAcquisitionStdPrice === undefined) a.redevAcquisitionStdPrice = "";
  if (a.redevManagementDisposalStdPrice === undefined) a.redevManagementDisposalStdPrice = "";
  if (a.redevFirstDisclosureDate === undefined) a.redevFirstDisclosureDate = "";
  if (a.redevFirstDisclosureHousingPrice === undefined) a.redevFirstDisclosureHousingPrice = "";
  if (a.redevFirstDisclosureStdPrice === undefined) a.redevFirstDisclosureStdPrice = "";
  if (a.redevLandArea === undefined) a.redevLandArea = "";
  if (a.redevLandPricePerSqmAtAcq === undefined) a.redevLandPricePerSqmAtAcq = "";
  if (a.redevBuildingStdPriceAtAcq === undefined) a.redevBuildingStdPriceAtAcq = "";
  if (a.redevLandPricePerSqmAtFirst === undefined) a.redevLandPricePerSqmAtFirst = "";
  if (a.redevBuildingStdPriceAtFirst === undefined) a.redevBuildingStdPriceAtFirst = "";
  if (a.redevManagementDisposalHousingPrice === undefined) a.redevManagementDisposalHousingPrice = "";
  if (a.redevAcquisitionHousingPrice === undefined) a.redevAcquisitionHousingPrice = "";
  if (a.redevPriorHouseDong === undefined) a.redevPriorHouseDong = "";
  if (a.redevPriorHouseHo === undefined) a.redevPriorHouseHo = "";
  if (a.redevActualAcquisitionPrice === undefined) a.redevActualAcquisitionPrice = "";
  // 사례 45 — 거주월수 분리 (§154⑧1호 + 해석례 2020-386)
  if (a.redevPriorHouseResidenceMonths === undefined) a.redevPriorHouseResidenceMonths = "";
  if (a.redevNewHouseResidenceMonths === undefined) a.redevNewHouseResidenceMonths = "";
  if (a.redevPriorResidenceStartDate === undefined) a.redevPriorResidenceStartDate = "";
  if (a.redevPriorResidenceEndDate === undefined) a.redevPriorResidenceEndDate = "";
  if (a.redevNewResidenceStartDate === undefined) a.redevNewResidenceStartDate = "";
  if (a.redevNewResidenceEndDate === undefined) a.redevNewResidenceEndDate = "";
  // 사례 46 — 청산금 수령분 단독 신고
  if (a.redevReceiveOnlyMode === undefined) a.redevReceiveOnlyMode = "";
  if (a.redevExemptionEligibleAtApproval === undefined) a.redevExemptionEligibleAtApproval = "";
  // L-12 — 신설 필드. 구 저장분은 미선택("")으로 둔다(엔진: 두 날이 같으면 종전 동작).
  if (a.redevOneHouseAtSettlementSale === undefined) a.redevOneHouseAtSettlementSale = "";
  if (a.redevSettlementSeparate === undefined) a.redevSettlementSeparate = ""; // SR1225-33 — 신설 필드
  // 인가일 이후 철거 전 사실상 주거용 사용 (사전-2019-법령해석재산-0739) — 구 저장값에는 없다.
  if (a.redevPostApprovalHousingUse === undefined) a.redevPostApprovalHousingUse = "";
  if (a.redevPostApprovalHousingUseEndDate === undefined) a.redevPostApprovalHousingUseEndDate = "";

  // 축을 벗어난 재개발 저장값 정규화 (U1-01 · U1-02) — 근거·범위는 `lib/calc/redev-field-scope.ts`.
  // 재개발 자산에만 적용한다 — 다른 종류의 잔재는 종류를 되돌리면 복귀해야 한다.
  if (a.assetKind === "redevelopment_apt" || a.assetKind === "right_to_move_in") {
    // 술어가 읽는 4필드는 위에서 모두 기본값이 채워졌다(`a`는 아직 raw 레코드다).
    // 술어·정리 대상은 `redev-field-scope.ts` **단일 소스**다 — 세션 내 축 변경(⑤ onChange)도
    // 같은 함수를 쓴다. 한쪽만 고치면 「새로고침해야 정상화되는」 상태가 된다.
    Object.assign(a, clearOutOfScopeRedevPatch(a as unknown as AssetForm));
  }
  // 사례 36 — 1세대1입주권 비과세 C-1 안전장치
  if (a.redevPriorHouseHoldingMonths === undefined) a.redevPriorHouseHoldingMonths = "";
  // §89①4호 나목 — 그 1주택 취득일 (구 sessionStorage에는 없다)
  if (a.redevOtherHouseAcquisitionDate === undefined) a.redevOtherHouseAcquisitionDate = "";
  // §89①4호 나목 괄호 — 시행령 §155⑱ 사유 (구 sessionStorage에는 없다)
  if (a.redevOtherHouseDisposalDelayReason === undefined) a.redevOtherHouseDisposalDelayReason = "";
  if (a.redevOtherHouseDisposalDelayDisposedByThatMethod === undefined) a.redevOtherHouseDisposalDelayDisposedByThatMethod = false;
  // §89①4호 본문 — 토지 출자 입주권의 세대원 건물 소유 선언(#13). 구 저장분은 미답("") — 토지 출자면 불성립 + 확인 필요.
  if (a.redevLandHouseholdOwnedBuilding === undefined) a.redevLandHouseholdOwnedBuilding = "";
  // 사례 37 — 토지 출자 §166③ 환산 (subject="right" + originalAssetType="land")
  if (a.redevLandStdPriceAtAcq === undefined) a.redevLandStdPriceAtAcq = "";         // @deprecated legacy
  if (a.redevLandStdPriceAtApproval === undefined) a.redevLandStdPriceAtApproval = ""; // @deprecated legacy
  // 신규 LandPriceLookupField 입력 경로 — §166③ 분모 ㎡당 단가
  if (a.redevLandPricePerSqmAtApproval === undefined) a.redevLandPricePerSqmAtApproval = "";
  // 사례 38/39 — 단독주택 출자 §166③ 2-point 환산취득가
  if (a.redevHousingStdPriceAtAcq === undefined) a.redevHousingStdPriceAtAcq = "";
  if (a.redevHousingStdPriceAtApproval === undefined) a.redevHousingStdPriceAtApproval = "";
  // 사례 48 — 승계조합원 신축APT 양도
  if (a.redevIsSuccessorMember === undefined) a.redevIsSuccessorMember = "";
  if (a.redevSuccessorGiftSameHousehold === undefined) a.redevSuccessorGiftSameHousehold = "";
  if (a.redevSuccessorGiftDonorHouseMember === undefined) a.redevSuccessorGiftDonorHouseMember = "";
  if (a.redevSuccessorGiftHouseholdStartDate === undefined) a.redevSuccessorGiftHouseholdStartDate = "";
  if (a.redevCompletionDate === undefined) a.redevCompletionDate = "";
  // #12 — 세대원 건물 출자 통산(토지 출자 원조합원 완공APT). 구 저장분은 통산 없음.
  if (a.redevHouseholdBuildingCarryover === undefined) a.redevHouseholdBuildingCarryover = "";
  if (a.redevHouseholdBuildingAcquisitionDate === undefined) a.redevHouseholdBuildingAcquisitionDate = "";
  if (a.redevHouseholdBuildingResidenceMonths === undefined) a.redevHouseholdBuildingResidenceMonths = "";
  // ③ 상업용건물·오피스텔 cb* 필드 마이그레이션 (sessionStorage 호환 — 신규 필드 누락 보호)
  // 부수토지 판정 필드 — 이전 버전 이력에는 없으므로 stale 복원 시 undefined 가드 필수.
  if (a.cbTotalLandArea === undefined) a.cbTotalLandArea = "";
  if (a.cbTotalBuildingFootprintArea === undefined) a.cbTotalBuildingFootprintArea = "";
  if (a.cbZoneType === undefined) a.cbZoneType = "";
  // NBL2611-V5-BX01 — 초과분 토지·건물 구분 기준시가 4칸. 구 이력에는 없으므로 «미입력»으로 복원한다(초과분이 있으면 ⑧이 요구).
  if (a.cbPartAcqLandStd === undefined) a.cbPartAcqLandStd = "";
  if (a.cbPartAcqBuildingStd === undefined) a.cbPartAcqBuildingStd = "";
  if (a.cbPartTransferLandStd === undefined) a.cbPartTransferLandStd = "";
  if (a.cbPartTransferBuildingStd === undefined) a.cbPartTransferBuildingStd = "";
  // 2026-08-11 개명(`cbIsUnregistered` → `cbUnapprovedBuilding`) — 구 세션 값 이전.
  if (a.cbUnapprovedBuilding === undefined) {
    a.cbUnapprovedBuilding = a.cbIsUnregistered ?? false;
  }
  delete a.cbIsUnregistered;
  if (a.cbEra === undefined) a.cbEra = "";
  // 자산별 최초고시일(G-12 (b)) — 필드 신설 전 저장분은 종전 의미(2005-01-01 고정)로 이관한다. 키가 **없을 때만**(입력한 값·빈 값은 보존).
  if (a.cbFirstDisclosureDate === undefined) a.cbFirstDisclosureDate = legacyCommercialFirstDisclosureDate(a);
  // §164⑥ 단서 확인 토글 — 구 세션 미보유 시 false(미확인). 기존 값 보존.
  if (a.cbAcqBuildingStdBy164_5 === undefined) a.cbAcqBuildingStdBy164_5 = false;
  if (a.cbPrevStdPriceSum === undefined) a.cbPrevStdPriceSum = "";
  if (a.cbStdPriceAdjustMonths === undefined) a.cbStdPriceAdjustMonths = "";
  if (a.cbExclusiveArea === undefined) a.cbExclusiveArea = "";
  if (a.cbSharedArea === undefined) a.cbSharedArea = "";
  if (a.cbLandArea === undefined) a.cbLandArea = "";
  if (a.cbUnitPriceAtTransfer === undefined) a.cbUnitPriceAtTransfer = "";
  if (a.cbUnitPriceAtFirstOrAcq === undefined) a.cbUnitPriceAtFirstOrAcq = "";
  if (a.cbBuildingStdPriceAtAcq === undefined) a.cbBuildingStdPriceAtAcq = "";
  if (a.cbBuildingStdPriceAtFirst === undefined) a.cbBuildingStdPriceAtFirst = "";
  if (a.cbBuildingStdPriceAtTransfer === undefined) a.cbBuildingStdPriceAtTransfer = "";
  if (a.cbLandPricePerSqmAtAcq === undefined) a.cbLandPricePerSqmAtAcq = "";
  if (a.cbLandPricePerSqmAtFirst === undefined) a.cbLandPricePerSqmAtFirst = "";
  if (a.cbLandPricePerSqmAtTransfer === undefined) a.cbLandPricePerSqmAtTransfer = "";
  // ③ 일반건물 gb* 필드 마이그레이션 (sessionStorage 호환 — 신규 필드 누락 보호, 사례 31)
  // legacy: gbUseEstimatedAcquisition === true → useEstimatedAcquisition 흡수 후 키 제거 (2026-05-09)
  const legacyGbFlag = (a as Record<string, unknown>).gbUseEstimatedAcquisition;
  if (legacyGbFlag === true && a.assetKind === "general_building") {
    a.useEstimatedAcquisition = true;
  }
  delete (a as Record<string, unknown>).gbUseEstimatedAcquisition;
  if (a.gbTransferLandPricePerSqm === undefined) a.gbTransferLandPricePerSqm = "";
  if (a.gbTransferBuildingValue === undefined) a.gbTransferBuildingValue = "";
  if (a.gbAcqLandPricePerSqm === undefined) a.gbAcqLandPricePerSqm = "";
  if (a.gbAcqBuildingValue === undefined) a.gbAcqBuildingValue = "";
  if (a.gbLandArea === undefined) a.gbLandArea = "";
  if (a.gbBuildingArea === undefined) a.gbBuildingArea = "";
  /* 신설(2026-08-12) — 기존 폼에는 없다. 빈 값이면 계산기가 `gbBuildingArea`로 fallback하므로
     legacy 자산의 동작은 종전과 같다(증축이 있으면 전체 연면적으로 계산되던 것 그대로). */
  if (a.gbOriginalBuildingArea === undefined) a.gbOriginalBuildingArea = "";
  // legacy: gbBuildingFloors → gbBuildingFootprintArea 흡수 (균등층 가정 변환, 2026-05-09)
  const legacyFloorsRaw = (a as Record<string, unknown>).gbBuildingFloors;
  const legacyFloors = typeof legacyFloorsRaw === "string" ? parseInt(legacyFloorsRaw, 10) : 0;
  const legacyArea = typeof a.gbBuildingArea === "string" ? parseFloat(a.gbBuildingArea) : 0;
  if (a.gbBuildingFootprintArea === undefined || a.gbBuildingFootprintArea === "") {
    if (legacyFloors > 0 && legacyArea > 0) {
      a.gbBuildingFootprintArea = String(round2(legacyArea / legacyFloors));
    } else {
      a.gbBuildingFootprintArea = "";
    }
  }
  delete (a as Record<string, unknown>).gbBuildingFloors;
  // 일반건물 NBL 판정 필드 (2026-05-10)
  if (a.gbZoneType === undefined) a.gbZoneType = "";
  // ── 일반건물 취득원인·증축·용도변경 normalize — 별도 모듈 (800줄 정책) ──
  // ⚠️ M-1a 취득일 규약 스왑이 이 안에 있다 — 아래 동기화보다 **먼저** 와야 한다.
  migrateGeneralBuildingFields(a);

  /**
   * 분리 OFF ⇒ `landAcquisitionDate === acquisitionDate` 불변식 (M-1a 안전핀).
   *
   * 전환은 값이 아니라 **이름**을 바꾸는 것이므로, 분리 OFF에서 두 날짜가 같기만 하면
   * `acquisitionDate`를 읽는 공용 소비처(감면 시한·신고기한·보유기간 표시 등)가 종전과
   * 같은 값을 받는다 — 이것이 회귀 0의 근거다.
   * 계획서 §3.2(1) · anchor `gb-acquisition-date-convention.anchor.test.ts` A-8
   */
  if (!a.hasSeperateLandAcquisitionDate) {
    a.landAcquisitionDate = (a.acquisitionDate as string) ?? "";
  }
  // 겸용 × 상속·증여 — 토지 취득일 칸이 없다(매매에서만 그린다). 값을 복사해 두면 상속개시일·증여일을 고칠 때 다시 어긋나므로 비워서
  // 소비처(`landAcquisitionDate || acquisitionDate`)가 건물 날짜를 따르게 한다(원인 전환 `CompanionAcquisitionCauseSection`과 같은 규칙 · 2026-10-24).
  if (a.isMixedUseHouse === true && (a.acquisitionCause === "inheritance" || a.acquisitionCause === "gift")) {
    a.landAcquisitionDate = "";
    a.hasSeperateLandAcquisitionDate = false;
  }
  /**
   * G3(2026-09-30) — 일반건물 분리 OFF 상속·증여에 남은 추계 플래그. 그 카드에는 끌 라디오가 없어
   * 복원된 폼이 영구 차단된다. 화면 전환과 **같은 patch**로 비운다. ⚠️ 위 `gbUseEstimatedAcquisition`
   * 흡수·`migrateGeneralBuildingFields`(원인 normalize)보다 **뒤**여야 한다 — 앞에 두면 다시 켜진다.
   */
  if (a.assetKind === "general_building" && !a.hasSeperateLandAcquisitionDate) {
    Object.assign(a, gbUnifiedSec1639ClearPatch(a.acquisitionCause as string | undefined));
    // 이월과세 분리 OFF의 감정·매매사례 플래그(R8의 짝) — 그 카드에도 끌 라디오가 없다.
    Object.assign(a, gbUnifiedCarryoverClearPatch(a.acquisitionCause as string | undefined));
  }
  /**
   * G-3(A2) — 일반건물 **분리 ON**인데 숨은 레거시 감정·매매사례 플래그가 켜져 있는 저장값. 분리 ON에서는 자산 단위 라디오가 숨어
   * 그 플래그를 끌 수단이 없고 ④·⑧이 모드를 어긋나게 읽는다. 화면 전환(`gbSeparateOnPatch`)과 같은 규칙으로 승격·소거한다 —
   * 단 이미 명시된 파트 모드는 보존한다(`gbSeparateOnRestorePatch`). 플래그가 없으면 no-op이라 E2E 시드를 지우지 않는다.
   */
  if (a.assetKind === "general_building") {
    Object.assign(a, gbSeparateOnRestorePatch(a as unknown as AssetForm));
  }

  /**
   * B1(2026-10-02) — 증여로 바뀐 표준·상가 자산에 남은 추계 플래그. 증여 카드에는 끌 라디오가 없어 복원된 폼이 영구 차단된다.
   * ⑧과 같은 술어(`giftEstimatedModeBlocked`)가 참일 때만 비운다 — 1985 이전·부담부증여는 ⑧이 막지 않는 영역이라 건드리지 않는다.
   * 범위는 ⑧ 범용 검사와 같다(`giftEstimationGenericScope` — 일반건물은 위 G3 patch, 재개발·입주권은 자체 검증과 라디오가 있다).
   */
  if (giftEstimatedModeBlocked(a as unknown as AssetForm)) {
    Object.assign(a, giftEstimationClearPatch("gift"));
  }

  /**
   * B3(2026-10-02) — §163⑨1호 토지 비교 맥락에서는 「환산」 토글이 화면에서 사라졌다. 복원된 폼의 켜짐 래치를 끌 방법이 없으므로 끈다
   * (켜도 꺼도 결과가 같은 맥락 — 값은 잃지 않는다). 술어·이유: `sec164LandLatchClearPatch`.
   */
  Object.assign(a, sec164LandLatchClearPatch(a as unknown as AssetForm));

  // ③ 장기임대주택 거주주택 비과세 특례 마이그레이션 (sessionStorage 호환) — 별도 모듈 (800줄 정책)
  migrateRentalHousingException(a);
  // ── Phase 2·3 + 매매사례가액 신규 필드 normalize — 별도 모듈 (800줄 정책, 2026-06-15) ──
  applyPhase3Normalize(a);
  // ③ regionCode normalize — 구 세션에 없으면 undefined (optional, string 아닌 값 제거)
  if (a.regionCode !== undefined && typeof a.regionCode !== "string") a.regionCode = undefined;
  // addressPnu normalize — 구 세션 미보유 시 undefined(모달 재조회 fallback)
  if (a.addressPnu !== undefined && typeof a.addressPnu !== "string") a.addressPnu = undefined;
  // ③ §114조의2 Phase2: 증축부분 취득시 기준시가 총액 — 구 세션 복원 방어
  if (a.extensionStdPriceAtAcquisition === undefined) a.extensionStdPriceAtAcquisition = "";

  fillMissingFromFactory(a);
  return a as unknown as AssetForm;
}

/**
 * factory 기본값으로 **빈 칸만** 채운다 — 신규 필드마다 가드를 손으로 다는 규약을 없앤다.
 *
 * ## 왜 필요한가
 *
 * `migrateAsset`은 이력·sessionStorage 복원의 **유일한 정규화 지점**인데(persist merge ·
 * 레거시 이관 · 이력 상세 드로어) `makeDefaultAsset`과 병합하지 않는다. 그래서 위에서
 * 명시적으로 세우지 않은 필드는 복원 자산에서 `undefined`로 남았고, 실제로 두 번 물렸다:
 *   · NBL 리뷰 COV-6 — §168의11②·③ 수입금액비율 16필드가 통째로 비었다.
 *   · `assetId` — 중복 판정(`other.assetId !== a.assetId`)이 `undefined !== undefined`로
 *     false가 되어 **서로 다른 자산을 같은 자산으로** 취급했다.
 *
 * ## 안전성 — 실측으로 확인한 것
 *
 * **덮어쓰지 않는다.** 값이 `undefined`인 칸만 채우므로 위의 모든 개별 가드가 그대로 우선한다
 * (그 가드들은 factory와 다른 값을 쓸 수도 있으므로 남겨 둔다).
 *
 * 채워지는 139필드에 대해 소비처를 전수 확인했다:
 *   · `?? ` fallback은 전부 `?? ""`·`?? 0`·`?? false`·`?? []`로 **factory 기본값과 같다**
 *     — 채워도 같은 값이 나온다.
 *   · `=== undefined` / `!== undefined` 판정은 전부 **엔진 입력**(숫자·Date)이거나
 *     AssetForm이 아닌 객체(주식 lot · 부담부증여 bgt · 다필지 parcel)다.
 *     AssetForm을 읽으면서 undefined를 구별하는 곳은 이 파일 자신뿐이고, 그것들은
 *     이 함수보다 **먼저** 돈다.
 *
 * ## 제외 — index에 의존하는 3필드
 *
 * factory는 `index`로 `assetId`·`assetLabel`·`isPrimaryForHouseholdFlags`를 만든다.
 * 복원 시점에는 그 index가 없으므로 여기서 채우면 **전 자산이 같은 값**을 갖는다
 * (`자산 0` 라벨 · id 충돌 · 대표자산 플래그 소실). `assetId`는 위에 전용 시퀀스 가드가 있고,
 * 나머지 둘은 소비처에 표시용 fallback이 있어 종전대로 비워 둔다.
 */
const FACTORY_FILL_EXCLUDE: ReadonlySet<string> = new Set([
  "assetId",
  "assetLabel",
  "isPrimaryForHouseholdFlags",
]);

function fillMissingFromFactory(a: Record<string, unknown>): void {
  const defaults = makeDefaultAsset(0) as unknown as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    if (FACTORY_FILL_EXCLUDE.has(key)) continue;
    if (a[key] === undefined) a[key] = defaults[key];
  }
}

/**
 * 폼의 자산 배열 전체를 `migrateAsset`으로 정규화한다 — 저장 복원(`migratePersistedTransferForm`)과 이력 편집(`transfer-resume-entry`)이 같이 쓴다.
 *
 * 자산 단위 `migrateAsset`이 못 하는 것 하나를 더한다: 축 B(같은 물건 지분 분할) 둘째 이후 지분 카드의 **최초고시일 이관**(G-12 (b)).
 * 지분 카드는 저장된 `assetKind`가 기본값 «주택»이고 사용 시점에 자산 1의 종류를 받는다(`mergePrimaryBasic`) — 그래서 자산 하나만 보는
 * `legacyCommercialFirstDisclosureDate`는 이 카드를 상가로 보지 못해 취득 2005-01-01 전 지분 카드가 날짜 없이 ⑧에 막혔다(옛 저장분 회귀).
 * 키가 **없던**(필드 신설 전) 카드에만 자산 1의 종류로 같은 규칙을 적용한다 — 입력한 값·빈 값은 보존. `migrateAsset`이 원본을 변형하므로 키 유무는 먼저 읽는다.
 */
export function migrateFormAssets(rawAssets: unknown[], assetSplitMode?: "companion" | "fractional"): AssetForm[] {
  const hadFirstDate = rawAssets.map((r) => (r as Record<string, unknown> | undefined)?.cbFirstDisclosureDate !== undefined);
  const assets = rawAssets.map(migrateAsset);
  const primaryKind = assets[0]?.assetKind;
  if (primaryKind !== "commercial_building" || !isFullFractionalBundle(assets, assetSplitMode)) return assets;
  return assets.map((a, i) =>
    i > 0 && !hadFirstDate[i]
      ? { ...a, cbFirstDisclosureDate: legacyCommercialFirstDisclosureDate({ assetKind: primaryKind, acquisitionDate: a.acquisitionDate }) }
      : a,
  );
}

/**
 * 상속(2026-10-26) — 매매에서 남은 산정 방식 플래그·파트 방식·파트 취득가를 복원 때 비운다(화면 전환과 같은 patch `giftEstimationClearPatch`).
 * 상속 카드에는 그 칸이 없어 감정은 서버 400, 환산·매매사례는 화면에 없는 칸 요구로 막히고, 직접 필요경비·소유자 분리 상속에서는 세액을
 * 틀리게 만들었다 — 복원 후 세액이 바로잡힌다(계획서 inherit-stale-acq-mode-flags.plan.md §2).
 *
 * **폼 단위**다 — 축 B(같은 물건 지분 분할) 둘째 이후 지분 카드는 저장된 `assetKind`가 기본값 «주택»이라(① 기본정보 숨김) 자산 하나만 보면
 * 일반건물·재개발 지분의 정당한 파트 입력을 지운다(취득가액 리뷰 게이트 재현). 그 카드는 건너뛴다 — 화면 전환 patch는 병합값으로 범위를 본다.
 * D2(건물 상속 + 토지 매매)도 제외 — 토지 파트 방식·금액이 정당한 입력이다.
 */
export function clearInheritedStaleAcqInputs<T extends { assets: AssetForm[]; assetSplitMode?: "companion" | "fractional" }>(form: T): T {
  const fractional = isFullFractionalBundle(form.assets, form.assetSplitMode);
  return {
    ...form,
    assets: form.assets.map((a, i) => {
      if (fractional && i > 0) return a;
      if (a.acquisitionCause !== "inheritance" || !giftEstimationGenericScope(a) || effectiveBuildingCauseMix(a)) return a;
      return { ...a, ...giftEstimationClearPatch("inheritance", a) };
    }),
  };
}
